// Music-player transport: play, pause, play-from, stop, metronome, A-B loop, and a playhead
// (current event id) that follows the score. Plays the offline-rendered buffer through Tone.js.
import type { Score } from '$lib/model';
import { schedule, timeOf, type Loop, type Schedule } from '$lib/audio/schedule';
import { base } from '$app/paths';
import { loadBank, render, type Bank } from '$lib/audio/render';

type ToneNS = typeof import('tone');
let tone: ToneNS | null = null;
let bank: Promise<Bank> | null = null;

/** Call from the first user gesture: iOS/Android only allow audio after a tap. */
export async function unlockAudio() {
	tone ??= await import('tone');
	await tone.start();
	bank ??= loadBank(base);
	return tone;
}

export class Player {
	state = $state<'stopped' | 'playing' | 'paused'>('stopped');
	current = $state<string | null>(null);
	position = $state(0);
	metronome = $state(false);
	loop = $state<{ from: number; to: number } | null>(null);
	#sched: Schedule | null = null;
	#nodes: { bass: import('tone').Player; click: import('tone').Player } | null = null;
	#startedAt = 0;
	#offset = 0;
	#raf = 0;

	async play(score: Score, from?: { eventId?: string; bar?: number }) {
		const T = await unlockAudio();
		this.#halt();
		const loop: Loop | null = this.loop ? { ...this.loop, times: 1 } : null;
		const s = (this.#sched = schedule(score, loop));
		const sr = T.getContext().sampleRate, b = await bank!;
		const mk = (data: Float32Array, loopIt: boolean) => {
			const p = new T.Player(T.ToneAudioBuffer.fromArray(data)).toDestination();
			if (loopIt) { p.loop = true; p.loopStart = 0; p.loopEnd = s.length; }
			return p;
		};
		this.#nodes = { bass: mk(render(s, b, sr), !!loop), click: mk(render(s, b, sr, { bass: false, metronome: true }), !!loop) };
		this.#nodes.click.mute = !this.metronome;
		if (from) this.#offset = timeOf(s, from);
		else if (this.state !== 'paused') this.#offset = 0;
		const at = T.now() + 0.05;
		this.#nodes.bass.start(at, this.#offset);
		this.#nodes.click.start(at, this.#offset);
		this.#startedAt = at;
		this.state = 'playing';
		this.#tick();
	}

	pause() {
		if (this.state !== 'playing') return;
		this.#offset = this.#now();
		this.#halt();
		this.state = 'paused';
	}

	stop() {
		this.#halt();
		this.#offset = 0;
		this.position = 0;
		this.current = null;
		this.state = 'stopped';
	}

	setMetronome(on: boolean) {
		this.metronome = on;
		if (this.#nodes) this.#nodes.click.mute = !on;
	}

	#now() {
		const s = this.#sched!;
		let p = this.#offset + Math.max(0, tone!.now() - this.#startedAt);
		if (this.loop) p %= s.length;
		return p;
	}

	#tick = () => {
		if (!this.#sched || this.state !== 'playing') return;
		const p = (this.position = this.#now());
		if (!this.loop && p >= this.#sched.length) return this.stop();
		let cur: string | null = null;
		for (const h of this.#sched.hits) { if (h.time > p) break; cur = h.eventId; }
		this.current = cur;
		this.#raf = requestAnimationFrame(this.#tick);
	};

	#halt() {
		cancelAnimationFrame(this.#raf);
		if (this.#nodes) for (const n of Object.values(this.#nodes)) { n.stop(); n.dispose(); }
		this.#nodes = null;
	}
}
