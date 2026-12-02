import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { place, placeAll, placeChord, positions } from '../../src/lib/model/fret';

// Shared with tools/transcribe (fret.py), so both implementations place notes identically.
const cases = JSON.parse(readFileSync('tools/transcribe/tests/fret_cases.json', 'utf8')) as { name: string; tuning: number[]; pitches: number[]; expected: [number, number][] }[];

describe('fret placement (shared fixture)', () => {
	it.each(cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
		expect(placeAll(c.pitches, c.tuning).map((p) => [p.string, p.fret])).toEqual(c.expected);
	});
});

describe('fret placement', () => {
	const T = [28, 33, 38, 43];
	it('lists every position', () => expect(positions(43, T)).toEqual([{ string: 0, fret: 15 }, { string: 1, fret: 10 }, { string: 2, fret: 5 }, { string: 3, fret: 0 }]));
	it('picks the position nearest the previous note', () => expect(place(45, T, { string: 0, fret: 12 })).toEqual({ string: 1, fret: 12 }));
	it('rejects out-of-range pitches', () => expect(() => place(20, T)).toThrow(RangeError));
	it('puts chord notes on distinct strings', () => {
		const p = placeChord([33, 45], T);
		expect(new Set(p.map((x) => x.string)).size).toBe(2);
	});
});
