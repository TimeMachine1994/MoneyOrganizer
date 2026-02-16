import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// ── Accounts (Chart of Accounts) ──────────────────────────────────────
export const accounts = sqliteTable('accounts', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull().unique(),
	accountType: text('account_type', {
		enum: ['asset', 'liability', 'equity', 'income', 'expense']
	}).notNull(),
	parentId: text('parent_id'),
	isPlaceholder: integer('is_placeholder').notNull().default(0),
	description: text('description')
});

// ── CSV Uploads ───────────────────────────────────────────────────────
export const csvUploads = sqliteTable('csv_uploads', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	filename: text('filename').notNull(),
	accountId: text('account_id')
		.references(() => accounts.id),
	uploadedAt: text('uploaded_at')
		.notNull()
		.$defaultFn(() => new Date().toISOString())
});

// ── Vendors ───────────────────────────────────────────────────────────
export const vendors = sqliteTable('vendors', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull().unique(),
	rawPatterns: text('raw_patterns').notNull().default('[]'),
	defaultAccountId: text('default_account_id')
		.references(() => accounts.id),
	confirmed: integer('confirmed').notNull().default(0)
});

// ── Journal Entries ───────────────────────────────────────────────────
export const journalEntries = sqliteTable('journal_entries', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	date: text('date').notNull(),
	memo: text('memo').notNull(),
	csvUploadId: text('csv_upload_id')
		.references(() => csvUploads.id)
});

// ── Line Items (double-entry splits) ──────────────────────────────────
export const lineItems = sqliteTable('line_items', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	journalEntryId: text('journal_entry_id')
		.notNull()
		.references(() => journalEntries.id),
	accountId: text('account_id')
		.notNull()
		.references(() => accounts.id),
	amount: real('amount').notNull(), // positive = debit, negative = credit
	vendorId: text('vendor_id')
		.references(() => vendors.id),
	memo: text('memo')
});
