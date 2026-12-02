<script lang="ts">
	import { resolve } from '$app/paths';
	import { lessons } from './lessons';
	const features = [...new Set(lessons.map((l) => l.feature))];
</script>

<h1>Lessons</h1>
<p class="dim">Each lesson is a short bassline showing one notation feature. Open it to see it in tab, staff or letters and play it.</p>
{#each features as f (f)}
	<section class="panel">
		<h2>{f.replace(/-/g, ' ')}</h2>
		<ul>
			{#each lessons.filter((l) => l.feature === f) as l (l.variation)}
				<li>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() can't carry a query string; the path is resolved -->
					<a href={`${resolve('/editor')}?lesson=${l.feature}/${l.variation}`}>{l.title}</a>
					<p class="dim">{l.explanation}</p>
				</li>
			{/each}
		</ul>
	</section>
{/each}

<style>
	h2 { text-transform: capitalize; font-size: 1.1rem; margin: 0 0 4px; }
	ul { list-style: none; padding: 0; margin: 0; }
	li a { min-height: 44px; display: inline-flex; align-items: center; font-weight: 600; }
	li p { margin: 0 0 8px; }
</style>
