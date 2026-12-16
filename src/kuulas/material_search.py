"""Search every transcript of the project for words the edit does not play (T64).

The Transcript shows only what is heard, and Mod+F searches that. This finds the
rest: words that were cut away, sit under a muted clip or a closed gate, or belong
to a recording placed nowhere, each with the reason. Coverage comes from
``source_map.coverage`` (the used / cut / unused ranges of a recording on its own
clock), so there is one rule for what the edit plays, not two.
"""

from __future__ import annotations

from bisect import bisect_right
from heapq import heappop, heappush
from itertools import pairwise

from . import source_map, transcript_find
from .clock import frames_to_flicks
from .model import Project
from .source_map import _resolve_recording
from .transcript import silent_tracks

#: Words of context either side of a hit, for the list under the find bar.
CONTEXT = 4

#: Reasons a word is not in the edit: ``cut`` (removed by a cut, a trim or never
#: reached), ``muted`` (a muted clip or track), ``gated`` (Auto-Silence closed it, or
#: the track is below -60 dB there), ``unused`` (its recording is placed nowhere).
IN, CUT, MUTED, GATED, UNUSED = "in", "cut", "muted", "gated", "unused"


def _inside(ranges: list[tuple[int, int]], point: int) -> bool:
    i = bisect_right(ranges, (point, float("inf"))) - 1
    return i >= 0 and ranges[i][0] <= point < ranges[i][1]


class _ReasonIndex:
    """Why a covered but inaudible stretch is silent, for every recording at once.

    The first clip in track order covering a point decides: a muted clip or
    track is ``muted``, else the gate closed it (``gated``); no covering clip
    at all is ``muted``. That rule used to rescan every clip for every hit
    word, so a common word in a split-up project cost hits x clips. Here each
    clip is resolved once, and each recording's clips are swept into disjoint
    segments carrying the deciding clip's reason, answered by bisect.
    """

    def __init__(self, project: Project, silent: set[str], media_by: dict):
        # sha -> [(start, end, order, reason)] on the recording's clock (flicks)
        self._clips: dict[str, list[tuple[int, int, int, str]]] = {}
        self._segments: dict[str, list[tuple[int, int, str]]] = {}
        resolved_by: dict[str, tuple[str, int] | None] = {}
        order = 0
        for track in project.tracks:
            for clip in track.clips:
                order += 1
                if clip.media not in resolved_by:
                    media = media_by.get(clip.media)
                    resolved_by[clip.media] = (
                        _resolve_recording(media, media_by) if media else None)
                resolved = resolved_by[clip.media]
                if resolved is None:
                    continue
                start = resolved[1] + frames_to_flicks(clip.offset, project.rate)
                end = resolved[1] + frames_to_flicks(clip.offset + clip.length,
                                                     project.rate)
                if end <= start:
                    continue
                reason = MUTED if clip.muted or track.id in silent else GATED
                self._clips.setdefault(resolved[0], []).append(
                    (start, end, order, reason))

    def reason(self, sha: str, point: int) -> str:
        segments = self._segments.get(sha)
        if segments is None:
            segments = self._sweep(sha)
            self._segments[sha] = segments
        i = bisect_right(segments, (point, float("inf"))) - 1
        if i >= 0 and segments[i][0] <= point < segments[i][1]:
            return segments[i][2]
        return MUTED

    def _sweep(self, sha: str) -> list[tuple[int, int, str]]:
        clips = self._clips.get(sha, [])
        starts: dict[int, list[tuple[int, int, str]]] = {}
        points = set()
        for start, end, order, reason in clips:
            starts.setdefault(start, []).append((order, end, reason))
            points.update((start, end))
        ordered = sorted(points)
        active: list[tuple[int, int, str]] = []  # heap by clip order
        segments: list[tuple[int, int, str]] = []
        for here, nxt in pairwise(ordered):
            for entry in starts.get(here, ()):
                heappush(active, entry)
            while active and active[0][1] <= here:
                heappop(active)
            if not active:
                continue
            reason = active[0][2]
            if segments and segments[-1][1] == here and segments[-1][2] == reason:
                segments[-1] = (segments[-1][0], nxt, reason)
            else:
                segments.append((here, nxt, reason))
        return segments


def search(project: Project, transcripts: dict[str, list[dict]],
           query: str) -> list[dict]:
    """The hits of ``query`` that are not (wholly) in the edit, recording by recording.

    Matching is the Transcript find's (``transcript_find.find``). A hit is
    ``{"media", "first", "last", "start", "end", "status", "partly", "before",
    "match", "after", "spk"}``: indices into the recording's words, its span in flicks
    from the recording's start, the reason (see ``IN`` .. ``UNUSED``; that of the first
    word the edit does not play), whether part of the phrase is still played, and the
    words around it. A recording the project does not know is skipped.
    """
    media_by = {m.id: m for m in project.media}
    silent = silent_tracks(project)
    coverage: dict[str, tuple[list, list, bool]] = {}
    reasons: _ReasonIndex | None = None
    out: list[dict] = []
    for media in project.media:
        words = transcripts.get(media.id)
        resolved = _resolve_recording(media, media_by)
        if not words or resolved is None:
            continue
        sha, origin = resolved
        matches = transcript_find.find(
            [{"w": w["w"], "track": media.id} for w in words], query)
        if not matches:
            continue
        if sha not in coverage:
            used, cut, _unused = source_map.coverage(project, sha)
            coverage[sha] = (used, cut, bool(used or cut))
        used, cut, placed = coverage[sha]
        for match in matches:
            states = []
            for i in match:
                point = origin + (words[i]["s"] + words[i]["e"]) // 2
                if _inside(used, point):
                    states.append(IN)
                elif _inside(cut, point):
                    if reasons is None:
                        reasons = _ReasonIndex(project, silent, media_by)
                    states.append(reasons.reason(sha, point))
                else:
                    states.append(CUT if placed else UNUSED)
            if all(s == IN for s in states):
                continue
            first, last = match[0], match[-1]
            out.append({
                "media": media.id, "first": first, "last": last,
                "start": words[first]["s"], "end": words[last]["e"],
                "status": next(s for s in states if s != IN),
                "partly": IN in states,
                "before": " ".join(w["w"] for w in words[max(0, first - CONTEXT):first]),
                "match": " ".join(w["w"] for w in words[first:last + 1]),
                "after": " ".join(w["w"] for w in words[last + 1:last + 1 + CONTEXT]),
                "spk": words[first].get("spk", ""),
            })
    return out
