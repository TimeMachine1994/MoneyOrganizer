import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '$env/dynamic/private';

function getModel() {
	if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
	const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
	return genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
}

export interface VendorExtraction {
	raw: string;
	vendor: string;
	account: string;
}

export interface CategorySuggestion {
	account: string;
	confidence: number;
}

export interface VendorCategorization {
	vendorName: string;
	suggestions: CategorySuggestion[];
}

export async function extractVendorsAndCategorize(
	descriptions: string[],
	accountNames: string[]
): Promise<VendorExtraction[]> {
	const model = getModel();
	const uniqueDescriptions = [...new Set(descriptions)];

	const batchSize = 50;
	const results: VendorExtraction[] = [];

	for (let i = 0; i < uniqueDescriptions.length; i += batchSize) {
		const batch = uniqueDescriptions.slice(i, i + batchSize);
		const prompt = `You are a financial transaction parser and categorization expert. Given these raw bank transaction descriptions, extract a clean vendor name AND assign the best expense/income account for each.

Available accounts:
${accountNames.map((a) => `- ${a}`).join('\n')}

Vendor extraction rules:
- Strip location info, transaction IDs, dates, and reference numbers
- Normalize to the common business name (e.g., "WALGREENS #1234 CHICAGO IL" → "Walgreens")
- For person-to-person transfers (Zelle, Venmo, etc.), use the platform name (e.g., "Zelle Transfer")
- For ATM withdrawals, use "ATM Withdrawal"
- For direct deposits / payroll, use "Direct Deposit" or the employer name if clear
- Keep it short and consistent

Account assignment rules:
- Choose the single best matching account for each vendor
- Use "Uncategorized" only if no other account fits
- For transfers between accounts (Zelle, Venmo, PayPal, wire transfers), use "Transfers"
- For deposits/income/payroll, use "Deposits" or "Other Income"
- IMPORTANT: All restaurants, fast food, cafes, coffee shops, food trucks, vending machines, and food-related vendors should use "Meals (Business)" — EXCEPT wine shops, wineries, and liquor stores
- IMPORTANT: All subscriptions and recurring services (Netflix, Spotify, Adobe, Hulu, Disney+, streaming, SaaS, memberships, cloud services, etc.) should use "Subscriptions"
- Entertainment venues (comedy clubs, theaters, concerts, amusement parks, bowling, arcades, museums) → "Entertainment"
- Tech companies (Google, Apple, Microsoft, Amazon) — if it looks like a subscription/service charge use "Subscriptions", if it looks like a hardware/product purchase use "Shopping"
- Gas stations (Shell, Chevron, BP, ExxonMobil, etc.) → "Transportation" or "Car & Truck Expenses"
- Grocery stores (Walmart Grocery, Kroger, Whole Foods, Trader Joe's, Costco, Sam's Club, Aldi) → "Groceries"
- Pharmacies and drug stores (CVS, Walgreens, Rite Aid) → "Healthcare"
- Haircuts, salons, spas, gyms → "Personal Care"
- Amazon purchases → "Shopping" (unless clearly a subscription like Prime)
- Uber/Lyft rides → "Transportation"
- DoorDash, Grubhub, Uber Eats → "Meals (Business)"
- Insurance payments → "Insurance (Personal)" or "Insurance (Business)" depending on context
- Rent/mortgage → "Housing" or "Rent or Lease (Business)"
- Phone/internet/electric/water bills → "Utilities (Personal)" or "Utilities (Business)"

Return ONLY a JSON array: [{"raw": "original description", "vendor": "Clean Name", "account": "Account Name"}]
No markdown, no explanation, just the JSON array.

Descriptions:
${batch.map((d, idx) => `${idx + 1}. ${d}`).join('\n')}`;

		const result = await model.generateContent(prompt);
		const text = result.response.text().trim();
		const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

		try {
			const parsed: VendorExtraction[] = JSON.parse(cleaned);
			results.push(...parsed);
		} catch {
			for (const desc of batch) {
				results.push({ raw: desc, vendor: desc, account: 'Uncategorized' });
			}
		}
	}

	return results;
}

export async function categorizeWithConfidence(
	vendorData: { name: string; rawPatterns: string[]; currentAccount: string | null }[],
	accountNames: string[]
): Promise<VendorCategorization[]> {
	const model = getModel();
	const batchSize = 40;
	const results: VendorCategorization[] = [];

	for (let i = 0; i < vendorData.length; i += batchSize) {
		const batch = vendorData.slice(i, i + batchSize);
		const prompt = `You are a financial categorization expert. For each vendor below, suggest the top 4 most likely expense/income accounts and your confidence (0.0 to 1.0) for each.

Available accounts:
${accountNames.map((a) => `- ${a}`).join('\n')}

Vendors to categorize:
${batch.map((v, idx) => `${idx + 1}. Vendor: "${v.name}" | Raw patterns: ${v.rawPatterns.slice(0, 3).join(', ')}${v.currentAccount ? ` | Current AI guess: "${v.currentAccount}"` : ''}`).join('\n')}

Rules:
- confidence should reflect how certain you are. Well-known brands (Walmart, Netflix, Starbucks) should be 0.9+. Ambiguous names should be lower.
- Always return exactly 4 suggestions per vendor, sorted by confidence descending.
- Confidences for a vendor do NOT need to sum to 1. Each is an independent certainty score.
- Use "Uncategorized" as a suggestion only if truly unknown.
- Follow standard categorization: restaurants → "Meals (Business)", subscriptions → "Subscriptions", groceries → "Groceries", etc.

Return ONLY a JSON array:
[{"vendorName": "Vendor Name", "suggestions": [{"account": "Account", "confidence": 0.95}, ...]}]
No markdown, no explanation, just the JSON array.`;

		const result = await model.generateContent(prompt);
		const text = result.response.text().trim();
		const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

		try {
			const parsed: VendorCategorization[] = JSON.parse(cleaned);
			results.push(...parsed);
		} catch {
			for (const v of batch) {
				results.push({
					vendorName: v.name,
					suggestions: [{ account: v.currentAccount ?? 'Uncategorized', confidence: 0.5 }]
				});
			}
		}
	}

	return results;
}
