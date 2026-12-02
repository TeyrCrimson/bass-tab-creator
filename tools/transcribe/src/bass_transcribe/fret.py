"""Pitch -> string/fret. Mirrors src/lib/model/fret.ts exactly; both are checked by tests/fret_cases.json.

No previous note: lowest fret, ties -> lowest string.
Otherwise minimise (|fret - prev.fret|, |string - prev.string|, fret, string).
"""
MAX_FRET = 24


def positions(pitch, tuning, max_fret=MAX_FRET):
    return [(s, pitch - o) for s, o in enumerate(tuning) if 0 <= pitch - o <= max_fret]


def place(pitch, tuning, prev=None):
    c = positions(pitch, tuning)
    if not c:
        raise ValueError(f"Pitch {pitch} is out of range for this tuning")
    if prev is None:
        return min(c, key=lambda p: (p[1], p[0]))
    return min(c, key=lambda p: (abs(p[1] - prev[1]), abs(p[0] - prev[0]), p[1], p[0]))


def place_all(pitches, tuning):
    out, prev = [], None
    for p in pitches:
        prev = place(p, tuning, prev)
        out.append(prev)
    return out
