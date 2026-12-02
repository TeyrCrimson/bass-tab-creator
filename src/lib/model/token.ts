// One-line text grammar shared by every notation's input box:
//   [{Chord}] note(+note)* | r   /dur   [~]
//   note   = <pitch>[tech,tech]   pitch: tab "S:F" (S=1 is the highest string) | staff/letter "A2", "F#1", "Bb0"
//   dur    = 1|2|4|8|16|32|64, then "." per dot, then "t" (triplet) or "t5:4"
//   ~      = tie into the next event
import { parsePitch, pitchName, TECHNIQUES, uid, type Duration, type Instrument, type Note, type NoteEvent, type Technique } from './index';
import { place, placeChord, type Pos } from './fret';

export type Mode = 'tab' | 'staff' | 'letter';
export const MODES: Mode[] = ['tab', 'staff', 'letter'];

/** Sounding-pitch offset of the natural harmonic at each node fret. */
export const HARMONIC: Record<number, number> = { 12: 12, 7: 19, 5: 24, 4: 28, 9: 28, 3: 31 };

export function pitchAt(inst: Instrument, string: number, fret: number, tech?: Technique[]): number {
	const harm = tech?.includes('harmonic') ? HARMONIC[fret] : undefined;
	if (tech?.includes('harmonic') && harm === undefined) throw new RangeError(`No natural harmonic at fret ${fret}`);
	return inst.tuning[string] + (harm ?? fret);
}

export function formatDur(d: Duration): string {
	const t = d.tuplet ? (d.tuplet.n === 3 && d.tuplet.of === 2 ? 't' : `t${d.tuplet.n}:${d.tuplet.of}`) : '';
	return `${d.base}${'.'.repeat(d.dots ?? 0)}${t}`;
}
export function parseDur(s: string): Duration {
	const m = /^(1|2|4|8|16|32|64)(\.{0,2})(?:t(?:(\d+):(\d+))?)?$/.exec(s);
	if (!m) throw new SyntaxError(`Not a duration: ${s}`);
	const d: Duration = { base: Number(m[1]) as Duration['base'] };
	if (m[2]) d.dots = m[2].length as 1 | 2;
	if (s.includes('t')) d.tuplet = m[3] ? { n: Number(m[3]), of: Number(m[4]) } : { n: 3, of: 2 };
	return d;
}

const noteText = (n: Note, mode: Mode, inst: Instrument) =>
	(mode === 'tab' ? `${inst.strings - n.string}:${n.fret}` : pitchName(n.pitch)) + (n.tech?.length ? `[${n.tech.join(',')}]` : '');

export function formatEvent(ev: NoteEvent, mode: Mode, inst: Instrument): string {
	const notes = ev.notes.length ? ev.notes.map((n) => noteText(n, mode, inst)).join('+') : 'r';
	return `${ev.chord ? `{${ev.chord}}` : ''}${notes}/${formatDur(ev.dur)}${ev.tie ? '~' : ''}`;
}

/** prev = position of the previous note, used to place staff/letter pitches on the fretboard. */
export function parseEvent(token: string, mode: Mode, inst: Instrument, prev?: Pos | null): NoteEvent {
	const m = /^(?:\{([^}]*)\})?(.+?)\/([^~]+)(~?)$/.exec(token.trim());
	if (!m) throw new SyntaxError(`Expected something like ${mode === 'tab' ? '3:5/8' : 'A1/8'}, got "${token}"`);
	const ev: NoteEvent = { id: uid(), dur: parseDur(m[3]), notes: [] };
	if (m[1]) ev.chord = m[1];
	if (m[4]) ev.tie = true;
	if (m[2] !== 'r') {
		const parts = m[2].split('+').map((p) => {
			const t = /^([^[\]]+)(?:\[([^\]]*)\])?$/.exec(p);
			if (!t) throw new SyntaxError(`Bad note "${p}"`);
			const tech = t[2] ? t[2].split(',').map((x) => x.trim()).filter(Boolean) : [];
			for (const x of tech) if (!(TECHNIQUES as readonly string[]).includes(x)) throw new SyntaxError(`Unknown technique "${x}"`);
			return { pos: t[1], tech: tech as Technique[] };
		});
		ev.notes = mode === 'tab' ? parts.map((p) => tabNote(p.pos, p.tech, inst)) : pitchNotes(parts, inst, prev);
	}
	return ev;
}

function tabNote(pos: string, tech: Technique[], inst: Instrument): Note {
	const m = /^(\d+):(\d+)$/.exec(pos);
	if (!m) throw new SyntaxError(`Tab notes look like 3:5 (string:fret), got "${pos}"`);
	const string = inst.strings - Number(m[1]), fret = Number(m[2]);
	if (string < 0 || string >= inst.strings) throw new RangeError(`No string ${m[1]} on a ${inst.strings}-string bass`);
	if (fret > 24) throw new RangeError(`Fret ${fret} is past fret 24`);
	return withTech({ pitch: pitchAt(inst, string, fret, tech), string, fret }, tech);
}

function pitchNotes(parts: { pos: string; tech: Technique[] }[], inst: Instrument, prev?: Pos | null): Note[] {
	const pitches = parts.map((p) => parsePitch(p.pos));
	const harmonic = parts.map((p) => p.tech.includes('harmonic'));
	if (harmonic.some(Boolean)) {
		return parts.map((p, i) => {
			if (!harmonic[i]) return withTech({ pitch: pitches[i], ...place(pitches[i], inst.tuning, prev) }, p.tech);
			for (const fret of [12, 7, 5, 4, 9, 3])
				for (let s = 0; s < inst.strings; s++)
					if (inst.tuning[s] + HARMONIC[fret] === pitches[i]) return withTech({ pitch: pitches[i], string: s, fret }, p.tech);
			throw new RangeError(`${p.pos} is not a natural harmonic on this tuning`);
		});
	}
	const order = pitches.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
	const pos = placeChord(pitches, inst.tuning, prev);
	const out: Note[] = [];
	order.forEach(([pitch, i], k) => (out[i] = withTech({ pitch, ...pos[k] }, parts[i].tech)));
	return out;
}

const withTech = (n: Note, tech: Technique[]): Note => (tech.length ? { ...n, tech } : n);
