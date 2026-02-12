<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
</script>

<div class="mx-auto max-w-5xl p-6">
	<h1 class="mb-6 text-3xl font-bold text-gray-900">Vendor Management</h1>

	{#if form?.success}
		<div class="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
			Category updated successfully.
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
						<th class="px-4 py-3 text-left font-medium text-gray-600">Category</th>
						<th class="px-4 py-3 text-left font-medium text-gray-600">Raw Patterns</th>
					</tr>
				</thead>
				<tbody>
					{#each data.vendors as vendor}
						<tr class="border-b border-gray-100 hover:bg-gray-50">
							<td class="px-4 py-3 font-medium text-gray-900">{vendor.name}</td>
							<td class="px-4 py-3">
								<form method="POST" action="?/updateCategory" use:enhance>
									<input type="hidden" name="vendorId" value={vendor.id} />
									<div class="flex items-center gap-2">
										<select
											name="categoryId"
											class="w-56 rounded-lg border-gray-300 text-sm"
											value={vendor.categoryId ?? ''}
											onchange={(e) => {
												const form = (e.target as HTMLSelectElement).closest('form');
												if (form) form.requestSubmit();
											}}
										>
											<option value="">Uncategorized</option>
											{#each data.categories as cat}
												<option value={cat.id} selected={cat.id === vendor.categoryId}>
													{cat.name}
													{#if cat.type !== 'both'}({cat.type}){/if}
												</option>
											{/each}
										</select>
									</div>
								</form>
							</td>
							<td class="max-w-xs px-4 py-3">
								<div class="flex flex-wrap gap-1">
									{#each JSON.parse(vendor.rawPatterns) as pattern}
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
	{/if}
</div>
