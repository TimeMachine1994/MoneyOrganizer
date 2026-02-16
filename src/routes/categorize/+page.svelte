<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';

	type QueueItem = {
		vendorId: string;
		vendorName: string;
		rawPatterns: string[];
		currentAccount: string | null;
		suggestions: { accountId: string; accountName: string; confidence: number }[];
		transactionCount: number;
	};

	let { data, form } = $props();

	let queue = $state<QueueItem[]>([]);
	let autoConfirmedCount = $state(0);
	let loading = $state(true);
	let error = $state('');

	let currentIndex = $state(0);
	let skippedIds = $state<Set<string>>(new Set());
	let confirmedIds = $state<Set<string>>(new Set());
	let customInput = $state('');
	let showCustom = $state(false);

	// Filter out already-handled vendors from the queue
	let activeQueue = $derived(
		queue.filter((v) => !confirmedIds.has(v.vendorId) && !skippedIds.has(v.vendorId))
	);

	let currentVendor = $derived(activeQueue[currentIndex] ?? null);
	let totalToReview = $derived(queue.length);
	let doneCount = $derived(confirmedIds.size + skippedIds.size + autoConfirmedCount);
	let progress = $derived(
		totalToReview + autoConfirmedCount > 0
			? Math.round((doneCount / (totalToReview + autoConfirmedCount)) * 100)
			: 100
	);

	onMount(async () => {
		if (data.unconfirmedCount === 0) {
			loading = false;
			return;
		}
		try {
			const res = await fetch('/api/categorize', { method: 'POST' });
			if (!res.ok) throw new Error('AI scoring failed');
			const result = await res.json();
			queue = result.queue;
			autoConfirmedCount = result.autoConfirmedCount;
		} catch (e: any) {
			error = e.message ?? 'Something went wrong';
		} finally {
			loading = false;
		}
	});

	function handleConfirmResult(vendorId: string) {
		confirmedIds = new Set([...confirmedIds, vendorId]);
		customInput = '';
		showCustom = false;
		if (currentIndex >= activeQueue.length - 1) {
			currentIndex = Math.max(0, currentIndex - 1);
		}
	}

	function handleSkip(vendorId: string) {
		skippedIds = new Set([...skippedIds, vendorId]);
		customInput = '';
		showCustom = false;
		if (currentIndex >= activeQueue.length - 1) {
			currentIndex = Math.max(0, currentIndex - 1);
		}
	}

	function confidenceColor(confidence: number): string {
		if (confidence >= 0.8) return 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200';
		if (confidence >= 0.6) return 'bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-200';
		if (confidence >= 0.4) return 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-200';
		return 'bg-gray-100 text-gray-700 border-gray-300 hover:bg-gray-200';
	}

	function confidenceLabel(confidence: number): string {
		if (confidence >= 0.8) return 'High';
		if (confidence >= 0.6) return 'Medium';
		if (confidence >= 0.4) return 'Low';
		return 'Guess';
	}
</script>

<div class="mx-auto max-w-2xl px-6 py-8">
	<!-- Header -->
	<div class="mb-8 text-center">
		<h1 class="text-3xl font-bold text-gray-900">Categorize Transactions</h1>
		{#if loading}
			<p class="mt-2 text-sm text-gray-500">Analyzing {data.unconfirmedCount} vendors with AI...</p>
		{:else if error}
			<p class="mt-2 text-sm text-red-500">{error}</p>
		{:else}
			<p class="mt-2 text-sm text-gray-500">
				{#if autoConfirmedCount > 0}
					AI auto-confirmed <strong>{autoConfirmedCount}</strong> vendors.
				{/if}
				{#if activeQueue.length > 0}
					Review the rest below — one at a time.
				{:else if totalToReview === 0 && autoConfirmedCount === 0}
					No vendors need review!
				{/if}
			</p>
		{/if}
	</div>

	{#if loading}
		<!-- Loading state -->
		<div class="rounded-2xl border border-gray-200 bg-white px-8 py-16 text-center shadow-sm">
			<div class="mx-auto mb-6 h-12 w-12 animate-spin rounded-full border-4 border-gray-200 border-t-blue-500"></div>
			<h2 class="text-xl font-semibold text-gray-700">AI is categorizing your vendors...</h2>
			<p class="mt-2 text-sm text-gray-400">This may take a minute or two for large datasets.</p>
			<div class="mt-4">
				<div class="mx-auto h-2 w-48 overflow-hidden rounded-full bg-gray-200">
					<div class="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-blue-400 to-emerald-400"></div>
				</div>
			</div>
		</div>
	{:else if error}
		<!-- Error state -->
		<div class="rounded-2xl border border-red-200 bg-red-50 px-8 py-12 text-center">
			<p class="text-lg font-medium text-red-700">Failed to load AI suggestions</p>
			<p class="mt-2 text-sm text-red-500">{error}</p>
			<button
				onclick={() => location.reload()}
				class="mt-4 rounded-xl bg-red-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-red-700"
			>
				Try Again
			</button>
		</div>
	{:else}
		<!-- Progress bar -->
		{#if totalToReview + autoConfirmedCount > 0}
			<div class="mb-8">
				<div class="mb-2 flex items-center justify-between text-sm text-gray-600">
					<span>{doneCount} of {totalToReview + autoConfirmedCount} categorized</span>
					<span class="font-medium">{progress}%</span>
				</div>
				<div class="h-3 w-full overflow-hidden rounded-full bg-gray-200">
					<div
						class="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all duration-500 ease-out"
						style="width: {progress}%"
					></div>
				</div>
			</div>
		{/if}

		<!-- Quiz Card -->
		{#if currentVendor}
			<div class="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg">
				<!-- Card header -->
				<div class="border-b border-gray-100 bg-gradient-to-r from-blue-50 to-indigo-50 px-6 py-5">
					<div class="flex items-start justify-between">
						<div>
							<p class="text-xs font-medium uppercase tracking-wide text-gray-400">Vendor</p>
							<h2 class="mt-1 text-2xl font-bold text-gray-900">{currentVendor.vendorName}</h2>
						</div>
						<div class="text-right">
							<span class="inline-flex items-center rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-gray-600 shadow-sm">
								{currentVendor.transactionCount} txn{currentVendor.transactionCount !== 1 ? 's' : ''}
							</span>
						</div>
					</div>

					<!-- Raw patterns -->
					{#if currentVendor.rawPatterns.length > 0}
						<div class="mt-3 flex flex-wrap gap-1.5">
							{#each currentVendor.rawPatterns as pattern, pi (pi)}
								<span class="inline-block max-w-[280px] truncate rounded-md bg-white/60 px-2 py-1 text-xs text-gray-500">
									{pattern}
								</span>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Suggestions -->
				<div class="px-6 py-5">
					<p class="mb-3 text-sm font-medium text-gray-500">Pick a category:</p>
					<div class="grid gap-2">
						{#each currentVendor.suggestions as suggestion, i (suggestion.accountId)}
							<form
								method="POST"
								action="?/confirm"
								use:enhance={() => {
									return async ({ update }) => {
										handleConfirmResult(currentVendor.vendorId);
										await update({ reset: false, invalidateAll: false });
									};
								}}
							>
								<input type="hidden" name="vendorId" value={currentVendor.vendorId} />
								<input type="hidden" name="accountId" value={suggestion.accountId} />
								<button
									type="submit"
									class="flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-all {i === 0 ? 'ring-2 ring-blue-200 ' + confidenceColor(suggestion.confidence) : confidenceColor(suggestion.confidence)}"
								>
									<span class="font-medium">{suggestion.accountName}</span>
									<span class="flex items-center gap-2 text-xs">
										<span class="opacity-70">{confidenceLabel(suggestion.confidence)}</span>
										<span class="rounded-full bg-white/50 px-2 py-0.5 font-mono text-[10px]">
											{Math.round(suggestion.confidence * 100)}%
										</span>
									</span>
								</button>
							</form>
						{/each}
					</div>

					<!-- Custom input toggle -->
					<div class="mt-4">
						{#if showCustom}
							<form
								method="POST"
								action="?/createAndConfirm"
								use:enhance={() => {
									return async ({ update }) => {
										handleConfirmResult(currentVendor.vendorId);
										await update({ reset: false, invalidateAll: false });
									};
								}}
								class="flex gap-2"
							>
								<input type="hidden" name="vendorId" value={currentVendor.vendorId} />
								<input type="hidden" name="accountType" value="expense" />
								<input
									type="text"
									name="newAccountName"
									bind:value={customInput}
									placeholder="Type a new category name..."
									class="flex-1 rounded-xl border border-gray-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-none"
								/>
								<button
									type="submit"
									disabled={!customInput.trim()}
									class="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
								>
									Create
								</button>
							</form>
							<button
								type="button"
								onclick={() => { showCustom = false; customInput = ''; }}
								class="mt-2 text-xs text-gray-400 hover:text-gray-600"
							>
								Cancel
							</button>
						{:else}
							<button
								type="button"
								onclick={() => { showCustom = true; }}
								class="w-full rounded-xl border-2 border-dashed border-gray-300 px-4 py-3 text-sm text-gray-500 transition hover:border-blue-400 hover:text-blue-600"
							>
								+ Enter a custom category
							</button>
						{/if}
					</div>
				</div>

				<!-- Card footer -->
				<div class="flex items-center justify-between border-t border-gray-100 bg-gray-50/50 px-6 py-3">
					<span class="text-xs text-gray-400">
						{activeQueue.length - 1} more after this
					</span>
					<form
						method="POST"
						action="?/skip"
						use:enhance={() => {
							return async ({ update }) => {
								handleSkip(currentVendor.vendorId);
								await update({ reset: false, invalidateAll: false });
							};
						}}
					>
						<input type="hidden" name="vendorId" value={currentVendor.vendorId} />
						<button
							type="submit"
							class="text-sm text-gray-400 transition hover:text-gray-600"
						>
							Skip for now →
						</button>
					</form>
				</div>
			</div>

		{:else}
			<!-- All done! -->
			<div class="rounded-2xl border border-gray-200 bg-white px-8 py-16 text-center shadow-sm">
				<div class="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl">
					✓
				</div>
				<h2 class="text-2xl font-bold text-gray-900">All Categorized!</h2>
				<p class="mt-2 text-gray-500">
					{#if autoConfirmedCount > 0}
						AI auto-confirmed {autoConfirmedCount} vendors.
					{/if}
					{#if confirmedIds.size > 0}
						You reviewed {confirmedIds.size} vendor{confirmedIds.size !== 1 ? 's' : ''}.
					{/if}
					{#if skippedIds.size > 0}
						{skippedIds.size} skipped.
					{/if}
				</p>
				<div class="mt-6 flex justify-center gap-3">
					<a
						href="/reports"
						class="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
					>
						View Reports
					</a>
					<a
						href="/vendors"
						class="rounded-xl border border-gray-300 bg-white px-6 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
					>
						Vendor List
					</a>
					{#if skippedIds.size > 0}
						<a
							href="/categorize"
							class="rounded-xl border border-gray-300 bg-white px-6 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
						>
							Review Skipped
						</a>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</div>
