import type { Actions, PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import { vendors, accounts } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { fail } from '@sveltejs/kit';

export const load: PageServerLoad = async () => {
	const allVendors = await db.select().from(vendors);
	const allAccounts = await db.select().from(accounts);
	const accountMap = new Map(allAccounts.map((a) => [a.id, a]));

	// Only show non-placeholder (leaf) accounts for assignment
	const leafAccounts = allAccounts
		.filter((a) => a.isPlaceholder === 0)
		.sort((a, b) => a.name.localeCompare(b.name));

	const vendorsWithAccounts = allVendors.map((v) => {
		const account = v.defaultAccountId ? accountMap.get(v.defaultAccountId) : null;
		return {
			...v,
			accountId: v.defaultAccountId,
			accountName: account?.name ?? 'Uncategorized',
			accountType: account?.accountType ?? null
		};
	});

	vendorsWithAccounts.sort((a, b) => a.name.localeCompare(b.name));

	return {
		vendors: vendorsWithAccounts,
		accounts: leafAccounts
	};
};

export const actions: Actions = {
	updateAccount: async ({ request }) => {
		const formData = await request.formData();
		const vendorId = formData.get('vendorId') as string;
		const accountId = formData.get('accountId') as string;

		if (!vendorId) {
			return fail(400, { error: 'Missing vendor.' });
		}

		await db
			.update(vendors)
			.set({ defaultAccountId: accountId || null, confirmed: accountId ? 1 : 0 })
			.where(eq(vendors.id, vendorId));

		return { success: true };
	},

	createAndAssign: async ({ request }) => {
		const formData = await request.formData();
		const vendorId = formData.get('vendorId') as string;
		const newAccountName = (formData.get('newAccountName') as string)?.trim();
		const accountType = (formData.get('accountType') as string) || 'expense';

		if (!vendorId || !newAccountName) {
			return fail(400, { error: 'Missing vendor or account name.' });
		}

		// Check if account already exists (case-insensitive)
		const allAccounts = await db.select().from(accounts);
		const existing = allAccounts.find(
			(a) => a.name.toLowerCase() === newAccountName.toLowerCase()
		);

		let accountId: string;

		if (existing) {
			accountId = existing.id;
		} else {
			// Find the parent "Expenses" account (or matching type parent)
			const parentName =
				accountType === 'income' ? 'Income' :
				accountType === 'expense' ? 'Expenses' :
				accountType === 'asset' ? 'Assets' : 'Expenses';
			const parent = allAccounts.find((a) => a.name === parentName);

			const [newAccount] = await db
				.insert(accounts)
				.values({
					name: newAccountName,
					accountType: accountType as 'asset' | 'liability' | 'equity' | 'income' | 'expense',
					parentId: parent?.id ?? null,
					isPlaceholder: 0,
					description: `User-created account`
				})
				.returning();

			accountId = newAccount.id;
		}

		await db
			.update(vendors)
			.set({ defaultAccountId: accountId, confirmed: 1 })
			.where(eq(vendors.id, vendorId));

		return { success: true, created: !existing, accountName: newAccountName };
	}
};
