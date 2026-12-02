// ASCII tab: one line per string (highest first), one column per 16th, bars separated by "|".
import { barMeta, pitchName, tempoUnitAscii, ticks, type Note, type Score } from '$lib/model';

const STEP = 120; // ticks per column (a 16th)
const mark = (n: Note) => {
	const t = n.tech ?? [];
	if (t.includes('dead')) return 'x';
	const f = String(n.fret);
	if (t.includes('harmonic')) return `<${f}>`;
	if (t.includes('ghost')) return `(${f})`;
	return f + (t.includes('hammer') ? 'h' : t.includes('pull') ? 'p' : t.includes('slide') ? '/' : '');
};

export function toAscii(score: Score): string {
	const n = score.instrument.strings, meta = barMeta(score);
	const names = score.instrument.tuning.map((p) => pitchName(p).replace(/-?\d+$/, '').padEnd(2));
	const lines = Array.from({ length: n }, (_, s) => names[s] + '|');
	const top: string[] = ['  '];
	score.bars.forEach((bar, i) => {
		const cols = Math.ceil(meta[i].length / STEP) * 2;
		const cells = Array.from({ length: n }, () => Array<string>(cols).fill('-'));
		const above = Array<string>(cols).fill(' ');
		let label = (bar.section ? `[${bar.section}] ` : '') + (bar.ending ? `${bar.ending.join(',')}. ` : '');
		if (i === 0 || meta[i - 1].timeSig.join() !== meta[i].timeSig.join()) label += meta[i].timeSig.join('/') + ' ';
		if (i === 0 || meta[i - 1].tempo !== meta[i].tempo || tempoUnitAscii(meta[i - 1].timeSig) !== tempoUnitAscii(meta[i].timeSig)) label += `${tempoUnitAscii(meta[i].timeSig)}=${meta[i].tempo} `;
		[...label].forEach((ch, k) => k < cols && (above[k] = ch));
		for (const voice of bar.voices) {
			let t = 0;
			for (const ev of voice) {
				const col = Math.floor(t / STEP) * 2;
				if (ev.chord && col < cols) [...ev.chord].forEach((ch, k) => col + k < cols && (above[col + k] = ch));
				for (const note of ev.notes) [...mark(note)].forEach((ch, k) => col + k < cols && (cells[note.string][col + k] = ch));
				t += ticks(ev.dur);
			}
		}
		const open = bar.repeatStart ? '|:' : '', close = bar.repeatEnd ? `:|` : '|';
		for (let s = 0; s < n; s++) lines[s] += open + cells[s].join('') + close;
		top.push(' '.repeat(open.length) + above.join('') + ' '.repeat(close.length));
		if (bar.repeatEnd) top.push(`x${bar.repeatEnd}`);
	});
	return [`${score.title}`, `Tuning: ${score.instrument.tuning.map(pitchName).join(' ')}`, '', top.join('').trimEnd(), ...lines.reverse(), ''].join('\n');
}
