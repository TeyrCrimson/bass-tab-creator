# Plan: exercise the Demucs path of tools/transcribe

Status: done, then **parked** (2026-12-03, Teyr). Steps 1-4 ran. Transcription quality is the open problem.

## Result on a real song (first 120 s, compared with an independent pYIN pitch track of the stem)
- Tuning is not the cause: the stem is within 3 cents of A440.
- 515 notes: 66% exact pitch, 13% right note in the wrong octave, 15% a different note (about half of them
  one semitone off, which is what made it sound like the wrong key), 7% with no clear bass pitch.
- Likely fix when this resumes: correct each Basic Pitch note's pitch from the pYIN track and drop notes
  above the bass range. Needs ground truth to evaluate (a song with a known-correct bass tab, or test
  mixes built from the lessons), since measuring against pYIN itself would be circular.

## Why
`bass-transcribe --separate` (Demucs -> Basic Pitch) shipped untested in v1. Solo-bass input is covered by
`tests/test_transcribe.py`; full mixes are not.

## Steps
1. **CPU-only torch.** `separate` extra pulls torch/torchaudio from the PyTorch CPU index (`[tool.uv.sources]`),
   so the image doesn't download multi-GB CUDA wheels. Pins: `demucs==4.0.1`, `torch/torchaudio <2.9`.
2. **Separate image.** Dockerfile stage `demucs` (`docker build --target demucs -t bass-tab-creator:demucs .`):
   adds ffmpeg (Demucs reads mp3 through it), installs the extra, and bakes the `htdemucs` weights in.
   The default image and `npm run verify` are unchanged.
3. **Known-answer test.** `tools/transcribe/tests/test_separate.py` mixes a synthetic bassline (known notes)
   with synthetic kick/snare/hats and a chord pad, runs `transcribe(..., separate=True)`, and passes if
   >= 90% of the expected notes are found with the right pitch within one 16th of their onset.
   Skips when Demucs isn't installed, so it only runs in the `demucs` image.
4. **One real song, by ear.** Run the CLI on `audio/*.mp3` (git-ignored, never committed); keep the
   separated bass stem and the `.basstab.json` next to it for Teyr to listen to and open in the app.

## Run
    docker build --target demucs -t bass-tab-creator:demucs .
    docker run --rm bass-tab-creator:demucs uv run --project tools/transcribe --extra separate pytest -q -rs

## Not in scope
Tempo detection (the CLI takes `--bpm`), time signatures other than 4/4, in-browser separation (v2).
