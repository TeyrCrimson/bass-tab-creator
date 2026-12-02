import json
import tempfile
from pathlib import Path

import jsonschema

from .score import build_score

SCHEMA = Path(__file__).resolve().parents[4] / "schema" / "basstab.v1.json"


def separate_bass(path):
    """Demucs (optional extra `separate`): returns the path of the isolated bass stem."""
    try:
        import demucs.separate
    except ImportError as e:
        raise SystemExit("Source separation needs the extra: uv sync --project tools/transcribe --extra separate") from e
    out = Path(tempfile.mkdtemp())
    demucs.separate.main(["--two-stems", "bass", "-n", "htdemucs", "-o", str(out), str(path)])
    return next(out.rglob("bass.wav"))


def detect_notes(path, min_ms=60):
    """Basic Pitch -> monophonic (start, end, midi) list; octave-up ghosts of a sounding note are dropped."""
    from basic_pitch import ICASSP_2022_MODEL_PATH
    from basic_pitch.inference import predict

    _, _, events = predict(str(path), ICASSP_2022_MODEL_PATH, minimum_frequency=28.0, maximum_frequency=500.0,
                           minimum_note_length=min_ms)
    notes = sorted((s, e, p, a) for s, e, p, a, _ in events if e - s >= min_ms / 1000)
    kept = []
    for s, e, p, a in notes:
        clash = [k for k in kept if s < k[1] - 0.03 and k[0] < e - 0.03]
        if any((p - k[2]) % 12 == 0 and p > k[2] for k in clash):
            continue  # harmonic of a lower note already sounding
        kept = [k for k in kept if not ((k[2] - p) % 12 == 0 and k[2] > p and k in clash)]
        kept.append((s, e, p, a))
    out = []
    for s, e, p, a in sorted(kept):
        if out and s < out[-1][1] - 0.03 and abs(s - out[-1][0]) < 0.05:
            if a > out[-1][3]:
                out[-1] = (s, e, p, a)
            continue
        out.append((s, e, p, a))
    return [(s, e, p) for s, e, p, _ in out]


def validate(score):
    jsonschema.validate(score, json.loads(SCHEMA.read_text()))
    return score


def transcribe(path, bpm=120.0, preset="4-standard", separate=False, title=None):
    src = separate_bass(path) if separate else path
    return validate(build_score(detect_notes(src), bpm=bpm, preset=preset, title=title or Path(path).stem))
