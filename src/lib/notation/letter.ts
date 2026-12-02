// Letter notation: note names laid out in time (same layout as tab), with the rhythm value under each.
import type { NoteEvent, Score } from '$lib/model';
import { pitchName } from '$lib/model';
import { formatDur, formatEvent, parseEvent } from '$lib/model/token';
import type { Pos } from '$lib/model/fret';
import { COLORS, esc, furniture, hitArea, layout, svg, type RenderOpts } from './tab';

export function renderLetter(score: Score, o: RenderOpts = {}): string {
	const c = COLORS[o.theme ?? 'dark'], width = o.width ?? 360;
	const rows = layout(score, width, o.pxPerTick), rowH = 110;
	let body = '';
	rows.forEach((row, r) => {
		const top = r * rowH + 48, bottom = top + 40;
		body += `<line x1="22" y1="${bottom}" x2="${row[row.length - 1].x + row[row.length - 1].w}" y2="${bottom}" stroke="${c.dim}"/>`;
		for (const b of row) {
			body += furniture(score, b, top, bottom, c, o.before);
			for (const { ev, x } of b.events) {
				const col = ev.id === o.playing ? c.sel : ev.id === o.selected ? c.accent : c.fg;
				let g = `<g class="ev">${hitArea(ev, score, x - 8, top - 8, 24, 56)}<g aria-hidden="true" pointer-events="none">`;
				if (ev.chord) g += `<text x="${x - 4}" y="${top - 16}" fill="${c.accent}" font-size="12">${esc(ev.chord)}</text>`;
				const names = ev.notes.length ? [...ev.notes].sort((a, b) => b.pitch - a.pitch).map((n) => pitchName(n.pitch) + (n.tech?.length ? '*' : '')) : ['–'];
				names.forEach((nm, k) => (g += `<text x="${x - 4}" y="${top + 12 + k * 14}" fill="${col}" font-size="13" font-weight="600">${esc(nm)}</text>`));
				g += `<text x="${x - 3}" y="${bottom + 26}" fill="${c.dim}" font-size="10">${formatDur(ev.dur)}${ev.tie ? '~' : ''}</text></g></g>`;
				body += g;
			}
		}
	});
	return svg(width, rows.length * rowH + 10, c.bg, body, `${score.title} letter notation`);
}

export const parseLetter = (token: string, score: Score, prev?: Pos | null) => parseEvent(token, 'letter', score.instrument, prev);
export const formatLetter = (ev: NoteEvent, score: Score) => formatEvent(ev, 'letter', score.instrument);
