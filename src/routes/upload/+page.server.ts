import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { parse } from 'csv-parse/sync';
import { db } from '$lib/server/db';
import { csvUploads, transactions, vendors, irsCategories, vendorCategories } from '$lib/server/db/schema';
import { extractVendors, categorizeVendors } from '$lib/server/llm';
import { eq } from 'drizzle-orm';

export const load: PageServerLoad = async () => {
	const uploads = await db.select().from(csvUploads).orderBy(csvUploads.uploadedAt);
	return { uploads };
};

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

		// 1. Create upload record
		const [upload] = await db.insert(csvUploads).values({ filename }).returning();

		// 2. Insert transactions
		const txnValues = dataRows.map((row) => {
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
				csvUploadId: upload.id,
				date: row[dateCol].trim(),
				rawDescription: row[descCol].trim(),
				amount,
				type
			};
		});

		if (txnValues.length === 0) {
			return fail(400, { error: 'No valid transaction rows found.' });
		}

		await db.insert(transactions).values(txnValues);
		console.log(`[Upload] Inserted ${txnValues.length} transactions`);

		// 3. Extract vendor names via LLM
		console.log(`[Upload] Sending ${txnValues.length} descriptions to Gemini for vendor extraction...`);
		const descriptions = txnValues.map((t) => t.rawDescription);
		const vendorExtractions = await extractVendors(descriptions);
		console.log(`[Upload] Gemini returned ${vendorExtractions.length} vendor extractions`);

		// 4. Upsert vendors and link transactions
		const existingVendors = await db.select().from(vendors);
		const vendorMap = new Map(existingVendors.map((v) => [v.name.toLowerCase(), v]));

		const insertedTxns = await db
			.select()
			.from(transactions)
			.where(eq(transactions.csvUploadId, upload.id));

		for (const extraction of vendorExtractions) {
			const vendorNameLower = extraction.vendor.toLowerCase();
			let vendor = vendorMap.get(vendorNameLower);

			if (!vendor) {
				const [newVendor] = await db
					.insert(vendors)
					.values({
						name: extraction.vendor,
						rawPatterns: JSON.stringify([extraction.raw])
					})
					.onConflictDoNothing()
					.returning();

				if (newVendor) {
					vendor = newVendor;
					vendorMap.set(vendorNameLower, vendor);
				} else {
					// Already existed (race condition), fetch it
					const [existing] = await db
						.select()
						.from(vendors)
						.where(eq(vendors.name, extraction.vendor));
					if (existing) {
						vendor = existing;
						vendorMap.set(vendorNameLower, vendor);
						// Append raw pattern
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
			}

			if (vendor) {
				// Link matching transactions to this vendor
				const matchingTxns = insertedTxns.filter(
					(t) => t.rawDescription === extraction.raw
				);
				for (const txn of matchingTxns) {
					await db
						.update(transactions)
						.set({ vendorId: vendor.id })
						.where(eq(transactions.id, txn.id));
				}
			}
		}
		console.log(`[Upload] Vendors linked to transactions`);

		// 5. Categorize new vendors that don't have categories yet
		const allVendorsNow = await db.select().from(vendors);
		const existingMappings = await db.select().from(vendorCategories);
		const mappedVendorIds = new Set(existingMappings.map((m) => m.vendorId));
		const uncategorizedVendors = allVendorsNow.filter((v) => !mappedVendorIds.has(v.id));

		if (uncategorizedVendors.length > 0) {
			console.log(`[Upload] Categorizing ${uncategorizedVendors.length} new vendors via Gemini...`);
			const allCategories = await db.select().from(irsCategories);
			const categoryNames = allCategories.map((c) => c.name);
			const vendorNames = uncategorizedVendors.map((v) => v.name);

			const categorizations = await categorizeVendors(vendorNames, categoryNames);
			console.log(`[Upload] Gemini returned ${categorizations.length} categorizations`);

			for (const cat of categorizations) {
				const vendor = uncategorizedVendors.find(
					(v) => v.name.toLowerCase() === cat.vendor.toLowerCase()
				);
				const category = allCategories.find(
					(c) => c.name.toLowerCase() === cat.category.toLowerCase()
				);
				if (vendor && category) {
					await db.insert(vendorCategories).values({
						vendorId: vendor.id,
						categoryId: category.id
					});
				}
			}
		} else {
			console.log(`[Upload] All vendors already categorized, skipping LLM call`);
		}

		console.log(`[Upload] ✅ Done! ${txnValues.length} transactions, ${vendorExtractions.length} vendors`);
		return {
			success: true,
			transactionCount: txnValues.length,
			vendorCount: vendorExtractions.length
		};
	},

	deleteUpload: async ({ request }) => {
		const formData = await request.formData();
		const uploadId = formData.get('uploadId') as string;

		if (!uploadId) return fail(400, { error: 'Missing upload ID.' });

		console.log(`[Upload] Deleting upload ${uploadId} and its transactions`);
		await db.delete(transactions).where(eq(transactions.csvUploadId, uploadId));
		await db.delete(csvUploads).where(eq(csvUploads.id, uploadId));

		return { deleted: true };
	},

	recategorize: async ({ request }) => {
		const formData = await request.formData();
		const uploadId = formData.get('uploadId') as string;

		if (!uploadId) return fail(400, { error: 'Missing upload ID.' });

		console.log(`[Upload] Re-categorizing upload ${uploadId}...`);

		const uploadTxns = await db
			.select()
			.from(transactions)
			.where(eq(transactions.csvUploadId, uploadId));

		if (uploadTxns.length === 0) {
			return fail(400, { error: 'No transactions found for this upload.' });
		}

		// Re-extract vendors
		const descriptions = uploadTxns.map((t) => t.rawDescription);
		console.log(`[Upload] Re-extracting vendors for ${descriptions.length} transactions...`);
		const vendorExtractions = await extractVendors(descriptions);
		console.log(`[Upload] Gemini returned ${vendorExtractions.length} vendor extractions`);

		const existingVendors = await db.select().from(vendors);
		const vendorMap = new Map(existingVendors.map((v) => [v.name.toLowerCase(), v]));

		for (const extraction of vendorExtractions) {
			const vendorNameLower = extraction.vendor.toLowerCase();
			let vendor = vendorMap.get(vendorNameLower);

			if (!vendor) {
				const [newVendor] = await db
					.insert(vendors)
					.values({
						name: extraction.vendor,
						rawPatterns: JSON.stringify([extraction.raw])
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

			if (vendor) {
				const matchingTxns = uploadTxns.filter(
					(t) => t.rawDescription === extraction.raw
				);
				for (const txn of matchingTxns) {
					await db
						.update(transactions)
						.set({ vendorId: vendor.id })
						.where(eq(transactions.id, txn.id));
				}
			}
		}

		// Re-categorize uncategorized vendors
		const allVendorsNow = await db.select().from(vendors);
		const existingMappings = await db.select().from(vendorCategories);
		const mappedVendorIds = new Set(existingMappings.map((m) => m.vendorId));
		const uncategorizedVendors = allVendorsNow.filter((v) => !mappedVendorIds.has(v.id));

		if (uncategorizedVendors.length > 0) {
			console.log(`[Upload] Re-categorizing ${uncategorizedVendors.length} vendors...`);
			const allCategories = await db.select().from(irsCategories);
			const categoryNames = allCategories.map((c) => c.name);
			const vendorNames = uncategorizedVendors.map((v) => v.name);

			const categorizations = await categorizeVendors(vendorNames, categoryNames);

			for (const cat of categorizations) {
				const vendor = uncategorizedVendors.find(
					(v) => v.name.toLowerCase() === cat.vendor.toLowerCase()
				);
				const category = allCategories.find(
					(c) => c.name.toLowerCase() === cat.category.toLowerCase()
				);
				if (vendor && category) {
					await db.insert(vendorCategories).values({
						vendorId: vendor.id,
						categoryId: category.id
					});
				}
			}
		}

		console.log(`[Upload] ✅ Re-categorization complete`);
		return { recategorized: true };
	},

	clearAll: async () => {
		console.log(`[Upload] Clearing all transaction data...`);
		await db.delete(vendorCategories);
		await db.delete(transactions);
		await db.delete(vendors);
		await db.delete(csvUploads);
		console.log(`[Upload] ✅ All data cleared. IRS categories preserved.`);
		return { cleared: true };
	}
};
