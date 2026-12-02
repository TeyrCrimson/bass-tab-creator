<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { newScore, type Score } from '$lib/model';
	import { deleteScore, download, listScores, persist, saveScore } from '$lib/storage';
	import { importers } from '$lib/import';

	let scores = $state.raw<Score[]>([]);
	let error = $state('');
	let needsBackup = $state(false);
	const refresh = async () => {
		scores = await listScores();
		const last = Number(localStorage.getItem('lastBackup') ?? 0);
		needsBackup = scores.some((s) => (s.updated ?? 0) > last) && Date.now() - last > 7 * 864e5;
	};
	onMount(() => { refresh(); persist(); });

	async function create() {
		const s = await saveScore(newScore());
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() can't carry a query string; the path is resolved
		goto(`${resolve('/editor')}?id=${s.id}`);
	}
	async function importFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		error = '';
		for (const f of input.files ?? []) {
			try {
				const imp = importers.find((i) => i.accepts.some((x) => f.name.endsWith(x)));
				if (!imp) throw new Error(`No importer for ${f.name}`);
				await saveScore(await imp.import(f));
			} catch (err) { error = (err as Error).message; }
		}
		input.value = '';
		refresh();
	}
	async function backup() {
		const { serialize, fileName } = await import('$lib/storage/basstab');
		for (const s of scores) download(fileName(s), serialize(s), 'application/json');
		localStorage.setItem('lastBackup', String(Date.now()));
		needsBackup = false;
	}
	async function remove(s: Score) {
		if (confirm(`Delete "${s.title}"? This cannot be undone.`)) { await deleteScore(s.id); refresh(); }
	}
</script>

<h1>Library</h1>
{#if needsBackup}
	<div class="panel" role="status">
		<p>Your browser can clear saved scores without asking (iOS does this to sites you haven't opened for a while). Back up your library as <code>.basstab.json</code> files.</p>
		<button class="primary" onclick={backup}>Back up all scores</button>
	</div>
{/if}
<div class="row">
	<button class="primary" onclick={create}>New score</button>
	<label class="btn">Import .basstab.json<input type="file" accept=".json,application/json" multiple onchange={importFile} hidden /></label>
	{#if scores.length}<button onclick={backup}>Back up</button>{/if}
</div>
{#if error}<p class="error" role="alert">{error}</p>{/if}
{#if scores.length}
	<ul class="list">
		{#each scores as s (s.id)}
			<li class="panel row">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() can't carry a query string; the path is resolved -->
				<a href={`${resolve('/editor')}?id=${s.id}`} class="title">{s.title}</a>
				<span class="dim">{s.bars.length} bars · {new Date(s.updated ?? 0).toLocaleString()}</span>
				<button class="ghost" onclick={() => remove(s)} aria-label={`Delete ${s.title}`}>Delete</button>
			</li>
		{/each}
	</ul>
{:else}
	<p class="dim">No scores yet. Start a new one, or open a lesson.</p>
{/if}

<style>
	.list { list-style: none; padding: 0; }
	.title { font-weight: 600; min-height: 44px; display: inline-flex; align-items: center; flex: 1; }
</style>
