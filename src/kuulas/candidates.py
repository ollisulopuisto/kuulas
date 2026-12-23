"""Cut candidates (WP18): proposed cuts, found or marked, never applied by themselves.

A candidate names a stretch of a *recording*, never of the timeline: a media id
and ``[start, end)`` in flicks from that media's start, the same clock as
transcript words (docs/FORMAT.md). Its timeline position is derived from the
clips every time (``place``), so it follows its audio through every later move,
trim and cut, and an id made from the recording range (``candidate_id``) stays
the same however the edit changes. A candidate in a sync group is anchored to
the group's main recording and covers every track of the group.

Kinds: ``silence`` (nobody speaks for ``MIN_SILENCE_S``), ``filler`` (a
hesitation or a discourse filler from the transcript), ``retake`` (a word or
phrase said again at once: the first take is the cut), ``breath`` (reserved:
the level analysis cannot yet tell a breath from speech, so nothing makes it)
and ``marked`` (the user's D key). States: ``open``, ``cut`` (accepted),
``kept`` (rejected: never proposed again).

This module is pure: project, transcripts and optional silence data in,
candidates and plans out. It reads no audio. The session stores the
candidates in the material root under ``candidates`` (``{id: record}``), so
every edit sees them and each change is one undoable material step.
"""

from __future__ import annotations

import hashlib
import re
from bisect import bisect_left, bisect_right
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from typing import Any, NamedTuple

from . import edit_scope, ops
from .clock import FLICKS, flicks_to_frames, frames_to_flicks
from .gate import split_by_gate
from .messages import language, t
from .model import Project

KINDS = ("silence", "filler", "retake", "breath", "marked")
STATES = ("open", "cut", "kept")
#: ``track``: applies to the tracks that play the candidate's own recording
#: (the speaker's mic). ``group``: to every track of its sync group (WP19a).
SCOPES = ("track", "group")
#: ``soft``: mute in place, the gap stays (the owner's Delete, 18.10.2026; the
#: default). ``ripple``: remove and close the gap (Cut, X).
MODES = ("soft", "ripple")

#: A pause this long with nobody speaking is dead air worth a look. Pauses
#: inside a turn are mostly under a second and turn gaps around 0.2 s in
#: conversation; 1.5 s is where a listener starts to hear "nothing happening".
#: Not measured on the owner's recordings yet: tune it there.
MIN_SILENCE_S = 1.5
#: A cut pause leaves this much silence (half on each side), so the cut sounds
#: like a natural pause rather than two words glued together.
KEEP_PAUSE_S = 0.5
#: Fillers closer than this ("öö, öö") are one candidate: one decision, and no
#: 0.1 s sliver of breath left between two muted pieces.
FILLER_JOIN_S = 0.3
#: A phrase said again within this many seconds (start to start) is a retake.
#: A false start is re-said at once; the same words a sentence later are
#: usually on purpose.
REPEAT_WINDOW_S = 4.0
#: The longest phrase compared. Longer restarts are rare and already caught by
#: their last words; the search is quadratic in this.
MAX_REPEAT_WORDS = 4
#: Share of a candidate that must still be heard to propose it: a stretch
#: already muted, gated or cut away is not proposed again. Not 1.0, because
#: frame rounding at a clip edge would otherwise hide a candidate that touches one.
MIN_HEARD = 0.9
#: The store's bound. A busy hour has a few hundred fillers and pauses;
#: every material revision stores the whole root, so the list must not grow
#: without limit. The weakest open candidates go first; decisions stay.
MAX_CANDIDATES = 1000
#: "Play as if cut" plays this much before and after the candidate (WP18).
PREVIEW_PAD_S = 2.0

#: Fillers per language. ``hesitation``: patterns (whole word, lower case, no
#: punctuation) for the sounds of thinking, almost always safe to cut.
#: ``discourse``: words that are fillers in speech but can carry meaning
#: ("niinku" as "like"), so they score lower. English "like", "you know" and
#: "so" are left out: they are real words too often to propose blindly.
#: Whisper often drops hesitations from its text; ``filled_pauses`` finds those
#: from the audio.
FILLERS: dict[str, dict[str, Any]] = {
    "en": {"hesitation": (r"u+h+", r"u+h*m+", r"e+r+m*", r"h+m+", r"m+", r"m+h+m+",
                          r"a+h+"),
           "discourse": ()},
    "fi": {"hesitation": (r"ö+h*", r"ä+h*", r"e+h*", r"y+h*", r"h+m+", r"m+",
                          r"m+h+m+"),
           "discourse": ("niinku", "niinkun", "tota", "totota", "tuota", "totanoin",
                         "elikkä")},
}

#: Scores: how sure a candidate is, 0..1, for ordering and for the bound.
SCORE_HESITATION = 0.9
SCORE_DISCOURSE = 0.5
#: Heard by the filled-pause model (``filled_pauses``): as sure as a written hesitation.
SCORE_HEARD = 0.9
SCORE_MARKED = 1.0
#: A mark's note says why the cut is proposed, for whoever reviews it (an agent's
#: proposal, a co-host's). One line in the panel: long enough for a reason and a
#: quote, short enough that a runaway caller cannot bloat the project file.
MAX_NOTE = 500
#: Who proposed it ("Claude", "Tuija"), shown before the note.
MAX_AUTHOR = 40
NOTE_KEY = "candidate.reason.note"
HEARD_KEY = "candidate.reason.filler_heard"
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]")

#: When two candidates overlap, the merged one takes the kind first in this list.
_PRIORITY = ("marked", "retake", "filler", "silence", "breath")

_NOT_WORD = re.compile(r"[^\w]+")

_COMPILED_HESITATIONS = {
    lang: re.compile(f"^(?:{'|'.join(f'(?:{pat})' for pat in table['hesitation'])})$")
    for lang, table in FILLERS.items() if table["hesitation"]
}
_COMPILED_HESITATION_ALL = re.compile(
    "^(?:"
    + "|".join(
        f"(?:{pat})"
        for table in FILLERS.values()
        for pat in table["hesitation"]
        if pat
    )
    + ")$"
)
_DISCOURSE_SETS = {
    lang: set(table["discourse"])
    for lang, table in FILLERS.items()
}
_DISCOURSE_ALL = set().union(*_DISCOURSE_SETS.values())


class CandidateError(ops.EditError):
    """A candidate request that cannot be done; nothing changed."""


class UnknownCandidateError(CandidateError):
    """No candidate with that id."""


@dataclass(frozen=True)
class Candidate:
    """One proposed cut. ``start``/``end``: flicks from ``media``'s start.
    ``reason``: ``{"key", "params"}``, a message translated when shown.
    ``extra``: keys a newer kuulas wrote, carried along unchanged."""

    id: str
    kind: str
    media: str
    start: int
    end: int
    scope: str = "track"
    state: str = "open"
    score: float = 0.0
    reason: dict = field(default_factory=dict, hash=False)
    text: str = ""
    extra: dict = field(default_factory=dict, hash=False)

    def record(self) -> dict:
        """The material root's record (the id is its key)."""
        return {**self.extra, "kind": self.kind, "media": self.media,
                "start": int(self.start), "end": int(self.end), "scope": self.scope,
                "state": self.state, "score": round(float(self.score), 3),
                "reason": dict(self.reason), "text": self.text}

    @classmethod
    def from_record(cls, cid: str, rec: dict) -> Candidate:
        known = {"kind", "media", "start", "end", "scope", "state", "score",
                 "reason", "text"}
        return cls(id=cid, kind=str(rec.get("kind", "marked")),
                   media=str(rec.get("media", "")), start=int(rec.get("start", 0)),
                   end=int(rec.get("end", 0)), scope=str(rec.get("scope", "track")),
                   state=str(rec.get("state", "open")),
                   score=float(rec.get("score", 0.0)),
                   reason=dict(rec.get("reason") or {}), text=str(rec.get("text", "")),
                   extra={k: v for k, v in rec.items() if k not in known})


class Piece(NamedTuple):
    """Where a clip plays part of a candidate: timeline frames ``[start, end)``."""

    track: str
    clip: str
    media: str
    start: int
    end: int
    muted: bool = False


@dataclass(frozen=True)
class Plan:
    """What accepting a candidate does. ``project``: the result. ``spans``:
    the timeline ranges it cuts (sorted, as they are before the edit).
    ``preview``: for "play as if cut": play ``from``..``to`` skipping ``skip``."""

    mode: str
    spans: tuple[tuple[int, int], ...]
    tracks: tuple[str, ...]
    project: Project
    preview: dict


def candidate_id(media_sha256: str, kind: str, start: int, end: int) -> str:
    """Stable id: the same recording range and kind always get the same id,
    so a second detection finds the decisions made on the first."""
    key = f"{media_sha256}|{kind}|{int(start)}|{int(end)}".encode()
    return "k" + hashlib.sha256(key).hexdigest()[:16]


def _sha(p: Project, media_id: str) -> str:
    try:
        return p.media_item(media_id).sha256 or media_id
    except KeyError:
        return media_id


# -- range arithmetic (flicks) -------------------------------------------------


def _union(ranges: Iterable[tuple[int, int]]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for a, b in sorted((int(a), int(b)) for a, b in ranges if b > a):
        if out and a <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return out


#: Half-open ranges, in flicks unless said otherwise.
Ranges = list[tuple[int, int]]


def _complement(ranges: Iterable[tuple[int, int]], lo: int, hi: int) -> Ranges:
    out, at = [], lo
    for a, b in _union(ranges):
        if a > at:
            out.append((at, min(a, hi)))
        at = max(at, b)
    if at < hi:
        out.append((at, hi))
    return [(a, b) for a, b in out if b > a]


def _intersect(x: Ranges, y: Ranges) -> Ranges:
    out, i, j = [], 0, 0
    x, y = _union(x), _union(y)
    while i < len(x) and j < len(y):
        a, b = max(x[i][0], y[j][0]), min(x[i][1], y[j][1])
        if a < b:
            out.append((a, b))
        if x[i][1] < y[j][1]:
            i += 1
        else:
            j += 1
    return out


# -- words ---------------------------------------------------------------------


def _norm(word: str) -> str:
    return _NOT_WORD.sub("", str(word).lower())


def is_filler(word: str, lang: str | None = None) -> str | None:
    """``"hesitation"``, ``"discourse"`` or None. ``lang``: only that
    language's table; None tries every language (the transcript's language is
    not always known, and the tables do not clash)."""
    w = _norm(word)
    if not w:
        return None

    if lang in FILLERS:
        pat = _COMPILED_HESITATIONS.get(lang)
        if pat and pat.match(w):
            return "hesitation"
        if w in _DISCOURSE_SETS[lang]:
            return "discourse"
    else:
        if _COMPILED_HESITATION_ALL.match(w):
            return "hesitation"
        if w in _DISCOURSE_ALL:
            return "discourse"
    return None


def _fillers(p: Project, media_id: str, words: list[dict],
             lang: str | None) -> list[Candidate]:
    out: list[Candidate] = []
    run: list[tuple[dict, str]] = []

    def flush() -> None:
        if not run:
            return
        start, end = int(run[0][0]["s"]), int(run[-1][0]["e"])
        text = " ".join(str(w["w"]).strip() for w, _ in run)
        score = max(SCORE_HESITATION if tier == "hesitation" else SCORE_DISCOURSE
                    for _, tier in run)
        out.append(Candidate(
            id=candidate_id(_sha(p, media_id), "filler", start, end), kind="filler",
            media=media_id, start=start, end=end, score=score, text=text,
            reason={"key": "candidate.reason.filler", "params": {"word": text}}))
        run.clear()

    join = round(FILLER_JOIN_S * FLICKS)
    for w in words:
        tier = is_filler(w["w"], lang)
        if tier is None:
            flush()
            continue
        if run and int(w["s"]) - int(run[-1][0]["e"]) > join:
            flush()
        run.append((w, tier))
    flush()
    return out


def _heard(p: Project, media_id: str, spans: Ranges) -> list[Candidate]:
    """Uhms found from the audio (``filled_pauses.refine``): fillers without a word."""
    return [Candidate(
        id=candidate_id(_sha(p, media_id), "filler", a, b), kind="filler",
        media=media_id, start=int(a), end=int(b), score=SCORE_HEARD,
        reason={"key": HEARD_KEY, "params": {}}) for a, b in spans if b > a]


def _retakes(p: Project, media_id: str, words: list[dict]) -> list[Candidate]:
    """A phrase of 1..MAX_REPEAT_WORDS words said again at once. Fillers in
    between are ignored ("I went, um, I went"), and the cut runs from the first
    take's start to the second take's start, fillers included."""
    toks = [(n, w) for w in words if not is_filler(w["w"]) and (n := _norm(w["w"]))]
    window = round(REPEAT_WINDOW_S * FLICKS)
    out: list[Candidate] = []
    i = 0
    while i < len(toks):
        for n in range(min(MAX_REPEAT_WORDS, (len(toks) - i) // 2), 0, -1):
            first = [x for x, _ in toks[i:i + n]]
            second = [x for x, _ in toks[i + n:i + 2 * n]]
            start, again = int(toks[i][1]["s"]), int(toks[i + n][1]["s"])
            if first == second and again - start <= window and again > start:
                text = " ".join(_NOT_WORD.sub(" ", str(w["w"])).strip()
                                for _, w in toks[i:i + n])
                # A single repeated word is often emphasis ("very, very").
                score = 0.4 if n == 1 else min(0.9, 0.6 + 0.1 * (n - 1))
                out.append(Candidate(
                    id=candidate_id(_sha(p, media_id), "retake", start, again),
                    kind="retake", media=media_id, start=start, end=again,
                    score=score, text=text,
                    reason={"key": "candidate.reason.retake", "params": {"text": text}}))
                i += n
                break
        else:
            i += 1
    return out


# -- silences ------------------------------------------------------------------


def _units(p: Project) -> list[tuple[str | None, str, dict[str, int]]]:
    """Recording clocks to look for silence on: ``(group id or None, anchor
    media, {member media: origin flicks})``. Only media some clip plays count."""
    used = {c.media for tr in p.tracks for c in tr.clips}
    groups: dict[str, dict[str, int]] = {}
    out: list[tuple[str | None, str, dict[str, int]]] = []
    for m in p.media:
        if m.id not in used:
            continue
        found = p.sync_member(m.id)
        if found is None:
            out.append((None, m.id, {m.id: 0}))
        else:
            groups.setdefault(found[0].id, {})[m.id] = found[1]
    for g in p.sync_groups:
        members = groups.get(g.id)
        if members:
            out.append((g.id, g.main, members))
    return out


def _silences(p: Project, transcripts: dict[str, list[dict]],
              silences: dict[str, list[tuple[int, int]]]) -> list[Candidate]:
    """Pauses where no member of a clock speaks. A member's quiet comes from
    its transcript (the gaps between its words), from level data, or from
    both (intersected: levels end a pause where the words' timing runs on);
    a member with neither makes the whole clock unknown, so nothing is guessed.
    Quiet before the first and after the last sound is left alone."""
    out: list[Candidate] = []
    need = round(MIN_SILENCE_S * FLICKS)
    keep = round(KEEP_PAUSE_S * FLICKS) // 2
    for group, anchor, members in _units(p):
        extents = {m: (o, o + frames_to_flicks(p.media_item(m).frames, p.rate))
                   for m, o in members.items()}
        lo = min(a for a, _ in extents.values())
        hi = max(b for _, b in extents.values())
        quiet: list[tuple[int, int]] | None = [(lo, hi)]
        for m, origin in members.items():
            mine = None
            if m in transcripts:
                said = [(int(w["s"]) + origin, int(w["e"]) + origin)
                        for w in transcripts[m]]
                mine = _complement(said, lo, hi)
            if m in silences:
                level = [(int(a) + origin, int(b) + origin) for a, b in silences[m]]
                # Outside the member's own file there is nothing to hear from it.
                level += _complement([extents[m]], lo, hi)
                mine = level if mine is None else _intersect(mine, level)
            if mine is None:
                quiet = None
                break
            quiet = _intersect(quiet, mine)
        if not quiet:
            continue
        shift = members.get(anchor)
        if shift is None:
            found = p.sync_member(anchor)
            shift = found[1] if found is not None else 0
        for a, b in quiet:
            if a <= lo or b >= hi or b - a < need:
                continue
            start, end = a + keep - shift, b - keep - shift
            seconds = round((b - a) / FLICKS, 1)
            out.append(Candidate(
                id=candidate_id(_sha(p, anchor), "silence", start, end), kind="silence",
                media=anchor, start=start, end=end,
                scope="group" if group else "track",
                score=round(min(1.0, 0.5 + (b - a - need) / (10 * FLICKS)), 3),
                reason={"key": "candidate.reason.silence",
                        "params": {"seconds": seconds}}))
    return out


# -- placement -------------------------------------------------------------------


def _targets(p: Project, c: Candidate) -> dict[str, tuple[int, int]]:
    """The recordings a candidate covers, each with the range on its own clock."""
    if c.scope == "group":
        found = p.sync_member(c.media)
        if found is not None:
            group, origin = found
            out = {}
            for m in p.media:
                other = p.sync_member(m.id)
                if other is not None and other[0].id == group.id:
                    delta = origin - other[1]
                    out[m.id] = (c.start + delta, c.end + delta)
            if out:
                return out
    return {c.media: (c.start, c.end)}


class ClipIndex:
    """Each media's clips by source range (flicks), built once for a project
    state, so placing many candidates does not walk every clip for each one
    (measured on 1,000 candidates over 1,204 clips, 4 tracks, an hour: the
    API list took 1.2 s walking every clip, 20 ms with the index)."""

    def __init__(self, p: Project):
        rows: dict[str, list[tuple[int, int, str, Any]]] = {}
        # Timeline intervals per sync-group main recording and track, so a
        # group candidate's scope (``_scope``) is a bisect per track instead
        # of an every-clip scan with a ``sync_group`` lookup per clip, per
        # candidate. ``sync_group`` is resolved once per media here.
        carried: dict[str, dict[str, list[tuple[int, int]]]] = {}
        group_of: dict[str, Any] = {}
        for track in p.tracks:
            for clip in track.clips:
                lo = frames_to_flicks(clip.offset, p.rate)
                hi = frames_to_flicks(clip.offset + clip.length, p.rate)
                rows.setdefault(clip.media, []).append((lo, hi, track.id, clip))
                if p.sync_groups:
                    if clip.media not in group_of:
                        group_of[clip.media] = p.sync_group(clip.media)
                    group = group_of[clip.media]
                    if group is not None:
                        carried.setdefault(group.main, {}).setdefault(
                            track.id, []).append((clip.start, clip.end))
        self._by_media = {}
        for media_id, found in rows.items():
            found.sort(key=lambda r: r[0])
            self._by_media[media_id] = ([r[0] for r in found], found,
                                        max(r[1] - r[0] for r in found))
        self._carried: dict[str, dict[str, tuple[list[int],
                                                  list[tuple[int, int]]]]] = {}
        for main, by_track in carried.items():
            self._carried[main] = {}
            for track_id, intervals in by_track.items():
                # Merge overlaps/touches; a zero-length clip stays its own
                # interval, as the old scan could still match it strictly
                # inside a span (``_union`` would drop it).
                merged: list[tuple[int, int]] = []
                for lo, hi in sorted(intervals):
                    if merged and lo <= merged[-1][1]:
                        merged[-1] = (merged[-1][0], max(merged[-1][1], hi))
                    else:
                        merged.append((lo, hi))
                self._carried[main][track_id] = ([a for a, _ in merged],
                                                 merged)

    def carried_tracks(self, main: str, a: int, b: int) -> set[str]:
        """Tracks carrying a clip of the sync group whose main recording is
        ``main``, overlapping timeline ``[a, b)`` — the set ``_scope`` used
        to find by scanning every clip."""
        out: set[str] = set()
        for track_id, (starts, intervals) in self._carried.get(main, {}).items():
            i = bisect_right(starts, a) - 1
            for j in (i, i + 1):
                if 0 <= j < len(intervals):
                    lo, hi = intervals[j]
                    if lo < b and hi > a:
                        out.add(track_id)
                        break
        return out

    def overlapping(self, media_id: str, a: int,
                    b: int) -> list[tuple[int, int, str, Any]]:
        """``(lo, hi, track id, clip)`` for the clips of ``media_id`` whose
        source overlaps ``[a, b)``."""
        entry = self._by_media.get(media_id)
        if entry is None:
            return []
        los, rows, longest = entry
        # A clip starting before a - longest ends before a.
        first, last = bisect_left(los, a - longest), bisect_left(los, b)
        return [r for r in rows[first:last] if r[1] > a]


def place(p: Project, c: Candidate, index: ClipIndex | None = None) -> list[Piece]:
    """Every clip that plays part of the candidate, with where on the timeline.
    Empty when its audio has all been cut away. ``index``: reuse one
    ``ClipIndex`` of ``p`` when placing many."""
    index = index or ClipIndex(p)
    out = []
    for media_id, rng in _targets(p, c).items():
        for lo, hi, track_id, clip in index.overlapping(media_id, *rng):
            a, b = max(rng[0], lo), min(rng[1], hi)
            s = clip.start + flicks_to_frames(a, p.rate) - clip.offset
            e = clip.start + flicks_to_frames(b, p.rate) - clip.offset
            if e > s:
                out.append(Piece(track_id, clip.id, clip.media, s, e, clip.muted))
    return out


def spans(p: Project, c: Candidate, index: ClipIndex | None = None) -> Ranges:
    """The candidate's timeline ranges (frames), merged and sorted."""
    return _union((x.start, x.end) for x in place(p, c, index))


def heard(p: Project, c: Candidate, index: ClipIndex | None = None,
          pieces: list[Piece] | None = None) -> float:
    """Share of the candidate still heard on its best recording: clip mutes
    and gates count as not heard (a track's mute button does not: that is
    monitoring, not editing)."""
    want = max(1, flicks_to_frames(c.end - c.start, p.rate))
    gates = {tr.id: tr.gate for tr in p.tracks}
    by_media: dict[str, list[tuple[int, int]]] = {}
    for x in place(p, c, index) if pieces is None else pieces:
        if x.muted:
            continue
        for a, b, is_open in split_by_gate(gates[x.track], x.start, x.end):
            if is_open:
                by_media.setdefault(x.media, []).append((a, b))
    best = max((sum(b - a for a, b in _union(r)) for r in by_media.values()), default=0)
    return min(1.0, best / want)


def _clock(p: Project, c: Candidate) -> tuple[tuple[str, str], int, int]:
    """A key and range on which candidates can be compared for overlap."""
    if c.scope == "group":
        found = p.sync_member(c.media)
        if found is not None:
            return ("group", found[0].id), c.start + found[1], c.end + found[1]
    return ("media", c.media), c.start, c.end


# -- detection -------------------------------------------------------------------


def merge_overlaps(p: Project, found: Iterable[Candidate]) -> list[Candidate]:
    """Overlapping candidates on the same clock become one: the union, the
    stronger kind (``_PRIORITY``; of two alike the one with a text, so an uhm both
    heard and written keeps its word), the higher score. Sorted by clock and start."""
    keyed = sorted(((_clock(p, c), c) for c in found),
                   key=lambda kc: (kc[0][0], kc[0][1], kc[0][2]))
    out: list[tuple[tuple, Candidate]] = []
    for (key, a, b), c in keyed:
        if out and out[-1][0][0] == key and a < out[-1][0][2]:
            (_, a0, b0), prev = out[-1]
            win = min((prev, c), key=lambda x: (_PRIORITY.index(x.kind), not x.text))
            lo, hi = min(a0, a), max(b0, b)
            shift = (prev.start - a0)  # back to the anchor's own clock
            start, end = lo + shift, hi + shift
            merged = replace(win, start=start, end=end, score=max(prev.score, c.score),
                             id=candidate_id(_sha(p, win.media), win.kind, start, end))
            out[-1] = ((key, lo, hi), merged)
        else:
            out.append(((key, a, b), c))
    return [c for _, c in out]


def detect(p: Project, transcripts: dict[str, list[dict]], *,
           silences: dict[str, list[tuple[int, int]]] | None = None,
           uhms: dict[str, list[tuple[int, int]]] | None = None,
           lang: str | None = None) -> list[Candidate]:
    """Every candidate the transcripts (and optional level silences: media id
    -> quiet ranges in flicks from its start; and optional uhms found from the
    audio, likewise) show, merged where they overlap, leaving out what is no
    longer heard. Ids are stable (``candidate_id``)."""
    known = {m.id for m in p.media}
    found: list[Candidate] = []
    for media_id, words in sorted(transcripts.items()):
        if media_id not in known or not words:
            continue
        ordered = sorted(words, key=lambda w: int(w["s"]))
        found += _fillers(p, media_id, ordered, lang)
        found += _retakes(p, media_id, ordered)
    uhms = {m: r for m, r in (uhms or {}).items() if m in known}
    for media_id, ranges in sorted(uhms.items()):
        found += _heard(p, media_id, ranges)
    # An uhm is somebody making a sound, written down or not: a pause ends there.
    said = {m: [*w, *({"s": a, "e": b} for a, b in uhms.get(m, ()))]
            for m, w in transcripts.items() if m in known}
    found += _silences(p, said,
                       {m: r for m, r in (silences or {}).items() if m in known})
    index = ClipIndex(p)
    return merge_overlaps(p, [c for c in found if heard(p, c, index) >= MIN_HEARD])


# -- the store (material root ``candidates``) -------------------------------------


def _decided(rec: dict) -> bool:
    return rec.get("state", "open") != "open" or rec.get("kind") == "marked"


def merge(existing: dict[str, dict], found: Iterable[Candidate],
          p: Project) -> tuple[dict[str, dict], dict[str, int]]:
    """The store after a detection run, and ``{"added", "dropped"}``.

    Decisions (cut, kept) and user marks always stay. A found candidate with
    an id already stored keeps its record, decision included. A new one that
    overlaps a decision or a mark is not added: a kept stretch is not proposed
    again even when a corrected transcript moves it a little. Open candidates
    the run did not find again are dropped. Unknown record keys are kept.
    """
    out = {i: r for i, r in existing.items() if _decided(r)}
    blockers: dict[tuple, list[tuple[int, int]]] = {}
    for i, r in out.items():
        key, a, b = _clock(p, Candidate.from_record(i, r))
        blockers.setdefault(key, []).append((a, b))
    added = 0
    for c in found:
        if c.id in out:
            continue
        if c.id in existing:
            out[c.id] = existing[c.id]
            continue
        key, a, b = _clock(p, c)
        if any(x < b and a < y for x, y in blockers.get(key, ())):
            continue
        out[c.id] = c.record()
        added += 1
    if len(out) > MAX_CANDIDATES:
        out = bound(out)
        added = sum(1 for i in out if i not in existing)
    dropped = sum(1 for i in existing if i not in out)
    return out, {"added": added, "dropped": dropped}


def bound(store: dict[str, dict]) -> dict[str, dict]:
    """At most ``MAX_CANDIDATES``: decisions and marks first, then the open
    ones by score, so the weakest open candidates are the ones that go."""
    if len(store) <= MAX_CANDIDATES:
        return store
    ranked = sorted(store.items(), key=lambda kv: (not _decided(kv[1]),
                                                   -float(kv[1].get("score", 0)),
                                                   kv[0]))
    return dict(ranked[:MAX_CANDIDATES])


def add(store: dict[str, dict], c: Candidate) -> dict[str, dict]:
    """The store with ``c`` in it (a mark). One already there stays as it is,
    except that a mark with a note replaces the note it had: marking the same
    range again is how a reviewer or an agent revises why it is proposed."""
    if c.id not in store:
        return bound({**store, c.id: c.record()})
    if not _note_params(c.reason) or store[c.id].get("reason") == c.reason:
        return store
    return {**store, c.id: {**store[c.id], "reason": dict(c.reason)}}


def _note_params(reason: dict) -> dict | None:
    """A note reason's ``{"note", "author"}``, or None for any other reason."""
    if reason.get("key") != NOTE_KEY:
        return None
    return reason.get("params") or {}


def _one_line(value: Any, limit: int, error: str) -> str:
    """``value`` as one trimmed line: control characters and runs of
    whitespace become one space. Not text, or longer than ``limit``
    afterwards, is a CandidateError, so nothing is stored half-cleaned."""
    if not isinstance(value, str):
        raise CandidateError("error.candidates.bad_note")
    text = " ".join(_CONTROL.sub(" ", value).split())
    if len(text) > limit:
        raise CandidateError(error, limit=limit)
    return text


def note_reason(note: Any, author: Any = "") -> dict | None:
    """The reason for a mark that says who proposed it and why, or None when
    ``note`` is empty (a plain mark). Raises CandidateError for a note or an
    author that is not text or is too long."""
    note = _one_line(note, MAX_NOTE, "error.candidates.note_too_long")
    author = _one_line(author, MAX_AUTHOR, "error.candidates.author_too_long")
    if not note:
        return None
    return {"key": NOTE_KEY, "params": {"note": note, "author": author}}


def set_state(store: dict[str, dict], cid: str, state: str) -> dict[str, dict]:
    """The store with one candidate's state changed (open, cut or kept)."""
    if state not in STATES:
        raise CandidateError("error.candidates.bad_state", state=state)
    if cid not in store:
        raise UnknownCandidateError("error.candidates.no_candidate", id=cid)
    return {**store, cid: {**store[cid], "state": state}}


def get(store: dict[str, dict], cid: str) -> Candidate:
    if cid not in store:
        raise UnknownCandidateError("error.candidates.no_candidate", id=cid)
    return Candidate.from_record(cid, store[cid])


def summary(store: dict[str, dict]) -> dict[str, int]:
    counts = dict.fromkeys(STATES, 0)
    for r in store.values():
        state = r.get("state", "open")
        counts[state] = counts.get(state, 0) + 1
    return {**counts, "total": len(store)}


# -- marking and applying ------------------------------------------------------------


def mark(p: Project, start: int, end: int, track_id: str | None = None, *,
         note: Any = "", author: Any = "") -> Candidate:
    """A user's candidate (D, Alt+D) over timeline ``[start, end)``, anchored
    through the clip playing ``start`` on ``track_id`` (or the first track
    that plays it). Over a clip in a sync group it anchors to the group's
    clock and covers every track of the group. The range is clamped to that
    clip: past its end the timeline plays other audio.

    ``note`` and ``author`` say why and by whom (an agent proposing edits for
    the user to check); they change the reason shown, never the id, so the
    same range is one candidate however often it is marked."""
    start, end = int(start), int(end)
    reason = note_reason(note, author) or {"key": "candidate.reason.marked", "params": {}}
    if end <= start:
        raise ops.EditError("error.edit.empty_range")
    tracks = [p.track(track_id)] if track_id else list(p.tracks)
    hits = [c for tr in tracks for c in tr.clips if c.start <= start < c.end]
    if not hits:
        raise CandidateError("error.candidates.no_clip", frame=start)
    clip = min(hits, key=lambda c: c.muted)
    end = min(end, clip.end)
    a = frames_to_flicks(clip.offset + start - clip.start, p.rate)
    b = frames_to_flicks(clip.offset + end - clip.start, p.rate)
    anchor, scope = clip.media, "track"
    found = p.sync_member(clip.media)
    if found is not None:
        group, origin = found
        main = p.sync_member(group.main)
        if main is not None:
            anchor, scope = group.main, "group"
            a, b = a + origin - main[1], b + origin - main[1]
    return Candidate(id=candidate_id(_sha(p, anchor), "marked", a, b), kind="marked",
                     media=anchor, start=a, end=b, scope=scope, score=SCORE_MARKED,
                     reason=reason)


def _scope(p: Project, c: Candidate, base: list[str], a: int, b: int, *,
           mode: str, index: ClipIndex | None = None) -> list[str]:
    """The track set for one span (WP83): a ripple cut is a range cut, so it takes
    every track (``edit_scope.range_tracks``) and nothing slips out of step; a soft
    cut mutes the tracks that play the candidate, plus, for a group candidate, the
    tracks that carry its sync group's recordings (the same sound, heard on each)."""
    if mode == "ripple":
        return edit_scope.range_tracks(p)
    if c.scope != "group":
        return list(base)
    carried = (index.carried_tracks(c.media, a, b) if index is not None else
               {tr.id for tr in p.tracks for cl in tr.clips
                if (g := p.sync_group(cl.media)) is not None
                and g.main == c.media and cl.start < b and cl.end > a})
    return [tr.id for tr in p.tracks if tr.id in carried or tr.id in base]


def default_tracks(p: Project, c: Candidate, mode: str = "soft",
                   pieces: list[Piece] | None = None,
                   index: ClipIndex | None = None) -> list[str]:
    """The tracks ``apply_plan`` would touch with no ``tracks`` given."""
    pieces = place(p, c) if pieces is None else pieces
    order = [tr.id for tr in p.tracks]
    base = sorted({x.track for x in pieces}, key=order.index)
    touched: set[str] = set()
    for a, b in _union((x.start, x.end) for x in pieces):
        touched.update(_scope(p, c, base, a, b, mode=mode, index=index))
    return [tid for tid in order if tid in touched]


def view(p: Project, c: Candidate, index: ClipIndex | None = None) -> dict:
    """A candidate as the API shows it: recording range in flicks, timeline
    spans in frames (``start``/``end`` None when none of it is on the
    timeline any more), the tracks a soft cut touches, the reason in the
    current language and how much of it is still heard."""
    pieces = place(p, c, index)
    cut = _union((x.start, x.end) for x in pieces)
    return {"id": c.id, "kind": c.kind, "state": c.state, "scope": c.scope,
            "media": c.media, "start_flicks": c.start, "end_flicks": c.end,
            "seconds": round((c.end - c.start) / FLICKS, 3),
            "spans": [[a, b] for a, b in cut],
            "start": cut[0][0] if cut else None, "end": cut[-1][1] if cut else None,
            "tracks": default_tracks(p, c, pieces=pieces, index=index) if cut else [],
            "heard": round(heard(p, c, pieces=pieces), 3), "score": c.score,
            "reason": reason_text(c), "text": c.text,
            **_note_fields(c)}


def _note_fields(c: Candidate) -> dict:
    """``note`` and ``author`` as they were given, for a caller that shows or
    edits them apart from the translated reason; empty for other reasons."""
    params = _note_params(c.reason) or {}
    return {"note": str(params.get("note", "")), "author": str(params.get("author", ""))}


def apply_plan(p: Project, c: Candidate, tracks: Iterable[str] | None = None,
               mode: str = "soft") -> Plan:
    """What accepting ``c`` does, without doing it.

    ``soft`` (the default; Backspace) deletes the candidate with
    ``ops.clear_range`` and leaves the gap. ``ripple`` (Cut) removes it with
    ``ops.cut_range``, last span first so the earlier ones stay where they
    are. ``tracks``: where to apply (default: the tracks that play the
    candidate's recording). The track set follows ``_scope``: a group candidate
    covers its whole sync group's tracks, and a ripple takes every track, so
    nothing slips out of step.
    """
    if mode not in MODES:
        raise CandidateError("error.candidates.bad_mode", mode=mode)
    pieces = place(p, c)
    cut = _union((x.start, x.end) for x in pieces)
    if not cut:
        raise CandidateError("error.candidates.not_placed", id=c.id)
    order = [tr.id for tr in p.tracks]
    base = (list(dict.fromkeys(tracks)) if tracks is not None
            else sorted({x.track for x in pieces}, key=order.index))
    out, touched = p, set()
    for a, b in reversed(cut):
        scope = _scope(out, c, base, a, b, mode=mode)
        out = (ops.clear_range(out, a, b, scope) if mode == "soft"
               else ops.cut_range(out, a, b, scope))
        touched.update(scope)
    pad = round(PREVIEW_PAD_S * p.rate)
    preview = {"from": max(0, cut[0][0] - pad), "to": cut[-1][1] + pad,
               "skip": [[a, b] for a, b in cut]}
    return Plan(mode=mode, spans=tuple(cut),
                tracks=tuple(tid for tid in order if tid in touched),
                project=out, preview=preview)


def reason_text(c: Candidate) -> str:
    """The reason in the current language ("Pause 3,0 s")."""
    noted = _note_params(c.reason)
    return _kind_reason(c) if noted is None else _note_text(noted)


def _note_text(noted: dict) -> str:
    """"Claude: Tangent". The note is the proposer's own words, shown as
    written and never translated; only the frame around it is a message."""
    note, author = str(noted.get("note", "")), str(noted.get("author", ""))
    if author:
        return t("candidate.reason.note_by", author=author, note=note)
    return t("candidate.reason.note", note=note)


def _kind_reason(c: Candidate) -> str:
    """The reason a detector gave, by the candidate's kind."""
    params = c.reason.get("params") or {}
    if c.kind == "silence":
        seconds = f"{float(params.get('seconds', 0)):.1f}"
        if language() == "fi":
            seconds = seconds.replace(".", ",")
        return t("candidate.reason.silence", seconds=seconds)
    if c.kind == "filler" and c.reason.get("key") == HEARD_KEY:
        return t("candidate.reason.filler_heard")
    if c.kind == "filler":
        return t("candidate.reason.filler", word=params.get("word", c.text))
    if c.kind == "retake":
        return t("candidate.reason.retake", text=params.get("text", c.text))
    if c.kind == "breath":
        return t("candidate.reason.breath")
    return t("candidate.reason.marked")
