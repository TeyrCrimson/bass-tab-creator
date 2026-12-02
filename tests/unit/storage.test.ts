import { describe, expect, it } from 'vitest';
import { toWav } from '../../src/lib/export/wav';
import { decodeWav } from '../../src/lib/audio/wav';
import { parse, serialize, validate } from '../../src/lib/storage/basstab';
import { basstab } from '../../src/lib/import';
import { bank, lesson, lessonKeys } from './helpers';

describe('WAV', () => {
	it('renders a playable WAV, metronome optional', async () => {
		const s = lesson('tuplets/eighth-triplets'), b = bank();
		const plain = decodeWav(await toWav(s, b, { sr: 22050 }).arrayBuffer());
		const click = decodeWav(await toWav(s, b, { sr: 22050, metronome: true }).arrayBuffer());
		expect(plain.sr).toBe(22050);
		expect(plain.data.length).toBe(click.data.length);
		const diff = plain.data.reduce((a, x, i) => a + Math.abs(x - click.data[i]), 0);
		expect(diff).toBeGreaterThan(1);
	});
});

describe('.basstab.json', () => {
	it.each(lessonKeys)('%s validates and round-trips', (k) => {
		const s = lesson(k);
		expect(parse(serialize(s))).toEqual(validate(s));
	});
	it('rejects other versions and malformed files', () => {
		expect(() => validate({ ...lesson('slides/slide-in'), version: 2 })).toThrow(/version 2/);
		expect(() => validate({ version: 1 })).toThrow(/Not a valid/);
	});
	it('imports through the Importer seam with a fresh id', async () => {
		const s = lesson('slides/slide-in');
		const out = await basstab.import(new Blob([serialize(s)]));
		expect(out.id).not.toBe(s.id);
		expect(out.bars).toEqual(s.bars);
	});
});
