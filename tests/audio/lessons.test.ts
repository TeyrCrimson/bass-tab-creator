// Offline render of every lesson: each note audible within ±10 ms of its time, pitches within ±30 cents,
// metronome clicks on the beats, repeats and A-B loops followed, no lesson silent.
import { describe, expect, it } from 'vitest';
import { schedule, type Hit } from '../../src/lib/audio/schedule';
import { render } from '../../src/lib/audio/render';
import { bank, lesson, lessonKeys } from '../unit/helpers';
import { audibleStart, centsOff, envelope, onsetNear, onsets, rms, SR, transientEnvelope } from './analysis';

const B = bank();

function pitchWindow(h: Hit): [number, number] {
	const f0 = 440 * 2 ** ((h.midi - 69) / 12);
	const a = h.time + (h.slideIn ? 0.06 : Math.min(0.03, 0.2 * h.dur));
	let b = h.time + Math.min(0.35, h.glide ? h.glide.at : 0.9 * h.dur);
	if (b - a < 2.5 / f0) b = a + 2.5 / f0;
	return [a, b];
}

describe('lesson audio render', () => {
	it.each(lessonKeys)('%s', (key) => {
		const score = lesson(key);
		const s = schedule(score);
		const x = render(s, B, SR);
		expect(rms(x), 'silent').toBeGreaterThan(0.01);
		const times = [...new Set(s.hits.map((h) => h.time))];
		const expectedNotes = score.bars.reduce((a, b) => a + b.voices[0].filter((e) => e.notes.length).length, 0);
		expect(times.length, 'some notes were not scheduled').toBeGreaterThan(0);
		expect(s.hits.length).toBeGreaterThanOrEqual(Math.min(expectedNotes, 1));
		for (const t of times) {
			// Mixing is additive, so rendering just this onset's notes gives exactly their sound in the mix.
			const got = audibleStart(render({ ...s, hits: s.hits.filter((h) => h.time === t) }, B, SR), t);
			expect(got, `${key}: nothing audible near ${t.toFixed(3)}s`).not.toBeNull();
			expect(Math.abs(got! - t) * 1000, `${key}: note at ${t.toFixed(3)}s becomes audible at ${got!.toFixed(3)}s`).toBeLessThanOrEqual(10);
		}
		for (const h of s.hits.filter((h) => !h.dead)) {
			const [a, b] = pitchWindow(h);
			const c = centsOff(x, a, b, h.midi);
			expect(Math.abs(c), `${key}: MIDI ${h.midi} at ${h.time.toFixed(3)}s is ${c} cents off`).toBeLessThanOrEqual(30);
		}
	});
});

describe('the audible-start check', () => {
	it('flags a sample with a 20 ms soft lead-in as late (the old D#2 problem)', () => {
		const s = schedule(lesson('rests-ties-dots/quarter-rests'));
		const slow = structuredClone(B);
		for (const smp of slow.finger) {
			const pad = Math.round(0.02 * smp.sr), out = new Float32Array(smp.data.length + pad);
			out.set(smp.data.map((v, i) => v * Math.min(1, i / pad) ** 3), pad); // quiet swell before the pluck
			smp.data = out;
		}
		const t = s.hits[0].time;
		const one = { ...s, hits: [s.hits[0]] };
		expect(Math.abs(audibleStart(render(one, B, SR), t)! - t) * 1000).toBeLessThanOrEqual(10);
		expect(Math.abs(audibleStart(render(one, slow, SR), t)! - t) * 1000).toBeGreaterThan(10);
	});
});

describe('timing against hand-computed values', () => {
	it('tempo change moves time, not notes', () => {
		const s = schedule(lesson('tempo-section-change/tempo-up-at-chorus'));
		// two bars at 90 bpm (2.6667 s each), then 120 bpm (2 s per bar, 0.5 s per beat)
		const t = 2 * (4 * 60) / 90;
		expect(s.bars.map((b) => +b.time.toFixed(4))).toEqual([0, 2.6667, 5.3333, 7.3333]);
		expect(s.hits.filter((h) => h.bar === 2).map((h) => +(h.time - t).toFixed(4))).toEqual([0, 0.5, 1, 1.5]);
	});
	it('6/8 tempo counts dotted quarters: ♩.=80 puts eighths 0.25 s apart', () => {
		const s = schedule(lesson('time-sig-change/six-eight'));
		expect(s.hits.slice(0, 6).map((h) => +h.time.toFixed(4))).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25]);
		expect(s.bars.map((b) => +b.time.toFixed(4))).toEqual([0, 1.5]);
	});
	it('2/2 tempo counts half notes: 𝅗𝅥=60 puts quarters 0.5 s apart', () => {
		const s = lesson('rests-ties-dots/quarter-rests');
		const cut = { ...s, timeSig: [2, 2] as [number, number], tempo: 60 };
		expect(schedule(cut).hits.slice(0, 2).map((h) => +h.time.toFixed(4))).toEqual([0, 1]); // note, quarter rest, note
		expect(schedule(cut).clicks.slice(0, 3).map((c) => +c.time.toFixed(4))).toEqual([0, 1, 2]);
	});
	it('triplets divide the beat in three', () => {
		const s = schedule(lesson('tuplets/eighth-triplets'));
		expect(s.hits.slice(0, 4).map((h) => +h.time.toFixed(4))).toEqual([0, 0.2222, 0.4444, 0.6667]);
	});
	it('tied notes sound once for their total length', () => {
		const s = schedule(lesson('rests-ties-dots/tied-notes'));
		// 90 bpm: dotted half (2 s), then a quarter tied to a half (2 s), then a half (1.3333 s)
		expect(s.hits.map((h) => [h.midi, +h.time.toFixed(4), +h.dur.toFixed(4)])).toEqual([[33, 0, 2], [38, 2, 2], [33, 4, 1.3333]]);
	});
});

describe('metronome', () => {
	it.each([
		['rests-ties-dots/quarter-rests', 60 / 90, 4],
		['time-sig-change/six-eight', 60 / 80, 2], // dotted-quarter = 80
		['time-sig-change/seven-eight', 60 / 140 / 2, 7]
	] as const)('%s clicks on the beats', (key, beat, perBar) => {
		const score = lesson(key);
		const s = schedule(score);
		const clicks = onsets(envelope(render(s, B, SR, { bass: false, metronome: true })));
		const expected = Array.from({ length: perBar * score.bars.length }, (_, i) => i * beat);
		expect(clicks.length).toBe(expected.length);
		clicks.forEach((c, i) => expect(Math.abs(c - expected[i]) * 1000).toBeLessThanOrEqual(10));
		expect(s.clicks.filter((c) => c.accent).length).toBe(score.bars.length);
	});
});

describe('repeats and loops in the rendered audio', () => {
	const bar = 4 * 60 / 100; // 100 bpm 4/4
	it('simple repeat plays bars 1-2 twice', () => {
		const s = schedule(lesson('sections-repeats/simple-repeat'));
		expect(s.bars.map((b) => b.bar)).toEqual([0, 1, 0, 1, 2]);
		const x = render(s, B, SR), env = transientEnvelope(x);
		const second = 2 * bar;
		expect(Math.abs(onsetNear(env, second)! - second) * 1000).toBeLessThanOrEqual(10);
		expect(Math.abs(centsOff(x, second + 0.03, second + 0.3, 33))).toBeLessThanOrEqual(30);
		expect(s.length).toBeCloseTo(5 * bar, 6);
	});
	it('second ending replaces the first on the repeat', () => {
		const s = schedule(lesson('sections-repeats/first-second-endings'));
		expect(s.bars.map((b) => b.bar)).toEqual([0, 1, 0, 2]);
		const x = render(s, B, SR);
		expect(Math.abs(centsOff(x, 3 * bar + 0.03, 3 * bar + 0.5, 33))).toBeLessThanOrEqual(30);
	});
	it('A-B loop repeats only the chosen bars', () => {
		const score = lesson('sections-repeats/verse-chorus');
		const s = schedule(score, { from: 2, to: 3, times: 3 });
		expect(s.bars.map((b) => b.bar)).toEqual([2, 3, 2, 3, 2, 3]);
		const env = transientEnvelope(render(s, B, SR));
		for (let k = 0; k < 3; k++) expect(Math.abs(onsetNear(env, k * 2 * bar)! - k * 2 * bar) * 1000).toBeLessThanOrEqual(10);
		expect(s.hits[0].midi).toBe(score.bars[2].voices[0][0].notes[0].pitch);
	});
});
