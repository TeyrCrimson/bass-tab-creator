<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { unlockAudio } from '$lib/player/player.svelte';
	let { children } = $props();
	let theme = $state<'dark' | 'light'>('dark');

	onMount(() => {
		theme = (localStorage.getItem('theme') as 'light' | null) ?? 'dark';
		// iOS/Android: audio may only start inside a user gesture, so unlock on the first tap.
		const unlock = () => unlockAudio().catch(() => {});
		addEventListener('pointerup', unlock, { once: true });
		addEventListener('keydown', unlock, { once: true });
	});
	$effect(() => {
		document.documentElement.dataset.theme = theme;
		localStorage.setItem('theme', theme);
	});
	const links = [['/', 'Library'], ['/lessons', 'Lessons']] as const;
</script>

<header>
	<nav aria-label="Main">
		{#each links as [href, label] (href)}
			<a href={resolve(href)} aria-current={page.route.id === href ? 'page' : undefined}>{label}</a>
		{/each}
		<button class="ghost" onclick={() => (theme = theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'} theme</button>
	</nav>
</header>
<main>{@render children()}</main>

<style>
	:global(:root) {
		--bg: #111418; --panel: #1b2027; --fg: #e8eaed; --dim: #a8b0ba; --accent: #7cc4ff; --danger: #ff8a80; --line: #3a424d;
		color-scheme: dark;
		font: 16px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
	}
	:global(:root[data-theme='light']) {
		--bg: #ffffff; --panel: #f1f3f5; --fg: #111418; --dim: #4a5360; --accent: #0b5cad; --danger: #b3261e; --line: #c5ccd3;
		color-scheme: light;
	}
	:global(body) { margin: 0; background: var(--bg); color: var(--fg); }
	:global(a) { color: var(--accent); }
	:global(button), :global(select), :global(input), :global(.btn) {
		min-height: 44px; min-width: 44px; font: inherit; color: var(--fg); background: var(--panel);
		border: 1px solid var(--line); border-radius: 8px; padding: 0 12px; box-sizing: border-box;
	}
	:global(button), :global(.btn) { cursor: pointer; display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }
	:global(button.primary) { background: var(--accent); color: var(--bg); border-color: var(--accent); font-weight: 600; }
	:global(button.ghost) { background: transparent; }
	:global(:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; }
	:global(.row) { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
	:global(.panel) { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 12px; margin: 12px 0; }
	:global(.dim) { color: var(--dim); }
	:global(.error) { color: var(--danger); }
	:global(label) { display: inline-flex; gap: 6px; align-items: center; }
	header { position: sticky; top: 0; z-index: 2; background: var(--bg); border-bottom: 1px solid var(--line); }
	nav { display: flex; gap: 4px; padding: 4px 8px; align-items: center; }
	nav a { min-height: 44px; display: inline-flex; align-items: center; padding: 0 12px; text-decoration: none; border-radius: 8px; }
	nav a[aria-current='page'] { background: var(--panel); font-weight: 600; }
	nav button { margin-left: auto; }
	main { max-width: 960px; margin: 0 auto; padding: 8px 12px 96px; }
</style>
