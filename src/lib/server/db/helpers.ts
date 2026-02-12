import { db } from './index';
import { journalEntries, lineItems } from './schema';

interface LineItemInput {
	accountId: string;
	amount: number;
	vendorId?: string | null;
	memo?: string | null;
}

/**
 * Creates a journal entry with balanced line items.
 * Throws if line items don't sum to zero.
 */
export async function createJournalEntry(
	date: string,
	memo: string,
	items: LineItemInput[],
	csvUploadId?: string | null
) {
	const sum = items.reduce((s, i) => s + i.amount, 0);
	if (Math.abs(sum) > 0.001) {
		throw new Error(`Journal entry line items must sum to zero. Got ${sum.toFixed(4)}`);
	}

	const [entry] = await db
		.insert(journalEntries)
		.values({ date, memo, csvUploadId: csvUploadId ?? null })
		.returning();

	const lineItemValues = items.map((item) => ({
		journalEntryId: entry.id,
		accountId: item.accountId,
		amount: item.amount,
		vendorId: item.vendorId ?? null,
		memo: item.memo ?? null
	}));

	await db.insert(lineItems).values(lineItemValues);

	return entry;
}
