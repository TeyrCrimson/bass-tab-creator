# SPEC: bass-tab-creator v1

## Goal
A mobile-first, offline Svelte + TS PWA for drafting basslines in tab, standard notation or letter notation, with music-player playback, a metronome, local saves and export.

## Files and interfaces
- `package.json`: Vite + SvelteKit (static adapter) + TS; deps VexFlow (notation), Tone.js (audio), idb, jsPDF/svg2pdf; script `verify` runs every gate below
- `src/lib/model/`: score model (one source of truth): instrument (4/5/6 strings, tuning presets + custom), bars, voices, notes/chords, durations (dots, ties, tuplets), rests, techniques, sections/repeats/endings, chord symbols, tempo/time-sig events per bar
- `src/lib/model/rebar.ts`: time-sig/tempo/section changes apply from a bar onward and re-bar notes without changing pitch or duration
- `src/lib/model/fret.ts`: pitch→string/fret; pick the position closest to the previous note, editable afterwards
- `src/lib/notation/{tab,staff,letter}.ts`: render + input for each notation (any of them can be used for entry)
- `src/lib/audio/`: sampled bass engine (finger/slap/pop/muted/harmonic articulations), scheduler, metronome, A–B loop, follows repeats
- `src/lib/player/`: play, pause, play-from (tap a note or bar), stop, playhead that follows the score
- `src/lib/storage/`: IndexedDB autosave + library; `.basstab.json` import/export (versioned schema `schema/basstab.v1.json`)
- `src/lib/export/`: PDF (tab / staff / letter / tab+staff, dark or light), ASCII tab, WAV (metronome optional)
- `src/lib/import/`: `Importer` interface; only `.basstab.json` is implemented (it is also the seam for v2 transcription)
- `src/routes/`: Library, Editor, Lessons; service worker that precaches app + samples
- `static/samples/` + `static/samples/LICENSES.json`: bass samples with a licence entry per file
- `lessons/<feature>/<variation>.basstab.json` + `lessons/index.json`: 13 features × 3 most common variations = 39 drafts, each with a short explanation. They are the in-app Lessons tab and also the test fixtures. Features: rests-ties-dots, tuplets, slides, hammer-pull, dead-ghost, harmonics, double-stops, slap-pop, mutes-staccato-accents, sections-repeats, chord-symbols, time-sig-change, tempo-section-change
- `tests/unit/`, `tests/property/`, `tests/audio/`, `tests/e2e/`: see Done check
- `tests/budget/bundle.test.ts`: after `vite build`, gzip-size every JS chunk loaded by the initial route (from `.svelte-kit/output/client/.vite/manifest.json`), fail if the total exceeds the budget in `budget.json`; also fail if any file in `static/samples/` is missing from `LICENSES.json`
- `budget.json`: `{ "initialJsGzipKB": 450 }`, the single place to change the limit
- `tools/transcribe/`: Python CLI (uv) for laptop use: Demucs → Basic Pitch → fret placement (same rules as `fret.ts`, checked by a shared fixture) → `.basstab.json`; `tools/transcribe/tests/`

## Out of scope
- Sharing, public links, collaboration, accounts, cloud sync
- Backing tracks / drums / other instruments (v2)
- In-browser transcription (v2; the `Importer` seam is in v1)
- Imports other than `.basstab.json` (ASCII, Guitar Pro, MusicXML, MIDI)
- MusicXML / MIDI export

## Constraints
- Client-only, works offline after first load; no server (source: Teyr, 2026-11-26)
- Mobile-first; iOS Safari and Android Chrome are equal targets; audio unlocks on first tap; prompt to back up because iOS can evict storage (source: Teyr, 2026-11-26)
- Changing tempo, time sig or a section's rhythm never changes existing notes (source: Teyr, 2026-11-26)
- Sampled bass, permissive licence (CC0/CC-BY/MIT) recorded per file (source: Teyr, 2026-11-26; specific sample set NEEDS VERIFICATION)
- Initial JS ≤ 450 KB gzip, samples excluded (NEEDS VERIFICATION: VexFlow + Tone.js alone may be close to 300 KB)
- WCAG AA; tap targets ≥ 44 px; dark theme by default (source: Teyr preferences)

## Unspecified (do not build)
- Which sample library: needs a candidate that passes the licence check
- v2 transcription UX in the browser (HTDemucs ONNX ~84 MB): needs its own spec

## Done check
- `npm run verify` → exit 0, running in order:
  - `svelte-check` + `eslint` clean; `vitest run tests/unit tests/property`: model, rebar, fret placement, ASCII/PDF export, `.basstab.json` round-trip, fast-check property that tab↔staff↔letter conversions never lose a note
  - `vitest run tests/audio`: every one of the 39 lessons offline-rendered; onsets within ±10 ms and pitches within ±30 cents of the fixture; metronome clicks on beats; repeats and A–B loop followed; no lesson silent
  - `playwright test` on Pixel 7 (Chromium) and iPhone 14 (WebKit) + desktop Chrome: draft a bar in each notation, play/pause/play-from/stop, metronome toggle, save → reload → still there, export PDF/ASCII/WAV, offline reload still plays a lesson, axe-core reports 0 serious/critical
  - `vite build && vitest run tests/budget`: prints initial-route JS gzip KB vs `budget.json`, and passes only if it is under the budget and every sample is licensed. A deliberately oversized fixture chunk must make it fail, so the check can't pass while it is broken
  - `uv run --project tools/transcribe pytest -q`: synthetic bass WAV → `.basstab.json` with the expected notes, validated against `schema/basstab.v1.json`

## Goal line
/goal Implement SPEC.md. Done when `npm run verify` exits 0 (including the `uv run --project tools/transcribe pytest -q` step), with the full output shown in the transcript, and all 39 lesson fixtures listed as passing the audio render check; no files changed outside the SPEC.md "Files and interfaces" list; nothing from Out of scope or Unspecified built; or stop after 60 turns.
