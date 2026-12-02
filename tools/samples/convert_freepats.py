"""Convert FreePats "Finger Bass YR" (CC0) into the app's sample format and record it in LICENSES.json.

Source: https://freepats.zenvoid.org/ElectricGuitar/clean-electric-bass.html#BassYR
Download FingerBassYR-SFZ+WAV-20190930.7z, unpack it, and point this at its samples/finger folder:

    uv run --project tools/transcribe python tools/samples/convert_freepats.py "<unpacked>/samples/finger" static/samples
    uv run --project tools/transcribe python tools/samples/convert_freepats.py "<unpacked>/samples/finger" --measure

Per file: resample 44.1 -> 22.05 kHz, retune to 0 cents (the recordings are up to 12 cents off), trim any
soft lead-in so the note starts on time (D#2 had ~11 ms), cut to 2 s with a 50 ms fade, 16-bit mono.
Synthesised roots that these replace are skipped by `npm run samples` (RECORDED in src/lib/audio/synth.ts).
"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

NAMES = {"E": 28, "F": 29, "F#": 30, "G": 31, "G#": 32, "A": 33, "A#": 34, "B": 35, "C": 36, "C#": 37, "D": 38, "D#": 39}
SR = 22050
SOURCE = "https://freepats.zenvoid.org/ElectricGuitar/clean-electric-bass.html#BassYR"
AUTHOR = 'Andrea Biasior (FreePats "Finger Bass YR", Yamaha RBX)'


def cents_off(x, sr, midi, start=0.15, dur=0.6):
    """Harmonic-comb pitch estimate: cents between the recording and `midi`, 0.5-cent steps."""
    seg = x[int(start * sr):int((start + dur) * sr)] * np.hanning(int(dur * sr))
    f0 = 440 * 2 ** ((midi - 69) / 12)
    n = len(seg) * 16
    spec, freqs = np.abs(np.fft.rfft(seg, n)), np.fft.rfftfreq(n, 1 / sr)
    score = lambda c: sum(np.interp(k * f0 * 2 ** (c / 1200), freqs, spec) / k ** 0.5 for k in range(1, 7))
    return max(np.arange(-60, 60.1, 0.5), key=score)


def convert(x, sr, midi):
    c = cents_off(x, sr, midi)
    y = resample_poly(x, 1, 2) if sr == 44100 else resample_poly(x, SR, sr)
    ratio = 2 ** (-c / 1200)  # playing faster by this ratio moves the pitch by -c cents
    y = np.interp(np.arange(0, (len(y) - 1) / ratio) * ratio, np.arange(len(y)), y)
    env = np.array([np.mean(np.abs(y[int(i * SR / 1000):int((i + 1) * SR / 1000)])) for i in range(100)])
    lead = max(0, int(np.argmax(env > 0.1 * env.max())) - 1)  # start 1 ms before the 10% point
    y = y[int(lead * SR / 1000):][: 2 * SR].copy()
    y[:22] *= np.linspace(0, 1, 22)
    fade = int(0.05 * SR)
    y[-fade:] *= np.linspace(1, 0, fade)
    return 0.9 * y / np.abs(y).max(), c, lead


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("src", type=Path, help="the pack's samples/finger folder")
    ap.add_argument("dst", type=Path, nargs="?", default=Path("static/samples"))
    ap.add_argument("--measure", action="store_true", help="only print each file's tuning")
    a = ap.parse_args(argv)
    lic_path = a.dst / "LICENSES.json"
    lic = json.loads(lic_path.read_text()) if lic_path.exists() else {"files": {}}
    for name, midi in NAMES.items():
        x, sr = sf.read(a.src / f"{name}.wav", dtype="float64")
        if x.ndim > 1:
            x = x.mean(axis=1)
        if a.measure:
            print(f"{name:3s} MIDI {midi}: {cents_off(x, sr, midi):+.1f} cents")
            continue
        y, c, lead = convert(x, sr, midi)
        out = f"finger-{midi}.wav"
        sf.write(a.dst / out, y.astype(np.float32), SR, subtype="PCM_16")
        lic["files"][out] = {
            "licence": "CC0-1.0", "author": AUTHOR, "artic": "finger", "root": midi,
            "source": f"{SOURCE} (version 2019-09-30; resampled to 22.05 kHz 16-bit, retuned by {-c:+.1f} cents, "
                      f"lead-in trimmed by {lead} ms, cut to 2 s)",
        }
        print(f"{out}: retuned {-c:+.1f} cents, trimmed {lead} ms")
    if not a.measure:
        lic["files"] = dict(sorted(lic["files"].items()))
        lic_path.write_text(json.dumps(lic, indent="\t") + "\n")


if __name__ == "__main__":
    main()
