// After `vite build`: gzip every JS chunk the initial route loads (per the Vite manifest) and compare with
// budget.json. Also: every file in static/samples/ must have a licence entry in LICENSES.json.
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

type Manifest = Record<string, { file: string; imports?: string[]; isEntry?: boolean }>;
const CLIENT = '.svelte-kit/output/client';
const budget = JSON.parse(readFileSync('budget.json', 'utf8')) as { initialJsGzipKB: number };
const LICENCES = ['CC0-1.0', 'CC-BY-4.0', 'MIT'];

/** Manifest keys the initial route ("/") starts from: entries, root layout, root page. */
function initialKeys(m: Manifest): string[] {
	const app = readFileSync('.svelte-kit/generated/client-optimized/app.js', 'utf8');
	const page = /"\/":\s*\[~?(\d+)/.exec(app)?.[1] ?? '2';
	return Object.keys(m).filter((k) => m[k].isEntry || /\/nodes\/0\.js$/.test(k) || k.endsWith(`/nodes/${page}.js`));
}

/** Static import closure (dynamic imports are lazy, so they are not counted). */
export function measure(dir: string, m: Manifest, keys: string[]) {
	const seen = new Set<string>(), files: { file: string; kb: number }[] = [];
	const walk = (k: string) => {
		if (seen.has(k) || !m[k]) return;
		seen.add(k);
		if (m[k].file.endsWith('.js')) files.push({ file: m[k].file, kb: gzipSync(readFileSync(join(dir, m[k].file))).length / 1024 });
		m[k].imports?.forEach(walk);
	};
	keys.forEach(walk);
	const kb = files.reduce((a, f) => a + f.kb, 0);
	return { kb, files, ok: kb <= budget.initialJsGzipKB };
}

export function unlicensed(dir: string): string[] {
	const { files } = JSON.parse(readFileSync(join(dir, 'LICENSES.json'), 'utf8')) as { files: Record<string, { licence: string }> };
	return readdirSync(dir).filter((f) => f !== 'LICENSES.json' && !LICENCES.includes(files[f]?.licence));
}

describe('bundle budget', () => {
	it('initial-route JS is within budget.json', () => {
		const path = join(CLIENT, '.vite/manifest.json');
		expect(existsSync(path), 'run `vite build` first').toBe(true);
		const m = JSON.parse(readFileSync(path, 'utf8')) as Manifest;
		const r = measure(CLIENT, m, initialKeys(m));
		console.log(`initial-route JS: ${r.kb.toFixed(1)} KB gzip of ${budget.initialJsGzipKB} KB budget (${r.files.length} chunks)`);
		expect(r.files.length).toBeGreaterThan(2);
		expect(r.ok).toBe(true);
	});

	it('fails when an oversized chunk is in the initial route', () => {
		const dir = mkdtempSync(join(tmpdir(), 'budget-'));
		writeFileSync(join(dir, 'entry.js'), 'import "./huge.js";');
		writeFileSync(join(dir, 'huge.js'), `export default "${randomBytes((budget.initialJsGzipKB + 50) * 1024).toString('base64')}";`);
		const m: Manifest = { entry: { file: 'entry.js', isEntry: true, imports: ['huge'] }, huge: { file: 'huge.js' } };
		const r = measure(dir, m, ['entry']);
		expect(r.kb).toBeGreaterThan(budget.initialJsGzipKB);
		expect(r.ok).toBe(false);
	});
});

describe('sample licences', () => {
	it('every file in static/samples is licensed', () => {
		expect(readdirSync('static/samples').length).toBeGreaterThan(1);
		expect(unlicensed('static/samples')).toEqual([]);
	});
	it('detects an unlisted sample', () => {
		const dir = mkdtempSync(join(tmpdir(), 'samples-'));
		writeFileSync(join(dir, 'LICENSES.json'), JSON.stringify({ files: { 'a.wav': { licence: 'CC0-1.0' } } }));
		writeFileSync(join(dir, 'a.wav'), '');
		writeFileSync(join(dir, 'b.wav'), '');
		expect(unlicensed(dir)).toEqual(['b.wav']);
	});
});
