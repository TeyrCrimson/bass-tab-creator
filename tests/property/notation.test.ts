// Property: tab <-> staff <-> letter conversions never lose a note (pitch, rhythm, tie, techniques, chord).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sounding, ticks, timeline, TECHNIQUES, TUNINGS, type Duration, type NoteEvent, type Score, type Technique } from '../../src/lib/model';
import { formatEvent, HARMONIC, MODES, parseEvent, pitchAt, type Mode } from '../../src/lib/model/token';
import { applyChange } from '../../src/lib/model/rebar';

const inst = (preset: string) => ({ strings: TUNINGS[preset].length, tuning: [...TUNINGS[preset]], preset });
const dur = fc.record({ base: fc.constantFrom(1, 2, 4, 8, 16, 32), dots: fc.constantFrom(0, 1), triplet: fc.boolean() })
	.map(({ base, dots, triplet }): Duration => ({ base: base as Duration['base'], ...(dots ? { dots: 1 as const } : {}), ...(triplet ? { tuplet: { n: 3, of: 2 } } : {}) }));
const plainTech = TECHNIQUES.filter((t) => t !== 'harmonic');

const event = (preset: string) => fc.record({
	strings: fc.uniqueArray(fc.integer({ min: 0, max: TUNINGS[preset].length - 1 }), { maxLength: 2 }),
	frets: fc.array(fc.integer({ min: 0, max: 24 }), { minLength: 2, maxLength: 2 }),
	harmonic: fc.boolean(),
	tech: fc.subarray(plainTech as Technique[], { maxLength: 2 }),
	dur, tie: fc.boolean(), chord: fc.option(fc.constantFrom('Am', 'C7', 'F#m7b5'), { nil: undefined })
}).map(({ strings, frets, harmonic, tech, dur, tie, chord }): NoteEvent => {
	const i = inst(preset);
	const notes = strings.map((string, k) => {
		const h = harmonic && strings.length === 1;
		const fret = h ? 12 : frets[k];
		const t = (h ? ['harmonic', ...tech] : tech) as Technique[];
		return { pitch: pitchAt(i, string, fret, t), string, fret, ...(t.length ? { tech: t } : {}) };
	});
	return { id: 'x', dur, notes, ...(tie && notes.length ? { tie: true } : {}), ...(chord ? { chord } : {}) };
});

const essence = (e: NoteEvent) => ({ dur: ticks(e.dur), tie: !!e.tie, chord: e.chord, notes: e.notes.map((n) => ({ pitch: n.pitch, tech: n.tech ?? [] })).sort((a, b) => a.pitch - b.pitch) });

describe('notation conversions', () => {
	for (const preset of ['4-standard', '5-standard', '6-standard']) {
		it(`never lose a note on ${preset}`, () => {
			fc.assert(fc.property(event(preset), fc.array(fc.constantFrom<Mode>(...MODES), { minLength: 2, maxLength: 6 }), (ev, path) => {
				const i = inst(preset);
				let cur = ev;
				for (const m of path) cur = parseEvent(formatEvent(cur, m, i), m, i);
				expect(essence(cur)).toEqual(essence(ev));
				for (const n of cur.notes) expect(n.tech?.includes('harmonic') ? i.tuning[n.string] + HARMONIC[n.fret] : i.tuning[n.string] + n.fret).toBe(n.pitch);
			}), { numRuns: 400 });
		});
	}
});

describe('re-barring', () => {
	it('never changes pitch or duration for any time signature', () => {
		const i = inst('4-standard');
		fc.assert(fc.property(fc.array(event('4-standard'), { minLength: 1, maxLength: 16 }), fc.constantFrom<[number, number]>([2, 4], [3, 4], [5, 4], [6, 8], [7, 8], [4, 4]), (evs, ts) => {
			const total = evs.reduce((a, e) => a + ticks(e.dur), 0);
			const s: Score = { version: 1, id: 's', title: 't', instrument: i, tempo: 100, timeSig: [4, 4], bars: [{ voices: [evs.map((e, k) => ({ ...e, id: `e${k}` }))] }] };
			s.bars[0].voices[0].push(...[]);
			const before = sounding(timeline(s)[0]).map((n) => [n.tick, n.length, n.notes.map((x) => x.pitch)]);
			const after = applyChange(s, 0, { timeSig: ts });
			expect(sounding(timeline(after)[0]).map((n) => [n.tick, n.length, n.notes.map((x) => x.pitch)])).toEqual(before);
			expect(after.bars.flatMap((b) => b.voices[0]).reduce((a, e) => a + ticks(e.dur), 0)).toBeGreaterThanOrEqual(total);
		}), { numRuns: 300 });
	});
});
