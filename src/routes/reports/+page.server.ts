import type { PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import {
	accounts,
	vendors,
	csvUploads,
	journalEntries,
	lineItems
} from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';

interface VendorRow {
	name: string;
	total: number;
	count: number;
}

interface CategoryRow {
	name: string;
	type: string;
	total: number;
	count: number;
	vendors: VendorRow[];
}

export const load: PageServerLoad = async () => {
	const allAccounts = await db.select().from(accounts);
	const allVendors = await db.select().from(vendors);
	const allUploads = await db.select().from(csvUploads).orderBy(csvUploads.uploadedAt);
	const allEntries = await db.select().from(journalEntries);
	const allLineItems = await db.select().from(lineItems);

	const accountMap = new Map(allAccounts.map((a) => [a.id, a]));
	const vendorMap = new Map(allVendors.map((v) => [v.id, v]));
	const entryMap = new Map(allEntries.map((e) => [e.id, e]));

	// Nested aggregation: account (category) → vendors → totals
	const catData = new Map<string, CategoryRow>();

	// Per-upload vendor grouping
	type UploadVendorRow = VendorRow & { categoryName: string; categoryType: string };
	const uploadVendorData = new Map<string, Map<string, UploadVendorRow>>();
	for (const upload of allUploads) {
		uploadVendorData.set(upload.id, new Map());
	}

	let totalIncome = 0;
	let totalExpenses = 0;
	let businessTotal = 0;
	let personalTotal = 0;
	let totalTransactions = 0;

	// Process line items (skip bank-side entries — those without a memo/vendor)
	for (const item of allLineItems) {
		const account = accountMap.get(item.accountId);
		if (!account) continue;

		// Skip asset accounts (bank side of double entry)
		if (account.accountType === 'asset') continue;

		const entry = entryMap.get(item.journalEntryId);
		if (!entry) continue;

		const absAmount = Math.abs(item.amount);
		const vendor = item.vendorId ? vendorMap.get(item.vendorId) : null;
		const vendorName = vendor?.name ?? 'Unknown';
		const catName = account.name;
		const catType = account.accountType; // 'expense', 'income', 'equity', etc.

		if (account.accountType === 'income') {
			totalIncome += absAmount;
		} else if (account.accountType === 'expense') {
			totalExpenses += absAmount;
		}

		// Simple business/personal heuristic based on account name
		const nameLower = catName.toLowerCase();
		if (nameLower.includes('business') || nameLower.includes('(business)')) {
			businessTotal += absAmount;
		} else if (
			account.accountType === 'expense' &&
			!nameLower.includes('business') &&
			!nameLower.includes('transfer') &&
			!nameLower.includes('uncategorized')
		) {
			personalTotal += absAmount;
		}

		totalTransactions++;

		// Category aggregation with nested vendors
		let catRow = catData.get(catName);
		if (!catRow) {
			catRow = { name: catName, type: catType, total: 0, count: 0, vendors: [] };
			catData.set(catName, catRow);
		}
		catRow.total += absAmount;
		catRow.count += 1;

		let vendorInCat = catRow.vendors.find((v) => v.name === vendorName);
		if (!vendorInCat) {
			vendorInCat = { name: vendorName, total: 0, count: 0 };
			catRow.vendors.push(vendorInCat);
		}
		vendorInCat.total += absAmount;
		vendorInCat.count += 1;

		// Per-upload vendor aggregation
		const uploadId = entry.csvUploadId;
		if (uploadId) {
			const uploadMap = uploadVendorData.get(uploadId);
			if (uploadMap) {
				let vRow = uploadMap.get(vendorName);
				if (!vRow) {
					vRow = { name: vendorName, categoryName: catName, categoryType: catType, total: 0, count: 0 };
					uploadMap.set(vendorName, vRow);
				}
				vRow.total += absAmount;
				vRow.count += 1;
			}
		}
	}

	// Sort vendors within each category
	for (const cat of catData.values()) {
		cat.vendors.sort((a, b) => b.total - a.total);
	}

	const categoryReport = [...catData.values()].sort((a, b) => b.total - a.total);

	// Build per-upload report
	const vendorsByUpload = allUploads.map((upload) => {
		const vendorMap2 = uploadVendorData.get(upload.id)!;
		const vendors2 = [...vendorMap2.values()].sort((a, b) => b.total - a.total);
		const uploadTotal = vendors2.reduce((s, v) => s + v.total, 0);
		const uploadCount = vendors2.reduce((s, v) => s + v.count, 0);
		return {
			uploadId: upload.id,
			filename: upload.filename,
			uploadedAt: upload.uploadedAt,
			total: uploadTotal,
			transactionCount: uploadCount,
			vendors: vendors2
		};
	});

	return {
		totalIncome,
		totalExpenses,
		businessTotal,
		personalTotal,
		totalTransactions,
		totalVendors: allVendors.length,
		categoryReport,
		vendorsByUpload,
		hasData: totalTransactions > 0
	};
};
