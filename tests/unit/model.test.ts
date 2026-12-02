import { describe, expect, it } from 'vitest';
import { barMeta, newScore, parsePitch, pitchName, playOrder, sounding, ticks, timeline, type Bar } from '../../src/lib/model';
import { lesson } from './helpers';

describe('durations', () => {
	it('computes ticks for dots and tuplets', () => {
		expect(ticks({ base: 4 })).toBe(480);
		expect(ticks({ base: 4, dots: 1 })).toBe(720);
		expect(ticks({ base: 8, dots: 2 })).toBe(420);
		expect(ticks({ base: 8, tuplet: { n: 3, of: 2 } })).toBe(160);
		expect(ticks({ base: 16, tuplet: { n: 5, of: 4 } })).toBe(96);
	});
});

describe('pitch names', () => {
	it('round-trips', () => {
		for (let m = 20; m < 80; m++) expect(parsePitch(pitchName(m))).toBe(m);
		expect(parsePitch('Bb1')).toBe(34);
		expect(() => parsePitch('H2')).toThrow();
	});
});

describe('bar meta', () => {
	it('carries time signature and tempo forward', () => {
		const s = lesson('time-sig-change/four-four-to-three-four');
		expect(barMeta(s).map((m) => m.timeSig.join('/'))).toEqual(['4/4', '3/4', '3/4']);
		expect(barMeta(s).map((m) => m.start)).toEqual([0, 1920, 3360]);
		const t = lesson('tempo-section-change/tempo-up-at-chorus');
		expect(barMeta(t).map((m) => m.tempo)).toEqual([90, 90, 120, 120]);
	});
});

describe('repeats', () => {
	const bar = (p: Partial<Bar> = {}): Bar => ({ voices: [[]], ...p });
	it('plays a simple repeat twice', () => {
		expect(playOrder([bar({ repeatStart: true }), bar({ repeatEnd: 2 }), bar()])).toEqual([0, 1, 0, 1, 2]);
	});
	it('repeats from the start with no start sign, and three times', () => {
		expect(playOrder([bar(), bar({ repeatEnd: 3 })])).toEqual([0, 1, 0, 1, 0, 1]);
	});
	it('follows first and second endings', () => {
		expect(playOrder(lesson('sections-repeats/first-second-endings').bars)).toEqual([0, 1, 0, 2]);
	});
	it('handles consecutive repeated blocks', () => {
		expect(playOrder([bar({ repeatStart: true, repeatEnd: 2 }), bar({ repeatStart: true, repeatEnd: 2 })])).toEqual([0, 0, 1, 1]);
	});
});

describe('ties', () => {
	it('merges tied notes into one sounding note', () => {
		const s = lesson('rests-ties-dots/tied-notes');
		const notes = sounding(timeline(s, 0)[0]);
		expect(notes.map((n) => [n.tick, n.length, n.notes[0].pitch])).toEqual([[0, 1440, 33], [1440, 480 + 960, 38], [2880, 960, 33]]);
	});
});

describe('new score', () => {
	it('starts with one bar of rest in standard tuning', () => {
		const s = newScore();
		expect(s.instrument.tuning).toEqual([28, 33, 38, 43]);
		expect(ticks(s.bars[0].voices[0][0].dur)).toBe(1920);
	});
});
