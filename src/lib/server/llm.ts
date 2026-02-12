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
}

export interface VendorCategorization {
	vendor: string;
	category: string;
}

export async function extractVendors(
	descriptions: string[]
): Promise<VendorExtraction[]> {
	const model = getModel();
	const uniqueDescriptions = [...new Set(descriptions)];

	const batchSize = 50;
	const results: VendorExtraction[] = [];

	for (let i = 0; i < uniqueDescriptions.length; i += batchSize) {
		const batch = uniqueDescriptions.slice(i, i + batchSize);
		const prompt = `You are a financial transaction parser. Given these raw bank transaction descriptions, extract a clean, normalized vendor/merchant name for each one.

Rules:
- Strip location info, transaction IDs, dates, and reference numbers
- Normalize to the common business name (e.g., "WALGREENS #1234 CHICAGO IL" → "Walgreens")
- For person-to-person transfers (Zelle, Venmo, etc.), use the platform name (e.g., "Zelle Transfer")
- For ATM withdrawals, use "ATM Withdrawal"
- For direct deposits / payroll, use "Direct Deposit" or the employer name if clear
- Keep it short and consistent

Return ONLY a JSON array with objects like: [{"raw": "original description", "vendor": "Clean Name"}]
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
			// Fallback: map each description to itself
			for (const desc of batch) {
				results.push({ raw: desc, vendor: desc });
			}
		}
	}

	return results;
}

export async function categorizeVendors(
	vendorNames: string[],
	categoryNames: string[]
): Promise<VendorCategorization[]> {
	const model = getModel();

	const batchSize = 50;
	const results: VendorCategorization[] = [];

	for (let i = 0; i < vendorNames.length; i += batchSize) {
		const batch = vendorNames.slice(i, i + batchSize);
		const prompt = `You are a financial categorization expert. Assign each vendor/merchant to the most appropriate category from the provided list.

Available categories:
${categoryNames.map((c) => `- ${c}`).join('\n')}

Rules:
- Choose the single best matching category for each vendor
- Use "Uncategorized" only if no other category fits
- For transfers between accounts, use "Transfers"
- For income/deposits, use "Income"
- IMPORTANT: All restaurants, fast food, cafes, coffee shops, food trucks, vending machines, and food-related vendors should be categorized as "Meals (Business)" — EXCEPT wine shops, wineries, and liquor stores
- IMPORTANT: All subscriptions and recurring services (streaming, SaaS, memberships, cloud services, etc.) should be categorized as "Subscriptions" — these are business expenses

Return ONLY a JSON array: [{"vendor": "Vendor Name", "category": "Category Name"}]
No markdown, no explanation, just the JSON array.

Vendors to categorize:
${batch.map((v, idx) => `${idx + 1}. ${v}`).join('\n')}`;

		const result = await model.generateContent(prompt);
		const text = result.response.text().trim();
		const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

		try {
			const parsed: VendorCategorization[] = JSON.parse(cleaned);
			results.push(...parsed);
		} catch {
			for (const v of batch) {
				results.push({ vendor: v, category: 'Uncategorized' });
			}
		}
	}

	return results;
}
