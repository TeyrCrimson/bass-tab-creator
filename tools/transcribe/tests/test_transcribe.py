import json
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from bass_transcribe.fret import place_all
from bass_transcribe.score import build_score
from bass_transcribe.transcribe import transcribe, validate

HERE = Path(__file__).parent
CASES = json.loads((HERE / "fret_cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_fret_placement_matches_shared_fixture(case):
    assert [list(p) for p in place_all(case["pitches"], case["tuning"])] == case["expected"]


def bass_wav(path, notes, bpm=120, sr=22050):
    """Synthetic plucked bass: harmonic partials with decay, one note per beat."""
    beat = 60 / bpm
    out = np.zeros(int((len(notes) + 1) * beat * sr))
    t = np.arange(int(beat * 0.95 * sr)) / sr
    for i, midi in enumerate(notes):
        f0 = 440 * 2 ** ((midi - 69) / 12)
        tone = sum(np.exp(-(1.5 + 0.8 * k) * t) * np.sin(2 * np.pi * k * f0 * t) / k ** 1.2 for k in range(1, 12))
        tone *= np.minimum(1, t / 0.003) * np.minimum(1, (t[-1] - t) / 0.01)
        start = int(i * beat * sr)
        out[start:start + len(t)] += tone
    sf.write(path, 0.8 * out / np.abs(out).max(), sr)


def test_synthetic_bass_wav_transcribes_to_expected_notes(tmp_path):
    expected = [33, 36, 38, 40, 43, 45, 43, 40]  # A1 C2 D2 E2 G2 A2 G2 E2, quarter notes at 120 bpm
    wav = tmp_path / "line.wav"
    bass_wav(wav, expected)
    score = transcribe(wav, bpm=120)
    validate(score)
    events = [e for b in score["bars"] for e in b["voices"][0]]
    onsets, t, sounding = [], 0, []
    tied = False
    for e in events:
        if e["notes"] and not tied:
            onsets.append(t)
            sounding.append(e["notes"][0])
        tied = bool(e.get("tie")) and bool(e["notes"])
        t += {1: 16, 2: 8, 4: 4, 8: 2, 16: 1}[e["dur"]["base"]] * (1.5 if e["dur"].get("dots") else 1)
    assert [n["pitch"] for n in sounding] == expected
    assert onsets == [i * 4 for i in range(len(expected))]
    assert [[n["string"], n["fret"]] for n in sounding] == [list(p) for p in place_all(expected, [28, 33, 38, 43])]


def test_build_score_ties_across_barlines_and_validates():
    score = validate(build_score([(0, 1.5, 33), (1.5, 2.5, 38)], bpm=120))
    first = score["bars"][0]["voices"][0]
    assert first[-1]["tie"] is True and first[-1]["notes"][0]["pitch"] == 38
    assert score["bars"][1]["voices"][0][0]["notes"][0]["pitch"] == 38


def test_out_of_range_detections_fold_by_octaves():
    score = validate(build_score([(0, 0.5, 68), (0.5, 1.0, 16)], bpm=120))
    pitches = [e["notes"][0]["pitch"] for e in score["bars"][0]["voices"][0] if e["notes"]]
    assert pitches == [56, 28]
