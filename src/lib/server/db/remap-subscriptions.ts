import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { vendors, vendorCategories, irsCategories } from './schema';
import { eq } from 'drizzle-orm';

const client = createClient({ url: 'file:local.db' });
const db = drizzle(client);

const SUB_KEYWORDS = [
	'netflix', 'hulu', 'disney', 'spotify', 'apple', 'amazon prime', 'youtube',
	'hbo', 'paramount', 'peacock', 'crunchyroll', 'audible',
	'adobe', 'microsoft', 'google workspace', 'google storage', 'dropbox',
	'notion', 'slack', 'zoom', 'canva', 'figma', 'github', 'heroku', 'vercel',
	'netlify', 'digitalocean', 'aws', 'openai', 'chatgpt',
	'subscription', 'recurring', 'monthly', 'membership',
	'gym', 'planet fitness', 'la fitness', 'anytime fitness',
	'icloud', 'onedrive', 'google one',
	'nordvpn', 'expressvpn', 'surfshark',
	'grammarly', 'dashlane', '1password', 'lastpass', 'bitwarden',
];

async function remapSubscriptions() {
	// First, update the Subscriptions category type to 'business'
	const allCategories = await db.select().from(irsCategories);
	const subsCat = allCategories.find((c) => c.name === 'Subscriptions');
	if (!subsCat) {
		console.error('Could not find "Subscriptions" category');
		return;
	}

	// Change type to business
	await db.update(irsCategories).set({ type: 'business' }).where(eq(irsCategories.id, subsCat.id));
	console.log(`Updated "Subscriptions" category type to "business"`);

	const allVendors = await db.select().from(vendors);
	const allMappings = await db.select().from(vendorCategories);

	let updated = 0;

	for (const vendor of allVendors) {
		const nameLower = vendor.name.toLowerCase();

		const isSub = SUB_KEYWORDS.some((kw) => nameLower.includes(kw));

		// Also catch vendors already mapped to personal Subscriptions
		const currentMapping = allMappings.find((m) => m.vendorId === vendor.id);
		const isAlreadySubs = currentMapping && currentMapping.categoryId === subsCat.id;

		if (isAlreadySubs) {
			// Already correct category, skip
			continue;
		}

		if (isSub) {
			// Delete old mapping if exists
			if (currentMapping) {
				await db.delete(vendorCategories).where(eq(vendorCategories.id, currentMapping.id));
			}

			await db.insert(vendorCategories).values({
				vendorId: vendor.id,
				categoryId: subsCat.id
			});

			console.log(`  [remapped] ${vendor.name} → Subscriptions (business)`);
			updated++;
		}
	}

	console.log(`\nDone! Remapped ${updated} vendors to "Subscriptions" (business).`);
}

remapSubscriptions().catch(console.error);
