<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	let uploading = $state(false);
	let processing = $state(false);
</script>

<div class="mx-auto max-w-4xl p-6">
	<h1 class="mb-6 text-3xl font-bold text-gray-900">Upload Transactions</h1>

	{#if form?.error}
		<div class="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
			{form.error}
		</div>
	{/if}

	{#if form?.cleared}
		<div class="mb-4 rounded-lg border border-green-200 bg-green-50 p-4 text-green-700">
			All data cleared successfully. You can now re-upload your CSVs.
		</div>
	{/if}

	{#if form?.deleted}
		<div class="mb-4 rounded-lg border border-yellow-200 bg-yellow-50 p-4 text-yellow-700">
			Upload deleted successfully.
		</div>
	{/if}

	{#if form?.recategorized}
		<div class="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 text-blue-700">
			Re-categorization complete! Vendors and categories have been updated.
		</div>
	{/if}

	{#if form?.success}
		<div class="mb-4 rounded-lg border border-green-200 bg-green-50 p-4 text-green-700">
			<p class="font-semibold">Upload processed successfully!</p>
			<p>{form.transactionCount} transactions imported, {form.vendorCount} vendors identified.</p>
			<div class="mt-3 flex gap-3">
				<a href="/categorize" class="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">Categorize Now →</a>
				<a href="/vendors" class="text-green-800 underline hover:text-green-900">Review Vendors →</a>
				<a href="/reports" class="text-green-800 underline hover:text-green-900">View Reports →</a>
			</div>
		</div>
	{/if}

	{#if !form?.preview}
		<!-- Step 1: File upload -->
		<div class="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
			<h2 class="mb-4 text-xl font-semibold text-gray-800">Step 1: Select CSV File</h2>
			<form
				method="POST"
				action="?/preview"
				enctype="multipart/form-data"
				use:enhance={() => {
					uploading = true;
					return async ({ update }) => {
						uploading = false;
						await update();
					};
				}}
			>
				<div class="mb-4">
					<label for="csvFile" class="mb-2 block text-sm font-medium text-gray-700">
						CSV File
					</label>
					<input
						type="file"
						name="csvFile"
						id="csvFile"
						accept=".csv"
						required
						class="block w-full text-sm text-gray-500 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
					/>
				</div>
				<button
					type="submit"
					disabled={uploading}
					class="rounded-lg bg-blue-600 px-6 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
				>
					{uploading ? 'Reading file...' : 'Preview CSV'}
				</button>
			</form>
		</div>
	{:else}
		<!-- Step 2: Column mapping -->
		<div class="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
			<h2 class="mb-4 text-xl font-semibold text-gray-800">
				Step 2: Map Columns — <span class="text-blue-600">{form.filename}</span>
			</h2>

			<div class="mb-6 overflow-x-auto">
				<table class="min-w-full text-sm">
					<thead>
						<tr class="border-b border-gray-200">
							{#each form.headers as header, i}
								<th class="px-3 py-2 text-left font-medium text-gray-600">
									<span class="text-xs text-gray-400">Col {i}</span><br />
									{header}
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each form.previewRows as row}
							<tr class="border-b border-gray-100">
								{#each row as cell}
									<td class="max-w-[200px] truncate px-3 py-2 text-gray-700">{cell}</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<form
				method="POST"
				action="?/process"
				use:enhance={() => {
					processing = true;
					return async ({ update }) => {
						processing = false;
						await update();
					};
				}}
			>
				<input type="hidden" name="csvText" value={form.csvText} />
				<input type="hidden" name="filename" value={form.filename} />

				<div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
					<div>
						<label for="dateCol" class="mb-1 block text-sm font-medium text-gray-700">
							Date Column *
						</label>
						<select name="dateCol" id="dateCol" required class="w-full rounded-lg border-gray-300 text-sm">
							<option value="">-- Select --</option>
							{#each form.headers as header, i}
								<option value={i}>{header} (Col {i})</option>
							{/each}
						</select>
					</div>

					<div>
						<label for="descCol" class="mb-1 block text-sm font-medium text-gray-700">
							Description Column *
						</label>
						<select name="descCol" id="descCol" required class="w-full rounded-lg border-gray-300 text-sm">
							<option value="">-- Select --</option>
							{#each form.headers as header, i}
								<option value={i}>{header} (Col {i})</option>
							{/each}
						</select>
					</div>

					<div>
						<label for="amountCol" class="mb-1 block text-sm font-medium text-gray-700">
							Amount Column *
						</label>
						<select name="amountCol" id="amountCol" required class="w-full rounded-lg border-gray-300 text-sm">
							<option value="">-- Select --</option>
							{#each form.headers as header, i}
								<option value={i}>{header} (Col {i})</option>
							{/each}
						</select>
					</div>

					<div>
						<label for="typeCol" class="mb-1 block text-sm font-medium text-gray-700">
							Type Column <span class="text-gray-400">(optional)</span>
						</label>
						<select name="typeCol" id="typeCol" class="w-full rounded-lg border-gray-300 text-sm">
							<option value="">-- None (use +/- sign) --</option>
							{#each form.headers as header, i}
								<option value={i}>{header} (Col {i})</option>
							{/each}
						</select>
					</div>
				</div>

				<div class="flex gap-3">
					<button
						type="submit"
						disabled={processing}
						class="rounded-lg bg-green-600 px-6 py-2 text-sm font-semibold text-white shadow-sm hover:bg-green-700 disabled:opacity-50"
					>
						{processing ? 'Processing with AI...' : 'Process & Categorize'}
					</button>
					<a
						href="/upload"
						class="rounded-lg border border-gray-300 bg-white px-6 py-2 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
					>
						Start Over
					</a>
				</div>

				{#if processing}
					<p class="mt-3 text-sm text-gray-500">
						AI is extracting vendor names and categorizing transactions. This may take a moment...
					</p>
				{/if}
			</form>
		</div>
	{/if}

	<!-- Previous uploads -->
	{#if data.uploads.length > 0}
		<div class="mt-8">
			<h2 class="mb-3 text-xl font-semibold text-gray-800">Previous Uploads</h2>
			<div class="rounded-lg border border-gray-200 bg-white shadow-sm">
				<table class="min-w-full text-sm">
					<thead>
						<tr class="border-b border-gray-200">
							<th class="px-4 py-3 text-left font-medium text-gray-600">Filename</th>
							<th class="px-4 py-3 text-left font-medium text-gray-600">Uploaded</th>
							<th class="px-4 py-3 text-left font-medium text-gray-600">Actions</th>
						</tr>
					</thead>
					<tbody>
						{#each data.uploads as upload}
							<tr class="border-b border-gray-100">
								<td class="px-4 py-3 text-gray-700">{upload.filename}</td>
								<td class="px-4 py-3 text-gray-500">
									{new Date(upload.uploadedAt).toLocaleString()}
								</td>
								<td class="px-4 py-3">
									<div class="flex gap-2">
										<form method="POST" action="?/recategorize" use:enhance>
											<input type="hidden" name="uploadId" value={upload.id} />
											<button
												type="submit"
												class="rounded bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-200"
											>
												Re-categorize
											</button>
										</form>
										<form
											method="POST"
											action="?/deleteUpload"
											use:enhance={({ cancel }) => {
												if (!confirm('Delete this upload and all its journal entries?')) {
													cancel();
												}
											}}
										>
											<input type="hidden" name="uploadId" value={upload.id} />
											<button
												type="submit"
												class="rounded bg-red-100 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-200"
											>
												Delete
											</button>
										</form>
									</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}

	<!-- Clear All Data -->
	<div class="mt-8 border-t border-gray-200 pt-6">
		<form
			method="POST"
			action="?/clearAll"
			use:enhance={({ cancel }) => {
				if (!confirm('This will delete ALL uploads, journal entries, and vendors. Are you sure?')) {
					cancel();
				}
			}}
		>
			<button
				type="submit"
				class="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
			>
				Clear All Data
			</button>
			<p class="mt-1 text-xs text-gray-400">Removes all uploads, journal entries, and vendors. Chart of Accounts is preserved.</p>
		</form>
	</div>
</div>
