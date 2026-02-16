import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { vendors, accounts, lineItems } from '$lib/server/db/schema';
import { eq, sql } from 'drizzle-orm';
import { categorizeWithConfidence } from '$lib/server/llm';

export const POST: RequestHandler = async () => {
	const allAccounts = await db.select().from(accounts);
	const leafAccounts = allAccounts
		.filter((a) => a.isPlaceholder === 0)
		.sort((a, b) => a.name.localeCompare(b.name));
	const accountMap = new Map(allAccounts.map((a) => [a.id, a]));
	const accountNames = leafAccounts.map((a) => a.name);

	// Helper: find the best matching account for a name the LLM returned
	const accountByNameLower = new Map(allAccounts.map((a) => [a.name.toLowerCase(), a]));
	function resolveAccount(name: string) {
		const exact = accountByNameLower.get(name.toLowerCase());
		if (exact) return exact;
		for (const a of allAccounts) {
			if (
				a.name.toLowerCase().includes(name.toLowerCase()) ||
				name.toLowerCase().includes(a.name.toLowerCase())
			) {
				return a;
			}
		}
		return null;
	}

	function resolveSuggestions(raw: { account: string; confidence: number }[]) {
		const seen = new Set<string>();
		const resolved: { accountId: string; accountName: string; confidence: number }[] = [];
		for (const s of raw) {
			const acct = resolveAccount(s.account);
			if (acct && !seen.has(acct.id)) {
				seen.add(acct.id);
				resolved.push({ accountId: acct.id, accountName: acct.name, confidence: s.confidence });
			}
		}
		return resolved;
	}

	// Fetch unconfirmed vendors
	const unconfirmedVendors = await db
		.select()
		.from(vendors)
		.where(eq(vendors.confirmed, 0));

	if (unconfirmedVendors.length === 0) {
		return json({ queue: [], autoConfirmedCount: 0 });
	}

	// Build vendor data for LLM
	const vendorData = unconfirmedVendors.map((v) => ({
		name: v.name,
		rawPatterns: JSON.parse(v.rawPatterns) as string[],
		currentAccount: v.defaultAccountId ? (accountMap.get(v.defaultAccountId)?.name ?? null) : null
	}));

	console.log(`[Categorize API] Sending ${vendorData.length} vendors to Gemini...`);
	const categorizations = await categorizeWithConfidence(vendorData, accountNames);
	console.log(`[Categorize API] Got ${categorizations.length} categorizations back`);

	const catMap = new Map(categorizations.map((c) => [c.vendorName.toLowerCase(), c]));

	let autoConfirmedCount = 0;
	const queue: {
		vendorId: string;
		vendorName: string;
		rawPatterns: string[];
		currentAccount: string | null;
		suggestions: { accountId: string; accountName: string; confidence: number }[];
		transactionCount: number;
	}[] = [];

	for (const v of unconfirmedVendors) {
		const cat = catMap.get(v.name.toLowerCase());
		const suggestions = cat?.suggestions ?? [{ account: 'Uncategorized', confidence: 0.3 }];
		const resolved = resolveSuggestions(suggestions);
		const topConfidence = resolved[0]?.confidence ?? 0;
		const patterns: string[] = JSON.parse(v.rawPatterns);

		// Auto-confirm high confidence vendors
		if (topConfidence >= 0.85 && resolved[0]) {
			await db
				.update(vendors)
				.set({ defaultAccountId: resolved[0].accountId, confirmed: 1 })
				.where(eq(vendors.id, v.id));
			autoConfirmedCount++;
			continue;
		}

		// Count transactions for this vendor
		const txnCount = await db
			.select({ count: sql<number>`count(*)` })
			.from(lineItems)
			.where(eq(lineItems.vendorId, v.id));

		const currentAcct = v.defaultAccountId
			? (accountMap.get(v.defaultAccountId)?.name ?? null)
			: null;

		queue.push({
			vendorId: v.id,
			vendorName: v.name,
			rawPatterns: patterns.slice(0, 5),
			currentAccount: currentAcct,
			suggestions: resolved.slice(0, 4),
			transactionCount: txnCount[0]?.count ?? 0
		});
	}

	console.log(`[Categorize API] Auto-confirmed ${autoConfirmedCount}, ${queue.length} need review`);
	return json({ queue, autoConfirmedCount });
};
