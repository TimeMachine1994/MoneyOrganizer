<script lang="ts">
	let { data } = $props();

	let activeTab = $state<'categories' | 'vendors'>('categories');
	let typeFilter = $state<'all' | 'business' | 'personal'>('all');
	let expandedCategories = $state<Set<string>>(new Set());

	function formatCurrency(amount: number): string {
		return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
	}

	function toggleCategory(name: string) {
		const next = new Set(expandedCategories);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		expandedCategories = next;
	}

	function expandAll() {
		expandedCategories = new Set(filteredCategories.map((c) => c.name));
	}

	function collapseAll() {
		expandedCategories = new Set();
	}

	let filteredCategories = $derived(
		data.categoryReport.filter((c) => {
			if (typeFilter === 'all') return true;
			return c.type === typeFilter || c.type === 'both';
		})
	);

	let filteredUploads = $derived(
		data.vendorsByUpload.map((upload) => ({
			...upload,
			vendors: upload.vendors.filter((v) => {
				if (typeFilter === 'all') return true;
				return v.categoryType === typeFilter || v.categoryType === 'both';
			})
		})).filter((u) => u.vendors.length > 0)
	);

	function downloadCSV() {
		let csv = 'Category,Category Type,Vendor,Transactions,Total\n';

		if (activeTab === 'categories') {
			for (const cat of filteredCategories) {
				csv += `"${cat.name}","${cat.type}","(All Vendors)",${cat.count},${cat.total.toFixed(2)}\n`;
				for (const v of cat.vendors) {
					csv += `"${cat.name}","${cat.type}","${v.name}",${v.count},${v.total.toFixed(2)}\n`;
				}
			}
		} else {
			csv = 'Upload,Vendor,Category,Type,Transactions,Total\n';
			for (const upload of filteredUploads) {
				for (const v of upload.vendors) {
					csv += `"${upload.filename}","${v.name}","${v.categoryName}","${v.categoryType}",${v.count},${v.total.toFixed(2)}\n`;
				}
			}
		}

		const blob = new Blob([csv], { type: 'text/csv' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `money-organizer-report-${typeFilter}-${new Date().toISOString().split('T')[0]}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	}
</script>

<div class="mx-auto max-w-5xl p-6">
	<div class="mb-6 flex items-center justify-between">
		<h1 class="text-3xl font-bold text-gray-900">Reports</h1>
		{#if data.hasData}
			<button
				onclick={downloadCSV}
				class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
			>
				Export CSV
			</button>
		{/if}
	</div>

	{#if !data.hasData}
		<div class="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-500">
			<p class="text-lg">No transaction data yet.</p>
			<p class="mt-1">
				<a href="/upload" class="text-blue-600 underline hover:text-blue-700">Upload a CSV</a> to generate reports.
			</p>
		</div>
	{:else}
		<!-- Summary Cards -->
		<div class="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
			<div class="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
				<p class="text-sm font-medium text-gray-500">Total Income</p>
				<p class="mt-1 text-2xl font-bold text-green-600">{formatCurrency(data.totalIncome)}</p>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
				<p class="text-sm font-medium text-gray-500">Total Expenses</p>
				<p class="mt-1 text-2xl font-bold text-red-600">{formatCurrency(data.totalExpenses)}</p>
			</div>
			<div class="rounded-lg border border-blue-200 bg-blue-50 p-5 shadow-sm">
				<p class="text-sm font-medium text-blue-600">Business</p>
				<p class="mt-1 text-2xl font-bold text-blue-700">{formatCurrency(data.businessTotal)}</p>
			</div>
			<div class="rounded-lg border border-purple-200 bg-purple-50 p-5 shadow-sm">
				<p class="text-sm font-medium text-purple-600">Personal</p>
				<p class="mt-1 text-2xl font-bold text-purple-700">{formatCurrency(data.personalTotal)}</p>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
				<p class="text-sm font-medium text-gray-500">Transactions</p>
				<p class="mt-1 text-2xl font-bold text-gray-900">{data.totalTransactions}</p>
			</div>
			<div class="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
				<p class="text-sm font-medium text-gray-500">Vendors</p>
				<p class="mt-1 text-2xl font-bold text-gray-900">{data.totalVendors}</p>
			</div>
		</div>

		<!-- Filter + Tabs -->
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
			<div class="flex gap-1 rounded-lg bg-gray-100 p-1">
				<button
					onclick={() => (activeTab = 'categories')}
					class="rounded-md px-4 py-2 text-sm font-medium transition-colors
					{activeTab === 'categories' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}"
				>
					By Category
				</button>
				<button
					onclick={() => (activeTab = 'vendors')}
					class="rounded-md px-4 py-2 text-sm font-medium transition-colors
					{activeTab === 'vendors' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}"
				>
					By Vendor
				</button>
			</div>

			<div class="flex items-center gap-2">
				<span class="text-sm text-gray-500">Filter:</span>
				<select
					bind:value={typeFilter}
					class="rounded-lg border-gray-300 text-sm"
				>
					<option value="all">All</option>
					<option value="business">Business Only</option>
					<option value="personal">Personal Only</option>
				</select>

				{#if activeTab === 'categories'}
					<button
						onclick={expandAll}
						class="rounded border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
					>
						Expand All
					</button>
					<button
						onclick={collapseAll}
						class="rounded border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
					>
						Collapse All
					</button>
				{/if}
			</div>
		</div>

		<!-- Categories Tab -->
		{#if activeTab === 'categories'}
			<div class="rounded-lg border border-gray-200 bg-white shadow-sm">
				<table class="min-w-full text-sm">
					<thead>
						<tr class="border-b border-gray-200 bg-gray-50">
							<th class="w-8 px-2 py-3"></th>
							<th class="px-4 py-3 text-left font-medium text-gray-600">Category</th>
							<th class="px-4 py-3 text-left font-medium text-gray-600">Type</th>
							<th class="px-4 py-3 text-right font-medium text-gray-600">Vendors</th>
							<th class="px-4 py-3 text-right font-medium text-gray-600">Transactions</th>
							<th class="px-4 py-3 text-right font-medium text-gray-600">Total</th>
							<th class="w-32 px-4 py-3"></th>
						</tr>
					</thead>
					<tbody>
						{#each filteredCategories as cat}
							{@const maxTotal = filteredCategories[0]?.total ?? 1}
							{@const pct = (cat.total / maxTotal) * 100}
							{@const isExpanded = expandedCategories.has(cat.name)}
							<tr
								class="cursor-pointer border-b border-gray-100 hover:bg-gray-50"
								onclick={() => toggleCategory(cat.name)}
							>
								<td class="px-2 py-3 text-center text-gray-400">
									{isExpanded ? '▼' : '▶'}
								</td>
								<td class="px-4 py-3 font-medium text-gray-900">{cat.name}</td>
								<td class="px-4 py-3">
									<span
										class="rounded-full px-2 py-0.5 text-xs font-medium
										{cat.type === 'business' ? 'bg-blue-100 text-blue-700' :
										 cat.type === 'personal' ? 'bg-purple-100 text-purple-700' :
										 'bg-gray-100 text-gray-600'}"
									>
										{cat.type}
									</span>
								</td>
								<td class="px-4 py-3 text-right text-gray-700">{cat.vendors.length}</td>
								<td class="px-4 py-3 text-right text-gray-700">{cat.count}</td>
								<td class="px-4 py-3 text-right font-semibold text-gray-900">
									{formatCurrency(cat.total)}
								</td>
								<td class="px-4 py-3">
									<div class="h-3 w-full rounded-full bg-gray-100">
										<div
											class="h-3 rounded-full {cat.type === 'business' ? 'bg-blue-500' : cat.type === 'personal' ? 'bg-purple-500' : 'bg-gray-400'}"
											style="width: {pct}%"
										></div>
									</div>
								</td>
							</tr>
							{#if isExpanded}
								{#each cat.vendors as vendor}
									<tr class="border-b border-gray-50 bg-gray-50/50">
										<td></td>
										<td class="py-2 pl-10 pr-4 text-gray-600">{vendor.name}</td>
										<td></td>
										<td></td>
										<td class="px-4 py-2 text-right text-gray-500">{vendor.count}</td>
										<td class="px-4 py-2 text-right text-gray-700">
											{formatCurrency(vendor.total)}
										</td>
										<td></td>
									</tr>
								{/each}
							{/if}
						{/each}
					</tbody>
					<tfoot>
						<tr class="border-t-2 border-gray-300 bg-gray-50 font-semibold">
							<td></td>
							<td class="px-4 py-3 text-gray-900">Total</td>
							<td></td>
							<td></td>
							<td class="px-4 py-3 text-right text-gray-700">
								{filteredCategories.reduce((s, c) => s + c.count, 0)}
							</td>
							<td class="px-4 py-3 text-right text-gray-900">
								{formatCurrency(filteredCategories.reduce((s, c) => s + c.total, 0))}
							</td>
							<td></td>
						</tr>
					</tfoot>
				</table>
			</div>
		{/if}

		<!-- Vendors Tab (grouped by CSV upload) -->
		{#if activeTab === 'vendors'}
			<div class="space-y-6">
				{#each filteredUploads as upload}
					<div class="rounded-lg border border-gray-200 bg-white shadow-sm">
						<div class="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-3">
							<div>
								<h3 class="font-semibold text-gray-900">{upload.filename}</h3>
								<p class="text-xs text-gray-500">
									Uploaded {new Date(upload.uploadedAt).toLocaleDateString()} &middot;
									{upload.vendors.length} vendors &middot;
									{upload.vendors.reduce((s, v) => s + v.count, 0)} transactions
								</p>
							</div>
							<div class="text-right">
								<p class="text-lg font-bold text-gray-900">
									{formatCurrency(upload.vendors.reduce((s, v) => s + v.total, 0))}
								</p>
							</div>
						</div>
						<table class="min-w-full text-sm">
							<thead>
								<tr class="border-b border-gray-100">
									<th class="px-4 py-2 text-left font-medium text-gray-600">Vendor</th>
									<th class="px-4 py-2 text-left font-medium text-gray-600">Category</th>
									<th class="px-4 py-2 text-left font-medium text-gray-600">Type</th>
									<th class="px-4 py-2 text-right font-medium text-gray-600">Txns</th>
									<th class="px-4 py-2 text-right font-medium text-gray-600">Total</th>
								</tr>
							</thead>
							<tbody>
								{#each upload.vendors as vendor}
									<tr class="border-b border-gray-50 hover:bg-gray-50">
										<td class="px-4 py-2 font-medium text-gray-900">{vendor.name}</td>
										<td class="px-4 py-2 text-gray-600">{vendor.categoryName}</td>
										<td class="px-4 py-2">
											<span
												class="rounded-full px-2 py-0.5 text-xs font-medium
												{vendor.categoryType === 'business' ? 'bg-blue-100 text-blue-700' :
												 vendor.categoryType === 'personal' ? 'bg-purple-100 text-purple-700' :
												 'bg-gray-100 text-gray-600'}"
											>
												{vendor.categoryType}
											</span>
										</td>
										<td class="px-4 py-2 text-right text-gray-700">{vendor.count}</td>
										<td class="px-4 py-2 text-right font-medium text-gray-900">
											{formatCurrency(vendor.total)}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>
