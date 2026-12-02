"""Convert Karoryfer "Growlybass" (CC0) into the app's sample format and record it in LICENSES.json.

Source: https://sfzinstruments.github.io/basses/growlybass
Download Karoryfer.Growlybass.v1.002.zip, unpack it, and point this at its Growlybass folder:

    uv run --project tools/transcribe python tools/samples/convert_growlybass.py "<unpacked>/Growlybass" static/samples

Uses the sustained notes ("f" layer, first round robin) for `finger` and the staccato notes for `muted`
(palm mute and dead notes). Staccato notes are too short to measure tuning reliably, so each takes the
tuning measured on the sustained recording of the same note.

The pack's SFZ maps every sample one octave above its real pitch (the usual notation convention for
bass), so the real MIDI note is the SFZ key minus 12 (checked by measuring: e2 -> E1, a3 -> A2).
Per file: resample to 22.05 kHz, retune to 0 cents, trim any soft lead-in so the note starts on time,
cut to 2 s with a 50 ms fade, 16-bit mono.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

SR = 22050


def cents_off(x, sr, midi, start=0.15, dur=0.6):
    """Harmonic-comb pitch estimate: cents between the recording and `midi`, 0.5-cent steps."""
    if len(x) / sr < start + dur:  # short (staccato) files: measure what there is, past the attack
        start, dur = 0.04, len(x) / sr - 0.06
    seg = x[int(start * sr):int(start * sr) + int(dur * sr)]
    seg = seg * np.hanning(len(seg))
    f0 = 440 * 2 ** ((midi - 69) / 12)
    n = len(seg) * 16
    spec, freqs = np.abs(np.fft.rfft(seg, n)), np.fft.rfftfreq(n, 1 / sr)
    score = lambda c: sum(np.interp(k * f0 * 2 ** (c / 1200), freqs, spec) / k ** 0.5 for k in range(1, 7))
    return max(np.arange(-60, 60.1, 0.5), key=score)


def convert(x, sr, midi, cents=None):
    """cents: known tuning offset (e.g. from a longer recording of the same note); measured if omitted."""
    c = cents_off(x, sr, midi) if cents is None else cents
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


# file name prefix -> pitch_keycenter in growlybass_clean.sfz; sounding pitch is 12 lower
SFZ_KEYS = {"db2": 37, "e2": 40, "gb2": 42, "a2": 45, "c3": 48, "eb3": 51, "gb3": 54, "a3": 57,
            "c4": 60, "eb4": 63, "gb4": 66, "a4": 69, "c5": 72, "eb5": 75}
SOURCE = "https://sfzinstruments.github.io/basses/growlybass"
AUTHOR = "Karoryfer Lecolds (Growlybass, Squier Jazz Bass)"
KINDS = {"finger": "sustain/{n}_f_rr1.wav", "muted": "staccato/{n}_staccato_rr1.wav"}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("src", type=Path, help="the pack's Growlybass folder")
    ap.add_argument("dst", type=Path, nargs="?", default=Path("static/samples"))
    ap.add_argument("--finger-roots", default="", help="comma-separated MIDI notes to take for finger (default: all)")
    ap.add_argument("--measure", action="store_true", help="only print each file's tuning")
    a = ap.parse_args(argv)
    only = {int(x) for x in a.finger_roots.split(",") if x}
    lic_path = a.dst / "LICENSES.json"
    lic = json.loads(lic_path.read_text()) if lic_path.exists() else {"files": {}}
    def load(pattern, name):
        x, sr = sf.read(a.src / pattern.format(n=name), dtype="float64")
        return (x.mean(axis=1) if x.ndim > 1 else x), sr

    sustain_cents = {name: cents_off(*load(KINDS["finger"], name), key - 12) for name, key in SFZ_KEYS.items()}
    for artic, pattern in KINDS.items():
        for name, key in SFZ_KEYS.items():
            midi = key - 12
            if artic == "finger" and only and midi not in only:
                continue
            if a.measure:
                print(f"{artic} {name} -> MIDI {midi}: {sustain_cents[name]:+.1f} cents")
                continue
            x, sr = load(pattern, name)
            y, c, lead = convert(x, sr, midi, cents=sustain_cents[name])
            out = f"{artic}-{midi}.wav"
            sf.write(a.dst / out, y.astype(np.float32), 22050, subtype="PCM_16")
            lic["files"][out] = {
                "licence": "CC0-1.0", "author": AUTHOR, "artic": artic, "root": midi,
                "source": f"{SOURCE} (v1.002, {pattern.format(n=name)}; resampled to 22.05 kHz 16-bit, "
                          f"retuned by {-c:+.1f} cents, lead-in trimmed by {lead} ms, cut to 2 s)",
            }
            print(f"{out}: retuned {-c:+.1f} cents, trimmed {lead} ms")
    if not a.measure:
        lic["files"] = dict(sorted(lic["files"].items()))
        lic_path.write_text(json.dumps(lic, indent="\t") + "\n")


if __name__ == "__main__":
    main()
