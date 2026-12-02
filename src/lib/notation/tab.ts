// Tab notation: SVG render (shared layout used by letter.ts) + "string:fret" input.
import { barMeta, pitchName, ticks, tempoUnit, type NoteEvent, type Score } from '$lib/model';
import { formatEvent, parseEvent } from '$lib/model/token';
import type { Pos } from '$lib/model/fret';

export type Theme = 'dark' | 'light';
export const COLORS = {
	dark: { bg: '#111418', fg: '#e8eaed', dim: '#a8b0ba', accent: '#7cc4ff', sel: '#ffb347' },
	light: { bg: '#ffffff', fg: '#111418', dim: '#4a5360', accent: '#0b5cad', sel: '#b35900' }
};
export interface RenderOpts {
	theme?: Theme; width?: number; selected?: string | null; playing?: string | null;
	/** meta of the bar before this (sliced) score, so a continuing system doesn't repeat time sig/tempo */
	before?: { timeSig: [number, number]; tempo: number } | null;
	/** staff only: fit every bar on one row */
	fitRow?: boolean;
	/** staff only: bar x/width to align with a tab system drawn below */
	barX?: { x: number; w: number }[];
	/** horizontal zoom cap (px per tick); staff+tab uses more room */
	pxPerTick?: number;
}
export interface Placed { ev: NoteEvent; x: number; bar: number }
export interface LaidBar { index: number; x: number; w: number; events: Placed[] }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export { esc };

/** Bars into rows; each bar gets width proportional to its length, events placed by tick. */
export function layout(score: Score, width: number, cap = 0.09): LaidBar[][] {
	const meta = barMeta(score);
	const pxPerTick = Math.min(cap, (width - 40) / 1920);
	const rows: LaidBar[][] = [[]];
	let x = 30;
	score.bars.forEach((bar, i) => {
		const w = Math.max(60, meta[i].length * pxPerTick + 24);
		if (x + w > width - 4 && rows[rows.length - 1].length) { rows.push([]); x = 30; }
		const events: Placed[] = [];
		bar.voices.forEach((voice) => {
			let t = 0;
			for (const ev of voice) { events.push({ ev, x: x + 14 + t * pxPerTick, bar: i }); t += ticks(ev.dur); }
		});
		rows[rows.length - 1].push({ index: i, x, w, events });
		x += w;
	});
	return rows;
}

const techMark: Record<string, string> = {
	slide: '/', 'slide-in': '↗', hammer: 'h', pull: 'p', ghost: '( )', harmonic: '◇', slap: 'T', pop: 'P',
	mute: 'PM', staccato: '·', accent: '>'
};

/** Shared bar furniture: section names, chord symbols, repeats, endings, time signatures. */
export function furniture(score: Score, b: LaidBar, top: number, bottom: number, c: (typeof COLORS)['dark'], before?: RenderOpts['before']) {
	const bar = score.bars[b.index];
	const meta = barMeta(score)[b.index];
	let s = `<line x1="${b.x + b.w}" y1="${top}" x2="${b.x + b.w}" y2="${bottom}" stroke="${c.fg}"/>`;
	if (bar.repeatStart) s += `<rect x="${b.x}" y="${top}" width="3" height="${bottom - top}" fill="${c.fg}"/><text x="${b.x + 6}" y="${(top + bottom) / 2 + 4}" fill="${c.fg}" font-size="14">:</text>`;
	if (bar.repeatEnd) s += `<rect x="${b.x + b.w - 3}" y="${top}" width="3" height="${bottom - top}" fill="${c.fg}"/><text x="${b.x + b.w - 10}" y="${(top + bottom) / 2 + 4}" fill="${c.fg}" font-size="14">:</text><text x="${b.x + b.w - 22}" y="${top - 4}" fill="${c.dim}" font-size="11">×${bar.repeatEnd}</text>`;
	if (bar.ending) s += `<path d="M${b.x + 2} ${top - 18} v-8 h${b.w - 8}" stroke="${c.fg}" fill="none"/><text x="${b.x + 6}" y="${top - 12}" fill="${c.fg}" font-size="11">${bar.ending.join(',')}.</text>`;
	if (bar.section) s += `<text x="${b.x}" y="${top - 30}" fill="${c.accent}" font-size="13" font-weight="bold">${esc(bar.section)}</text>`;
	const prev = b.index ? barMeta(score)[b.index - 1] : before;
	if (!prev || prev.timeSig.join() !== meta.timeSig.join()) s += `<text x="${b.x + 2}" y="${bottom + 14}" fill="${c.dim}" font-size="11">${meta.timeSig.join('/')}</text>`;
	if (!prev || prev.tempo !== meta.tempo || tempoUnit(prev.timeSig) !== tempoUnit(meta.timeSig)) s += `<text x="${b.x + 30}" y="${bottom + 14}" fill="${c.dim}" font-size="11">${tempoUnit(meta.timeSig)}=${meta.tempo}</text>`;
	return s;
}

/** The tap/focus target for an event: a transparent labelled rect; the drawn glyphs sit beside it. */
export const hitArea = (ev: NoteEvent, score: Score, x: number, y: number, w: number, h: number) =>
	`<rect data-event-id="${ev.id}" role="button" tabindex="0" aria-label="${esc(eventLabel(ev, score))}" x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent" stroke="none"/>`;

export function eventLabel(ev: NoteEvent, score: Score) {
	return ev.notes.length ? `${ev.notes.map((n) => pitchName(n.pitch)).join(' ')} ${formatEvent(ev, 'tab', score.instrument)}` : `rest ${formatEvent(ev, 'tab', score.instrument)}`;
}

export function renderTab(score: Score, o: RenderOpts = {}): string {
	const c = COLORS[o.theme ?? 'dark'], width = o.width ?? 360, n = score.instrument.strings, gap = 14;
	const rows = layout(score, width, o.pxPerTick), rowH = n * gap + 80;
	const names = score.instrument.tuning.map((p) => pitchName(p).replace(/-?\d+$/, ''));
	let body = '';
	rows.forEach((row, r) => {
		const top = r * rowH + 48, bottom = top + (n - 1) * gap;
		for (let s = 0; s < n; s++) {
			const y = top + (n - 1 - s) * gap;
			body += `<line x1="22" y1="${y}" x2="${row[row.length - 1].x + row[row.length - 1].w}" y2="${y}" stroke="${c.dim}"/><text x="4" y="${y + 4}" fill="${c.dim}" font-size="11">${names[s]}</text>`;
		}
		for (const b of row) {
			body += furniture(score, b, top, bottom, c, o.before);
			for (const { ev, x } of b.events) {
				const col = ev.id === o.playing ? c.sel : ev.id === o.selected ? c.accent : c.fg;
				let g = `<g class="ev">${hitArea(ev, score, x - 9, top - 10, 22, bottom - top + 20)}<g aria-hidden="true" pointer-events="none">`;
				if (ev.chord) g += `<text x="${x - 4}" y="${top - 16}" fill="${c.accent}" font-size="12">${esc(ev.chord)}</text>`;
				if (!ev.notes.length) g += `<text x="${x - 2}" y="${bottom + 28}" fill="${c.dim}" font-size="12">𝄽</text>`;
				for (const nt of ev.notes) {
					const y = top + (n - 1 - nt.string) * gap;
					const label = nt.tech?.includes('dead') ? 'x' : nt.tech?.includes('harmonic') ? `<${nt.fret}>` : nt.tech?.includes('ghost') ? `(${nt.fret})` : String(nt.fret);
					g += `<rect x="${x - 4}" y="${y - 6}" width="${label.length * 7 + 2}" height="12" fill="${c.bg}"/><text x="${x - 3}" y="${y + 4}" fill="${col}" font-size="12" font-family="monospace">${esc(label)}</text>`;
					const marks = (nt.tech ?? []).filter((t) => !['dead', 'ghost', 'harmonic'].includes(t)).map((t) => techMark[t]).join(' ');
					if (marks) g += `<text x="${x - 2}" y="${bottom + 28}" fill="${c.dim}" font-size="10">${esc(marks)}</text>`;
				}
				if (ev.tie) g += `<path d="M${x + 6} ${bottom + 6} q8 6 16 0" stroke="${c.dim}" fill="none"/>`;
				body += g + '</g></g>';
			}
		}
	});
	return svg(width, rows.length * rowH + 10, c.bg, body, `${score.title} tab`);
}

export const svg = (w: number, h: number, bg: string, body: string, label: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="group" aria-label="${esc(label)}" font-family="system-ui, sans-serif"><rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;

export const parseTab = (token: string, score: Score) => parseEvent(token, 'tab', score.instrument);
export const formatTab = (ev: NoteEvent, score: Score) => formatEvent(ev, 'tab', score.instrument);
export type { Pos };
