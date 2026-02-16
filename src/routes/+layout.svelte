<script lang="ts">
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { page } from '$app/state';

	let { children } = $props();

	const navItems = [
		{ href: '/', label: 'Home' },
		{ href: '/upload', label: 'Upload' },
		{ href: '/categorize', label: 'Categorize' },
		{ href: '/vendors', label: 'Vendors' },
		{ href: '/reports', label: 'Reports' }
	];
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="min-h-screen bg-gray-50">
	<nav class="border-b border-gray-200 bg-white shadow-sm">
		<div class="mx-auto flex max-w-5xl items-center gap-8 px-6 py-3">
			<a href="/" class="text-lg font-bold text-gray-900">MoneyOrganizer</a>
			<div class="flex gap-1">
				{#each navItems as item}
					<a
						href={item.href}
						class="rounded-lg px-3 py-2 text-sm font-medium transition-colors
						{page.url.pathname === item.href
							? 'bg-blue-50 text-blue-700'
							: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}"
					>
						{item.label}
					</a>
				{/each}
			</div>
		</div>
	</nav>

	{@render children()}
</div>
