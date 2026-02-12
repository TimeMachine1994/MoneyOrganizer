import type { PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import {
	transactions,
	vendors,
	vendorCategories,
	irsCategories,
	csvUploads
} from '$lib/server/db/schema';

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
	const allTransactions = await db.select().from(transactions);
	const allVendors = await db.select().from(vendors);
	const allMappings = await db.select().from(vendorCategories);
	const allCategories = await db.select().from(irsCategories);

	// Build lookup maps
	const vendorMap = new Map(allVendors.map((v) => [v.id, v]));
	const categoryByVendor = new Map<string, string>();
	for (const m of allMappings) {
		categoryByVendor.set(m.vendorId, m.categoryId);
	}
	const categoryMap = new Map(allCategories.map((c) => [c.id, c]));

	const allUploads = await db.select().from(csvUploads).orderBy(csvUploads.uploadedAt);

	// Nested aggregation: category → vendors → totals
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

	for (const txn of allTransactions) {
		const vendor = txn.vendorId ? vendorMap.get(txn.vendorId) : null;
		const categoryId = txn.vendorId ? categoryByVendor.get(txn.vendorId) : null;
		const category = categoryId ? categoryMap.get(categoryId) : null;
		const catName = category?.name ?? 'Uncategorized';
		const catType = category?.type ?? 'both';
		const vendorName = vendor?.name ?? 'Unknown';

		if (txn.type === 'credit') {
			totalIncome += txn.amount;
		} else {
			totalExpenses += txn.amount;
		}

		if (catType === 'business') businessTotal += txn.amount;
		else if (catType === 'personal') personalTotal += txn.amount;

		// Category aggregation with nested vendors
		let catRow = catData.get(catName);
		if (!catRow) {
			catRow = { name: catName, type: catType, total: 0, count: 0, vendors: [] };
			catData.set(catName, catRow);
		}
		catRow.total += txn.amount;
		catRow.count += 1;

		let vendorInCat = catRow.vendors.find((v) => v.name === vendorName);
		if (!vendorInCat) {
			vendorInCat = { name: vendorName, total: 0, count: 0 };
			catRow.vendors.push(vendorInCat);
		}
		vendorInCat.total += txn.amount;
		vendorInCat.count += 1;

		// Per-upload vendor aggregation
		const uploadMap = uploadVendorData.get(txn.csvUploadId);
		if (uploadMap) {
			let vRow = uploadMap.get(vendorName);
			if (!vRow) {
				vRow = { name: vendorName, categoryName: catName, categoryType: catType, total: 0, count: 0 };
				uploadMap.set(vendorName, vRow);
			}
			vRow.total += txn.amount;
			vRow.count += 1;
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
		totalTransactions: allTransactions.length,
		totalVendors: allVendors.length,
		categoryReport,
		vendorsByUpload,
		hasData: allTransactions.length > 0
	};
};
