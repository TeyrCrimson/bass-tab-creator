import type { Score } from '$lib/model';
import { schedule } from '$lib/audio/schedule';
import { render, type Bank } from '$lib/audio/render';
import { encodeWav } from '$lib/audio/wav';

export function toWav(score: Score, bank: Bank, o: { metronome?: boolean; sr?: number } = {}): Blob {
	const sr = o.sr ?? 44100;
	const data = render(schedule(score), bank, sr, { metronome: o.metronome });
	return new Blob([encodeWav(data, sr) as BlobPart], { type: 'audio/wav' });
}
