// Importer seam. v1 ships only `.basstab.json`; v2 transcription plugs in here as another Importer.
import type { Score } from '$lib/model';
import { uid } from '$lib/model';

export interface Importer {
	id: string;
	label: string;
	/** file extensions this importer accepts, e.g. ".basstab.json" */
	accepts: string[];
	import(file: Blob): Promise<Score>;
}

export const basstab: Importer = {
	id: 'basstab',
	label: 'Bass Tab Creator (.basstab.json)',
	accepts: ['.basstab.json', '.json'],
	async import(file) {
		const { parse } = await import('$lib/storage/basstab');
		return { ...parse(await file.text()), id: uid() };
	}
};

export const importers: Importer[] = [basstab];
