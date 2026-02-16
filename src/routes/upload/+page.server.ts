import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { parse } from 'csv-parse/sync';
import { db } from '$lib/server/db';
import { csvUploads, vendors, accounts, journalEntries, lineItems } from '$lib/server/db/schema';
import { extractVendorsAndCategorize } from '$lib/server/llm';
import { createJournalEntry } from '$lib/server/db/helpers';
import { eq } from 'drizzle-orm';

export const load: PageServerLoad = async () => {
	const uploads = await db.select().from(csvUploads).orderBy(csvUploads.uploadedAt);
	return { uploads };
};

/** Get or create a bank (asset) account for the given filename */
async function getOrCreateBankAccount(filename: string): Promise<string> {
	const accountName = `Bank - ${filename}`;
	const [existing] = await db
		.select()
		.from(accounts)
		.where(eq(accounts.name, accountName));
	if (existing) return existing.id;

	// Find Assets parent
	const [assetsParent] = await db
		.select()
		.from(accounts)
		.where(eq(accounts.name, 'Assets'));

	const [created] = await db
		.insert(accounts)
		.values({
			name: accountName,
			accountType: 'asset',
			isPlaceholder: 0,
			parentId: assetsParent?.id ?? null,
			description: `Bank account for ${filename}`
		})
		.returning();
	return created.id;
}

/** Get all non-placeholder account names for LLM categorization */
async function getLeafAccountNames(): Promise<string[]> {
	const all = await db.select().from(accounts);
	return all.filter((a) => a.isPlaceholder === 0).map((a) => a.name);
}

export const actions: Actions = {
	preview: async ({ request }) => {
		const formData = await request.formData();
		const file = formData.get('csvFile') as File | null;

		if (!file || file.size === 0) {
			return fail(400, { error: 'Please select a CSV file' });
		}

		const text = await file.text();
		let records: string[][];

		try {
			records = parse(text, { relax_column_count: true });
		} catch {
			return fail(400, { error: 'Failed to parse CSV. Please check the file format.' });
		}

		if (records.length < 2) {
			return fail(400, { error: 'CSV must have at least a header row and one data row.' });
		}

		const headers = records[0];
		const previewRows = records.slice(1, 6);

		return {
			preview: true,
			filename: file.name,
			headers,
			previewRows,
			csvText: text
		};
	},

	process: async ({ request }) => {
		const formData = await request.formData();
		const csvText = formData.get('csvText') as string;
		const filename = formData.get('filename') as string;
		const dateCol = parseInt(formData.get('dateCol') as string);
		const descCol = parseInt(formData.get('descCol') as string);
		const amountCol = parseInt(formData.get('amountCol') as string);
		const typeCol = formData.get('typeCol') as string;
		const typeColIdx = typeCol ? parseInt(typeCol) : -1;

		if (!csvText || isNaN(dateCol) || isNaN(descCol) || isNaN(amountCol)) {
			return fail(400, { error: 'Missing required column mappings.' });
		}

		let records: string[][];
		try {
			records = parse(csvText, { relax_column_count: true });
		} catch {
			return fail(400, { error: 'Failed to parse CSV.' });
		}

		const dataRows = records.slice(1).filter((row) => row.length > Math.max(dateCol, descCol, amountCol));
		console.log(`[Upload] Parsing "${filename}" — ${dataRows.length} data rows`);

		// 1. Create upload record + bank account
		const [upload] = await db.insert(csvUploads).values({ filename }).returning();
		const bankAccountId = await getOrCreateBankAccount(filename);

		// 2. Parse rows into structured data
		const parsedRows = dataRows.map((row) => {
			const rawAmount = row[amountCol].replace(/[^0-9.\-]/g, '');
			const amount = Math.abs(parseFloat(rawAmount) || 0);
			let type: 'debit' | 'credit' = 'debit';

			if (typeColIdx >= 0 && row[typeColIdx]) {
				const val = row[typeColIdx].toLowerCase().trim();
				type = val.includes('credit') || val.includes('deposit') ? 'credit' : 'debit';
			} else {
				type = parseFloat(rawAmount) < 0 ? 'debit' : 'credit';
			}

			return {
				date: row[dateCol].trim(),
				rawDescription: row[descCol].trim(),
				amount,
				type
			};
		});

		if (parsedRows.length === 0) {
			return fail(400, { error: 'No valid transaction rows found.' });
		}

		// 3. Call Gemini to extract vendors + suggest accounts (single LLM call)
		const descriptions = parsedRows.map((r) => r.rawDescription);
		const accountNames = await getLeafAccountNames();
		console.log(`[Upload] Sending ${descriptions.length} descriptions to Gemini...`);
		const extractions = await extractVendorsAndCategorize(descriptions, accountNames);
		console.log(`[Upload] Gemini returned ${extractions.length} extractions`);

		// Build extraction lookup: raw description → extraction
		const extractionMap = new Map(extractions.map((e) => [e.raw, e]));

		// 4. Upsert vendors and set defaultAccountId
		const existingVendors = await db.select().from(vendors);
		const vendorMap = new Map(existingVendors.map((v) => [v.name.toLowerCase(), v]));
		let allAccounts = await db.select().from(accounts);
		let accountByName = new Map(allAccounts.map((a) => [a.name.toLowerCase(), a]));

		// Auto-create expense accounts suggested by the LLM if they don't exist
		const expensesParent = allAccounts.find((a) => a.name === 'Expenses');
		const incomeParent = allAccounts.find((a) => a.name === 'Income');
		const suggestedNames = new Set(extractions.map((e) => e.account));
		for (const name of suggestedNames) {
			if (!accountByName.has(name.toLowerCase())) {
				const isIncome = name.toLowerCase().includes('income') || name.toLowerCase().includes('deposit') || name.toLowerCase().includes('transfer') || name.toLowerCase().includes('refund');
				const parent = isIncome ? incomeParent : expensesParent;
				await db.insert(accounts).values({
					name,
					accountType: isIncome ? 'income' : 'expense',
					parentId: parent?.id ?? null,
					isPlaceholder: 0,
					description: 'Auto-created from AI suggestion'
				}).onConflictDoNothing();
			}
		}
		// Refresh account map after auto-creation
		allAccounts = await db.select().from(accounts);
		accountByName = new Map(allAccounts.map((a) => [a.name.toLowerCase(), a]));

		for (const extraction of extractions) {
			const vendorNameLower = extraction.vendor.toLowerCase();
			let vendor = vendorMap.get(vendorNameLower);

			if (!vendor) {
				// Find the suggested account
				const suggestedAccount = accountByName.get(extraction.account.toLowerCase());

				const [newVendor] = await db
					.insert(vendors)
					.values({
						name: extraction.vendor,
						rawPatterns: JSON.stringify([extraction.raw]),
						defaultAccountId: suggestedAccount?.id ?? null
					})
					.onConflictDoNothing()
					.returning();

				if (newVendor) {
					vendor = newVendor;
					vendorMap.set(vendorNameLower, vendor);
				} else {
					const [existing] = await db
						.select()
						.from(vendors)
						.where(eq(vendors.name, extraction.vendor));
					if (existing) {
						vendor = existing;
						vendorMap.set(vendorNameLower, vendor);
						const patterns: string[] = JSON.parse(existing.rawPatterns);
						if (!patterns.includes(extraction.raw)) {
							patterns.push(extraction.raw);
							await db
								.update(vendors)
								.set({ rawPatterns: JSON.stringify(patterns) })
								.where(eq(vendors.id, existing.id));
						}
					}
				}
			} else {
				// Append raw pattern if new
				const patterns: string[] = JSON.parse(vendor.rawPatterns);
				if (!patterns.includes(extraction.raw)) {
					patterns.push(extraction.raw);
					await db
						.update(vendors)
						.set({ rawPatterns: JSON.stringify(patterns) })
						.where(eq(vendors.id, vendor.id));
				}
				// Update defaultAccountId if vendor didn't have one
				if (!vendor.defaultAccountId) {
					const suggestedAccount = accountByName.get(extraction.account.toLowerCase());
					if (suggestedAccount) {
						await db
							.update(vendors)
							.set({ defaultAccountId: suggestedAccount.id })
							.where(eq(vendors.id, vendor.id));
					}
				}
			}
		}
		console.log(`[Upload] Vendors upserted with AI-suggested accounts`);

		// 5. Create journal entries (double-entry)
		// Refresh vendor map after inserts
		const allVendorsNow = await db.select().from(vendors);
		const vendorByName = new Map(allVendorsNow.map((v) => [v.name.toLowerCase(), v]));

		// Find fallback "Uncategorized" expense account
		const uncatAccount = accountByName.get('uncategorized');
		const depositsAccount = accountByName.get('deposits');

		let entryCount = 0;
		for (const row of parsedRows) {
			const extraction = extractionMap.get(row.rawDescription);
			const vendorName = extraction?.vendor ?? row.rawDescription;
			const vendor = vendorByName.get(vendorName.toLowerCase());

			// Determine the expense/income account
			let targetAccountId: string;
			if (vendor?.defaultAccountId) {
				targetAccountId = vendor.defaultAccountId;
			} else if (extraction) {
				const acct = accountByName.get(extraction.account.toLowerCase());
				targetAccountId = acct?.id ?? uncatAccount?.id ?? bankAccountId;
			} else {
				targetAccountId = row.type === 'credit'
					? (depositsAccount?.id ?? uncatAccount?.id ?? bankAccountId)
					: (uncatAccount?.id ?? bankAccountId);
			}

			// Double-entry: debit one side, credit the other
			if (row.type === 'debit') {
				// Expense: debit expense account (+), credit bank account (-)
				await createJournalEntry(row.date, row.rawDescription, [
					{ accountId: targetAccountId, amount: row.amount, vendorId: vendor?.id ?? null, memo: row.rawDescription },
					{ accountId: bankAccountId, amount: -row.amount }
				], upload.id);
			} else {
				// Income: debit bank account (+), credit income account (-)
				await createJournalEntry(row.date, row.rawDescription, [
					{ accountId: bankAccountId, amount: row.amount },
					{ accountId: targetAccountId, amount: -row.amount, vendorId: vendor?.id ?? null, memo: row.rawDescription }
				], upload.id);
			}
			entryCount++;
		}

		console.log(`[Upload] ✅ Done! ${entryCount} journal entries, ${extractions.length} vendors extracted`);
		return {
			success: true,
			transactionCount: entryCount,
			vendorCount: new Set(extractions.map((e) => e.vendor)).size
		};
	},

	deleteUpload: async ({ request }) => {
		const formData = await request.formData();
		const uploadId = formData.get('uploadId') as string;

		if (!uploadId) return fail(400, { error: 'Missing upload ID.' });

		console.log(`[Upload] Deleting upload ${uploadId} and its journal entries`);

		// Find all journal entries for this upload
		const entries = await db
			.select()
			.from(journalEntries)
			.where(eq(journalEntries.csvUploadId, uploadId));

		// Delete line items for each entry
		for (const entry of entries) {
			await db.delete(lineItems).where(eq(lineItems.journalEntryId, entry.id));
		}

		// Delete journal entries and upload
		await db.delete(journalEntries).where(eq(journalEntries.csvUploadId, uploadId));
		await db.delete(csvUploads).where(eq(csvUploads.id, uploadId));

		return { deleted: true };
	},

	recategorize: async ({ request }) => {
		const formData = await request.formData();
		const uploadId = formData.get('uploadId') as string;

		if (!uploadId) return fail(400, { error: 'Missing upload ID.' });

		console.log(`[Upload] Re-categorizing upload ${uploadId}...`);

		// Get all line items for this upload's journal entries
		const entries = await db
			.select()
			.from(journalEntries)
			.where(eq(journalEntries.csvUploadId, uploadId));

		if (entries.length === 0) {
			return fail(400, { error: 'No journal entries found for this upload.' });
		}

		// Collect unique descriptions (memos) from entries
		const descriptions = [...new Set(entries.map((e) => e.memo))];
		const accountNames = await getLeafAccountNames();

		console.log(`[Upload] Re-extracting vendors for ${descriptions.length} descriptions...`);
		const extractions = await extractVendorsAndCategorize(descriptions, accountNames);
		console.log(`[Upload] Gemini returned ${extractions.length} extractions`);

		const allAccounts = await db.select().from(accounts);
		const accountByName = new Map(allAccounts.map((a) => [a.name.toLowerCase(), a]));
		const existingVendors = await db.select().from(vendors);
		const vendorMap = new Map(existingVendors.map((v) => [v.name.toLowerCase(), v]));

		for (const extraction of extractions) {
			const vendorNameLower = extraction.vendor.toLowerCase();
			let vendor = vendorMap.get(vendorNameLower);
			const suggestedAccount = accountByName.get(extraction.account.toLowerCase());

			if (!vendor) {
				const [newVendor] = await db
					.insert(vendors)
					.values({
						name: extraction.vendor,
						rawPatterns: JSON.stringify([extraction.raw]),
						defaultAccountId: suggestedAccount?.id ?? null
					})
					.onConflictDoNothing()
					.returning();

				if (newVendor) {
					vendor = newVendor;
					vendorMap.set(vendorNameLower, vendor);
				} else {
					const [existing] = await db
						.select()
						.from(vendors)
						.where(eq(vendors.name, extraction.vendor));
					if (existing) {
						vendor = existing;
						vendorMap.set(vendorNameLower, vendor);
					}
				}
			}

			// Update vendor's defaultAccountId
			if (vendor && suggestedAccount) {
				await db
					.update(vendors)
					.set({ defaultAccountId: suggestedAccount.id })
					.where(eq(vendors.id, vendor.id));
			}

			// Update line items: set vendorId on matching entries
			if (vendor) {
				const matchingEntries = entries.filter((e) => e.memo === extraction.raw);
				for (const entry of matchingEntries) {
					// Update vendor on all non-bank line items for this entry
					const items = await db
						.select()
						.from(lineItems)
						.where(eq(lineItems.journalEntryId, entry.id));
					for (const item of items) {
						if (item.memo) {
							await db
								.update(lineItems)
								.set({ vendorId: vendor.id })
								.where(eq(lineItems.id, item.id));
						}
					}
				}
			}
		}

		console.log(`[Upload] ✅ Re-categorization complete`);
		return { recategorized: true };
	},

	clearAll: async () => {
		console.log(`[Upload] Clearing all data...`);
		await db.delete(lineItems);
		await db.delete(journalEntries);
		await db.delete(vendors);
		await db.delete(csvUploads);
		// Remove bank accounts (auto-created asset accounts)
		const bankAccounts = await db.select().from(accounts);
		for (const acct of bankAccounts) {
			if (acct.name.startsWith('Bank - ')) {
				await db.delete(accounts).where(eq(accounts.id, acct.id));
			}
		}
		console.log(`[Upload] ✅ All data cleared. Chart of Accounts preserved.`);
		return { cleared: true };
	}
};
