import type { Actions, PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import { vendors, vendorCategories, irsCategories } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { fail } from '@sveltejs/kit';

export const load: PageServerLoad = async () => {
	const allVendors = await db.select().from(vendors);
	const allCategories = await db.select().from(irsCategories).orderBy(irsCategories.name);
	const allMappings = await db.select().from(vendorCategories);

	const vendorsWithCategories = allVendors.map((v) => {
		const mapping = allMappings.find((m) => m.vendorId === v.id);
		const category = mapping
			? allCategories.find((c) => c.id === mapping.categoryId)
			: null;
		return {
			...v,
			categoryId: mapping?.categoryId ?? null,
			categoryName: category?.name ?? 'Uncategorized'
		};
	});

	vendorsWithCategories.sort((a, b) => a.name.localeCompare(b.name));

	return {
		vendors: vendorsWithCategories,
		categories: allCategories
	};
};

export const actions: Actions = {
	updateCategory: async ({ request }) => {
		const formData = await request.formData();
		const vendorId = formData.get('vendorId') as string;
		const categoryId = formData.get('categoryId') as string;

		if (!vendorId || !categoryId) {
			return fail(400, { error: 'Missing vendor or category.' });
		}

		// Delete existing mapping
		await db.delete(vendorCategories).where(eq(vendorCategories.vendorId, vendorId));

		// Insert new mapping
		await db.insert(vendorCategories).values({ vendorId, categoryId });

		return { success: true };
	}
};
