// Score model: the single source of truth every notation, audio path and export reads from.
export const SCHEMA_VERSION = 1 as const;
export const PPQ = 480;
export const WHOLE = PPQ * 4;

export type Base = 1 | 2 | 4 | 8 | 16 | 32 | 64;
export interface Duration {
	base: Base;
	dots?: 0 | 1 | 2;
	/** n notes in the time of `of` (triplet = {n:3, of:2}) */
	tuplet?: { n: number; of: number };
}
export const TECHNIQUES = [
	'slide', 'slide-in', 'hammer', 'pull', 'dead', 'ghost', 'harmonic',
	'slap', 'pop', 'mute', 'staccato', 'accent'
] as const;
export type Technique = (typeof TECHNIQUES)[number];

/** pitch is the sounding MIDI pitch; string 0 = lowest string. Harmonics keep the node fret (5/7/12). */
export interface Note { pitch: number; string: number; fret: number; tech?: Technique[] }
/** notes: [] is a rest; tie = tied into the next event (same pitches). */
export interface NoteEvent { id: string; dur: Duration; notes: Note[]; tie?: boolean; chord?: string }
export interface Bar {
	voices: NoteEvent[][];
	timeSig?: [number, number];
	tempo?: number;
	section?: string;
	repeatStart?: boolean;
	/** total number of passes through the repeated block (2 = play twice) */
	repeatEnd?: number;
	/** this bar belongs to the listed volta endings */
	ending?: number[];
}
export interface Instrument { strings: number; tuning: number[]; preset?: string }
export interface Score {
	version: typeof SCHEMA_VERSION;
	id: string;
	title: string;
	description?: string;
	instrument: Instrument;
	tempo: number;
	timeSig: [number, number];
	bars: Bar[];
	updated?: number;
}

export const TUNINGS: Record<string, number[]> = {
	'4-standard': [28, 33, 38, 43],
	'4-drop-d': [26, 33, 38, 43],
	'4-half-down': [27, 32, 37, 42],
	'5-standard': [23, 28, 33, 38, 43],
	'5-high-c': [28, 33, 38, 43, 48],
	'6-standard': [23, 28, 33, 38, 43, 48]
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export function ticks(d: Duration): number {
	let t = WHOLE / d.base;
	let add = t;
	for (let k = 0; k < (d.dots ?? 0); k++) t += add /= 2;
	return d.tuplet ? (t * d.tuplet.of) / d.tuplet.n : t;
}
export const barTicks = ([n, d]: [number, number]) => (n * WHOLE) / d;
/** 6/8, 9/8, 12/8...: felt in dotted-quarter beats. */
export const isCompound = ([n, d]: [number, number]) => d === 8 && n % 3 === 0 && n > 3;
/** Ticks per counted beat: a dotted quarter in compound meters, otherwise the denominator's note. */
export const beatTicks = (ts: [number, number]) => (WHOLE / ts[1]) * (isCompound(ts) ? 3 : 1);
/** What the tempo number counts, as players read it: dotted quarters in compound meters (6/8, 12/8),
 *  half notes in x/2 (cut time), whole notes in x/1, quarter notes otherwise. */
export const tempoTicks = (ts: [number, number]) => (isCompound(ts) ? PPQ * 1.5 : ts[1] <= 2 ? WHOLE / ts[1] : PPQ);
export const secondsPerTick = (m: { tempo: number; timeSig: [number, number] }) => 60 / m.tempo / tempoTicks(m.timeSig);
/** Screen symbol for the tempo unit; print and ASCII use q / q. / h / w. */
export const tempoUnit = (ts: [number, number]) => ({ [PPQ]: '♩', [PPQ * 1.5]: '♩.', [WHOLE / 2]: '𝅗𝅥', [WHOLE]: '𝅝' })[tempoTicks(ts)]!;
export const tempoUnitAscii = (ts: [number, number]) => ({ [PPQ]: 'q', [PPQ * 1.5]: 'q.', [WHOLE / 2]: 'h', [WHOLE]: 'w' })[tempoTicks(ts)]!;

export interface BarMeta { timeSig: [number, number]; tempo: number; start: number; length: number }
/** Effective time signature / tempo of every bar; changes carry forward from the bar they are set on. */
export function barMeta(score: Score): BarMeta[] {
	let ts = score.timeSig, tempo = score.tempo, start = 0;
	return score.bars.map((b) => {
		ts = b.timeSig ?? ts;
		tempo = b.tempo ?? tempo;
		const m = { timeSig: ts, tempo, start, length: barTicks(ts) };
		start += m.length;
		return m;
	});
}

/** Bar indices in playback order, following repeats and volta endings. */
export function playOrder(bars: Bar[]): number[] {
	const order: number[] = [];
	let i = 0, repStart = 0, pass = 1;
	const exhausted = new Set<number>();
	while (i < bars.length) {
		const b = bars[i];
		if (b.repeatStart && repStart !== i) { repStart = i; pass = 1; }
		if (b.ending && !b.ending.includes(pass)) { i++; continue; }
		order.push(i);
		if (b.repeatEnd && !exhausted.has(i)) {
			if (pass < b.repeatEnd) { pass++; i = repStart; continue; }
			exhausted.add(i);
			repStart = i + 1;
			pass = 1;
		}
		i++;
	}
	return order;
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const pitchName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
export function parsePitch(s: string): number {
	const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(s.trim());
	if (!m) throw new SyntaxError(`Not a pitch: ${s}`);
	const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase() as 'C'];
	return pc + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

export function newScore(title = 'Untitled', preset = '4-standard'): Score {
	return {
		version: SCHEMA_VERSION, id: uid(), title,
		instrument: { strings: TUNINGS[preset].length, tuning: [...TUNINGS[preset]], preset },
		tempo: 100, timeSig: [4, 4],
		bars: [{ voices: [[{ id: uid(), dur: { base: 1 }, notes: [] }]] }]
	};
}

/** Bars a..b as a standalone score (time signature and tempo made explicit on its first bar). */
export function sliceScore(score: Score, a: number, b: number): Score {
	const m = barMeta(score)[a];
	const bars = structuredClone(score.bars.slice(a, b + 1));
	bars[0] = { ...bars[0], timeSig: m.timeSig, tempo: m.tempo };
	return { ...score, bars, timeSig: m.timeSig, tempo: m.tempo };
}

/** Sounding notes with absolute tick positions: ties merged, rests dropped. Used by audio and tests. */
export interface Sounding { tick: number; length: number; notes: Note[]; eventId: string; bar: number }
export function sounding(events: { tick: number; ev: NoteEvent; bar: number }[]): Sounding[] {
	const out: Sounding[] = [];
	let open: Sounding | null = null;
	for (const { tick, ev, bar } of events) {
		const len = ticks(ev.dur);
		if (open && ev.notes.length) open.length += len;
		else if (ev.notes.length) out.push((open = { tick, length: len, notes: ev.notes, eventId: ev.id, bar }));
		if (!ev.tie || !ev.notes.length) open = null;
	}
	return out;
}
/** Every voice of every bar laid out on the (unrepeated) score timeline. */
export function timeline(score: Score, voice?: number) {
	const meta = barMeta(score);
	const voices = Math.max(1, ...score.bars.map((b) => b.voices.length));
	return Array.from({ length: voices }, (_, v) => {
		const evs: { tick: number; ev: NoteEvent; bar: number }[] = [];
		score.bars.forEach((b, i) => {
			let t = meta[i].start;
			for (const ev of b.voices[v] ?? []) { evs.push({ tick: t, ev, bar: i }); t += ticks(ev.dur); }
		});
		return evs;
	}).filter((_, v) => voice === undefined || v === voice);
}
