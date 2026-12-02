// IndexedDB library + autosave. iOS can evict site storage, so the UI prompts for backups.
import { openDB, type IDBPDatabase } from 'idb';
import type { Score } from '$lib/model';

let dbp: Promise<IDBPDatabase> | null = null;
const db = () => (dbp ??= openDB('bass-tab-creator', 1, { upgrade: (d) => void d.createObjectStore('scores', { keyPath: 'id' }) }));

export async function saveScore(s: Score) {
	const copy = JSON.parse(JSON.stringify(s)) as Score;
	copy.updated = Date.now();
	await (await db()).put('scores', copy);
	return copy;
}
export const getScore = async (id: string) => (await (await db()).get('scores', id)) as Score | undefined;
export const deleteScore = async (id: string) => (await db()).delete('scores', id);
export async function listScores(): Promise<Score[]> {
	return ((await (await db()).getAll('scores')) as Score[]).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
}

/** Save every edit right away, in order. (No debounce: a debounced save loses the last edit on a quick reload.) */
export function autosaver() {
	let chain = Promise.resolve();
	return (s: Score) => (chain = chain.then(() => saveScore(s)).then(() => undefined));
}

/** Ask the browser not to evict our storage; returns whether it agreed. */
export const persist = async () => (await navigator.storage?.persist?.()) ?? false;

export function download(name: string, data: Blob | string, type = 'application/octet-stream') {
	const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
	const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
