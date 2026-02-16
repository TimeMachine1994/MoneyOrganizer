<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	let filter = $state<'all' | 'uncategorized' | 'categorized'>('all');

	// Per-vendor combobox state keyed by vendor id
	let searchTexts = $state<Record<string, string>>({});
	let openDropdowns = $state<Record<string, boolean>>({});

	let filteredVendors = $derived(
		data.vendors.filter((v) => {
			if (filter === 'uncategorized') return !v.accountId;
			if (filter === 'categorized') return !!v.accountId;
			return true;
		})
	);

	function getFilteredAccounts(vendorId: string) {
		const query = (searchTexts[vendorId] ?? '').toLowerCase();
		if (!query) return data.accounts;
		return data.accounts.filter((a) => a.name.toLowerCase().includes(query));
	}

	function hasExactMatch(vendorId: string) {
		const query = (searchTexts[vendorId] ?? '').toLowerCase().trim();
		if (!query) return true;
		return data.accounts.some((a) => a.name.toLowerCase() === query);
	}

	function openDropdown(vendorId: string) {
		openDropdowns[vendorId] = true;
	}

	function closeDropdown(vendorId: string) {
		// Small delay so click on option registers before close
		setTimeout(() => {
			openDropdowns[vendorId] = false;
		}, 200);
	}

	function selectAccount(vendorId: string, accountId: string, accountName: string) {
		searchTexts[vendorId] = '';
		openDropdowns[vendorId] = false;
		// Submit the hidden form
		const formEl = document.getElementById(`form-update-${vendorId}`) as HTMLFormElement;
		const input = formEl?.querySelector('input[name="accountId"]') as HTMLInputElement;
		if (input) {
			input.value = accountId;
			formEl.requestSubmit();
		}
	}

	function handleCreateSubmit(vendorId: string) {
		openDropdowns[vendorId] = false;
		searchTexts[vendorId] = '';
	}
</script>

<div class="mx-auto max-w-5xl p-6">
	<div class="mb-6 flex items-center justify-between">
		<div>
			<h1 class="text-3xl font-bold text-gray-900">Vendor Management</h1>
			<p class="mt-1 text-sm text-gray-500">
				AI suggests accounts during upload. Type to search or create new categories below.
			</p>
		</div>
		<div class="flex items-center gap-2">
			<span class="text-sm text-gray-500">Show:</span>
			<select bind:value={filter} class="rounded-lg border-gray-300 text-sm">
				<option value="all">All ({data.vendors.length})</option>
				<option value="uncategorized">Needs Review ({data.vendors.filter((v) => !v.accountId).length})</option>
				<option value="categorized">Assigned ({data.vendors.filter((v) => !!v.accountId).length})</option>
			</select>
		</div>
	</div>

	{#if form?.success}
		<div class="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
			{#if form.created}
				Created new account "{form.accountName}" and assigned to vendor.
			{:else}
				Account assignment updated successfully.
			{/if}
		</div>
	{/if}

	{#if data.vendors.length === 0}
		<div class="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-500">
			<p class="text-lg">No vendors yet.</p>
			<p class="mt-1">
				<a href="/upload" class="text-blue-600 underline hover:text-blue-700">Upload a CSV</a> to get started.
			</p>
		</div>
	{:else}
		<div class="rounded-lg border border-gray-200 bg-white shadow-sm">
			<table class="min-w-full text-sm">
				<thead>
					<tr class="border-b border-gray-200 bg-gray-50">
						<th class="px-4 py-3 text-left font-medium text-gray-600">Vendor</th>
						<th class="px-4 py-3 text-left font-medium text-gray-600">Category / Account</th>
						<th class="px-4 py-3 text-left font-medium text-gray-600">Raw Patterns</th>
					</tr>
				</thead>
				<tbody>
					{#each filteredVendors as vendor (vendor.id)}
						{@const filtered = getFilteredAccounts(vendor.id)}
						{@const isOpen = openDropdowns[vendor.id] ?? false}
						{@const canCreate = !hasExactMatch(vendor.id) && (searchTexts[vendor.id] ?? '').trim().length > 0}
						<tr class="border-b border-gray-100 hover:bg-gray-50 {!vendor.accountId ? 'bg-yellow-50/50' : ''}">
							<td class="px-4 py-3 font-medium text-gray-900">
								{vendor.name}
								{#if !vendor.accountId}
									<span class="ml-2 rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-medium text-yellow-700">
										Needs Review
									</span>
								{/if}
							</td>
							<td class="relative px-4 py-3">
								<!-- Hidden form for updating existing account -->
								<form
									id="form-update-{vendor.id}"
									method="POST"
									action="?/updateAccount"
									use:enhance
									class="hidden"
								>
									<input type="hidden" name="vendorId" value={vendor.id} />
									<input type="hidden" name="accountId" value="" />
								</form>

								<!-- Combobox -->
								<div class="relative">
									<div class="flex items-center gap-1">
										<input
											type="text"
											placeholder={vendor.accountName ?? 'Type to search or create...'}
											class="w-64 rounded-lg border px-3 py-1.5 text-sm {!vendor.accountId ? 'border-yellow-400 bg-yellow-50' : 'border-gray-300'} focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
											value={searchTexts[vendor.id] ?? ''}
											onfocus={() => openDropdown(vendor.id)}
											onblur={() => closeDropdown(vendor.id)}
											oninput={(e) => {
												searchTexts[vendor.id] = (e.target as HTMLInputElement).value;
												openDropdowns[vendor.id] = true;
											}}
										/>
										{#if vendor.accountId}
											<span class="inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
												{vendor.accountName}
											</span>
										{/if}
									</div>

									{#if isOpen}
										<div class="absolute z-50 mt-1 max-h-60 w-80 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
											<!-- Existing accounts -->
											{#if filtered.length > 0}
												{#each filtered as acct (acct.id)}
													<button
														type="button"
														class="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-blue-50 {acct.id === vendor.accountId ? 'bg-blue-50 font-medium text-blue-700' : 'text-gray-700'}"
														onmousedown={() => selectAccount(vendor.id, acct.id, acct.name)}
													>
														<span>{acct.name}</span>
														<span class="text-xs text-gray-400">{acct.accountType}</span>
													</button>
												{/each}
											{:else}
												<div class="px-3 py-2 text-sm text-gray-400">No matching accounts</div>
											{/if}

											<!-- Clear assignment option -->
											{#if vendor.accountId && !(searchTexts[vendor.id] ?? '').trim()}
												<button
													type="button"
													class="w-full border-t border-gray-100 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50"
													onmousedown={() => selectAccount(vendor.id, '', 'Uncategorized')}
												>
													Clear assignment
												</button>
											{/if}

											<!-- Create new option -->
											{#if canCreate}
												<div class="border-t border-gray-200 p-2">
													<form
														method="POST"
														action="?/createAndAssign"
														use:enhance={() => {
															handleCreateSubmit(vendor.id);
														}}
													>
														<input type="hidden" name="vendorId" value={vendor.id} />
														<input type="hidden" name="newAccountName" value={searchTexts[vendor.id]?.trim()} />
														<input type="hidden" name="accountType" value="expense" />
														<button
															type="submit"
															class="flex w-full items-center gap-2 rounded-md bg-green-50 px-3 py-2 text-sm font-medium text-green-700 hover:bg-green-100"
															onmousedown={(e) => e.preventDefault()}
														>
															<span class="text-lg leading-none">+</span>
															Create "{searchTexts[vendor.id]?.trim()}"
														</button>
													</form>
												</div>
											{/if}
										</div>
									{/if}
								</div>
							</td>
							<td class="max-w-xs px-4 py-3">
								<div class="flex flex-wrap gap-1">
									{#each JSON.parse(vendor.rawPatterns) as pattern, i (i)}
										<span class="inline-block truncate rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
											{pattern}
										</span>
									{/each}
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if filteredVendors.length === 0}
			<div class="mt-4 rounded-lg border border-gray-200 bg-white p-6 text-center text-gray-500">
				No vendors match the current filter.
			</div>
		{/if}
	{/if}
</div>
