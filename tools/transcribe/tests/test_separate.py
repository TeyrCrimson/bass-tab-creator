"""Demucs path: a synthetic full mix with a known bassline. Runs only where the `separate` extra is installed
(the `demucs` Docker stage); skipped otherwise."""
import numpy as np
import pytest
import soundfile as sf

pytest.importorskip("demucs")

from bass_transcribe.transcribe import transcribe  # noqa: E402

SR, BPM = 44100, 110
BEAT = 60 / BPM
EXPECTED = [33, 33, 36, 38, 40, 38, 36, 31, 33, 33, 36, 38, 43, 40, 38, 36]  # quarter notes


def tone(f0, n, partials, decay):
    t = np.arange(n) / SR
    return sum(np.exp(-decay(k) * t) * np.sin(2 * np.pi * k * f0 * t + k) / k ** 1.2 for k in partials)


def mix(path):
    total = int((len(EXPECTED) + 1) * BEAT * SR)
    bass, drums, pad = np.zeros(total), np.zeros(total), np.zeros(total)
    rng = np.random.default_rng(7)
    n = int(BEAT * 0.95 * SR)
    for i, midi in enumerate(EXPECTED):
        s = int(i * BEAT * SR)
        b = tone(440 * 2 ** ((midi - 69) / 12), n, range(1, 14), lambda k: 1.5 + 0.8 * k)
        b *= np.minimum(1, np.arange(n) / (0.003 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.01 * SR))
        bass[s:s + n] += b
        k = int(0.15 * SR)  # kick on every beat: 110 -> 45 Hz sweep
        t = np.arange(k) / SR
        drums[s:s + k] += 0.9 * np.sin(2 * np.pi * (45 * t + 65 * (1 - np.exp(-t / 0.03)) * 0.03)) * np.exp(-t / 0.05)
        if i % 2:  # snare on 2 and 4
            drums[s:s + int(0.12 * SR)] += 0.5 * rng.standard_normal(int(0.12 * SR)) * np.exp(-np.arange(int(0.12 * SR)) / (0.03 * SR))
        for h in (0, 0.5):  # hats on eighths
            hs = s + int(h * BEAT * SR)
            hat = np.diff(rng.standard_normal(int(0.04 * SR) + 1)) * np.exp(-np.arange(int(0.04 * SR)) / (0.008 * SR))
            drums[hs:hs + len(hat)] += 0.15 * hat
    for bar, chord in enumerate([(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]):  # Am F C G pad
        s, e = int(bar * 4 * BEAT * SR), min(total, int((bar + 1) * 4 * BEAT * SR))
        for m in chord:
            pad[s:e] += 0.12 * tone(440 * 2 ** ((m - 69) / 12), e - s, range(1, 6), lambda k: 0.3)
    x = 0.9 * bass / np.abs(bass).max() + 0.6 * drums / np.abs(drums).max() + 0.5 * pad / np.abs(pad).max()
    sf.write(path, np.stack([x, x], 1) / np.abs(x).max() * 0.9, SR)


def test_full_mix_separates_and_transcribes_the_bassline(tmp_path):
    wav = tmp_path / "mix.wav"
    mix(wav)
    score = transcribe(wav, bpm=BPM, separate=True)
    found, t, tied = [], 0, False
    for e in (e for b in score["bars"] for e in b["voices"][0]):
        if e["notes"] and not tied:
            found.append((t, e["notes"][0]["pitch"]))
        tied = bool(e.get("tie")) and bool(e["notes"])
        t += {1: 16, 2: 8, 4: 4, 8: 2, 16: 1}[e["dur"]["base"]] * (1.5 if e["dur"].get("dots") else 1)
    hits = sum(any(abs(ft - i * 4) <= 1 and fp == p for ft, fp in found) for i, p in enumerate(EXPECTED))
    print(f"found {len(found)} notes; {hits}/{len(EXPECTED)} expected notes matched")
    assert hits >= 0.9 * len(EXPECTED)
