"""WP89: fold the words a mic heard from another speaker (bleed) under the speaker's.

Four mics in one room hear each other. When the leak is loud enough that Auto-Silence
keeps the track open, Whisper transcribes it too, and the transcript shows the same word
on two or three tracks a few milliseconds apart (owner 2026-12-17: "tunne." on Tuija,
Tuukka and Antto at 4:16,438 / 4:16,463 / 4:16,478). The audio is not touched here: this
only decides which copy the transcript shows.

Two words on different tracks are copies of one when their texts are the same (case and
punctuation aside) and their starts are within ``SINGLE_S`` of each other, or within
``RUN_S`` when the word before or after them on both tracks is a copy too (the leaked
copy's timing drifts more, but a run of words agreeing is no coincidence). Copies are
grouped; the speaker is the track with the most words around (``AROUND_S`` either side:
the speaker has the sentence, the leak only its louder words), the earliest on a tie.
The others are left out and the kept word lists their tracks in ``echoes``.

Pure: no project, no audio. ``fold`` copies the words it changes and never edits its
input.
"""

from __future__ import annotations

import re
from bisect import bisect_left, bisect_right

#: A lone word: its copy starts within this (seconds). The owner's case spread 40 ms.
SINGLE_S = 0.08
#: A word whose neighbour is a copy too: within this (seconds).
RUN_S = 0.25
#: How far either side the speech that decides the speaker is counted (seconds).
AROUND_S = 3.0

_PUNCT = re.compile(r"[^\w]+", re.UNICODE)


def _norm(text: str) -> str:
    return _PUNCT.sub("", text.casefold())


def fold(words: list[dict], rate: float, *, keep_leaks: bool = False) -> list[dict]:
    """``words`` (time order, each ``{"w", "track", "s", ...}`` in frames at ``rate``)
    without the leaked copies; a kept word that had copies is a new dict with ``echoes``
    (their tracks in time order). ``keep_leaks`` (View > Show mic leak) keeps the copies
    in place instead, each a new dict with ``leak_of``: the speaker's track."""
    n = len(words)
    if n < 2 or rate <= 0:
        return list(words)
    single, run = SINGLE_S * rate, RUN_S * rate
    norms = [_norm(str(x.get("w", ""))) for x in words]
    starts = [x["s"] for x in words]
    tracks = [x.get("track") for x in words]

    # Each word's neighbours on its own track, and every track's starts (for the
    # speech around a word).
    by_track: dict[object, list[int]] = {}
    for i, track in enumerate(tracks):
        by_track.setdefault(track, []).append(i)
    prev_on = [-1] * n
    next_on = [-1] * n
    for idx in by_track.values():
        for k in range(1, len(idx)):
            prev_on[idx[k]] = idx[k - 1]
            next_on[idx[k - 1]] = idx[k]
    track_starts = {track: [starts[i] for i in idx] for track, idx in by_track.items()}

    def same(i: int, j: int, window: float) -> bool:
        return (i >= 0 and j >= 0 and norms[i] != "" and norms[i] == norms[j]
                and abs(starts[i] - starts[j]) <= window)

    # Union-find over the pairs that are copies.
    parent = list(range(n))
    grouped_tracks: dict[int, set[object]] = {}

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    joined = False
    for i in range(n):
        if not norms[i]:
            continue
        j = i + 1
        while j < n and starts[j] - starts[i] <= run:
            if tracks[j] != tracks[i] and norms[j] == norms[i]:
                close = abs(starts[j] - starts[i]) <= single
                linked = (same(prev_on[i], prev_on[j], run)
                          or same(next_on[i], next_on[j], run))
                if close or linked:
                    a, b = root(i), root(j)
                    if a != b:
                        a_tracks = grouped_tracks.get(a) or {tracks[a]}
                        b_tracks = grouped_tracks.get(b) or {tracks[b]}
                        # One word per track in a group: an intermediate leak
                        # must not join two distinct repeats by the same speaker.
                        if a_tracks.isdisjoint(b_tracks):
                            parent[b] = a
                            grouped_tracks[a] = a_tracks | b_tracks
                            grouped_tracks.pop(b, None)
                            joined = True
            j += 1
    if not joined:
        return list(words)

    groups: dict[int, list[int]] = {}
    for i in range(n):
        groups.setdefault(root(i), []).append(i)

    around = AROUND_S * rate

    def speech_around(i: int) -> int:
        at = track_starts[tracks[i]]
        lo, hi = starts[i] - around, starts[i] + around
        return bisect_right(at, hi) - bisect_left(at, lo)

    drop: dict[int, object] = {}  # a leaked copy -> the speaker's track
    echoes_of: dict[int, list] = {}
    for members in groups.values():
        if len(members) < 2:
            continue
        keep = max(members, key=lambda i: (speech_around(i), -starts[i], -i))
        others = [i for i in members if i != keep]
        drop.update(dict.fromkeys(others, tracks[keep]))
        others.sort(key=lambda i: (starts[i], i))
        echoes_of[keep] = [tracks[i] for i in others]

    out = []
    for i, word in enumerate(words):
        if i in drop:
            if keep_leaks:
                out.append({**word, "leak_of": drop[i]})
            continue
        out.append({**word, "echoes": echoes_of[i]} if i in echoes_of else word)
    return out
