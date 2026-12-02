import type { Score } from '$lib/model';
import index from '../../../lessons/index.json';

export interface Lesson { feature: string; variation: string; title: string; explanation: string }
export const lessons: Lesson[] = index.lessons;
const files = import.meta.glob('/lessons/*/*.basstab.json', { import: 'default' });

export async function lessonScore(key: string): Promise<Score> {
	const load = files[`/lessons/${key}.basstab.json`];
	if (!load) throw new Error(`No lesson ${key}`);
	return structuredClone((await load()) as Score);
}
