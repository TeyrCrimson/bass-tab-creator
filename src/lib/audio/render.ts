// Offline renderer: mixes pitch-shifted samples (nearest root, linear interpolation) and metronome clicks.
// The same buffer is what the player plays, what WAV export writes, and what tests/audio measures.
import type { Click, Hit, Schedule } from './schedule';
import { ARTICS, type Artic } from './synth';
import { decodeWav } from './wav';

export interface Sample { root: number; sr: number; data: Float32Array }
export type Bank = Record<Artic, Sample[]>;
const GAIN = 0.45, RELEASE = 0.012, TAIL = 1.0;

/** Build a bank from [fileName, wav bytes] pairs named `<artic>-<root>.wav`. */
export function bankFrom(files: [string, ArrayBuffer][]): Bank {
	const bank = Object.fromEntries(ARTICS.map((a) => [a, [] as Sample[]])) as Bank;
	for (const [name, buf] of files) {
		const m = /^(\w+)-(\d+)\.wav$/.exec(name);
		if (!m || !(m[1] in bank)) continue;
		bank[m[1] as Artic].push({ root: Number(m[2]), ...decodeWav(buf) });
	}
	return bank;
}

/** Browser: fetch every sample listed in LICENSES.json. */
export async function loadBank(base = ''): Promise<Bank> {
	const { files } = await (await fetch(`${base}/samples/LICENSES.json`)).json();
	return bankFrom(await Promise.all(Object.keys(files).map(async (n) => [n, await (await fetch(`${base}/samples/${n}`)).arrayBuffer()] as [string, ArrayBuffer])));
}

export function render(s: Schedule, bank: Bank, sr = 44100, o: { bass?: boolean; metronome?: boolean } = {}): Float32Array {
	const out = new Float32Array(Math.ceil((s.length + TAIL) * sr));
	if (o.bass !== false) for (const h of s.hits) mixHit(out, h, bank, sr);
	if (o.metronome) for (const c of s.clicks) mixClick(out, c, sr);
	return out;
}

function mixHit(out: Float32Array, h: Hit, bank: Bank, sr: number) {
	const list = bank[h.artic];
	if (!list?.length) throw new Error(`No samples for articulation ${h.artic}`);
	const smp = list.reduce((a, b) => (Math.abs(b.root - h.midi) < Math.abs(a.root - h.midi) ? b : a));
	const base = (2 ** ((h.midi - smp.root) / 12) * smp.sr) / sr;
	const start = Math.round(h.time * sr), n = Math.min(Math.ceil((h.dur + RELEASE) * sr), out.length - start);
	const glideLen = h.glide ? Math.max(1e-3, h.dur - h.glide.at) : 1;
	let pos = 0;
	for (let i = 0; i < n; i++) {
		const t = i / sr;
		let rate = base;
		if (h.glide && t > h.glide.at) rate *= 2 ** ((h.glide.semis * Math.min(1, (t - h.glide.at) / glideLen)) / 12);
		if (h.slideIn && t < 0.05) rate *= 2 ** ((-3 * (1 - t / 0.05)) / 12);
		const k = pos | 0;
		if (k + 1 >= smp.data.length) break;
		const v = smp.data[k] + (smp.data[k + 1] - smp.data[k]) * (pos - k);
		const env = t > h.dur ? Math.max(0, 1 - (t - h.dur) / RELEASE) : 1;
		out[start + i] += v * env * h.vel * GAIN;
		pos += rate;
	}
}

function mixClick(out: Float32Array, c: Click, sr: number) {
	const f = c.accent ? 1600 : 1000, start = Math.round(c.time * sr), n = Math.min(Math.round(0.03 * sr), out.length - start);
	for (let i = 0; i < n; i++) out[start + i] += 0.5 * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / sr / 0.006);
}
