import { describe, expect, it } from 'vitest';
import { barMeta, newScore, sounding, ticks, timeline, type Score } from '../../src/lib/model';
import { applyChange, clearEvent, decompose, insertEvent } from '../../src/lib/model/rebar';
import { parseEvent } from '../../src/lib/model/token';
import { lesson, lessonKeys } from './helpers';
import { schedule } from '../../src/lib/audio/schedule';

const notesOf = (s: Score) => timeline(s).map((v) => sounding(v).map((n) => [n.tick, n.length, n.notes.map((x) => x.pitch).join('+')]));
/** Same notes in the same order with the same lengths (a region that no longer fills whole bars is padded with rests). */
const sequenceOf = (s: Score) => notesOf(s).map((v) => v.map(([, len, p]) => [len, p]));
const fullBars = (s: Score) => barMeta(s).every((m, i) => s.bars[i].voices.every((v) => v.reduce((a, e) => a + ticks(e.dur), 0) === m.length));

describe('decompose', () => {
	it('finds exact standard durations', () => {
		for (const t of [1920, 1440, 720, 600, 160, 100, 40, 3360]) expect(decompose(t)!.reduce((a, d) => a + ticks(d), 0)).toBe(t);
	});
});

describe('time signature change', () => {
	it('re-bars 4/4 into 3/4 with ties, without changing any note', () => {
		const s = lesson('rests-ties-dots/dotted-rhythms');
		const r = applyChange(s, 0, { timeSig: [3, 4] });
		expect(notesOf(r)).toEqual(notesOf(s));
		expect(fullBars(r)).toBe(true);
		expect(r.bars.length).toBe(3);
		expect(r.bars[0].voices[0].at(-1)!.tie).toBe(true);
	});
	it('only affects bars up to the next explicit change', () => {
		const s = lesson('time-sig-change/four-four-to-three-four');
		const r = applyChange(s, 0, { timeSig: [2, 4] });
		expect(barMeta(r).map((m) => m.timeSig.join('/'))).toEqual(['2/4', '2/4', '3/4', '3/4']);
		expect(notesOf(r)).toEqual(notesOf(s));
	});
	it('keeps every lesson\'s notes under 3/4, 5/4 and 7/8', () => {
		for (const k of lessonKeys) {
			const s = lesson(k);
			for (const ts of [[3, 4], [5, 4], [7, 8]] as [number, number][]) {
				const r = applyChange(s, 0, { timeSig: ts });
				expect(sequenceOf(r), `${k} ${ts}`).toEqual(sequenceOf(s));
				expect(fullBars(r), `${k} ${ts}`).toBe(true);
			}
		}
	});
});

describe('simple <-> compound meter', () => {
	it('converts the tempo number so every note keeps its real time', () => {
		const s = lesson('chord-symbols/walking-ii-v-i'); // 4/4, quarter = 100, 3 bars
		const r = applyChange(s, 1, { timeSig: [6, 8] });
		expect(r.bars[1].tempo).toBe(66.67);
		const times = (x: Score) => schedule(x).hits.map((h) => [h.midi, +h.time.toFixed(2), +h.dur.toFixed(2)]);
		expect(times(r)).toEqual(times(s));
	});
	it('cut time counts half notes: 4/4 at 100 becomes 2/2 at 50, same real speed', () => {
		const s = lesson('chord-symbols/walking-ii-v-i');
		const r = applyChange(s, 0, { timeSig: [2, 2] });
		expect(r.bars[0].tempo).toBe(50);
		const times = (x: Score) => schedule(x).hits.map((h) => [h.midi, +h.time.toFixed(2), +h.dur.toFixed(2)]);
		expect(times(r)).toEqual(times(s));
		expect(schedule(r).clicks.slice(0, 3).map((c) => +c.time.toFixed(2))).toEqual([0, 1.2, 2.4]); // a click per half note
	});
	it('leaves the next time-signature region at its own speed', () => {
		const s = lesson('time-sig-change/four-four-to-three-four');
		const r = applyChange(s, 0, { timeSig: [12, 8] });
		const ts = barMeta(r).map((m) => m.timeSig.join('/'));
		const k = ts.indexOf('3/4');
		expect(barMeta(r)[k].tempo).toBe(100);
	});
});

describe('tempo and section changes', () => {
	it('never move notes', () => {
		const s = lesson('chord-symbols/walking-ii-v-i');
		const r = applyChange(applyChange(s, 1, { tempo: 140 }), 2, { section: 'Out' });
		expect(r.bars.map((b) => b.voices)).toEqual(s.bars.map((b) => b.voices));
		expect(barMeta(r).map((m) => m.tempo)).toEqual([100, 140, 140]);
		expect(r.bars[2].section).toBe('Out');
	});
});

describe('entry', () => {
	it('overwrites rests and spills into a new bar with a tie', () => {
		let s = newScore();
		let c = { bar: 0, index: 0 };
		for (const t of ['3:5/2.', '3:7/2']) {
			const r = insertEvent(s, c.bar, c.index, parseEvent(t, 'tab', s.instrument));
			s = r.score; c = { bar: r.bar, index: r.index };
		}
		expect(s.bars.length).toBe(2);
		expect(fullBars(s)).toBe(true);
		expect(notesOf(s)[0]).toEqual([[0, 1440, '38'], [1440, 960, '40']]);
		expect(s.bars[0].voices[0][1].tie).toBe(true);
	});
	it('clears an event to a rest of the same length', () => {
		const s = lesson('slides/slide-in');
		const id = s.bars[0].voices[0][0].id;
		const r = clearEvent(s, id);
		expect(r.bars[0].voices[0][0].notes).toEqual([]);
		expect(ticks(r.bars[0].voices[0][0].dur)).toBe(480);
	});
});
