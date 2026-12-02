import { readdirSync, readFileSync } from 'node:fs';
import type { Score } from '../../src/lib/model';
import { bankFrom } from '../../src/lib/audio/render';

export const lessonIndex = JSON.parse(readFileSync('lessons/index.json', 'utf8')).lessons as { feature: string; variation: string; title: string }[];
export const lesson = (key: string) => JSON.parse(readFileSync(`lessons/${key}.basstab.json`, 'utf8')) as Score;
export const lessonKeys = lessonIndex.map((l) => `${l.feature}/${l.variation}`);
export const bank = () => bankFrom(readdirSync('static/samples').filter((f) => f.endsWith('.wav'))
	.map((f) => { const b = readFileSync(`static/samples/${f}`); return [f, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)] as [string, ArrayBuffer]; }));
