// Additive model of a plucked electric bass, used to author the CC0 sample set in static/samples/.
// Exactly harmonic partials, so every sample is in tune by construction, plus a short broadband pluck noise.
export type Artic = 'finger' | 'slap' | 'pop' | 'muted' | 'harmonic';
export const ARTICS: Artic[] = ['finger', 'slap', 'pop', 'muted', 'harmonic'];
export const ROOTS = [28, 35, 42, 49, 56, 63, 70];
/** Articulations played from recordings (Karoryfer Growlybass, CC0: see tools/samples/convert_growlybass.py)
 *  are not synthesised at all, so no note of them ever switches to a synthetic tone. */
const GROWLY = [25, 28, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63];
export const RECORDED: Partial<Record<Artic, number[]>> = { finger: GROWLY, muted: GROWLY };
export const synthRoots = (a: Artic) => (RECORDED[a] ? [] : ROOTS);
export const SAMPLE_RATE = 22050;
/** Partials stop below 4 kHz; above that only the pluck transient (noise burst) lives, as on a recorded DI bass. */
const MAX_PARTIAL_HZ = 4000;

const SPEC: Record<Artic, { len: number; amp: (k: number) => number; decay: (k: number) => number; noise: number }> = {
	finger: { len: 2.0, amp: (k) => 1 / k ** 1.25, decay: (k) => 1.1 + 0.7 * k, noise: 0.08 },
	slap: { len: 1.2, amp: (k) => 1 / k ** 0.75, decay: (k) => 2 + 1.3 * k, noise: 0.25 },
	pop: { len: 1.2, amp: (k) => 1 / k ** 0.65, decay: (k) => 2.5 + 1.1 * k, noise: 0.18 },
	muted: { len: 0.45, amp: (k) => 1 / k ** 1.7, decay: (k) => 11 + 3 * k, noise: 0.08 },
	harmonic: { len: 2.0, amp: (k) => (k === 1 ? 1 : k === 2 ? 0.12 : 0), decay: (k) => 0.9 + 0.5 * k, noise: 0.06 }
};

export function synth(midi: number, artic: Artic, sr = SAMPLE_RATE): Float32Array {
	const f0 = 440 * 2 ** ((midi - 69) / 12), s = SPEC[artic], n = Math.round(s.len * sr);
	const out = new Float32Array(n);
	let seed = midi * 7919 + 17;
	const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
	// partials start at scattered (but deterministic) phases, as on a real string
	for (let k = 1; k <= 30 && k * f0 < MAX_PARTIAL_HZ; k++) {
		const a = s.amp(k), d = s.decay(k), w = (2 * Math.PI * k * f0) / sr, ph = Math.PI * rnd();
		if (!a) continue;
		for (let i = 0; i < n; i++) out[i] += a * Math.exp((-d * i) / sr) * Math.sin(w * i + ph);
	}
	for (let i = 0; i < n; i++) {
		const t = i / sr;
		out[i] = (out[i] + s.noise * rnd() * Math.exp(-t / 0.004)) * Math.min(1, t / 0.002);
	}
	const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0) || 1;
	return out.map((x) => (x / peak) * 0.9);
}

export const sampleName = (artic: Artic, root: number) => `${artic}-${root}.wav`;
