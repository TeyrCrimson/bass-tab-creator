// PDF export (tab / staff / letter / tab+staff, dark or light) via jsPDF + svg2pdf.js.
// The score is laid out in systems (rows of bars); pages break only between systems, never through one.
// tab+staff prints the staff with its tab directly below, system by system.
import { barMeta, sliceScore, type Score } from '$lib/model';
import { COLORS, layout, renderTab, type Theme } from '$lib/notation/tab';
import { renderLetter } from '$lib/notation/letter';

export type PdfMode = 'tab' | 'staff' | 'letter' | 'tab+staff';
const GAP = 14, INNER = 2;
/** Print zoom: two 4/4 bars per tab+staff system on A4. */
const PRINT_CAP = 0.11;
/** jsPDF's built-in fonts are WinAnsi-only: print the ASCII-tab spellings of the symbols the screen uses. */
const ASCII: [RegExp, string][] = [[/♩\./g, 'q.'], [/♩/g, 'q'], [/𝅗𝅥/gu, 'h'], [/𝅝/gu, 'w'], [/𝄽/g, '-'], [/↗/g, '/'], [/◇/g, '<>']];
const printable = (svg: string) => ASCII.reduce((t, [re, to]) => t.replace(re, to), svg);

/** Greedy pagination of unsplittable blocks: page lists of block indices. A block taller than a
 *  page gets a page of its own (and is scaled down to fit when drawn). */
export function paginate(heights: number[], firstPage: number, page: number, gap = GAP): number[][] {
	const pages: number[][] = [[]];
	let left = firstPage;
	heights.forEach((h, i) => {
		if (pages[pages.length - 1].length && h > left) { pages.push([]); left = page; }
		pages[pages.length - 1].push(i);
		left -= h + gap;
	});
	return pages;
}

export type Block = { svg: string; height: number } | { png: string; width: number; height: number };
const heightOf = (svg: string) => Number(/<svg[^>]*\sheight="([\d.]+)"/.exec(svg)?.[1] ?? 0);
const svgBlock = (svg: string): Block => ({ svg: printable(svg), height: heightOf(svg) });

/** One entry per system: the blocks drawn for it, top to bottom (staff above tab in tab+staff). */
export async function systemBlocks(score: Score, mode: PdfMode, theme: Theme, width: number): Promise<Block[][]> {
	const meta = barMeta(score), out: Block[][] = [];
	const staff = mode === 'staff' || mode === 'tab+staff' ? await import('$lib/notation/staff') : null;
	const cap = mode === 'tab+staff' ? PRINT_CAP : undefined;
	for (const row of layout(score, width, cap)) {
		const a = row[0].index, sub = sliceScore(score, a, row[row.length - 1].index), o = { theme, width, before: a ? meta[a - 1] : null, pxPerTick: cap };
		const blocks: Block[] = [];
		if (staff) blocks.push(await staff.renderStaffImage(sub, { ...o, fitRow: true, barX: mode === 'tab+staff' ? staff.barX(sub, width, PRINT_CAP) : undefined }));
		if (mode === 'tab' || mode === 'tab+staff') blocks.push(svgBlock(renderTab(sub, o)));
		if (mode === 'letter') blocks.push(svgBlock(renderLetter(sub, o)));
		out.push(blocks);
	}
	return out;
}

export async function toPdf(score: Score, mode: PdfMode, theme: Theme = 'dark'): Promise<Blob> {
	const [{ jsPDF }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
	const doc = new jsPDF({ unit: 'pt', format: 'a4' });
	const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 36, width = W - 2 * M, TITLE = 26;
	const c = COLORS[theme];
	const systems = await systemBlocks(score, mode, theme, width);
	const heights = systems.map((s) => s.reduce((a, b) => a + b.height + INNER, -INNER));
	const background = () => { doc.setFillColor(c.bg); doc.rect(0, 0, W, H, 'F'); };
	const pages = paginate(heights, H - 2 * M - TITLE, H - 2 * M);
	for (const [p, idx] of pages.entries()) {
		if (p) doc.addPage();
		background();
		let y = M;
		if (!p) { doc.setTextColor(c.fg); doc.setFontSize(18); doc.text(score.title, M, M + 14); y += TITLE; }
		for (const i of idx) {
			const scale = Math.min(1, (H - 2 * M) / heights[i]);
			for (const b of systems[i]) {
				const h = b.height * scale;
				if ('png' in b) doc.addImage(b.png, 'PNG', M, y, b.width * scale, h);
				else {
					const el = new DOMParser().parseFromString(b.svg, 'image/svg+xml').documentElement as unknown as Element;
					el.querySelectorAll('[data-event-id]').forEach((n) => n.remove()); // tap targets aren't printed
					await svg2pdf(el, doc, { x: M, y, width: width * scale, height: h });
				}
				y += h + INNER;
			}
			y += GAP - INNER;
		}
	}
	return doc.output('blob');
}
