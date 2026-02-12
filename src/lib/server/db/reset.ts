import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { lineItems, journalEntries, vendors, csvUploads, accounts } from './schema';

const client = createClient({ url: 'file:local.db' });
const db = drizzle(client);

async function reset() {
	console.log('Clearing all data...');
	await db.delete(lineItems);
	console.log('  ✓ line_items cleared');
	await db.delete(journalEntries);
	console.log('  ✓ journal_entries cleared');
	await db.delete(vendors);
	console.log('  ✓ vendors cleared');
	await db.delete(csvUploads);
	console.log('  ✓ csv_uploads cleared');
	await db.delete(accounts);
	console.log('  ✓ accounts cleared');
	console.log('\n✅ Database reset complete. Run seed.ts to re-create Chart of Accounts.');
}

reset().catch(console.error);
