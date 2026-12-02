// Pitch -> string/fret. Rule (mirrored exactly in tools/transcribe/src/bass_transcribe/fret.py,
// checked by tools/transcribe/tests/fret_cases.json):
//   no previous note: lowest fret, ties -> lowest string
//   otherwise: minimise |fret - prev.fret|, then |string - prev.string|, then fret, then string
export interface Pos { string: number; fret: number }
export const MAX_FRET = 24;

export function positions(pitch: number, tuning: number[], maxFret = MAX_FRET): Pos[] {
	return tuning.flatMap((open, string) => {
		const fret = pitch - open;
		return fret >= 0 && fret <= maxFret ? [{ string, fret }] : [];
	});
}

export function place(pitch: number, tuning: number[], prev?: Pos | null, allowed?: (p: Pos) => boolean): Pos {
	const c = positions(pitch, tuning).filter((p) => !allowed || allowed(p));
	if (!c.length) throw new RangeError(`Pitch ${pitch} is out of range for this tuning`);
	const key = (p: Pos) => prev
		? [Math.abs(p.fret - prev.fret), Math.abs(p.string - prev.string), p.fret, p.string]
		: [p.fret, p.string, 0, 0];
	return c.reduce((a, b) => {
		const ka = key(a), kb = key(b);
		for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return kb[i] < ka[i] ? b : a;
		return a;
	});
}

/** Place a sequence, each note relative to the one before it. */
export function placeAll(pitches: number[], tuning: number[]): Pos[] {
	let prev: Pos | null = null;
	return pitches.map((p) => (prev = place(p, tuning, prev)));
}

/** Double-stops/chords: each note on its own string; lowest pitch first by the rule, backtracking if stuck. */
export function placeChord(pitches: number[], tuning: number[], prev?: Pos | null): Pos[] {
	const sorted = [...pitches].sort((a, b) => a - b);
	const go = (i: number, used: Pos[]): Pos[] | null => {
		if (i === sorted.length) return used;
		const anchor = used[used.length - 1] ?? prev;
		const free = positions(sorted[i], tuning).filter((p) => !used.some((u) => u.string === p.string));
		while (free.length) {
			const best = place(sorted[i], tuning, anchor, (p) => free.some((f) => f.string === p.string));
			const r = go(i + 1, [...used, best]);
			if (r) return r;
			free.splice(free.findIndex((f) => f.string === best.string), 1);
		}
		return null;
	};
	const r = go(0, []);
	if (!r) throw new RangeError(`Can't fit ${pitches.length} notes on separate strings`);
	return r;
}
