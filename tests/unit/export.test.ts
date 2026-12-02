// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { toAscii } from '../../src/lib/export/ascii';
import { paginate, systemBlocks, toPdf } from '../../src/lib/export/pdf';
import { lesson } from './helpers';

describe('ASCII tab', () => {
	it('writes one line per string, highest first, with techniques', () => {
		const out = toAscii(lesson('hammer-pull/hammer-pull-combo'));
		const lines = out.split('\n');
		expect(lines[0]).toBe('Hammer-on then pull-off');
		const tab = lines.filter((l) => /^[A-G]#? *\|/.test(l));
		expect(tab.map((l) => l[0])).toEqual(['G', 'D', 'A', 'E']);
		expect(tab[2]).toContain('5-');
		expect(tab[2]).toContain('7h');
		expect(tab[2]).toContain('5p');
		expect(new Set(tab.map((l) => l.length)).size).toBe(1);
	});
	it('marks repeats, harmonics and dead notes', () => {
		expect(toAscii(lesson('sections-repeats/simple-repeat'))).toContain('|:');
		expect(toAscii(lesson('sections-repeats/simple-repeat'))).toContain(':|');
		expect(toAscii(lesson('harmonics/natural-12th-fret'))).toContain('<12>');
		expect(toAscii(lesson('dead-ghost/dead-notes'))).toContain('x');
	});
});

// jsdom has no layout engine; svg2pdf only needs a text box. Real-browser PDF export runs in tests/e2e.
(globalThis.SVGElement.prototype as unknown as { getBBox: () => DOMRect }).getBBox = () => ({ x: 0, y: 0, width: 10, height: 10 }) as DOMRect;
HTMLCanvasElement.prototype.getContext = (() => null) as never;

describe('PDF', () => {
	it('never splits a system across pages', () => {
		expect(paginate([100, 100, 100, 100], 250, 300)).toEqual([[0, 1], [2, 3]]);
		expect(paginate([400, 50], 300, 300)).toEqual([[0], [1]]); // too tall: own page, scaled
		const heights = Array.from({ length: 40 }, (_, i) => 60 + (i % 3) * 30);
		for (const page of paginate(heights, 700, 770)) expect(page.reduce((a, i) => a + heights[i] + 14, -14)).toBeLessThanOrEqual(770);
	});
	it('lays out systems with the same bars in every notation', async () => {
		const s = lesson('chord-symbols/walking-ii-v-i');
		const tab = await systemBlocks(s, 'tab', 'dark', 523), letter = await systemBlocks(s, 'letter', 'dark', 523);
		expect(tab.length).toBe(letter.length);
		expect(tab.flat().map((b) => ('svg' in b ? b.svg : '')).join('')).not.toMatch(/[♩𝄽↗◇]/u); // WinAnsi-safe for jsPDF
		expect(tab.flat().map((b) => ('svg' in b ? b.svg : '')).join('').match(/data-event-id/g)!.length).toBe(s.bars.flatMap((b) => b.voices[0]).length);
	});

	it.each(['tab', 'letter'] as const)('exports %s in dark and light', async (mode) => {
		for (const theme of ['dark', 'light'] as const) {
			const blob = await toPdf(lesson('chord-symbols/arpeggios'), mode, theme);
			const buf = await new Promise<ArrayBuffer>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as ArrayBuffer); r.readAsArrayBuffer(blob); });
			const head = new TextDecoder().decode(buf.slice(0, 5));
			expect(head).toBe('%PDF-');
			expect(blob.size).toBeGreaterThan(1500);
		}
	});
});

