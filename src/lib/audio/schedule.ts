// Score -> timed hits (seconds) following repeats/endings, tempo and time-sig changes, ties and techniques.
// Also the metronome clicks and an optional A-B loop. Pure: shared by live playback, WAV export and tests.
import { barMeta, beatTicks, playOrder, secondsPerTick, ticks, type Note, type NoteEvent, type Score } from '$lib/model';
import type { Artic } from './synth';

export interface Hit {
	time: number; dur: number; midi: number; artic: Artic; vel: number;
	/** slide: glide by `semis` starting `at` seconds into the note */
	glide?: { semis: number; at: number };
	slideIn?: boolean;
	dead?: boolean;
	eventId: string; bar: number;
}
export interface Click { time: number; accent: boolean }
export interface BarSpan { bar: number; time: number; dur: number }
export interface Schedule { hits: Hit[]; clicks: Click[]; bars: BarSpan[]; length: number }
/** Bars `from`..`to` (inclusive), played `times` times. */
export interface Loop { from: number; to: number; times: number }

const has = (n: Note, t: string) => n.tech?.includes(t as never) ?? false;

export function articOf(n: Note): Artic {
	if (has(n, 'harmonic')) return 'harmonic';
	if (has(n, 'slap')) return 'slap';
	if (has(n, 'pop')) return 'pop';
	if (has(n, 'mute') || has(n, 'dead')) return 'muted';
	return 'finger';
}

export function schedule(score: Score, loop?: Loop | null): Schedule {
	const meta = barMeta(score);
	const order = loop
		? Array.from({ length: loop.times }, () => Array.from({ length: loop.to - loop.from + 1 }, (_, k) => loop.from + k)).flat()
		: playOrder(score.bars);
	const voices = Math.max(1, ...score.bars.map((b) => b.voices.length));
	const lanes: { time: number; dur: number; ev: NoteEvent; bar: number }[][] = Array.from({ length: voices }, () => []);
	const bars: BarSpan[] = [], clicks: Click[] = [];
	let t = 0;
	for (const bi of order) {
		const m = meta[bi], spt = secondsPerTick(m), beat = beatTicks(m.timeSig);
		for (let k = 0; k * beat < m.length - 1e-9; k++) clicks.push({ time: t + k * beat * spt, accent: k === 0 });
		bars.push({ bar: bi, time: t, dur: m.length * spt });
		score.bars[bi].voices.forEach((voice, v) => {
			let tt = 0;
			for (const ev of voice) {
				lanes[v].push({ time: t + tt * spt, dur: ticks(ev.dur) * spt, ev, bar: bi });
				tt += ticks(ev.dur);
			}
		});
		t += m.length * spt;
	}
	const hits: Hit[] = [];
	for (const lane of lanes) {
		// merge ties: a tied event extends the previous sounding event
		const sounding: { time: number; dur: number; ev: NoteEvent; bar: number }[] = [];
		let open: (typeof sounding)[number] | null = null;
		for (const e of lane) {
			if (open && e.ev.notes.length) open.dur = e.time + e.dur - open.time;
			else if (e.ev.notes.length) sounding.push((open = { ...e }));
			if (!e.ev.tie || !e.ev.notes.length) open = null;
		}
		sounding.forEach((s, i) => {
			const next = sounding[i + 1], prev = sounding[i - 1];
			for (const n of s.ev.notes) {
				let dur = s.dur, vel = 0.75;
				if (has(n, 'ghost')) vel = 0.35;
				if (has(n, 'hammer') || has(n, 'pull') || prev?.ev.notes.some((p) => has(p, 'slide'))) vel = 0.55;
				if (has(n, 'accent')) vel = 1;
				if (has(n, 'dead')) { vel = 0.5; dur = Math.min(dur, 0.09); }
				if (has(n, 'staccato')) dur *= 0.5;
				if (has(n, 'mute')) dur *= 0.8;
				const hit: Hit = { time: s.time, dur, midi: n.pitch, artic: articOf(n), vel, eventId: s.ev.id, bar: s.bar };
				if (has(n, 'dead')) hit.dead = true;
				if (has(n, 'slide-in')) hit.slideIn = true;
				if (has(n, 'slide') && next?.ev.notes.length) hit.glide = { semis: next.ev.notes[0].pitch - n.pitch, at: dur * 0.5 };
				hits.push(hit);
			}
		});
	}
	hits.sort((a, b) => a.time - b.time || a.midi - b.midi);
	return { hits, clicks, bars, length: t };
}

/** Seconds at which playback should start for a tapped event or bar (first time it is played). */
export function timeOf(s: Schedule, target: { eventId?: string; bar?: number }): number {
	if (target.eventId) {
		const h = s.hits.find((x) => x.eventId === target.eventId || x.eventId === target.eventId!.split('~')[0]);
		if (h) return h.time;
	}
	return s.bars.find((b) => b.bar === target.bar)?.time ?? 0;
}
