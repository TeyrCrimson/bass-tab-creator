// 16-bit PCM WAV encode/decode (mono). Used for the sample bank, WAV export and the tests.
export function encodeWav(data: Float32Array, sr: number): Uint8Array {
	const buf = new ArrayBuffer(44 + data.length * 2), v = new DataView(buf);
	const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
	str(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
	v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
	v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data');
	v.setUint32(40, data.length * 2, true);
	for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
	return new Uint8Array(buf);
}

export function decodeWav(buf: ArrayBuffer): { sr: number; data: Float32Array } {
	const v = new DataView(buf);
	let o = 12, sr = 0, ch = 1, bits = 16;
	while (o + 8 <= v.byteLength) {
		const id = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
		const size = v.getUint32(o + 4, true);
		if (id === 'fmt ') { ch = v.getUint16(o + 10, true); sr = v.getUint32(o + 12, true); bits = v.getUint16(o + 22, true); }
		if (id === 'data') {
			if (bits !== 16) throw new Error('Only 16-bit PCM WAV is supported');
			const frames = size / 2 / ch, data = new Float32Array(frames);
			for (let i = 0; i < frames; i++) {
				let s = 0;
				for (let c = 0; c < ch; c++) s += v.getInt16(o + 8 + (i * ch + c) * 2, true);
				data[i] = s / ch / 0x8000;
			}
			return { sr, data };
		}
		o += 8 + size + (size & 1);
	}
	throw new Error('No data chunk in WAV');
}
