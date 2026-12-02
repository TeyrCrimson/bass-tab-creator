// Signal analysis for the render checks: onset finding (envelope rise) and pitch (harmonic-sum peak).
export const SR = 22050;

/** Mean of f(k) over each 1 ms frame; frame i starts exactly at i ms (floor(i * sr / 1000)). */
function frames(len: number, sr: number, f: (k: number) => number) {
	const n = Math.floor((len * 1000) / sr) - 1, env = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const a = Math.floor((i * sr) / 1000), b = Math.floor(((i + 1) * sr) / 1000);
		let s = 0;
		for (let k = a; k < b; k++) s += f(k);
		env[i] = s / (b - a);
	}
	return env;
}

/** High-frequency envelope: mean |x[n] - x[n-1]| per 1 ms frame. Attacks (and clicks) show up within ~1 ms. */
export function envelope(x: Float32Array, sr = SR) {
	return frames(x.length, sr, (k) => (k ? Math.abs(x[k] - x[k - 1]) : 0));
}
/** 4th-order Butterworth high-pass (two RBJ biquads). Kept for band-limited checks. */
export
function highpass(x: Float32Array, fc: number, sr = SR) {
	let y = x;
	for (const q of [0.5412, 1.3066]) {
		const w = (2 * Math.PI * fc) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
		const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, b2 = b0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
		const out = new Float32Array(y.length);
		let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
		for (let i = 0; i < y.length; i++) {
			const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
			x2 = x1; x1 = y[i]; y2 = y1; y1 = v; out[i] = v;
		}
		y = out;
	}
	return y;
}

/** Attack envelope: mean |x| per 1 ms frame, full band. The recorded bass reaches half its peak within
 *  4 ms of the pluck, while its high band only lights up 12-28 ms later (fret buzz), so onsets are read
 *  from the whole signal. */
export function transientEnvelope(x: Float32Array, sr = SR) {
	return frames(x.length, sr, (k) => Math.abs(x[k]));
}

/** When a sound becomes audible: the first 1 ms frame at half of its peak in the 60 ms after `t`
 *  (searching from 25 ms before). Catches slow attacks, lead-ins and late placement alike. */
export function audibleStart(x: Float32Array, t: number, sr = SR): number | null {
	const env = transientEnvelope(x, sr), c = Math.round(t * 1000);
	let peak = 0;
	for (let i = Math.max(0, c - 25); i <= Math.min(env.length - 1, c + 60); i++) peak = Math.max(peak, env[i]);
	if (peak < 1e-4) return null;
	for (let i = Math.max(0, c - 25); i <= c + 60; i++) if (env[i] >= peak / 2) return i / 1000;
	return null;
}

const rise = (env: Float32Array, i: number) => (env[i + 1] ?? 0) - (env[i - 1] ?? 0);

/** Onset near `t`: the first frame within ±25 ms whose rise reaches half the strongest rise there
 *  (recorded plucks can have a later, bigger fret-buzz bump, so "steepest" would read late). */
export function onsetNear(env: Float32Array, t: number, minRise = 1e-5): number | null {
	const c = Math.round(t * 1000), lo = Math.max(0, c - 25), hi = Math.min(env.length - 1, c + 25);
	let max = -Infinity;
	for (let i = lo; i <= hi; i++) max = Math.max(max, rise(env, i));
	if (max < minRise) return null;
	for (let i = lo; i <= hi; i++) if (rise(env, i) >= max / 2) return i / 1000;
	return null;
}

/** Every onset in the signal: local maxima of the rise above `minRise`, at least 40 ms apart. */
export function onsets(env: Float32Array, minRise = 2e-3): number[] {
	const out: number[] = [];
	for (let i = 0; i < env.length; i++) {
		const r = rise(env, i);
		if (r < minRise) continue;
		let peak = true;
		for (let k = Math.max(0, i - 20); k <= Math.min(env.length - 1, i + 20); k++) if (rise(env, k) > r) peak = false;
		if (peak && (!out.length || i / 1000 - out[out.length - 1] > 0.04)) out.push(i / 1000);
	}
	return out;
}

function goertzel(x: Float32Array, w: Float32Array, f: number, sr: number) {
	const c = 2 * Math.cos((2 * Math.PI * f) / sr);
	let s1 = 0, s2 = 0;
	for (let i = 0; i < x.length; i++) { const s0 = x[i] * w[i] + c * s1 - s2; s2 = s1; s1 = s0; }
	return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2));
}

/** Cents between the strongest harmonic-comb peak near `midi` and `midi` itself. */
export function centsOff(x: Float32Array, start: number, end: number, midi: number, sr = SR): number {
	const seg = x.subarray(Math.round(start * sr), Math.round(end * sr));
	const w = seg.map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (seg.length - 1)));
	const f0 = 440 * 2 ** ((midi - 69) / 12);
	const score = (cents: number) => {
		const f = f0 * 2 ** (cents / 1200);
		let s = 0;
		for (let k = 1; k <= 6 && k * f < sr * 0.45; k++) s += goertzel(seg, w, k * f, sr) / k ** 0.5;
		return s;
	};
	let best = 0, bestS = -1;
	for (let c = -100; c <= 100; c += 10) { const s = score(c); if (s > bestS) { bestS = s; best = c; } }
	const coarse = best;
	for (let c = coarse - 10; c <= coarse + 10; c++) { const s = score(c); if (s > bestS) { bestS = s; best = c; } }
	return best;
}

export const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
