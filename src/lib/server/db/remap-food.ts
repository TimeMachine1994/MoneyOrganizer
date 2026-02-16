import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { vendors, accounts } from './schema';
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
	// Find the "Meals (Business)" account
	const allAccounts = await db.select().from(accounts);
	const mealsBiz = allAccounts.find((a) => a.name === 'Meals (Business)');
	if (!mealsBiz) {
		console.error('Could not find "Meals (Business)" account');
		return;
	}

	const diningOut = allAccounts.find((a) => a.name === 'Dining Out');

	const allVendors = await db.select().from(vendors);
	const accountMap = new Map(allAccounts.map((a) => [a.id, a]));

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

		// Also re-map vendors currently in "Dining Out"
		const currentAccount = vendor.defaultAccountId ? accountMap.get(vendor.defaultAccountId) : null;
		const isCurrentlyDining = currentAccount && diningOut && currentAccount.id === diningOut.id;

		if (isFood || isCurrentlyDining) {
			// Already mapped to Meals (Business)?
			if (vendor.defaultAccountId === mealsBiz.id) {
				continue;
			}

			await db
				.update(vendors)
				.set({ defaultAccountId: mealsBiz.id })
				.where(eq(vendors.id, vendor.id));

			console.log(`  [remapped] ${vendor.name} → Meals (Business)`);
			updated++;
		}
	}

	console.log(`\nDone! Remapped ${updated} vendors to "Meals (Business)".`);
}

remapFood().catch(console.error);
