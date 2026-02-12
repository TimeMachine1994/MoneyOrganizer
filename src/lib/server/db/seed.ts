import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { accounts } from './schema';

const client = createClient({ url: 'file:local.db' });
const db = drizzle(client);

interface AccountSeed {
	name: string;
	accountType: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
	isPlaceholder: number;
	description?: string;
	children?: AccountSeed[];
}

const chartOfAccounts: AccountSeed[] = [
	{
		name: 'Assets', accountType: 'asset', isPlaceholder: 1,
		description: 'Things you own',
		children: [] // bank accounts created dynamically per CSV upload
	},
	{
		name: 'Liabilities', accountType: 'liability', isPlaceholder: 1,
		description: 'What you owe'
	},
	{
		name: 'Equity', accountType: 'equity', isPlaceholder: 1,
		description: 'Net worth',
		children: [
			{ name: 'Opening Balances', accountType: 'equity', isPlaceholder: 0, description: 'Starting balances for accounts' }
		]
	},
	{
		name: 'Income', accountType: 'income', isPlaceholder: 1,
		description: 'Money coming in',
		children: [
			{ name: 'Deposits', accountType: 'income', isPlaceholder: 0, description: 'Deposits, payments received, refunds' },
			{ name: 'Other Income', accountType: 'income', isPlaceholder: 0, description: 'Miscellaneous income' }
		]
	},
	{
		name: 'Expenses', accountType: 'expense', isPlaceholder: 1,
		description: 'Money going out',
		children: [
			// IRS Schedule C - Business
			{ name: 'Advertising', accountType: 'expense', isPlaceholder: 0, description: 'Advertising and marketing expenses' },
			{ name: 'Car & Truck Expenses', accountType: 'expense', isPlaceholder: 0, description: 'Vehicle expenses for business use' },
			{ name: 'Commissions & Fees', accountType: 'expense', isPlaceholder: 0, description: 'Commissions and fees paid' },
			{ name: 'Contract Labor', accountType: 'expense', isPlaceholder: 0, description: 'Payments to independent contractors' },
			{ name: 'Insurance (Business)', accountType: 'expense', isPlaceholder: 0, description: 'Business insurance premiums' },
			{ name: 'Interest (Business)', accountType: 'expense', isPlaceholder: 0, description: 'Business loan and credit interest' },
			{ name: 'Legal & Professional Services', accountType: 'expense', isPlaceholder: 0, description: 'Attorney, accountant, and professional fees' },
			{ name: 'Office Expense', accountType: 'expense', isPlaceholder: 0, description: 'Office supplies and small equipment' },
			{ name: 'Rent or Lease (Business)', accountType: 'expense', isPlaceholder: 0, description: 'Business property rent or lease payments' },
			{ name: 'Repairs & Maintenance', accountType: 'expense', isPlaceholder: 0, description: 'Repairs and maintenance of business property' },
			{ name: 'Supplies', accountType: 'expense', isPlaceholder: 0, description: 'Materials and supplies used in business' },
			{ name: 'Taxes & Licenses', accountType: 'expense', isPlaceholder: 0, description: 'Business taxes and license fees' },
			{ name: 'Travel', accountType: 'expense', isPlaceholder: 0, description: 'Business travel expenses (airfare, hotels, etc.)' },
			{ name: 'Meals (Business)', accountType: 'expense', isPlaceholder: 0, description: 'Business meals (50% deductible)' },
			{ name: 'Utilities (Business)', accountType: 'expense', isPlaceholder: 0, description: 'Business utility payments' },
			{ name: 'Wages & Salaries', accountType: 'expense', isPlaceholder: 0, description: 'Employee wages and salaries' },
			{ name: 'Other Business Expense', accountType: 'expense', isPlaceholder: 0, description: 'Miscellaneous business expenses' },
			// Personal
			{ name: 'Groceries', accountType: 'expense', isPlaceholder: 0, description: 'Food and grocery shopping' },
			{ name: 'Dining Out', accountType: 'expense', isPlaceholder: 0, description: 'Restaurants and takeout' },
			{ name: 'Housing', accountType: 'expense', isPlaceholder: 0, description: 'Rent, mortgage, and home expenses' },
			{ name: 'Utilities (Personal)', accountType: 'expense', isPlaceholder: 0, description: 'Electric, gas, water, internet, phone' },
			{ name: 'Transportation', accountType: 'expense', isPlaceholder: 0, description: 'Gas, public transit, rideshares' },
			{ name: 'Healthcare', accountType: 'expense', isPlaceholder: 0, description: 'Medical, dental, prescriptions' },
			{ name: 'Insurance (Personal)', accountType: 'expense', isPlaceholder: 0, description: 'Health, auto, home, life insurance' },
			{ name: 'Entertainment', accountType: 'expense', isPlaceholder: 0, description: 'Movies, streaming, hobbies, recreation' },
			{ name: 'Shopping', accountType: 'expense', isPlaceholder: 0, description: 'Clothing, electronics, general retail' },
			{ name: 'Personal Care', accountType: 'expense', isPlaceholder: 0, description: 'Haircuts, gym, personal products' },
			{ name: 'Education', accountType: 'expense', isPlaceholder: 0, description: 'Tuition, courses, books' },
			{ name: 'Subscriptions', accountType: 'expense', isPlaceholder: 0, description: 'Recurring subscription services' },
			{ name: 'Gifts & Donations', accountType: 'expense', isPlaceholder: 0, description: 'Gifts and charitable donations' },
			{ name: 'Childcare', accountType: 'expense', isPlaceholder: 0, description: 'Daycare, babysitting, child expenses' },
			{ name: 'Pets', accountType: 'expense', isPlaceholder: 0, description: 'Pet food, vet, supplies' },
			// General
			{ name: 'Bank Fees', accountType: 'expense', isPlaceholder: 0, description: 'Bank and financial service fees' },
			{ name: 'Transfers', accountType: 'expense', isPlaceholder: 0, description: 'Transfers between accounts (Zelle, Venmo, etc.)' },
			{ name: 'Uncategorized', accountType: 'expense', isPlaceholder: 0, description: 'Transactions not yet categorized' }
		]
	}
];

async function insertAccounts(items: AccountSeed[], parentId: string | null) {
	for (const item of items) {
		const [inserted] = await db
			.insert(accounts)
			.values({
				name: item.name,
				accountType: item.accountType,
				isPlaceholder: item.isPlaceholder,
				description: item.description ?? null,
				parentId
			})
			.onConflictDoNothing()
			.returning();

		if (inserted && item.children) {
			await insertAccounts(item.children, inserted.id);
		}
	}
}

async function seed() {
	console.log('Seeding Chart of Accounts...');
	await insertAccounts(chartOfAccounts, null);
	const all = await db.select().from(accounts);
	console.log(`Seeded ${all.length} accounts.`);
}

seed().catch(console.error);
