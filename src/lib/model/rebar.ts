// Time-sig / tempo / section changes apply from a bar onward. Time-sig changes re-bar the notes:
// events crossing a new barline are split into tied pieces, so pitch and total duration never change.
import { barMeta, barTicks, tempoTicks, ticks, uid, WHOLE, type Bar, type Duration, type NoteEvent, type Score, type Base } from './index';

const BASES: Base[] = [1, 2, 4, 8, 16, 32, 64];
const VALUES: { d: Duration; t: number }[] = BASES.flatMap((base) => [
	{ d: { base }, t: ticks({ base }) },
	{ d: { base, dots: 1 as const }, t: ticks({ base, dots: 1 }) },
	{ d: { base, tuplet: { n: 3, of: 2 } }, t: ticks({ base, tuplet: { n: 3, of: 2 } }) }
]).filter((v) => Number.isInteger(v.t)).sort((a, b) => b.t - a.t);

/** Fewest standard durations summing exactly to `t` ticks (coin-change DP). Any integer remainder the
 *  standard values can't reach becomes one 64th-based tuplet, so integer tick counts always decompose. */
export function decompose(t: number): Duration[] | null {
	if (!Number.isInteger(t) || t < 0) return null; // ponytail: fractional ticks (e.g. 7:4 tuplets) aren't split
	const best: (number[] | null)[] = [[]];
	for (let x = 1; x <= t; x++) {
		best[x] = null;
		for (let i = 0; i < VALUES.length; i++) {
			const prev = VALUES[i].t <= x ? best[x - VALUES[i].t] : null;
			if (prev && (!best[x] || prev.length + 1 < best[x]!.length)) best[x] = [...prev, i];
		}
	}
	const pick = (x: number) => best[x]!.map((i) => structuredClone(VALUES[i].d));
	if (best[t]) return pick(t).sort((a, b) => ticks(b) - ticks(a));
	const r = t % 30, g = gcd(r, 30);
	return [...pick(t - r), { base: 64, tuplet: { n: 30 / g, of: r / g } }];
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export interface Change { timeSig?: [number, number]; tempo?: number; section?: string }

export function applyChange(score: Score, from: number, change: Change): Score {
	const s = structuredClone(score);
	const bar = s.bars[from];
	if (change.tempo !== undefined) bar.tempo = change.tempo;
	if (change.section !== undefined) bar.section = change.section || undefined;
	if (change.timeSig) {
		const meta = barMeta(s);
		let end = from + 1;
		while (end < s.bars.length && !s.bars[end].timeSig) end++;
		// The tempo number counts a different note in 6/8 or 2/2 than in 4/4 (see tempoTicks), so a change
		// of beat unit converts the number to keep the real speed; the next region keeps its own speed too.
		const was = tempoTicks(meta[from].timeSig), now = tempoTicks(change.timeSig);
		if (change.tempo === undefined && was !== now) {
			bar.tempo = Math.round(((meta[from].tempo * was) / now) * 100) / 100;
			if (end < s.bars.length && s.bars[end].tempo === undefined) s.bars[end].tempo = meta[end].tempo;
		}
		bar.timeSig = change.timeSig;
		s.bars.splice(from, end - from, ...repack(s, from, end, change.timeSig));
	}
	return s;
}

function repack(s: Score, from: number, end: number, ts: [number, number]): Bar[] {
	const meta = barMeta(s);
	const len = barTicks(ts);
	const old = s.bars.slice(from, end);
	const regionStart = meta[from].start;
	const voices = Math.max(...old.map((b) => b.voices.length));
	const packed = Array.from({ length: voices }, (_, v) => pour(old.flatMap((b) => b.voices[v] ?? []), len));
	const count = Math.max(1, ...packed.map((p) => p.length));
	const bars: Bar[] = Array.from({ length: count }, (_, i) => ({
		voices: packed.map((p) => p[i] ?? fill([], len))
	}));
	bars[0].timeSig = ts;
	old.forEach((b, i) => {
		const target = bars[Math.min(count - 1, Math.floor((meta[from + i].start - regionStart) / len))];
		if (b.tempo !== undefined && i > 0) target.tempo = b.tempo;
		if (b.tempo !== undefined && i === 0) bars[0].tempo = b.tempo;
		if (b.section) target.section ??= b.section;
		if (b.repeatStart) target.repeatStart = true;
		if (b.repeatEnd) target.repeatEnd = b.repeatEnd;
		if (b.ending) target.ending = b.ending;
	});
	return bars;
}

function fill(events: NoteEvent[], rest: number): NoteEvent[] {
	for (const dur of rest > 0 ? decompose(rest) ?? [] : []) events.push({ id: uid(), dur, notes: [] });
	return events;
}

/** Pour a voice's events into bars of `len` ticks, splitting into tied pieces at barlines. */
function pour(events: NoteEvent[], len: number): NoteEvent[][] {
	const bars: NoteEvent[][] = [[]];
	let pos = 0;
	const push = (ev: NoteEvent, t: number) => {
		bars[bars.length - 1].push(ev);
		pos += t;
		if (pos >= len) { pos -= len; bars.push([]); }
	};
	for (const ev of events) {
		const t = ticks(ev.dur);
		if (pos + t <= len) { push(ev, t); continue; }
		const pieces = splitAt(t, len - pos, len);
		if (!pieces) { push(ev, t); continue; } // ponytail: unsplittable remainder overflows the bar, duration kept
		pieces.forEach((dur, k) => {
			const last = k === pieces.length - 1;
			push({ ...structuredClone(ev), id: k ? `${ev.id}~${k}` : ev.id, dur, chord: k ? undefined : ev.chord,
				tie: ev.notes.length ? (last ? ev.tie : true) : undefined }, ticks(dur));
		});
	}
	if (!bars[bars.length - 1].length) bars.pop();
	if (pos > 0) fill(bars[bars.length - 1], len - pos);
	return bars.length ? bars : [fill([], len)];
}

/** Cut `t` ticks at `first`, then at every `len`; null if any piece has no exact standard duration. */
function splitAt(t: number, first: number, len: number): Duration[] | null {
	const out: Duration[] = [];
	for (let left = t, room = first; left > 0; room = len) {
		const d = decompose(Math.min(room, left));
		if (!d) return null;
		out.push(...d);
		left -= Math.min(room, left);
	}
	return out;
}

export const WHOLE_TICKS = WHOLE;

const restsFor = (t: number): NoteEvent[] => (decompose(t) ?? []).map((dur) => ({ id: uid(), dur, notes: [] }));
export const emptyBar = (len: number): Bar => ({ voices: [restsFor(len)] });

/** Overwrite-mode entry: `ev` replaces rests from (bar, index) on; overflow re-bars into tied pieces. */
export function insertEvent(score: Score, bar: number, index: number, ev: NoteEvent): { score: Score; bar: number; index: number } {
	let s = structuredClone(score);
	const meta = barMeta(s);
	while (bar >= s.bars.length) s.bars.push(emptyBar(meta[meta.length - 1].length));
	const voice = s.bars[bar].voices[0];
	const t = ticks(ev.dur);
	let consumed = 0, k = index;
	while (k < voice.length && consumed < t && !voice[k].notes.length) consumed += ticks(voice[k++].dur);
	voice.splice(index, k - index, ev, ...(consumed > t ? restsFor(consumed - t) : []));
	const m = barMeta(s)[bar];
	if (voice.reduce((a, e) => a + ticks(e.dur), 0) > m.length) {
		const explicit = s.bars[bar].timeSig;
		s = applyChange(s, bar, { timeSig: m.timeSig });
		if (!explicit) delete s.bars[bar].timeSig;
	}
	// cursor: just after the inserted event (or its last tied piece)
	let cb = 0, ci = 0;
	s.bars.forEach((b, i) => b.voices[0].forEach((e, j) => { if (e.id === ev.id || e.id.startsWith(ev.id + '~')) { cb = i; ci = j + 1; } }));
	if (ci >= s.bars[cb].voices[0].length) { cb++; ci = 0; }
	if (cb >= s.bars.length) s.bars.push(emptyBar(barMeta(s)[s.bars.length - 1].length));
	return { score: s, bar: cb, index: ci };
}

/** Turn an event into a rest of the same length (notes never shift). */
export function clearEvent(score: Score, id: string): Score {
	const s = structuredClone(score);
	for (const b of s.bars) for (const v of b.voices) for (const e of v) if (e.id === id) { e.notes = []; delete e.tie; delete e.chord; }
	return s;
}
