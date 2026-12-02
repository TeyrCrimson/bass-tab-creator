<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { base, resolve } from '$app/paths';
	import { barMeta, newScore, parsePitch, pitchName, tempoUnit, TECHNIQUES, TUNINGS, type Duration, type NoteEvent, type Score, type Technique } from '$lib/model';
	import { applyChange, clearEvent, insertEvent } from '$lib/model/rebar';
	import { place, positions } from '$lib/model/fret';
	import { HARMONIC, parseEvent, type Mode } from '$lib/model/token';
	import { renderTab } from '$lib/notation/tab';
	import { renderLetter } from '$lib/notation/letter';
	import { autosaver, download, getScore, saveScore } from '$lib/storage';
	import { Player } from '$lib/player/player.svelte';
	import { toAscii } from '$lib/export/ascii';
	import type { PdfMode } from '$lib/export/pdf';
	import { lessonScore } from '../lessons/lessons';

	type View = 'tab' | 'staff' | 'letter' | 'tab+staff';
	let score = $state.raw<Score | null>(null);
	let lesson = $state<string | null>(null);
	let view = $state<View>('tab');
	let entry = $state<Mode>('tab');
	let token = $state('');
	let error = $state('');
	let status = $state('');
	let cursor = $state({ bar: 0, index: 0 });
	let selected = $state<string | null>(null);
	let width = $state(360);
	let staffSvg = $state('');
	let change = $state({ bar: 1, tempo: '', timeSig: '', section: '' });
	let loopFrom = $state(1), loopTo = $state(1);
	let pdfMode = $state<PdfMode>('tab'), pdfTheme = $state<'dark' | 'light'>('dark'), wavClick = $state(false);
	const player = new Player();
	const save = autosaver();

	onMount(() => {
		const id = page.url.searchParams.get('id');
		lesson = page.url.searchParams.get('lesson');
		(async () => {
			if (lesson) score = await lessonScore(lesson);
			else if (id) score = (await getScore(id)) ?? null;
			else {
				score = await saveScore(newScore());
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() can't carry a query string; the path is resolved
				goto(`${resolve('/editor')}?id=${score.id}`, { replaceState: true });
			}
			if (!score) error = 'Score not found.';
		})();
		return () => player.stop();
	});

	function commit(next: Score) {
		score = next;
		if (!lesson) { status = 'Saving…'; save(next).then(() => (status = 'Saved')); }
	}

	const tabSvg = $derived(score && view === 'tab' ? renderTab(score, { width, selected, playing: player.current }) : '');
	const letterSvg = $derived(score && view === 'letter' ? renderLetter(score, { width, selected, playing: player.current }) : '');
	$effect(() => {
		if (!score || (view !== 'staff' && view !== 'tab+staff')) return;
		const o = { width, selected, playing: player.current };
		import('$lib/notation/staff')
			.then(async ({ renderStaff, staffTabSystems }) => (view === 'staff' ? renderStaff(score!, o) : (await staffTabSystems(score!, o)).flat().join(''))).then((s) => (staffSvg = s)).catch((e: Error) => (error = `Staff view: ${e.message}`));
	});

	const placeholder: Record<Mode, string> = { tab: '3:5/8  (string:fret/duration)', staff: 'A1/8  (pitch/duration)', letter: 'A1/8  (pitch/duration)' };

	function prevPos() {
		if (!score) return null;
		const evs = score.bars.flatMap((b) => b.voices[0]);
		const upto = score.bars.slice(0, cursor.bar).reduce((a, b) => a + b.voices[0].length, 0) + cursor.index;
		for (let i = upto - 1; i >= 0; i--) if (evs[i]?.notes.length) return evs[i].notes[0];
		return null;
	}

	let notice = $state('');
	function add(e?: Event, mode: Mode = entry) {
		e?.preventDefault();
		if (!score) return;
		notice = '';
		const tokens = token.split(/\s+/).filter(Boolean);
		if (!tokens.length) { error = `Type a note first, for example ${placeholder[mode].split(' ')[0]}`; return; }
		try {
			error = '';
			let s = score;
			const added: NoteEvent[] = [];
			for (const t of tokens) {
				const ev = parseEvent(t, mode, s.instrument, prevPos());
				const r = insertEvent(s, cursor.bar, cursor.index, ev);
				s = r.score;
				cursor = { bar: r.bar, index: r.index };
				added.push(ev);
			}
			commit(s);
			token = '';
			notice = `Added ${added.map(describe).join('; ')}`;
		} catch (err) { error = (err as Error).message; }
	}

	/** "D2, A string fret 5, dotted quarter note" */
	function describe(ev: NoteEvent) {
		const d = DURS.find(([b]) => b === ev.dur.base)?.[2] ?? `1/${ev.dur.base}`;
		const len = `${ev.dur.dots ? 'dotted ' : ''}${ev.dur.tuplet ? 'triplet ' : ''}${d} ${ev.notes.length ? 'note' : 'rest'}${ev.tie ? ', tied' : ''}`;
		if (!ev.notes.length) return len;
		const names = [...(score?.instrument.tuning ?? [])].map((p) => pitchName(p).replace(/-?\d+$/, ''));
		return `${ev.notes.map((n) => `${pitchName(n.pitch)}, ${names[n.string]} string fret ${n.fret}`).join(' + ')}, ${len}`;
	}

	// Tap entry: rhythm + techniques + (string, fret) or (note name, accidental, octave) build the same token text.
	const DURS: [Duration['base'], string, string][] = [[1, '1', 'whole'], [2, '1/2', 'half'], [4, '1/4', 'quarter'], [8, '1/8', 'eighth'], [16, '1/16', 'sixteenth']];
	let dur = $state<Duration['base']>(4), dot = $state(false), triplet = $state(false), tie = $state(false);
	let techs = $state<Technique[]>([]);
	let tabString = $state(3), octave = $state(2), accidental = $state<'' | '#' | 'b'>('');
	const rhythm = () => `${dur}${dot ? '.' : ''}${triplet ? 't' : ''}${tie ? '~' : ''}`;
	function enter(note: string, mode: Mode) {
		token = note === 'r' ? `r/${rhythm()}` : `${note}${techs.length ? `[${techs.join(',')}]` : ''}/${rhythm()}`;
		add(undefined, mode);
	}
	const toggleTech = (t: Technique) => (techs = techs.includes(t) ? techs.filter((x) => x !== t) : [...techs, t]);

	// What's playable: buttons for anything that can't be played are disabled instead of failing on tap.
	const NOTE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
	const harmonicOn = $derived(techs.includes('harmonic'));
	const fretOk = (f: number) => !harmonicOn || f in HARMONIC;
	const playable = (p: number) => {
		const tuning = score?.instrument.tuning ?? [];
		return harmonicOn ? tuning.some((o) => Object.values(HARMONIC).includes(p - o)) : positions(p, tuning).length > 0;
	};
	const noteOk = (nm: string, oct = octave) => playable(parsePitch(`${nm}${accidental}${oct}`));
	const octaveOk = (oct: number) => oct >= 0 && oct <= 6 && NOTE_NAMES.some((nm) => noteOk(nm, oct));
	const greyed = $derived(entry === 'tab' ? Array.from({ length: 25 }, (_, f) => f).some((f) => !fretOk(f)) : NOTE_NAMES.some((nm) => !noteOk(nm)));
	const selectedLabel = $derived.by(() => {
		for (const b of score?.bars ?? []) for (const v of b.voices) for (const ev of v) if (ev.id === selected) return describe(ev);
		return '';
	});
	const stringNames = $derived(score ? [...score.instrument.tuning].reverse().map((p) => pitchName(p).replace(/-?\d+$/, '')) : []);

	/** Move the selected note(s) by semitones; stays on the same string when the fret allows. */
	function nudge(d: number) {
		if (!score || !selected) return;
		try {
			error = '';
			const s = structuredClone(score);
			for (const b of s.bars) for (const v of b.voices) for (const ev of v) {
				if (ev.id !== selected) continue;
				ev.notes = ev.notes.map((n) => {
					if (n.tech?.includes('harmonic')) throw new Error('Natural harmonics only exist at fixed frets, so they can\'t be nudged.');
					const pitch = n.pitch + d, fret = n.fret + d;
					return fret >= 0 && fret <= 24 ? { ...n, pitch, fret } : { ...n, pitch, ...place(pitch, s.instrument.tuning, n) };
				});
			}
			commit(s);
		} catch (err) { error = (err as Error).message; }
	}

	function locate(id: string) {
		score?.bars.forEach((b, i) => b.voices[0].forEach((e, j) => { if (e.id === id) cursor = { bar: i, index: j }; }));
	}

	function pick(e: Event) {
		const el = (e.target as Element).closest('[data-event-id]');
		if (!el || !score) return;
		selected = el.getAttribute('data-event-id');
		locate(selected!);
		change.bar = cursor.bar + 1;
		if (player.state === 'playing') player.play(score, { eventId: selected! });
	}

	function applyBarChange() {
		if (!score) return;
		try {
			error = '';
			const c: { tempo?: number; timeSig?: [number, number]; section?: string } = {};
			if (change.tempo) c.tempo = Number(change.tempo);
			if (change.timeSig) {
				const m = /^(\d+)\/(\d+)$/.exec(change.timeSig.trim());
				if (!m) throw new Error('Time signature looks like 3/4');
				c.timeSig = [Number(m[1]), Number(m[2])];
			}
			if (change.section) c.section = change.section;
			commit(applyChange(score, Math.min(score.bars.length, Math.max(1, change.bar)) - 1, c));
		} catch (err) { error = (err as Error).message; }
	}

	function setTuning(preset: string) {
		if (!score) return;
		try {
			const tuning = TUNINGS[preset];
			const s = structuredClone(score);
			s.instrument = { strings: tuning.length, tuning: [...tuning], preset };
			for (const b of s.bars) for (const v of b.voices) for (const ev of v) {
				let prev = null;
				for (const n of ev.notes) if (!n.tech?.includes('harmonic')) Object.assign(n, (prev = place(n.pitch, tuning, prev)));
			}
			commit(s);
		} catch (err) { error = (err as Error).message; }
	}

	const name = () => (score?.title || 'untitled').replace(/[^\w-]+/g, '-').toLowerCase();
	async function exportAs(kind: 'pdf' | 'ascii' | 'wav' | 'json') {
		if (!score) return;
		status = `Exporting ${kind.toUpperCase()}…`;
		if (kind === 'ascii') download(`${name()}.txt`, toAscii(score), 'text/plain');
		if (kind === 'json') { const b = await import('$lib/storage/basstab'); download(b.fileName(score), b.serialize(score), 'application/json'); }
		if (kind === 'pdf') download(`${name()}-${pdfMode.replace('+', '-')}.pdf`, await (await import('$lib/export/pdf')).toPdf(score, pdfMode, pdfTheme));
		if (kind === 'wav') {
			const [{ toWav }, { loadBank }] = await Promise.all([import('$lib/export/wav'), import('$lib/audio/render')]);
			download(`${name()}.wav`, toWav(score, await loadBank(base), { metronome: wavClick }));
		}
		status = `Exported ${kind.toUpperCase()}`;
	}

	async function copyLesson() {
		if (!score) return;
		const s = await saveScore({ ...score, id: crypto.randomUUID().slice(0, 8) });
		lesson = null;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() can't carry a query string; the path is resolved
		goto(`${resolve('/editor')}?id=${s.id}`, { replaceState: true });
		score = s;
	}

	const playToggle = () => (player.state === 'playing' ? player.pause() : player.play(score!));
	const meta = $derived(score ? barMeta(score) : []);
	const toggleLoop = () => (player.loop = player.loop ? null : { from: loopFrom - 1, to: Math.max(loopFrom, loopTo) - 1 });
</script>

<svelte:window bind:innerWidth={width} />

{#if score}
	<div class="row head">
		<label class="grow">Title <input class="grow" value={score.title} onchange={(e) => commit({ ...score!, title: e.currentTarget.value })} /></label>
		{#if lesson}<button onclick={copyLesson}>Save copy to library</button>{/if}
		<span class="dim" role="status">{status}</span>
	</div>
	{#if score.description}<p class="dim">{score.description}</p>{/if}

	<div class="transport row" role="toolbar" aria-label="Playback">
		<button class="primary" onclick={playToggle} aria-label={player.state === 'playing' ? 'Pause' : 'Play'} data-state={player.state}>{player.state === 'playing' ? '⏸ Pause' : '▶ Play'}</button>
		<button onclick={() => player.stop()} aria-label="Stop">■ Stop</button>
		<label><input type="checkbox" checked={player.metronome} onchange={(e) => player.setMetronome(e.currentTarget.checked)} /> Metronome</label>
		<span class="dim" data-testid="position">{player.position.toFixed(2)}s</span>
	</div>

	<div class="row">
		<label>View
			<select bind:value={view}>
				<option value="tab">Tab</option><option value="staff">Staff</option><option value="letter">Letters</option><option value="tab+staff">Tab + staff</option>
			</select>
		</label>
		<label>Tuning
			<select value={score.instrument.preset ?? ''} onchange={(e) => setTuning(e.currentTarget.value)}>
				{#each Object.keys(TUNINGS) as t (t)}<option value={t}>{t}</option>{/each}
			</select>
		</label>
	</div>

	<div class="score" onclick={pick} onkeydown={(e) => e.key === 'Enter' && pick(e)} role="presentation" data-testid="score">
		<!-- SVG is generated by src/lib/notation; every user string in it goes through esc() (VexFlow escapes its own text) -->
		<!-- eslint-disable svelte/no-at-html-tags -->
		{#if view === 'tab'}{@html tabSvg}{/if}
		{#if view === 'staff' || view === 'tab+staff'}{@html staffSvg}{/if}
		{#if view === 'letter'}{@html letterSvg}{/if}
		<!-- eslint-enable svelte/no-at-html-tags -->
	</div>

	{#if selected && selectedLabel}
		<div class="panel row selection" role="group" aria-label="Selected note">
			<span class="grow">Selected: <b>{selectedLabel}</b></span>
			<button type="button" onclick={() => nudge(1)}>▲ +1 semitone</button>
			<button type="button" onclick={() => nudge(-1)}>▼ −1 semitone</button>
			<button type="button" onclick={() => { commit(clearEvent(score!, selected!)); notice = 'Note deleted (its time is now a rest)'; }}>Delete note</button>
			<button type="button" onclick={() => player.play(score!, { eventId: selected! })}>Play from here</button>
		</div>
	{/if}

	<section class="panel entry" aria-label="Add notes">
		<div class="row">
			<label>Enter in
				<select bind:value={entry} aria-label="Entry notation">
					<option value="tab">Tab</option><option value="staff">Staff (pitch)</option><option value="letter">Letters</option>
				</select>
			</label>
			<span class="dim">Next note goes in bar {cursor.bar + 1}, slot {cursor.index + 1}</span>
		</div>
		<div class="row" role="group" aria-label="Rhythm">
			{#each DURS as [b, label, nm] (b)}
				<button type="button" aria-pressed={dur === b} aria-label={`${nm} note ${label}`} onclick={() => (dur = b)}>{label}</button>
			{/each}
			<button type="button" aria-pressed={dot} onclick={() => (dot = !dot)}>dot</button>
			<button type="button" aria-pressed={triplet} onclick={() => (triplet = !triplet)}>triplet</button>
			<button type="button" aria-pressed={tie} onclick={() => (tie = !tie)}>tie</button>
			<button type="button" onclick={() => enter('r', 'tab')}>Rest</button>
		</div>
		<details class="techs">
			<summary>Techniques{techs.length ? `: ${techs.join(', ')}` : ' (none)'}</summary>
			<div class="row" role="group" aria-label="Techniques">
				{#each TECHNIQUES as t (t)}
					<button type="button" class="chip" aria-pressed={techs.includes(t)} onclick={() => toggleTech(t)}>{t}</button>
				{/each}
			</div>
		</details>
		{#if entry === 'tab'}
			<div class="row" role="group" aria-label="String">
				{#each stringNames as nm, k (k)}
					<button type="button" aria-pressed={tabString === k + 1} aria-label={`${nm} string`} onclick={() => (tabString = k + 1)}>{nm}</button>
				{/each}
			</div>
			<div class="pad" role="group" aria-label="Fret">
				{#each Array.from({ length: 25 }, (_, f) => f) as f (f)}
					<button type="button" aria-label={`Fret ${f}`} disabled={!fretOk(f)} onclick={() => enter(`${tabString}:${f}`, 'tab')}>{f}</button>
				{/each}
			</div>
		{:else}
			<div class="row" role="group" aria-label="Accidental and octave">
				<button type="button" aria-pressed={accidental === '#'} aria-label="♯ sharp" onclick={() => (accidental = accidental === '#' ? '' : '#')}>♯</button>
				<button type="button" aria-pressed={accidental === 'b'} aria-label="♭ flat" onclick={() => (accidental = accidental === 'b' ? '' : 'b')}>♭</button>
				<button type="button" aria-label="Octave down" disabled={!octaveOk(octave - 1)} onclick={() => (octave -= 1)}>−</button>
				<span aria-live="polite">Octave {octave}</span>
				<button type="button" aria-label="Octave up" disabled={!octaveOk(octave + 1)} onclick={() => (octave += 1)}>+</button>
			</div>
			<div class="pad" role="group" aria-label="Note">
				{#each NOTE_NAMES as nm (nm)}
					<button type="button" aria-label={`Note ${nm}${accidental}${octave}`} disabled={!noteOk(nm)} onclick={() => enter(`${nm}${accidental}${octave}`, entry)}>{nm}{accidental}{octave}</button>
				{/each}
			</div>
		{/if}
		{#if greyed}<p class="dim small">Greyed out: {harmonicOn ? 'natural harmonics only ring at frets 3, 4, 5, 7, 9 and 12' : `not playable on this tuning (${score.instrument.preset ?? 'custom'})`}.</p>{/if}
		{#if error}<p class="error" role="alert">{error}</p>{:else if notice}<p class="ok" role="status">{notice}</p>{/if}
		<details>
			<summary>Type notes instead</summary>
			<form onsubmit={add}>
				<div class="row">
					<input class="grow" bind:value={token} placeholder={placeholder[entry]} aria-label="Note entry" autocapitalize="off" autocomplete="off" spellcheck="false" />
					<button class="primary" type="submit">Add</button>
				</div>
				<p class="dim small">Space-separate several. Durations 1 2 4 8 16 32, "." dots, "t" triplet, "~" tie, "r" rest, "+" chord, "&#123;Am7&#125;" chord symbol, [slide,hammer,pull,dead,ghost,harmonic,slap,pop,mute,staccato,accent].</p>
			</form>
		</details>
	</section>

	<details class="panel">
		<summary>Bar changes (time signature, tempo, section)</summary>
		<div class="row">
			<label>From bar <input type="number" min="1" max={score.bars.length} bind:value={change.bar} /></label>
			<label>Time sig <input bind:value={change.timeSig} placeholder={meta[change.bar - 1]?.timeSig.join('/')} size="4" /></label>
			<label>Tempo ({meta[change.bar - 1] ? tempoUnit(meta[change.bar - 1].timeSig) : '♩'}/min) <input bind:value={change.tempo} placeholder={String(meta[change.bar - 1]?.tempo ?? '')} size="4" inputmode="numeric" /></label>
			<label>Section <input bind:value={change.section} size="8" /></label>
			<button onclick={applyBarChange}>Apply</button>
		</div>
	</details>

	<details class="panel">
		<summary>A–B loop</summary>
		<div class="row">
			<label>From bar <input type="number" min="1" max={score.bars.length} bind:value={loopFrom} /></label>
			<label>To bar <input type="number" min="1" max={score.bars.length} bind:value={loopTo} /></label>
			<button onclick={toggleLoop} aria-pressed={!!player.loop}>{player.loop ? 'Loop on' : 'Loop off'}</button>
		</div>
	</details>

	<details class="panel" open>
		<summary>Export</summary>
		<div class="row">
			<label>PDF
				<select bind:value={pdfMode} aria-label="PDF notation"><option value="tab">Tab</option><option value="staff">Staff</option><option value="letter">Letters</option><option value="tab+staff">Tab + staff</option></select>
			</label>
			<select bind:value={pdfTheme} aria-label="PDF theme"><option value="dark">Dark</option><option value="light">Light</option></select>
			<button onclick={() => exportAs('pdf')}>Export PDF</button>
		</div>
		<div class="row">
			<button onclick={() => exportAs('ascii')}>Export ASCII tab</button>
			<label><input type="checkbox" bind:checked={wavClick} /> Metronome in WAV</label>
			<button onclick={() => exportAs('wav')}>Export WAV</button>
			<button onclick={() => exportAs('json')}>Export .basstab.json</button>
		</div>
	</details>
{:else if error}
	<p class="error" role="alert">{error}</p>
{:else}
	<p class="dim">Loading…</p>
{/if}

<style>
	.grow { flex: 1; min-width: 0; }
	.head { margin-top: 8px; }
	.transport { position: sticky; top: 53px; z-index: 1; background: var(--bg); padding: 6px 0; }
	.score { overflow-x: auto; margin: 8px 0; border: 1px solid var(--line); border-radius: 8px; }
	.score :global(.ev) { cursor: pointer; }
	.small { font-size: 0.85rem; }
	.pad { display: grid; grid-template-columns: repeat(auto-fill, minmax(48px, 1fr)); gap: 6px; margin: 8px 0; }
	.entry :global(button[aria-pressed='true']) { background: var(--accent); color: var(--bg); border-color: var(--accent); }
	.chip { padding: 0 10px; }
	.techs { margin-top: 6px; }
	.ok { color: var(--accent); margin: 6px 0; }
	.selection { position: sticky; bottom: 0; z-index: 1; }
	.selection .grow { flex-basis: 100%; }
	.entry summary { border: 1px solid var(--line); border-radius: 8px; padding: 0 12px; margin: 6px 0; width: fit-content; font-weight: 500; }
	.entry summary::before { content: '▸'; margin-right: 8px; }
	.entry details[open] > summary::before { content: '▾'; }
	.entry summary::-webkit-details-marker { display: none; }
	.entry button:disabled { opacity: 0.35; cursor: not-allowed; }
	input[type='number'] { width: 5em; }
	summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; }
</style>
