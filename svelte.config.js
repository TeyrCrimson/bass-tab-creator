import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({ fallback: undefined }),
		files: { serviceWorker: 'src/routes/service-worker.ts' },
		// GitHub Pages serves the app from /bass-tab-creator; local dev and tests use the root.
		paths: { base: process.env.BASE_PATH ?? '' }
	}
};
