import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	server: { fs: { allow: ['lessons', 'schema'] } },
	test: { include: ['tests/{unit,property,audio,budget}/**/*.test.ts'], testTimeout: 120_000, server: { deps: { inline: ['svg2pdf.js', 'jspdf'] } } }
});
