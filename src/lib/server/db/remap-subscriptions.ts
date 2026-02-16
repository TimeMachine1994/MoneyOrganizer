import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { vendors, accounts } from './schema';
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
	// Find the "Subscriptions" account
	const allAccounts = await db.select().from(accounts);
	const subsAccount = allAccounts.find((a) => a.name === 'Subscriptions');
	if (!subsAccount) {
		console.error('Could not find "Subscriptions" account');
		return;
	}

	const allVendors = await db.select().from(vendors);

	let updated = 0;

	for (const vendor of allVendors) {
		const nameLower = vendor.name.toLowerCase();

		const isSub = SUB_KEYWORDS.some((kw) => nameLower.includes(kw));

		// Already mapped to Subscriptions?
		if (vendor.defaultAccountId === subsAccount.id) {
			continue;
		}

		if (isSub) {
			await db
				.update(vendors)
				.set({ defaultAccountId: subsAccount.id })
				.where(eq(vendors.id, vendor.id));

			console.log(`  [remapped] ${vendor.name} → Subscriptions`);
			updated++;
		}
	}

	console.log(`\nDone! Remapped ${updated} vendors to "Subscriptions".`);
}

remapSubscriptions().catch(console.error);
