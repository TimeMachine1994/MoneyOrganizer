import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { vendors, vendorCategories, irsCategories } from './schema';
import { eq } from 'drizzle-orm';

const client = createClient({ url: 'file:local.db' });
const db = drizzle(client);

const FOOD_KEYWORDS = [
	'restaurant', 'grill', 'pizza', 'burger', 'taco', 'sushi', 'cafe', 'coffee',
	'diner', 'kitchen', 'bakery', 'deli', 'sub', 'sandwich', 'chicken', 'bbq',
	'food', 'eat', 'dining', 'doordash', 'grubhub', 'uber eats', 'ubereats',
	'mcdonald', 'wendy', 'chick-fil-a', 'chipotle', 'panera', 'starbucks',
	'dunkin', 'subway', 'domino', 'papa john', 'popeye', 'sonic', 'arby',
	'panda express', 'five guys', 'whataburger', 'jack in the box', 'wingstop',
	'buffalo wild', 'ihop', 'waffle', 'cracker barrel', 'applebee', 'olive garden',
	'red lobster', 'outback', 'chili', 'texas roadhouse', 'longhorn',
	'vending', 'snack', 'canteen', 'refreshment',
];

const WINE_KEYWORDS = ['wine', 'winery', 'vineyard', 'liquor', 'spirits'];

async function remapFood() {
	// Find the "Meals (Business)" category
	const allCategories = await db.select().from(irsCategories);
	const mealsBiz = allCategories.find((c) => c.name === 'Meals (Business)');
	if (!mealsBiz) {
		console.error('Could not find "Meals (Business)" category');
		return;
	}

	const diningOut = allCategories.find((c) => c.name === 'Dining Out');
	const groceries = allCategories.find((c) => c.name === 'Groceries');

	const allVendors = await db.select().from(vendors);
	const allMappings = await db.select().from(vendorCategories);

	let updated = 0;

	for (const vendor of allVendors) {
		const nameLower = vendor.name.toLowerCase();

		// Skip wine vendors
		if (WINE_KEYWORDS.some((kw) => nameLower.includes(kw))) {
			console.log(`  [skip-wine] ${vendor.name}`);
			continue;
		}

		// Check if this is a food/vending vendor
		const isFood = FOOD_KEYWORDS.some((kw) => nameLower.includes(kw));

		// Also re-map vendors currently in "Dining Out" or "Groceries" (non-wine)
		const currentMapping = allMappings.find((m) => m.vendorId === vendor.id);
		const isCurrentlyDining = currentMapping && diningOut && currentMapping.categoryId === diningOut.id;

		if (isFood || isCurrentlyDining) {
			// Already mapped to Meals (Business)?
			if (currentMapping && currentMapping.categoryId === mealsBiz.id) {
				continue;
			}

			// Delete old mapping if exists
			if (currentMapping) {
				await db.delete(vendorCategories).where(eq(vendorCategories.id, currentMapping.id));
			}

			// Insert new mapping
			await db.insert(vendorCategories).values({
				vendorId: vendor.id,
				categoryId: mealsBiz.id
			});

			console.log(`  [remapped] ${vendor.name} → Meals (Business)`);
			updated++;
		}
	}

	console.log(`\nDone! Remapped ${updated} vendors to "Meals (Business)".`);
}

remapFood().catch(console.error);
