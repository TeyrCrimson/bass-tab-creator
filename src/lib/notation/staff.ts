// Standard notation (bass clef) via VexFlow, loaded lazily so it stays out of the initial bundle.
// Input uses scientific pitch ("A1/8"); the fretboard position is chosen by fret.ts.
import { barMeta, isCompound, pitchName, sliceScore, tempoUnitAscii, type NoteEvent, type Score } from '$lib/model';
import { formatEvent, parseEvent } from '$lib/model/token';
import type { Pos } from '$lib/model/fret';
import { COLORS, hitArea, layout, renderTab, type RenderOpts } from './tab';

const VF_DUR: Record<number, string> = { 1: 'w', 2: 'h', 4: 'q', 8: '8', 16: '16', 32: '32', 64: '64' };
const ARTIC: Record<string, string> = { accent: 'a>', staccato: 'a.' };
const ABBR: Record<string, string> = { slide: 'sl.', 'slide-in': '↗', hammer: 'H', pull: 'P', ghost: '( )', harmonic: 'harm.', slap: 'T', pop: 'P', mute: 'P.M.' };

const SCALE = 3;

/** Draw with VexFlow into an SVG host, or into `canvas` (used for print: canvas text uses the page's Bravura font). */
async function draw(score: Score, o: RenderOpts, canvas?: HTMLCanvasElement) {
	const VF = await import('vexflow/bravura');
	const { Renderer, Stave, StaveNote, Formatter, Accidental, Dot, Tuplet, StaveTie, Annotation, Articulation, Beam, Fraction } = VF;
	const c = COLORS[o.theme ?? 'dark'], width = o.width ?? 360;
	const meta = barMeta(score);
	const host = canvas ?? document.createElement('div');
	const barW = o.fitRow ? (width - 10) / score.bars.length : Math.max(160, Math.min(320, width - 20));
	const perRow = o.fitRow ? score.bars.length : Math.max(1, Math.floor((width - 10) / barW));
	const rows = Math.ceil(score.bars.length / perRow), rowH = 150, height = rows * rowH + 20;
	const renderer = new Renderer(host as HTMLDivElement, canvas ? Renderer.Backends.CANVAS : Renderer.Backends.SVG);
	renderer.resize(width, height);
	const ctx = renderer.getContext();
	if (canvas) {
		canvas.width = width * SCALE;
		canvas.height = height * SCALE;
		const g = canvas.getContext('2d')!;
		g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
		g.fillStyle = c.bg;
		g.fillRect(0, 0, width, height);
	}
	ctx.setFillStyle(c.fg);
	ctx.setStrokeStyle(c.fg);
	const elements: [NoteEvent, InstanceType<typeof StaveNote>][] = [];
	score.bars.forEach((bar, i) => {
		const col = i % perRow, row = Math.floor(i / perRow);
		const stave = o.barX ? new Stave(o.barX[i].x, 30, o.barX[i].w) : new Stave(5 + col * barW, 30 + row * rowH, barW);
		if (col === 0) stave.addClef('bass');
		const prev = i ? meta[i - 1] : o.before;
		if (!prev || prev.timeSig.join() !== meta[i].timeSig.join()) stave.addTimeSignature(meta[i].timeSig.join('/'));
		if (bar.section) stave.setSection(bar.section, 0);
		const unit = tempoUnitAscii(meta[i].timeSig);
		if (!prev || prev.tempo !== meta[i].tempo || tempoUnitAscii(prev.timeSig) !== unit)
			stave.setTempo({ duration: unit[0], dots: unit.endsWith('.') ? 1 : 0, bpm: meta[i].tempo }, -20);
		if (bar.repeatStart) stave.setBegBarType(VF.Barline.type.REPEAT_BEGIN);
		if (bar.repeatEnd) stave.setEndBarType(VF.Barline.type.REPEAT_END);
		if (bar.ending) stave.setVoltaType(VF.VoltaType.BEGIN_END, `${bar.ending.join(',')}.`, -5);
		stave.setContext(ctx).draw();
		const notes = bar.voices.flatMap((voice, v) => voice.map((ev) => {
			const rest = !ev.notes.length;
			const keys = rest ? ['d/3'] : [...ev.notes].sort((a, b) => a.pitch - b.pitch).map((n) => {
				const nm = pitchName(n.pitch);
				return `${nm.slice(0, -1).toLowerCase()}/${nm.slice(-1)}`;
			});
			const sn = new StaveNote({ clef: 'bass', keys, duration: VF_DUR[ev.dur.base] + 'd'.repeat(ev.dur.dots ?? 0) + (rest ? 'r' : ''), stemDirection: v ? -1 : 1 });
			if (ev.dur.dots) Dot.buildAndAttach([sn], { all: true });
			keys.forEach((k, idx) => k.includes('#') && sn.addModifier(new Accidental('#'), idx));
			const techs = [...new Set(ev.notes.flatMap((n) => n.tech ?? []))];
			for (const t of techs) {
				if (ARTIC[t]) sn.addModifier(new Articulation(ARTIC[t]), 0);
				else if (ABBR[t]) sn.addModifier(new Annotation(ABBR[t]).setVerticalJustification(Annotation.VerticalJustify.BOTTOM), 0);
			}
			if (ev.notes.some((n) => n.tech?.includes('dead'))) sn.addModifier(new Annotation('x'), 0);
			if (ev.chord) sn.addModifier(new Annotation(ev.chord).setVerticalJustification(Annotation.VerticalJustify.TOP), 0);
			const col = ev.id === o.playing ? c.sel : ev.id === o.selected ? c.accent : c.fg;
			sn.setStyle({ fillStyle: col, strokeStyle: col });
			elements.push([ev, sn]);
			return { ev, sn };
		}));
		const tuplets: InstanceType<typeof Tuplet>[] = [];
		let group: typeof notes = [];
		const flush = () => {
			if (group.length) {
				const t = group[0].ev.dur.tuplet!;
				tuplets.push(new Tuplet(group.map((g) => g.sn), { numNotes: t.n, notesOccupied: t.of }));
			}
			group = [];
		};
		for (const n of notes) {
			const t = n.ev.dur.tuplet;
			if (t && group.length && group.length < t.n) group.push(n);
			else { flush(); if (t) group.push(n); }
		}
		flush();
		const beat = isCompound(meta[i].timeSig) ? new Fraction(3, 8) : new Fraction(1, 4);
		const beams = Beam.generateBeams(notes.filter((n) => !bar.voices[1]?.includes(n.ev)).map((n) => n.sn), { groups: [beat] });
		Formatter.FormatAndDraw(ctx, stave, notes.map((n) => n.sn));
		beams.forEach((b) => b.setContext(ctx).draw());
		tuplets.forEach((t) => t.setContext(ctx).draw());
		notes.forEach((n, k) => {
			const next = notes[k + 1];
			if (n.ev.tie && next?.ev.notes.length)
				new StaveTie({ firstNote: n.sn, lastNote: next.sn, firstIndexes: [0], lastIndexes: [0] }).setContext(ctx).draw();
		});
	});
	return { host, elements, width, height };
}

export async function renderStaff(score: Score, o: RenderOpts = {}): Promise<string> {
	const c = COLORS[o.theme ?? 'dark'];
	const { host, elements } = await draw(score, o);
	const out = host.querySelector('svg')!;
	out.removeAttribute('pointer-events');
	// tap/focus targets: a labelled transparent rect over each note (glyph text stays decorative)
	out.insertAdjacentHTML('beforeend', elements.map(([ev, sn]) => {
		const bb = sn.getBoundingBox();
		return hitArea(ev, score, bb.getX() - 4, bb.getY() - 4, Math.max(20, bb.getW() + 8), Math.max(44, bb.getH() + 8));
	}).join(''));
	out.setAttribute('role', 'group');
	out.setAttribute('aria-label', `${score.title} standard notation`);
	out.style.background = c.bg;
	return out.outerHTML;
}

/** Print version: a 3x PNG, because PDF converters can't embed VexFlow's Bravura glyph font. */
export async function renderStaffImage(score: Score, o: RenderOpts = {}): Promise<{ png: string; width: number; height: number }> {
	await Promise.all([document.fonts.load('30px Bravura'), document.fonts.load('12px Academico')]); // request, not just wait
	const canvas = document.createElement('canvas');
	const { width, height } = await draw(score, o, canvas);
	return { png: canvas.toDataURL('image/png'), width, height };
}

/** Staff+tab gets more room per tick, and the staff's bars sit exactly over the tab's. */
export const SPACIOUS = 0.13;
export const barX = (sub: Score, width: number, cap = SPACIOUS) => layout(sub, width, cap)[0].map((b) => ({ x: b.x, w: b.w }));

/** Staff above tab, system by system (same bars per system), as standalone SVG blocks. */
export async function staffTabSystems(score: Score, o: RenderOpts = {}): Promise<string[][]> {
	const meta = barMeta(score), out: string[][] = [];
	for (const row of layout(score, o.width ?? 360, SPACIOUS)) {
		const a = row[0].index, b = row[row.length - 1].index, sub = sliceScore(score, a, b), before = a ? meta[a - 1] : null;
		const t = { ...o, before, pxPerTick: SPACIOUS };
		out.push([await renderStaff(sub, { ...t, fitRow: true, barX: barX(sub, t.width ?? 360) }), renderTab(sub, t)]);
	}
	return out;
}

export const parseStaff = (token: string, score: Score, prev?: Pos | null) => parseEvent(token, 'staff', score.instrument, prev);
export const formatStaff = (ev: NoteEvent, score: Score) => formatEvent(ev, 'staff', score.instrument);
