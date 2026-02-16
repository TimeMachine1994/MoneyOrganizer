import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { vendors, accounts } from '$lib/server/db/schema';
import { eq, sql } from 'drizzle-orm';

export const load: PageServerLoad = async () => {
	const allAccounts = await db.select().from(accounts);
	const leafAccounts = allAccounts
		.filter((a) => a.isPlaceholder === 0)
		.sort((a, b) => a.name.localeCompare(b.name));

	// Count unconfirmed vendors (fast)
	const unconfirmedResult = await db
		.select({ count: sql<number>`count(*)` })
		.from(vendors)
		.where(eq(vendors.confirmed, 0));

	return {
		accounts: leafAccounts,
		unconfirmedCount: unconfirmedResult[0]?.count ?? 0
	};
};

export const actions: Actions = {
	confirm: async ({ request }) => {
		const formData = await request.formData();
		const vendorId = formData.get('vendorId') as string;
		const accountId = formData.get('accountId') as string;

		if (!vendorId || !accountId) {
			return fail(400, { error: 'Missing vendor or account.' });
		}

		await db
			.update(vendors)
			.set({ defaultAccountId: accountId, confirmed: 1 })
			.where(eq(vendors.id, vendorId));

		return { confirmed: true, vendorId };
	},

	skip: async ({ request }) => {
		const formData = await request.formData();
		const vendorId = formData.get('vendorId') as string;
		if (!vendorId) return fail(400, { error: 'Missing vendor.' });
		return { skipped: true, vendorId };
	},

	createAndConfirm: async ({ request }) => {
		const formData = await request.formData();
		const vendorId = formData.get('vendorId') as string;
		const newAccountName = (formData.get('newAccountName') as string)?.trim();
		const accountType = (formData.get('accountType') as string) || 'expense';

		if (!vendorId || !newAccountName) {
			return fail(400, { error: 'Missing vendor or account name.' });
		}

		const allAccounts = await db.select().from(accounts);
		const existing = allAccounts.find(
			(a) => a.name.toLowerCase() === newAccountName.toLowerCase()
		);

		let accountId: string;

		if (existing) {
			accountId = existing.id;
		} else {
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
					description: 'User-created account'
				})
				.returning();

			accountId = newAccount.id;
		}

		await db
			.update(vendors)
			.set({ defaultAccountId: accountId, confirmed: 1 })
			.where(eq(vendors.id, vendorId));

		return { confirmed: true, vendorId, created: !existing, accountName: newAccountName };
	}
};
