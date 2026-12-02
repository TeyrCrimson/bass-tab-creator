import argparse
import json
from pathlib import Path

from .score import TUNINGS
from .transcribe import transcribe


def main(argv=None):
    ap = argparse.ArgumentParser(prog="bass-transcribe", description="Audio file -> .basstab.json draft")
    ap.add_argument("audio", type=Path)
    ap.add_argument("-o", "--output", type=Path)
    ap.add_argument("--bpm", type=float, default=120.0)
    ap.add_argument("--tuning", choices=sorted(TUNINGS), default="4-standard")
    ap.add_argument("--separate", action="store_true", help="isolate the bass with Demucs first (full mixes)")
    a = ap.parse_args(argv)
    score = transcribe(a.audio, bpm=a.bpm, preset=a.tuning, separate=a.separate)
    out = a.output or a.audio.with_suffix(".basstab.json")
    out.write_text(json.dumps(score, indent="\t") + "\n")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
