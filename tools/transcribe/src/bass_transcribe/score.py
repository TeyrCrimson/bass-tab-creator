"""Note list (seconds, MIDI) -> .basstab.json v1 score dict: 16th-note grid, 4/4 bars, ties across barlines."""
from .fret import MAX_FRET, place

TUNINGS = {
    "4-standard": [28, 33, 38, 43],
    "4-drop-d": [26, 33, 38, 43],
    "5-standard": [23, 28, 33, 38, 43],
    "6-standard": [23, 28, 33, 38, 43, 48],
}
# lengths in 16ths -> duration
DURS = [(16, {"base": 1}), (12, {"base": 2, "dots": 1}), (8, {"base": 2}), (6, {"base": 4, "dots": 1}),
        (4, {"base": 4}), (3, {"base": 8, "dots": 1}), (2, {"base": 8}), (1, {"base": 16})]


def split(n):
    out = []
    for size, d in DURS:
        while n >= size:
            out.append(dict(d))
            n -= size
    return out


def fold(midi, tuning):
    """Move a pitch by octaves into the instrument's range: out-of-range detections are octave errors."""
    lo, hi = min(tuning), max(tuning) + MAX_FRET
    while midi > hi:
        midi -= 12
    while midi < lo:
        midi += 12
    return midi


def build_score(notes, bpm=120.0, preset="4-standard", title="Transcription"):
    """notes: iterable of (start_s, end_s, midi). Monophonic; overlaps are cut at the next onset."""
    tuning = TUNINGS[preset]
    notes = [(a, b, fold(int(m), tuning)) for a, b, m in notes]
    step = 60.0 / bpm / 4
    grid = []
    for start, end, midi in sorted(notes):
        a = round(start / step)
        b = max(a + 1, round(end / step))
        if grid and a <= grid[-1][0]:
            continue
        if grid and grid[-1][1] > a:
            grid[-1][1] = a
        grid.append([a, b, int(midi)])
    total = max((b for _, b, _ in grid), default=16)
    bars = [[] for _ in range(-(-total // 16))]
    ids = iter(range(1, 10**9))
    prev = None

    def emit(t, length, note):
        # cut at barlines; pieces of a note are tied
        while length > 0:
            bar, pos = divmod(t, 16)
            piece = min(length, 16 - pos)
            durs = split(piece)
            for k, d in enumerate(durs):
                ev = {"id": f"t{next(ids)}", "dur": d, "notes": [dict(note)] if note else []}
                if note and (k < len(durs) - 1 or length > piece):
                    ev["tie"] = True
                bars[bar].append(ev)
            t += piece
            length -= piece

    t = 0
    for a, b, midi in grid:
        if a > t:
            emit(t, a - t, None)
        s, f = place(midi, tuning, prev)
        prev = (s, f)
        emit(a, b - a, {"pitch": midi, "string": s, "fret": f})
        t = b
    if t < len(bars) * 16:
        emit(t, len(bars) * 16 - t, None)
    return {
        "version": 1, "id": "transcription", "title": title,
        "instrument": {"strings": len(tuning), "tuning": tuning, "preset": preset},
        "tempo": bpm, "timeSig": [4, 4],
        "bars": [{"voices": [evs]} for evs in bars],
    }
