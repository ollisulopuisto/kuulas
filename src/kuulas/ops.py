"""Edits: pure functions ``Project -> Project``.

Each one is a single undo step. ``apply`` is the only way the UI reaches
them, by name, so the whitelist ``OPS`` is the edit vocabulary.
"""

from __future__ import annotations

import uuid
from bisect import bisect_left, bisect_right
from collections import Counter
from collections.abc import Callable
from dataclasses import replace

from . import curves, edit_scope, fx, narration
from . import gate as gatem
from . import markers as markersm
from . import placeholders as placeholdersm
from .clock import flicks_to_frames, frames_to_flicks
from .join import join_adjacent
from .messages import KuulasError
from .model import (
    REPAIRS,
    Bus,
    Clip,
    FxLayer,
    Marker,
    Media,
    Placeholder,
    Point,
    Project,
    SyncGroup,
    Track,
)

#: Crossfade where a cut joins audio that was not adjacent in the source.
#: A butt splice of two unrelated samples clicks and the room tone jumps;
#: 20 ms is long enough to hide both and short enough not to smear a
#: consonant. A plain split (adjacent audio) gets none: it is already seamless.
CROSSFADE_SEC = 0.020


class EditError(KuulasError, ValueError):
    """The edit does not make sense for this project; nothing changed."""


def new_id(prefix: str) -> str:
    return f"{prefix}{uuid.uuid4().hex[:10]}"


# -- helpers -----------------------------------------------------------------


def _replace_track(p: Project, track: Track) -> Project:
    return replace(p, tracks=tuple(track if t.id == track.id else t for t in p.tracks))


def _replace_clip(p: Project, clip: Clip) -> Project:
    _, track = _find_clip(p, clip.id)
    clips = tuple(clip if c.id == clip.id else c for c in track.clips)
    return _replace_track(p, replace(track, clips=_sorted(clips)))


def _sorted(clips) -> tuple[Clip, ...]:
    return tuple(sorted(clips, key=lambda c: (c.start, c.id)))


def _find_clip(p: Project, clip_id: str) -> tuple[Clip, Track]:
    try:
        return p.clip_and_track(clip_id)
    except KeyError:
        raise EditError("error.edit.no_clip", clip_id=clip_id) from None


def _find_track(p: Project, track_id: str) -> Track:
    try:
        return p.track(track_id)
    except KeyError:
        raise EditError("error.edit.no_track", track_id=track_id) from None


def _points(raw) -> tuple[Point, ...]:
    return tuple(sorted((int(f), float(db)) for f, db in raw))


# -- media, tracks, buses ----------------------------------------------------


def add_media(p: Project, media: Media) -> Project:
    if media.id in {m.id for m in p.media}:
        raise EditError("error.edit.media_exists", media_id=media.id)
    return replace(p, media=(*p.media, media))


#: ``mastered`` (2026-12-09): finished audio, e.g. a clip show's clips. Nothing in the
#: speech or music handling touches it; the only level work is Match loudness, and that
#: leaves a clip alone that is already close to the show's level (``loudness``).
TRACK_KINDS = {"speech", "music", "mastered"}


def add_track(p: Project, track_id: str | None = None, name: str = "Track",
              kind: str = "speech", speaker: str = "",
              bus: str | None = None) -> Project:
    """Add a track with a name, a kind (speech, music, ...), a speaker and a bus."""
    if kind not in TRACK_KINDS:
        raise EditError("error.edit.bad_track_kind", kind=kind)
    track_id = track_id or new_id("t")
    if track_id in {t.id for t in p.tracks}:
        raise EditError("error.edit.track_exists", track_id=track_id)
    p = replace(p, tracks=(*p.tracks, Track(
        id=track_id, name=name, kind=kind, speaker=speaker,
    )))
    # On a bus with a role the new track follows it (set_track's rule for a move).
    return p if bus is None else set_track(p, track_id, bus=bus)


def delete_empty_tracks(p: Project) -> Project:
    """Remove every track that holds no clip (a track made first, then emptied by moving
    its clips elsewhere). Tracks with clips stay, in order. None empty is an error."""
    empty = [t.id for t in p.tracks if not t.clips]
    if not empty:
        raise EditError("error.edit.no_empty_tracks")
    for track_id in empty:
        p = delete_track(p, track_id)
    return p


def delete_track(p: Project, track_id: str) -> Project:
    """Delete a track."""
    _find_track(p, track_id)
    return replace(p, tracks=tuple(t for t in p.tracks if t.id != track_id),
                   placeholders=tuple(h for h in p.placeholders if h.track != track_id))


TRACK_FIELDS = {"name", "kind", "speaker", "bus", "gain_db", "pan", "mute", "solo",
                "target_lufs", "mono", "follow_bus_role", "duck", "fx"}


def set_track(p: Project, track_id: str, **fields) -> Project:
    """Change a track's fields (given as keyword arguments)."""
    unknown = set(fields) - TRACK_FIELDS
    if unknown:
        raise EditError("error.edit.track_no_fields", fields=", ".join(sorted(unknown)))
    if "kind" in fields and fields["kind"] not in TRACK_KINDS:
        raise EditError("error.edit.bad_track_kind", kind=fields["kind"])
    if ("duck" in fields and fields["duck"] is not None
            and not isinstance(fields["duck"], bool)):
        raise EditError("error.edit.bad_arguments", name="set_track", detail="duck")
    # Bus roles. Invariant: follow_bus_role implies kind == the bus's role.
    track = _find_track(p, track_id)
    bus_after = fields.get("bus", track.bus)
    target_bus = None
    if bus_after is not None:
        try:
            target_bus = p.bus(bus_after)
        except KeyError:
            if fields.get("bus") is not None:
                raise EditError("error.edit.no_bus", bus_id=fields["bus"]) from None

    role = target_bus.kind if target_bus is not None else None
    if "follow_bus_role" in fields:
        fields["follow_bus_role"] = bool(fields["follow_bus_role"])
        if fields["follow_bus_role"]:
            if role is None:
                raise EditError("error.edit.no_bus_role")
            fields["kind"] = role
    elif "bus" in fields:
        # A move onto a bus with a role follows it (an explicit kind is an override);
        # onto a bus without one, or off a bus, the track follows nothing.
        follow = role is not None and "kind" not in fields
        fields["follow_bus_role"] = follow
        if follow:
            fields["kind"] = role
    elif "kind" in fields:
        fields["follow_bus_role"] = False  # set by hand: an override
    if "pan" in fields:
        fields["pan"] = max(-1.0, min(1.0, float(fields["pan"])))
    if "mono" in fields:
        fields["mono"] = bool(fields["mono"])
    if fields.get("target_lufs") is not None:
        fields["target_lufs"] = _target_lufs(fields["target_lufs"])
    if "fx" in fields:
        fields["fx"] = _fx_layers(fields["fx"])
    return _replace_track(p, replace(_find_track(p, track_id), **fields))


def set_speech_repair(p: Project, tracks: dict) -> Project:
    """Set how the automixer's speech plug-in is run on tracks: ``{track id: choice}``
    (``model.REPAIRS``), several tracks in one step."""
    if not isinstance(tracks, dict) or any(c not in REPAIRS for c in tracks.values()):
        raise EditError("error.edit.bad_arguments", name="set_speech_repair",
                        detail="tracks")
    for track_id, choice in tracks.items():
        p = _replace_track(p, replace(_find_track(p, track_id), repair=choice))
    return p


def _fx_layers(raw) -> tuple:
    """Effect layers from dicts or ``FxLayer``s; a bad kind or cutoff is an error."""
    layers = []
    for item in raw or ():
        layer = item if isinstance(item, FxLayer) else FxLayer.from_dict(dict(item))
        if layer.kind not in fx.KINDS:
            raise EditError("error.edit.bad_arguments", name="set_track",
                            detail=f"fx kind {layer.kind!r}")
        if not (fx.MIN_HZ <= layer.hz <= fx.MAX_HZ):  # also false for nan
            raise EditError("error.edit.bad_arguments", name="set_track",
                            detail=f"fx hz {layer.hz!r}")
        layers.append(layer)
    return tuple(layers)


#: A loudness target outside this is a typo (-70 is the BS.1770 gate floor).
TARGET_LUFS_RANGE = (-70.0, 0.0)


def _target_lufs(value) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        v = float("nan")
    if not (TARGET_LUFS_RANGE[0] <= v <= TARGET_LUFS_RANGE[1]):  # also false for nan
        raise EditError("error.edit.bad_arguments", name="set_track",
                        detail=f"target_lufs {value!r}")
    return v


def move_track(p: Project, track_id: str, index: int) -> Project:
    """Move a track to position ``index`` in the track list."""
    track = _find_track(p, track_id)
    rest = [t for t in p.tracks if t.id != track_id]
    index = max(0, min(len(rest), int(index)))
    return replace(p, tracks=(*rest[:index], track, *rest[index:]))


def set_track_automation(p: Project, track_id: str, points) -> Project:
    """Replace a track's level automation with the given breakpoints."""
    track = _find_track(p, track_id)
    return _replace_track(p, replace(track, automation=_points(points)))


def set_gate(p: Project, track_id: str, ranges) -> Project:
    """Replace a track's gate (WP44); ``ranges`` are normalised."""
    track = _find_track(p, track_id)
    return _replace_track(p, replace(track, gate=gatem.normalise(
        (int(a), int(b)) for a, b in ranges)))


def set_track_auto_silence(p: Project, track_id: str, ranges) -> Project:
    """Replace Auto-Silence ranges on each clip, mapping timeline spans to source.

    The implicit mute belongs to the clip that was measured and therefore moves with it.
    """
    track = _find_track(p, track_id)
    measured = gatem.normalise((int(a), int(b)) for a, b in ranges)
    clips = []
    for clip in track.clips:
        if clip.ungated:
            clips.append(replace(clip, auto_silence=()))
            continue
        source_ranges = []
        for start, end in measured:
            lo, hi = max(start, clip.start), min(end, clip.end)
            if hi > lo:
                source_ranges.append((clip.offset + lo - clip.start,
                                      clip.offset + hi - clip.start))
        clips.append(replace(clip, auto_silence=gatem.normalise(source_ranges)))
    return _replace_track(p, replace(track, clips=tuple(clips), gate=()))


def add_gate_range(p: Project, track_id: str, start: int, end: int) -> Project:
    """Close a track's gate from frame ``start`` to ``end``."""
    track = _find_track(p, track_id)
    return _replace_track(p, replace(
        track, gate=gatem.add_range(track.gate, int(start), int(end))))


def remove_gate_range(p: Project, track_id: str, start: int, end: int) -> Project:
    """Open ``[start, end)`` again; a range spanning it falls into two."""
    track = _find_track(p, track_id)
    return _replace_track(p, replace(
        track, gate=gatem.remove_range(track.gate, int(start), int(end))))


def replace_clip_media(p: Project, media_id: str, new_media_id: str) -> Project:
    """Point every clip of ``media_id`` at ``new_media_id`` (Locate / Relink media
    on a clip, owner 2026-10-21): the user edited the recording elsewhere, so the
    file's content, and so its id, changed. Starts, offsets and lengths stay; the
    old media stays in the project, its file untouched (PLAN rule 17). The session
    checks the lengths first and the page confirms; a shorter new file plays
    silence past its end, as a missing part would."""
    known = {m.id for m in p.media}
    for wanted in (media_id, new_media_id):
        if wanted not in known:
            raise EditError("error.edit.no_media", media_id=wanted)
    if media_id == new_media_id:
        raise EditError("error.edit.same_media", media_id=media_id)
    if not any(c.media == media_id for t in p.tracks for c in t.clips):
        raise EditError("error.edit.media_unused", media_id=media_id)
    tracks = tuple(
        replace(t, clips=tuple(
            replace(c, media=new_media_id) if c.media == media_id else c
            for c in t.clips))
        if any(c.media == media_id for c in t.clips) else t
        for t in p.tracks)
    return replace(p, tracks=tracks)


def use_variant(p: Project, clip_ids, media_id: str) -> Project:
    """Switch selected clips between one processed variant and its source."""
    try:
        variant = p.media_item(media_id)
    except KeyError:
        raise EditError("error.edit.no_media", media_id=media_id) from None
    source_id = variant.variant_of
    if not source_id or source_id == variant.id:
        raise EditError("error.edit.no_media", media_id=media_id)
    try:
        source = p.media_item(source_id)
    except KeyError:
        raise EditError("error.edit.no_media", media_id=source_id) from None
    if source.channels != variant.channels or source.frames != variant.frames:
        raise EditError("error.edit.clip_outside_media")
    wanted = set(clip_ids)
    if not wanted:
        raise EditError("error.edit.no_selection")
    found = set()
    for track in p.tracks:
        for clip in track.clips:
            if clip.id in wanted:
                found.add(clip.id)
                if clip.media not in {source.id, variant.id}:
                    raise EditError("error.edit.no_media", media_id=clip.media)
    if found != wanted:
        missing = next(iter(wanted - found))
        raise EditError("error.edit.no_clip", clip_id=missing)
    tracks = tuple(replace(
        track,
        clips=tuple(replace(
            clip, media=(source.id if clip.media == variant.id else variant.id),
        ) if clip.id in wanted else clip for clip in track.clips),
    ) for track in p.tracks)
    return replace(p, tracks=tracks)


def set_clips_ungated(p: Project, clip_ids, value: bool = True) -> Project:
    """Keep the mic open under the given clips (``Clip.ungated``): the gate under them is
    opened now and stays open however they are trimmed or moved (``normalize_ungated``);
    ``value`` False lets them be gated again (the gate is not touched). Unknown ids are
    ignored. One step for any number of clips."""
    wanted = set(clip_ids)
    tracks = []
    for track in p.tracks:
        clips = tuple(replace(c, ungated=bool(value),
                              auto_silence=() if value else c.auto_silence)
                      if c.id in wanted else c for c in track.clips)
        tracks.append(replace(track, clips=clips) if clips != track.clips else track)
    q = replace(p, tracks=tuple(tracks))
    return normalize_ungated(q) if value else q


def _auto_silence_portion(clip: Clip, track: Track, at: int):
    """Both the closed runs and the openings between them are implicit clips."""
    if clip.ungated or clip.muted or not clip.start <= at < clip.end:
        return None
    closed = gatem.normalise(
        (max(clip.start, a), min(clip.end, b))
        for a, b in (*track.gate, *(
            (clip.start + a - clip.offset, clip.start + b - clip.offset)
            for a, b in clip.auto_silence)))
    if not closed:
        return None
    start = clip.start
    for lo, hi in closed:
        if at < lo:
            return start, lo, False
        if at < hi:
            return lo, hi, True
        start = hi
    return start, clip.end, False


def open_gated_region(p: Project, track_id: str, at: int,
                      clip_id: str | None = None, muted: bool = False) -> Project:
    """Materialize the portion at ``at`` and apply the user's mute choice.

    Openings between closed stretches are portions too. The explicit result stays
    exempt from later Auto-Silence runs. The no-clip-id legacy path is kept for
    older clients that open a track gate across several clips.
    """
    track = _find_track(p, track_id)
    at = int(at)
    candidates = track.clips if clip_id is None else tuple(
        clip for clip in track.clips if clip.id == clip_id)
    for clip in candidates:
        portion = _auto_silence_portion(clip, track, at)
        if portion is not None and (clip_id is not None or clip.auto_silence):
            start, end, _closed = portion
            return normalize_ungated(replace_clip_range(
                p, clip.id, start, end, muted=muted))
    if clip_id is not None:
        raise EditError("error.edit.no_gate_here")
    region = next(((a, b) for a, b in track.gate if a <= at < b), None)
    if region is None:
        raise EditError("error.edit.no_gate_here")
    start, end = region
    for edge in (start, end):
        for clip in list(_find_track(p, track_id).clips):
            if clip.start < edge < clip.end:
                p = split_clip(p, clip.id, edge)
    track = _find_track(p, track_id)
    inside = {c.id for c in track.clips
              if c.start >= start and c.end <= end and c.length > 0}
    if not inside:
        raise EditError("error.edit.no_gate_here")
    clips = tuple(replace(c, ungated=True, muted=False) if c.id in inside else c
                  for c in track.clips)
    return normalize_ungated(_replace_track(p, replace(track, clips=_sorted(clips))))


def replace_clip_range(
        p: Project, clip_id: str, start: int, end: int, *, muted: bool,
        clear_range: tuple[int, int] | None = None) -> Project:
    """Materialize one implicit Auto-Silence portion as a normal clip."""
    clip, _track = _find_clip(p, clip_id)
    start, end = max(clip.start, int(start)), min(clip.end, int(end))
    if start >= end:
        raise EditError("error.edit.no_gate_here")
    target_offset = clip.offset + start - clip.start
    if clear_range is not None:
        source_from = clip.offset + clear_range[0] - clip.start
        source_to = clip.offset + clear_range[1] - clip.start
        p = _replace_clip(p, replace(
            clip, auto_silence=gatem.remove_range(
                clip.auto_silence, source_from, source_to)))
    target_id = clip.id
    # Split only the selected source clip. Splitting the end first keeps its original id
    # on the portion that may become the target; overlapping clips remain untouched.
    for edge in sorted((start, end), reverse=True):
        current, _track = _find_clip(p, target_id)
        if current.start < edge < current.end:
            p = split_clip(p, target_id, edge)
            if edge == start:
                track = _find_track(p, _track.id)
                target_id = next(
                    (part.id for part in track.clips
                     if part.start == start and part.end == end
                     and part.media == clip.media and part.offset == target_offset),
                    target_id,
                )
    target, _track = _find_clip(p, target_id)
    if target.start != start or target.end != end or target.media != clip.media:
        raise EditError("error.edit.no_gate_here")
    return _replace_clip(p, replace(
        target, muted=bool(muted), ungated=True, auto_silence=(), group=None))


def trim_auto_silence_edge(p: Project, clip_id: str, start: int, end: int,
                           edge: str, frame: int) -> Project:
    """Materialize an open or closed portion while moving its dotted border."""
    clip, track = _find_clip(p, clip_id)
    start, end, frame = int(start), int(end), int(frame)
    old_range = (start, end)
    portion = _auto_silence_portion(clip, track, (start + end) // 2)
    if portion is None or portion[:2] != old_range:
        raise EditError("error.edit.no_gate_here")
    if edge == "start":
        start = max(clip.start, min(frame, end - 1))
    elif edge == "end":
        end = min(clip.end, max(frame, start + 1))
    else:
        raise EditError("error.edit.no_gate_here")
    # The old closed portion is opened outside the new explicit clip too, so an
    # inward trim really reveals the audio instead of leaving a hidden gate there.
    p = remove_gate_range(p, track.id, *old_range)
    source_from = clip.offset + old_range[0] - clip.start
    source_to = clip.offset + old_range[1] - clip.start
    ranges = gatem.remove_range(clip.auto_silence, source_from, source_to)
    if not portion[2]:
        # Shortening an audible opening extends the adjacent silence into the
        # removed slice. Merely splitting left that slice audible and the dotted
        # boundary unmoved. Keep this mask on this source clip, never its overlaps.
        outside = ((old_range[0], min(start, old_range[1])),
                   (max(end, old_range[0]), old_range[1]))
        ranges = gatem.normalise((*ranges, *((clip.offset + a - clip.start,
                                             clip.offset + b - clip.start)
                                            for a, b in outside if b > a)))
    p = _replace_clip(p, replace(clip, auto_silence=ranges))
    return normalize_ungated(replace_clip_range(
        p, clip_id, start, end, muted=portion[2]))


def normalize_ungated(p: Project) -> Project:
    """Open the gate under every clip flagged ``ungated``. The identity (the same object)
    when no clip is flagged or nothing needs opening, so untouched states keep their
    bytes. Called for every commit, so the rule holds after any edit."""
    spans = [(track.id, clip.start, clip.end) for track in p.tracks if track.gate
             for clip in track.clips if clip.ungated]
    if not spans:
        return p
    q = p
    for track_id, start, end in spans:
        q = remove_gate_range(q, track_id, start, end)
    return p if q == p else q


def add_bus(p: Project, bus_id: str | None = None, name: str = "Bus",
            track_ids=()) -> Project:
    """Add a bus, and route ``track_ids`` to it in the same edit (one undo step)."""
    track_ids = tuple(track_ids)
    bus_id = bus_id or new_id("b")
    if bus_id in {b.id for b in p.buses}:
        raise EditError("error.edit.bus_exists", bus_id=bus_id)
    wanted = set(track_ids)
    if wanted:
        known = {t.id for t in p.tracks}
        for tid in track_ids:
            if tid not in known:
                raise EditError("error.edit.no_track", track_id=tid)
        tracks = tuple(
            replace(t, bus=bus_id, follow_bus_role=False) if t.id in wanted else t
            for t in p.tracks
        )
    else:
        tracks = p.tracks
    return replace(p, buses=(*p.buses, Bus(id=bus_id, name=name)), tracks=tracks)


BUS_FIELDS = {"name", "gain_db", "pan", "mute", "kind"}


def set_bus(p: Project, bus_id: str, **fields) -> Project:
    """Change a bus's fields (given as keyword arguments)."""
    unknown = set(fields) - BUS_FIELDS
    if unknown:
        raise EditError("error.edit.bus_no_fields", fields=", ".join(sorted(unknown)))
    try:
        bus = p.bus(bus_id)
    except KeyError:
        raise EditError("error.edit.no_bus", bus_id=bus_id) from None
    if fields.get("kind") is not None and fields["kind"] not in TRACK_KINDS:
        raise EditError("error.edit.bad_track_kind", kind=fields["kind"])
    p = replace(p, buses=tuple(replace(bus, **fields) if b.id == bus_id else b
                               for b in p.buses))
    if "kind" in fields:
        # The role goes to every track on the bus through set_track, the one path
        # that changes a track's kind (also when the role is unchanged: that is how
        # an override is put right). A cleared role leaves the kinds, ends following.
        for track in p.tracks:
            if track.bus == bus_id:
                if fields["kind"] is None:
                    p = _replace_track(p, replace(track, follow_bus_role=False))
                else:
                    p = set_track(p, track.id, follow_bus_role=True)
    return p


def delete_bus(p: Project, bus_id: str) -> Project:
    """Delete a bus."""
    p = set_bus(p, bus_id)  # existence check
    tracks = tuple(replace(t, bus=None, follow_bus_role=False) if t.bus == bus_id else t
                   for t in p.tracks)
    return replace(p, buses=tuple(b for b in p.buses if b.id != bus_id), tracks=tracks)


def solo(p: Project, track_id: str, exclusive: bool = True) -> Project:
    """Solo a track, with the usual rules for a DAW.

    Exclusive (the default): soloing a track unsolos the others; soloing the
    only soloed track again clears solo. Additive: toggle this track in the
    solo set and leave the others alone.
    """
    _find_track(p, track_id)
    soloed = {t.id for t in p.tracks if t.solo}
    if exclusive:
        target = set() if soloed == {track_id} else {track_id}
    else:
        target = soloed ^ {track_id}
    return replace(p, tracks=tuple(
        replace(t, solo=t.id in target) if (t.id in target) != t.solo else t
        for t in p.tracks))


def reset_gains(p: Project) -> Project:
    """Set every track's and every bus's ``gain_db`` to 0 (unity), in one step, so the
    levels can be judged before export. The master, clip gains and pan stay. Nothing to
    reset is an error, so the menu can say so."""
    if all(x.gain_db == 0 for x in (*p.tracks, *p.buses)):
        raise EditError("error.edit.no_gains_to_reset")
    return replace(
        p,
        tracks=tuple(replace(t, gain_db=0.0) if t.gain_db != 0 else t for t in p.tracks),
        buses=tuple(replace(b, gain_db=0.0) if b.gain_db != 0 else b for b in p.buses))


def set_master(p: Project, gain_db: float) -> Project:
    """Set the master gain in dB."""
    return replace(p, master_gain_db=float(gain_db))


# -- clips -------------------------------------------------------------------


def add_clip(p: Project, track_id: str, media_id: str, start: int = 0,
             offset: int = 0, length: int | None = None,
             clip_id: str | None = None) -> Project:
    """Add a clip of a media file to a track, at ``start`` from ``offset``."""
    track = _find_track(p, track_id)
    try:
        media = p.media_item(media_id)
    except KeyError:
        raise EditError("error.edit.no_media", media_id=media_id) from None
    if length is None:
        length = media.frames - offset
    if offset < 0 or length <= 0 or offset + length > media.frames:
        raise EditError("error.edit.clip_outside_media")
    clip = Clip(id=clip_id or new_id("c"), media=media_id, start=max(0, int(start)),
                offset=int(offset), length=int(length))
    return _replace_track(p, replace(track, clips=_sorted((*track.clips, clip))))


def put_clips(p: Project, track_id: str, clips) -> Project:
    """Add ready-made clips to a track at once (a session import's hundreds of them)."""
    track = _find_track(p, track_id)
    return _replace_track(p, replace(track, clips=_sorted((*track.clips, *clips))))


def delete_clip(p: Project, clip_id: str) -> Project:
    """Delete a clip."""
    _, track = _find_clip(p, clip_id)
    return _replace_track(p, replace(track, clips=tuple(c for c in track.clips
                                                        if c.id != clip_id)))


def _materialize_legacy_gates(p: Project, track_ids: set[str]) -> Project:
    """Attach old track-time gates to the clips they currently silence.

    Auto-Silence became clip-local in v26.10.24. Older projects still have
    Track.gate, which would otherwise stay behind when one of their clips moves.
    """
    if not any(track.gate for track in p.tracks if track.id in track_ids):
        return p
    tracks = []
    for track in p.tracks:
        if track.id not in track_ids or not track.gate:
            tracks.append(track)
            continue
        clips = []
        for clip in track.clips:
            if clip.ungated:
                clips.append(clip)
                continue
            source_ranges = []
            for start, end in track.gate:
                lo, hi = max(start, clip.start), min(end, clip.end)
                if hi > lo:
                    source_ranges.append((clip.offset + lo - clip.start,
                                          clip.offset + hi - clip.start))
            if source_ranges:
                clips.append(replace(
                    clip, auto_silence=gatem.normalise(
                        (*clip.auto_silence, *source_ranges))))
            else:
                clips.append(clip)
        tracks.append(replace(track, clips=tuple(clips), gate=()))
    return replace(p, tracks=tuple(tracks))


def move_clip(p: Project, clip_id: str, start: int,
              track_id: str | None = None) -> Project:
    """Move a clip to frame ``start``, optionally onto another track."""
    clip, track = _find_clip(p, clip_id)
    affected_tracks = {track.id}
    if track_id is not None:
        affected_tracks.add(track_id)
    p = _materialize_legacy_gates(p, affected_tracks)
    clip, track = _find_clip(p, clip_id)
    moved = replace(clip, start=max(0, int(start)))
    if track_id is None or track_id == track.id:
        return _replace_clip(p, moved)
    # Remember the track it came from (the first one; back home forgets it).
    home = clip.home if clip.home is not None else track.id
    moved = replace(moved, home=None if home == track_id else home)
    target = _find_track(p, track_id)
    p = delete_clip(p, clip_id)
    return _replace_track(p, replace(target, clips=_sorted((*target.clips, moved))))


def trim_clip(p: Project, clip_id: str, start: int | None = None,
              end: int | None = None) -> Project:
    """Move a clip's edges on the timeline; the audio under them stays put."""
    clip, _ = _find_clip(p, clip_id)
    media = p.media_item(clip.media)
    new_start, new_end = clip.start, clip.end
    if start is not None:
        # The left edge cannot reach before the media's first frame.
        new_start = max(int(start), clip.start - clip.offset, 0)
    if end is not None:
        new_end = min(int(end), clip.start - clip.offset + media.frames)
    if new_end - new_start <= 0:
        raise EditError("error.edit.trim_empty")
    offset = clip.offset + (new_start - clip.start)
    length = new_end - new_start
    return _replace_clip(p, replace(
        clip, start=new_start, offset=offset, length=length,
        fade_in=min(clip.fade_in, length), fade_out=min(clip.fade_out, length),
        xfade_in=clip.xfade_in if new_start == clip.start else 0,
        xfade_out=clip.xfade_out if new_end == clip.end else 0))


def split_clip(p: Project, clip_id: str, at: int, new_id: str | None = None) -> Project:
    """Split a clip in two at frame ``at``."""
    clip, track = _find_clip(p, clip_id)
    at = int(at)
    if not clip.start < at < clip.end:
        raise EditError("error.edit.split_outside")
    left, right = _cut(clip, at, new_id or globals()["new_id"]("c"))
    clips = [c for c in track.clips if c.id != clip_id] + [left, right]
    return _replace_track(p, replace(track, clips=_sorted(clips)))


def _cut(clip: Clip, at: int, right_id: str) -> tuple[Clip, Clip]:
    head = at - clip.start
    left = replace(clip, length=head, fade_out=0, fade_in=min(clip.fade_in, head),
                   xfade_out=0)
    right = replace(clip, id=right_id, start=at, offset=clip.offset + head,
                    length=clip.length - head, fade_in=0, xfade_in=0,
                    fade_out=min(clip.fade_out, clip.length - head))
    return left, right


# -- groups and merge ---------------------------------------------------------


def _map_clips(p: Project, change) -> Project:
    """``p`` with ``change(clip)`` applied to every clip of every track."""
    return replace(p, tracks=tuple(
        replace(t, clips=tuple(change(c) for c in t.clips)) for t in p.tracks))


def group_clips(p: Project, clip_ids) -> Project:
    """Put the clips in one new group. A clip already in a group leaves it
    (the rest of that group stays together)."""
    ids = list(dict.fromkeys(clip_ids))
    if len(ids) < 2:
        raise EditError("error.edit.bad_arguments", name="group_clips",
                        detail="a group needs at least 2 clips")
    for clip_id in ids:
        _find_clip(p, clip_id)
    group = new_id("g")
    wanted = set(ids)
    return _map_clips(p, lambda c: replace(c, group=group) if c.id in wanted else c)


def ungroup_clips(p: Project, clip_ids) -> Project:
    """Dissolve the groups the clips belong to: every member is ungrouped."""
    dissolved = {g for cid in clip_ids if (g := _find_clip(p, cid)[0].group) is not None}
    return _map_clips(p, lambda c: replace(c, group=None) if c.group in dissolved else c)


def merge_clips(p: Project, clip_ids) -> Project:
    """Join the selected clips that ``join_adjacent`` would join, per track.

    Lossless: nothing leaves the source media, and a split at the old boundary
    gives the old clips back (group, name and gain carry over to both halves).
    Clips that cannot be joined stay as they are; refused when none can.
    """
    wanted = set(clip_ids)
    for clip_id in wanted:
        _find_clip(p, clip_id)
    tracks = []
    changed = False
    for track in p.tracks:
        picked = [c for c in track.clips if c.id in wanted]
        joined = join_adjacent(picked)
        if len(joined) == len(picked):
            tracks.append(track)
            continue
        changed = True
        names = {c.id: c.name for c in picked}
        rest = [c for c in track.clips if c.id not in wanted]
        # The joined clip keeps the first clip's id, so it keeps its name too.
        joined = [replace(c, name=names[c.id]) for c in joined]
        tracks.append(replace(track, clips=_sorted([*rest, *joined])))
    if not changed:
        raise EditError("error.edit.merge_nothing")
    return replace(p, tracks=tuple(tracks))


CLIP_FIELDS = {"gain_db", "pan", "fade_in", "fade_out", "muted", "name"}


def set_clip(p: Project, clip_id: str, **fields) -> Project:
    """Change a clip's fields (given as keyword arguments)."""
    unknown = set(fields) - CLIP_FIELDS
    if unknown:
        raise EditError("error.edit.clip_no_fields", fields=", ".join(sorted(unknown)))
    clip, _ = _find_clip(p, clip_id)
    if "pan" in fields:
        fields["pan"] = max(-1.0, min(1.0, float(fields["pan"])))
    for name in ("fade_in", "fade_out"):
        if name in fields:
            fields[name] = max(0, min(clip.length, int(fields[name])))
    if "name" in fields:
        fields["name"] = str(fields["name"]).strip()[:200]
    return _replace_clip(p, replace(clip, **fields))


def set_fade_at(p: Project, clip_id: str, frame: int,
                side: str | None = None) -> Project:
    """Set a fade on a clip at ``frame`` (on ``side``, or its nearer end)."""
    clip, _ = _find_clip(p, clip_id)
    frame = int(frame)
    if not (clip.start <= frame < clip.end):
        raise EditError("error.edit.split_outside")

    if side is None:
        effective_side = "in" if frame - clip.start <= clip.end - frame else "out"
    elif side in ("in", "fade_in"):
        effective_side = "in"
    elif side in ("out", "fade_out"):
        effective_side = "out"
    else:
        raise EditError("error.edit.bad_arguments", name="set_fade_at",
                        detail=f"unknown side: {side}")

    if effective_side == "in":
        new_fade_in = max(0, min(clip.length, int(frame - clip.start)))
        if new_fade_in + clip.fade_out > clip.length:
            new_fade_out = max(0, clip.length - new_fade_in)
        else:
            new_fade_out = clip.fade_out
    else:
        new_fade_out = max(0, min(clip.length, int(clip.end - frame)))
        if clip.fade_in + new_fade_out > clip.length:
            new_fade_in = max(0, clip.length - new_fade_out)
        else:
            new_fade_in = clip.fade_in

    return _replace_clip(p, replace(clip, fade_in=new_fade_in, fade_out=new_fade_out))


def set_clip_envelope(p: Project, clip_id: str, points) -> Project:
    """Replace a clip's level envelope with the given breakpoints."""
    clip, _ = _find_clip(p, clip_id)
    return _replace_clip(p, replace(clip, envelope=_points(points)))


def set_clip_extra(p: Project, clip_id: str, key: str, value) -> Project:
    clip, _ = _find_clip(p, clip_id)
    return _replace_clip(p, replace(clip, extra={**clip.extra, key: value}))


def set_track_extra(p: Project, track_id: str, key: str, value) -> Project:
    track = _find_track(p, track_id)
    return _replace_track(p, replace(track, extra={**track.extra, key: value}))


def mute_ranges(p: Project, track_id: str, ranges) -> Project:
    """Split a track's clips at each range's edges and mute what lies inside.

    The splits are of adjacent audio, so they get no crossfade; nothing
    moves. Muted pieces stay visible and a single unmute brings any of them
    back exactly: the 30 ms ramp on the open neighbours is derived by the
    mixer (``mixer.MUTE_RAMP_SEC``), never stored.
    """
    track = _find_track(p, track_id)
    edges = sorted({int(x) for a, b in ranges for x in (a, b)})
    clips = list(track.clips)
    for edge in edges:
        nxt = []
        for c in clips:
            if c.start < edge < c.end:
                nxt.extend(_cut(c, edge, new_id("c")))
            else:
                nxt.append(c)
        clips = nxt
    spans = [(int(a), int(b)) for a, b in ranges]

    def inside(c: Clip) -> bool:
        return any(a <= c.start and c.end <= b for a, b in spans)

    clips = _sorted(replace(c, muted=True) if inside(c) else c for c in clips)
    return _replace_track(p, replace(track, clips=clips))


def restore_cuts(p: Project, clip_ids: list[str]) -> Project:
    """Unmute the listed clips, then join each with its neighbours where contiguous.

    Only the immediate left and right neighbours of restored clips are considered
    for joining, leaving unrelated split clips elsewhere on the track intact.
    """
    target_ids = set(clip_ids)
    if not target_ids:
        return p

    tracks = []
    for track in p.tracks:
        track_clip_ids = {c.id for c in track.clips}
        in_track = target_ids & track_clip_ids
        if not in_track:
            tracks.append(track)
            continue

        clips = list(_sorted(track.clips))
        # 1. Unmute restored clips
        clips = [replace(c, muted=False) if c.id in in_track else c for c in clips]

        # 2. Collect affected indices (each restored clip + immediate left & right)
        n = len(clips)
        affected = set()
        for i, c in enumerate(clips):
            if c.id in in_track:
                affected.add(i)
                if i > 0:
                    affected.add(i - 1)
                if i + 1 < n:
                    affected.add(i + 1)

        # 3. Partition affected indices into contiguous ranges [start, end)
        ranges: list[tuple[int, int]] = []
        sorted_affected = sorted(affected)
        r_start = sorted_affected[0]
        r_end = r_start + 1
        for idx in sorted_affected[1:]:
            if idx == r_end:
                r_end += 1
            else:
                ranges.append((r_start, r_end))
                r_start = idx
                r_end = r_start + 1
        ranges.append((r_start, r_end))

        # 4. Reconstruct track clips
        new_clips: list[Clip] = []
        last_pos = 0
        for start, end in ranges:
            new_clips.extend(clips[last_pos:start])
            new_clips.extend(join_adjacent(clips[start:end]))
            last_pos = end
        new_clips.extend(clips[last_pos:])

        tracks.append(replace(track, clips=tuple(new_clips)))

    return replace(p, tracks=tuple(tracks))


# -- selections --------------------------------------------------------------


def clips_from(p: Project, frame: int, track_id: str | None = None) -> list[str]:
    """Clips that play at or after ``frame``: Hindenburg's Shift(+Option)+End."""
    return [c.id for t in p.tracks if track_id in (None, t.id)
            for c in t.clips if c.end > frame]


def shift_clips(p: Project, clip_ids, delta: int) -> Project:
    """Move several clips by the same amount, keeping their spacing.

    If the earliest would cross zero, the whole selection stops there.
    """
    ids = set(clip_ids)
    chosen = [c for t in p.tracks for c in t.clips if c.id in ids]
    if not chosen:
        raise EditError("error.edit.no_selection")
    delta = max(int(delta), -min(c.start for c in chosen))
    tracks = tuple(
        replace(t, clips=_sorted(c.at(c.start + delta) if c.id in ids else c
                                 for c in t.clips))
        for t in p.tracks)
    return replace(p, tracks=tracks)


def set_clips(p: Project, clip_ids, **fields) -> Project:
    """Change fields of several clips at once in a single pass over tracks and clips."""
    unknown = set(fields) - CLIP_FIELDS
    if unknown:
        raise EditError("error.edit.clip_no_fields", fields=", ".join(sorted(unknown)))
    clip_ids = tuple(clip_ids)
    wanted = set(clip_ids)
    if not wanted:
        return p
    # Validate and normalize fields that are independent of clip length once upfront.
    if "pan" in fields:
        fields["pan"] = max(-1.0, min(1.0, float(fields["pan"])))
    if "name" in fields:
        fields["name"] = str(fields["name"]).strip()[:200]
    has_fade_in = "fade_in" in fields
    has_fade_out = "fade_out" in fields
    fade_in_val = fields.get("fade_in")
    fade_out_val = fields.get("fade_out")

    remaining = set(wanted)
    tracks = []
    for t in p.tracks:
        found_here: set[str] = set()
        new_clips = None
        for index, c in enumerate(t.clips):
            if c.id in remaining:
                remaining.remove(c.id)
                found_here.add(c.id)
            if c.id in found_here:
                f = dict(fields)
                if has_fade_in:
                    f["fade_in"] = max(0, min(c.length, int(fade_in_val)))
                if has_fade_out:
                    f["fade_out"] = max(0, min(c.length, int(fade_out_val)))
                changed = replace(c, **f)
                if new_clips is None:
                    new_clips = list(t.clips[:index])
                new_clips.append(changed)
            elif new_clips is not None:
                new_clips.append(c)
        if new_clips is None:
            tracks.append(t)
        else:
            tracks.append(replace(t, clips=_sorted(new_clips)))
    if remaining:
        missing = next(cid for cid in clip_ids if cid in remaining)
        raise EditError("error.edit.no_clip", clip_id=missing)
    return replace(p, tracks=tuple(tracks))


def delete_clips(p: Project, clip_ids) -> Project:
    """Delete several clips in a single pass without intermediate project allocations."""
    wanted = set(clip_ids)
    if not wanted:
        return p
    found: set[str] = set()
    tracks = []
    for t in p.tracks:
        if any(c.id in wanted for c in t.clips):
            new_clips = []
            for c in t.clips:
                if c.id in wanted:
                    found.add(c.id)
                else:
                    new_clips.append(c)
            tracks.append(replace(t, clips=tuple(new_clips)))
        else:
            tracks.append(t)
    if len(found) != len(wanted):
        for cid in clip_ids:
            if cid not in found:
                raise EditError("error.edit.no_clip", clip_id=cid)
    return replace(p, tracks=tuple(tracks))


# -- the editing keys (WP5): several clips or tracks, one undo step ----------

#: The inspector's clip gain range; the keys stay inside it.
CLIP_GAIN_RANGE = (-60.0, 12.0)


def split_clips(p: Project, at: int, clip_ids) -> Project:
    """Split each listed clip that the point lies inside; skip the others.

    Batches splits across tracks in a single pass to avoid O(K * T * N) project scans
    and intermediate Project allocations.
    """
    at = int(at)
    clip_ids = tuple(clip_ids)
    wanted = set(clip_ids)
    if not wanted:
        raise EditError("error.edit.split_outside")

    owner: dict[str, int] = {}
    clips_by_id: dict[str, Clip] = {}
    for ti, t in enumerate(p.tracks):
        for c in t.clips:
            if c.id in wanted and owner.setdefault(c.id, ti) == ti:
                clips_by_id.setdefault(c.id, c)

    for cid in dict.fromkeys(clip_ids):
        if cid not in owner:
            raise EditError("error.edit.no_clip", clip_id=cid)

    track_to_split: dict[int, dict[str, Clip]] = {}
    for cid in dict.fromkeys(clip_ids):
        c = clips_by_id[cid]
        if c.start < at < c.end:
            track_to_split.setdefault(owner[cid], {})[cid] = c

    if not track_to_split:
        raise EditError("error.edit.split_outside")

    # Splitting one clip twice at the same point was never possible: the
    # sequential version raised on the second pass, so a repeated in-range
    # id is refused here too.
    split_ids = {cid for splits in track_to_split.values() for cid in splits}
    seen: set[str] = set()
    for cid in clip_ids:
        if cid in seen and cid in split_ids:
            raise EditError("error.edit.split_outside")
        seen.add(cid)

    tracks = []
    for ti, t in enumerate(p.tracks):
        splits = track_to_split.get(ti)
        if not splits:
            tracks.append(t)
            continue
        new_clips = []
        replaced_ids: set[str] = set()
        for c in t.clips:
            if c.id in splits and c.id not in replaced_ids:
                left, right = _cut(c, at, globals()["new_id"]("c"))
                new_clips.extend((left, right))
                replaced_ids.add(c.id)
            elif c.id in splits:
                continue
            else:
                new_clips.append(c)
        tracks.append(replace(t, clips=_sorted(new_clips)))
    return replace(p, tracks=tuple(tracks))


def mute_range(p: Project, start: int, end: int, track_ids=None) -> Project:
    """Soft-cut ``[start, end)``: mute it in place on the tracks (``None``: all
    tracks, ``edit_scope.range_tracks``), leaving the gap. Nothing moves."""
    start, end = int(start), int(end)
    if end <= start:
        raise EditError("error.edit.empty_range")
    for track_id in range_tracks(p, track_ids):
        p = mute_ranges(p, track_id, [(start, end)])
    return p


def range_tracks(p: Project, track_ids) -> list[str]:
    """``edit_scope.range_tracks`` with an unknown track as an ``EditError``."""
    try:
        return edit_scope.range_tracks(p, track_ids)
    except KeyError as e:
        raise EditError("error.edit.no_track", track_id=e.args[0]) from None


def clear_range(p: Project, start: int, end: int, track_ids=None) -> Project:
    """Delete ``[start, end)`` on the tracks (``None``: all tracks)
    and LEAVE the gap: the clips on either side keep their places and the audio keeps its
    place in its recording. Nothing moves; markers, automation and gates are untouched.
    Lift-cut's removal (owner, 2026-10-19: Alt+X must delete, not mute)."""
    start, end = int(start), int(end)
    if end <= start:
        raise EditError("error.edit.empty_range")
    scope = set(range_tracks(p, track_ids))
    tracks = []
    for track in p.tracks:
        if track.id not in scope:
            tracks.append(track)
            continue
        clips: list[Clip] = []
        for c in track.clips:
            if c.end <= start or c.start >= end:
                clips.append(c)
                continue
            if c.start < start:
                clips.append(_cut(c, start, "")[0])
            if c.end > end:
                clips.append(_cut(c, end, c.id if c.start >= start else new_id("c"))[1])
        tracks.append(replace(track, clips=_sorted(clips)))
    return replace(p, tracks=tuple(tracks))


def range_clips(project: Project, track_id: str, start: int,
                end: int) -> tuple[Clip, ...]:
    """Clip windows relative to the range start, keeping source-clock envelopes."""
    if start < 0 or end <= start:
        raise EditError("error.edit.empty_range")
    try:
        track = project.track(track_id)
    except KeyError:
        raise EditError("error.edit.no_track", track_id=track_id) from None
    clips = []
    for original in track.clips:
        clip = original
        if clip.end <= start or clip.start >= end:
            continue
        if clip.end > end:
            clip = _cut(clip, end, clip.id)[0]
        if clip.start < start:
            clip = _cut(clip, start, clip.id)[1]
        clips.append(clip.at(clip.start - start))
    return tuple(sorted(clips, key=lambda c: (c.start, c.offset, c.media)))



def restore_part(p: Project, source: Project, track_id: str,
                 start: int, end: int) -> Project:
    """Overwrite one range from a historical state; later edits stay in place."""
    clips = range_clips(source, track_id, start, end)
    _find_track(p, track_id)
    for clip in clips:
        try:
            media = p.media_item(clip.media)
        except KeyError:
            raise EditError("error.edit.no_media", media_id=clip.media) from None
        if clip.offset < 0 or clip.offset + clip.length > media.frames:
            raise EditError("error.edit.empty_range")
    result = clear_range(p, start, end, [track_id])
    track = result.track(track_id)
    restored = tuple(replace(c, id=new_id("c"), start=c.start + start,
                             group=None) for c in clips)
    gate = gatem.remove_range(track.gate, start, end)
    for a, b in source.track(track_id).gate:
        if a < end and b > start:
            gate = gatem.add_range(gate, max(a, start), min(b, end))
    return _replace_track(result, replace(track, clips=_sorted((*track.clips, *restored)),
                                          gate=gate))


def cut_range(p: Project, start: int, end: int, track_ids=None) -> Project:
    """Ripple-delete ``[start, end)`` on the tracks (``None``: all tracks)."""
    start, end = int(start), int(end)
    if end <= start:
        raise EditError("error.edit.empty_range")
    return ripple_delete(p, start, end, range_tracks(p, track_ids))


def nudge_clips(p: Project, clip_ids, delta: int, overwrite: bool = True) -> Project:
    """``shift_clips`` that takes the members of the clips' explicit groups along
    (never their sync partners: WP83). Clips they land on are overwritten (no layers)."""
    expanded = edit_scope.expand_clips(p, list(clip_ids))
    source_tracks = {t.id for t in p.tracks if any(c.id in expanded for c in t.clips)}
    p = _materialize_legacy_gates(p, source_tracks)
    nudged = shift_clips(p, expanded, delta)
    return _overwrite_under(p, nudged) if overwrite else nudged


def move_clips_to_track(p: Project, clip_ids, direction: int, delta: int = 0,
                        overwrite: bool = True) -> Project:
    """Drag a clip body: ``nudge_clips`` by ``delta`` frames, and the clips ``direction``
    tracks down (negative: up), in one edit. ``direction`` is clamped so that no clip
    leaves the tracks (the selection, with its explicit group, keeps its shape). Sync
    partners are not moved."""
    chosen = edit_scope.expand_clips(p, list(clip_ids))
    if not chosen:
        raise EditError("error.edit.no_selection")
    index = {t.id: i for i, t in enumerate(p.tracks)}
    rows = [index[_find_clip(p, cid)[1].id] for cid in chosen]
    direction = max(-min(rows), min(len(p.tracks) - 1 - max(rows), int(direction)))
    moved = nudge_clips(p, chosen, int(delta), overwrite=False)
    if direction != 0:
        for cid, row in zip(chosen, rows, strict=True):
            target = p.tracks[row + direction].id
            moved = move_clip(moved, cid, moved.clip(cid).start, target)
    return _overwrite_under(p, moved) if overwrite else moved


def _overwrite_under(before: Project, moved: Project,
                     only: set[str] | None = None) -> Project:
    """Clips on a track never overlap (there are no layers): where a moved clip now lies
    on others, those are trimmed back, split around it, or removed when it covers them
    whole. The audio under a trimmed edge stays put, so nothing is lost; one edit.
    ``only``: the clips that count as moved (an edge drag moves no start)."""
    start_of = {c.id: (t.id, c.start) for t in before.tracks for c in t.clips}
    moved_ids = set(only) if only is not None else {
        c.id for t in moved.tracks for c in t.clips
        if start_of.get(c.id) != (t.id, c.start)}
    for cid in sorted(moved_ids):
        mclip, mtrack = _find_clip(moved, cid)
        lo, hi = mclip.start, mclip.end
        for other in [c for c in mtrack.clips if c.id != cid and c.id not in moved_ids]:
            if other.end <= lo or other.start >= hi:
                continue
            if lo <= other.start and hi >= other.end:
                moved = delete_clip(moved, other.id)
            elif lo <= other.start:  # its front is covered
                moved = trim_clip(moved, other.id, start=hi)
            elif hi >= other.end:  # its end is covered
                moved = trim_clip(moved, other.id, end=lo)
            else:  # strictly inside: split, then trim the right piece
                right_id = new_id("c")
                moved = split_clip(moved, other.id, lo, new_id=right_id)
                moved = trim_clip(moved, right_id, start=hi)
    return moved


def trim_clips(p: Project, clip_ids, start: int | None = None,
               end: int | None = None) -> Project:
    """``trim_clip`` on several clips; the first problem, in the caller's id order,
    refuses all. An id on several tracks is trimmed only on the first track that has it
    (like ``trim_clip``), every clip with that id within that track included."""
    clip_ids = tuple(clip_ids)
    wanted = set(clip_ids)
    if not wanted:
        return p
    target_start = int(start) if start is not None else None
    target_end = int(end) if end is not None else None
    media_map = {m.id: m for m in p.media}
    owner: dict[str, int] = {}
    entries: dict[str, list[tuple[int, Clip]]] = {}
    for ti, t in enumerate(p.tracks):
        for index, c in enumerate(t.clips):
            if c.id in wanted and owner.setdefault(c.id, ti) == ti:
                entries.setdefault(c.id, []).append((index, c))
    # Validate in the caller's order before changing anything, so a missing id is
    # reported as such even when a later one would not trim.
    trimmed: dict[tuple[int, int], Clip] = {}
    for cid in dict.fromkeys(clip_ids):
        if cid not in owner:
            raise EditError("error.edit.no_clip", clip_id=cid)
        ti = owner[cid]
        for index, c in entries[cid]:
            media = media_map.get(c.media) or p.media_item(c.media)
            new_start, new_end = c.start, c.end
            if target_start is not None:
                new_start = max(target_start, c.start - c.offset, 0)
            if target_end is not None:
                new_end = min(target_end, c.start - c.offset + media.frames)
            length = new_end - new_start
            if length <= 0:
                raise EditError("error.edit.trim_empty")
            trimmed[(ti, index)] = replace(
                c, start=new_start, offset=c.offset + (new_start - c.start),
                length=length, fade_in=min(c.fade_in, length),
                fade_out=min(c.fade_out, length),
                xfade_in=c.xfade_in if new_start == c.start else 0,
                xfade_out=c.xfade_out if new_end == c.end else 0)
    tracks = []
    touched_tracks = {ti for ti, _ in trimmed}
    for ti, t in enumerate(p.tracks):
        if ti not in touched_tracks:
            tracks.append(t)
            continue
        clips = [trimmed.get((ti, index), c) for index, c in enumerate(t.clips)]
        tracks.append(replace(t, clips=_sorted(clips)))
    return replace(p, tracks=tuple(tracks))


def adjust_clip_gain(p: Project, clip_ids, delta_db: float) -> Project:
    """Add ``delta_db`` to each clip's gain in a single pass without repeated lookups."""
    clip_ids = tuple(clip_ids)
    wanted = set(clip_ids)
    # An id given twice gets its increment twice, as repeated single edits did.
    times = Counter(clip_ids)
    if not wanted:
        raise EditError("error.edit.no_selection")
    low, high = CLIP_GAIN_RANGE
    delta = float(delta_db)
    remaining = set(wanted)
    tracks = []
    # Batch clip gain mutations in a single pass to avoid O(K * T * N) project scans
    # and intermediate Project allocations.
    for t in p.tracks:
        found_here: set[str] = set()
        new_clips = None
        for index, c in enumerate(t.clips):
            if c.id in remaining:
                remaining.remove(c.id)
                found_here.add(c.id)
            if c.id in found_here:
                gain = c.gain_db
                for _ in range(times[c.id]):
                    gain = round(max(low, min(high, gain + delta)), 2)
                changed = replace(c, gain_db=gain)
                if new_clips is None:
                    new_clips = list(t.clips[:index])
                new_clips.append(changed)
            elif new_clips is not None:
                new_clips.append(c)
        if new_clips is None:
            tracks.append(t)
        else:
            tracks.append(replace(t, clips=_sorted(new_clips)))
    if remaining:
        missing = next(cid for cid in clip_ids if cid in remaining)
        raise EditError("error.edit.no_clip", clip_id=missing)
    return replace(p, tracks=tuple(tracks))


# -- sync groups -------------------------------------------------------------


def align_points(p: Project, clip_a: str, point_a: int,
                 clip_b: str, point_b: int) -> Project:
    """Move ``clip_b`` so its marked source frame meets ``clip_a``'s, then sync them.

    Points are absolute source frames. The move and sync-group update are one pure
    edit so undo restores both the prior position and group membership.
    """
    _, track_b = _find_clip(p, clip_b)
    p = _materialize_legacy_gates(p, {track_b.id})
    a, _ = _find_clip(p, clip_a)
    b, track_b = _find_clip(p, clip_b)
    if a.id == b.id or a.media == b.media:
        raise EditError("error.edit.sync_same_media")
    if any(isinstance(point, bool) or not isinstance(point, int)
           for point in (point_a, point_b)):
        raise EditError("error.edit.bad_arguments", name="align_points",
                         detail="source frame")
    if not (a.offset <= point_a < a.offset + a.length
            and b.offset <= point_b < b.offset + b.length):
        raise EditError("error.edit.sync_point_outside")
    start = a.start + point_a - a.offset - (point_b - b.offset)
    if start < 0:
        raise EditError("error.edit.sync_before_start")
    delta = frames_to_flicks(point_a - point_b, p.rate)
    before = p
    p = _replace_clip(p, replace(b, start=start, free=False))
    if a.free:
        p = _replace_clip(p, replace(a, free=False))
    p = _overwrite_under(before, p, only={b.id})
    # The selected anchor may be overwritten while another piece of the same
    # recording still supplies its clock. A piece moved away from that clock
    # is not a trustworthy replacement reference, so use the aligned candidate
    # only when no unchanged anchor-clock piece remains.
    anchor_clock = a.start - a.offset
    anchor_reference_survived = any(
        c.media == a.media and c.start - c.offset == anchor_clock
        for track in p.tracks for c in track.clips)
    return _align_sync_group(p, a.media, b.media, delta, anchor_reference_survived)


def _align_sync_group(p: Project, media_a: str, media_b: str,
                      delta: int, anchor_reference_survived: bool) -> Project:
    """Join B to A's recording clock, keeping and rebasing existing partners.

    A's group wins when both recordings already belong to different groups.
    If only B has a group, keep that group and its main recording.
    """
    group_a, group_b = p.sync_group(media_a), p.sync_group(media_b)

    if group_a is None and group_b is None:
        group = SyncGroup(
            id=new_id("g"), main=media_a,
            members=tuple(sorted({media_a: 0, media_b: delta}.items())))
        group = _with_live_sync_main(p, group, media_b)
        return replace(p, sync_groups=(*p.sync_groups, group))

    if group_a is None:
        # Keep B's clock and main; A's frame zero is delta before B's.
        members = dict(group_b.members)
        member_b = p.sync_member(media_b)
        origin_b = members.get(media_b, member_b[1] if member_b else 0)
        members[media_b] = origin_b
        members[media_a] = origin_b - delta
        joined = replace(group_b, members=tuple(sorted(members.items())))
        joined = _with_live_sync_main(p, joined, media_b)
        return replace(p, sync_groups=tuple(
            joined if group.id == group_b.id else group for group in p.sync_groups))

    members_a = dict(group_a.members)
    member_a = p.sync_member(media_a)
    origin_a = members_a.get(media_a, member_a[1] if member_a else 0)
    origin_b = origin_a + delta
    members_a[media_a] = origin_a

    if group_b is not None and group_b.id != group_a.id:
        members_b = dict(group_b.members)
        member_b = p.sync_member(media_b)
        old_origin_b = members_b.get(media_b, member_b[1] if member_b else 0)
        shift = origin_b - old_origin_b
        members_a.update({media: origin + shift
                          for media, origin in members_b.items()
                          if media != media_a})
        members_a[media_b] = origin_b
    else:
        members_a[media_b] = origin_b

    joined = replace(group_a, members=tuple(sorted(members_a.items())))
    preferred_main = media_a if anchor_reference_survived else media_b
    joined = _with_live_sync_main(p, joined, media_b,
                                  preferred_media=preferred_main)
    groups = tuple(group for group in p.sync_groups
                   if group.id not in {group_a.id,
                                       group_b.id if group_b is not None else None})
    return replace(p, sync_groups=(*groups, joined))


def _with_live_sync_main(p: Project, group: SyncGroup, fallback_media: str,
                         preferred_media: str | None = None) -> SyncGroup:
    """Keep a live main recording and express every origin relative to it."""
    live_media = {clip.media for track in p.tracks for clip in track.clips}
    origins = dict(group.members)
    main = group.main
    if main not in origins or main not in live_media:
        candidates = (preferred_media, fallback_media, *origins)
        replacement = next((media for media in candidates
                            if media in origins and media in live_media), None)
        if replacement is None:
            replacement = next((media for media in candidates if media in origins), None)
        if replacement is not None:
            main = replacement
    shift = origins[main]
    return replace(group, main=main,
                   members=tuple(sorted((media, origin - shift)
                                        for media, origin in origins.items())))


def mark_in_sync(p: Project, clip_ids, main: str, group_id: str | None = None,
                 basis: str = "timeline") -> Project:
    """Declare these clips in sync with ``main``.

    ``basis="timeline"``: the selected clips are in sync *as they sit now*;
    pick any that are still right. ``basis="files"``: trust the files' own
    clocks (BWF time reference; files without one started together), so
    sync can be set up late, after the timeline has drifted.

    Either way the whole file joins: membership is per media (docs/FORMAT.md),
    so every clip cut from it shares its clock, and pieces that were never
    selected (the ones that drifted) can be resynced too. A media is in one
    group at a time: marking moves it out of any other. From then on
    ``resync`` puts any of them back.
    """
    if basis not in ("timeline", "files"):
        raise EditError("error.edit.sync_basis", basis=basis)
    group_id = group_id or new_id("g")
    main_clip, _ = _find_clip(p, main)
    main_media = p.media_item(main_clip.media)
    base = main_clip.start - main_clip.offset
    origins: dict[str, int] = {main_clip.media: 0}  # flicks
    for clip_id in clip_ids:
        c, _ = _find_clip(p, clip_id)
        if c.media in origins:
            continue
        if basis == "files":
            origins[c.media] = ((p.media_item(c.media).time_ref_flicks or 0)
                                - (main_media.time_ref_flicks or 0))
        else:
            origins[c.media] = frames_to_flicks((c.start - c.offset) - base, p.rate)
    kept: dict[str, int] = {}
    groups = []
    for g in p.sync_groups:
        rest = tuple((m, o) for m, o in g.members if m not in origins)
        if g.id == group_id:
            kept = dict(rest)  # re-marking a group keeps members not marked again
        elif rest:
            groups.append(replace(g, members=rest))
    marked = SyncGroup(id=group_id, main=main_clip.media,
                       members=tuple(sorted({**kept, **origins}.items())))
    return replace(p, sync_groups=(*groups, marked))


def _recorded(p: Project, clip: Clip) -> int:
    """Where ``clip``'s first frame sits on its group's recording clock, in
    project frames."""
    member = p.sync_member(clip.media)
    origin = 0 if member is None else flicks_to_frames(member[1], p.rate)
    return clip.offset + origin


def synced_start(p: Project, clip: Clip) -> int | None:
    """Where ``clip`` belongs on the timeline to be in sync with its group, or
    None when it has no reference (no group, or it is the main media's own piece).

    The reference is the main media's piece that plays the same stretch of the
    recording, so cuts made in the main clip are followed. Both ``resync`` and
    the drift display (``sync_state``) read it, so they cannot disagree.

    A main piece dragged off on its own breaks the layout relations the rest
    of the recording keeps, so it is not a trustworthy reference and stays out
    of the choice (``_independently_displaced``). Pieces that moved together -
    a group-wide cut, a trim, a block move - keep those relations and remain
    candidates even when they sit on different clocks.
    """
    group = p.sync_group(clip.media)
    if group is None or clip.media == group.main:
        return None
    refs = [r for t in p.tracks for r in t.clips if r.media == group.main]
    if not refs:
        return None
    rec = _recorded(p, clip)

    displaced = _independently_displaced(p, group, refs, clip)
    kept = [r for r in refs if r.id not in displaced]
    if kept:
        refs = kept

    def score(r: Clip) -> tuple[int, int]:
        r_rec = _recorded(p, r)
        overlap = min(r_rec + r.length, rec + clip.length) - max(r_rec, rec)
        return (overlap if overlap > 0 else overlap * 2, -abs(r.start - clip.start))

    ref = max(refs, key=score)
    return max(0, ref.start + (rec - _recorded(p, ref)))


def _displaced_reference(
        p: Project, group: SyncGroup, refs: list[Clip],
        member_origin: Callable[[Clip], int | None] | None = None,
        descends_from_main: Callable[[str], bool] | None = None,
) -> tuple[set[str], tuple[tuple[int, str, int, int, frozenset[str]], ...],
           Counter[int]]:
    """The clip-independent part of ``_independently_displaced``.

    Returns the pieces displaced no matter which clip is being evaluated, the
    lone pieces whose displacement still depends on the evaluated clip (its
    clock, id, source range and the ids of the witnesses on another clock
    covering it), and the clock support. ``SyncIndex`` derives this once per
    group; the single-clip path derives it per call, as before.
    """
    by_source = sorted(refs, key=lambda c: (c.offset, c.start))
    support = Counter(c.start - c.offset for c in by_source)
    runs: list[tuple[int, list[Clip]]] = []
    for c in by_source:
        clock = c.start - c.offset
        if runs and runs[-1][0] == clock:
            runs[-1][1].append(c)
        else:
            runs.append((clock, [c]))
    displaced: set[str] = set()
    # One recording cannot play two stretches at one time: when runs overlap
    # on the timeline, the run on the less common clock moved.
    for i, (clock_a, run_a) in enumerate(runs):
        for clock_b, run_b in runs[i + 1:]:
            if any(a.start < b.end and b.start < a.end
                   for a in run_a for b in run_b):
                if support[clock_a] > support[clock_b]:
                    displaced.update(c.id for c in run_b)
                elif support[clock_b] > support[clock_a]:
                    displaced.update(c.id for c in run_a)
    # A lone piece whose source neighbours agree on a different clock moved;
    # a coherent run of two or more is a block moved deliberately.
    for i in range(1, len(runs) - 1):
        clock, run = runs[i]
        if len(run) == 1 and runs[i - 1][0] == runs[i + 1][0] != clock:
            displaced.add(run[0].id)
    # Group-wide edits only shift later content, so the recording's leading
    # piece keeps its clock: a lone leading piece off it was dragged.
    if (len(runs) > 1 and len(runs[0][1]) == 1 and runs[0][0] != 0
            and runs[1][0] == 0):
        displaced.add(runs[0][1][0].id)
    lone: list[tuple[int, str, int, int, frozenset[str]]] = []
    # Group-wide edits shift every recording in the group together, so a
    # lone main piece on a shifted clock is only legitimate when the group's
    # other recordings keep that clock over its stretch of the recording.
    # Intervals compare on the shared recording clock (offset plus origin),
    # never on raw source offsets: grouped recordings can start apart. The
    # clip being evaluated and clips declared free cannot testify against a
    # reference; the evaluated clip still outvotes a lone piece when it sits
    # on a clock the rest of the main recording keeps better. Both of those
    # are per-clip, so this only collects the witnesses; ``_lone_displaced``
    # applies the exclusion and the outvote for the clip at hand.
    if len(runs) > 1:
        if member_origin is None:
            # An excerpt inherits membership from its original, so derive each
            # origin through sync_member rather than the explicit member list.
            def member_origin(c: Clip) -> int | None:
                found = p.sync_member(c.media)
                if found is None or found[0].id != group.id:
                    return None
                return flicks_to_frames(found[1], p.rate)

        if descends_from_main is None:
            def descends_from_main(media_id: str) -> bool:
                mid = media_id
                while mid and mid != group.main:
                    try:
                        parent = p.media_item(mid).excerpt_of
                    except KeyError:
                        # A pasted excerpt can name an original this project
                        # does not have; then it cannot descend from the main.
                        return False
                    if not parent or parent == mid:
                        return False
                    mid = parent
                return mid == group.main

        # A witness must be an independent recording: an excerpt of the main
        # media inherits its membership but cannot testify that a main piece
        # is displaced.
        witnesses = []
        for t in p.tracks:
            for c in t.clips:
                if c.free or descends_from_main(c.media):
                    continue
                origin = member_origin(c)
                if origin is None:
                    continue
                witnesses.append((c.id, c.start - c.offset - origin,
                                  c.offset + origin,
                                  c.offset + origin + c.length))
        clocks = {clk for clk, _ in runs}
        witnesses = sorted((w for w in witnesses if w[1] in clocks),
                           key=lambda w: w[2])
        starts = [w[2] for w in witnesses]
        longest = max((w[3] - w[2] for w in witnesses), default=0)
        for clock, run in runs:
            if len(run) != 1:
                continue
            r = run[0]
            lo, hi = r.offset, r.offset + r.length
            near = witnesses[bisect_right(starts, lo - longest - 1):
                             bisect_left(starts, hi)]
            lone.append((clock, r.id, lo, hi, frozenset(
                wid for wid, kept, _w_lo, w_hi in near
                if lo < w_hi and kept != clock)))
    return displaced, tuple(lone), support


def _lone_displaced(lone: tuple[int, str, int, int, frozenset[str]],
                    support: Counter[int], clip: Clip,
                    candidate_origin: int | None) -> bool:
    """Whether a lone main piece is displaced for the clip being evaluated:
    a witness other than the clip itself keeps another clock over it, or the
    clip's own clock outvotes the lone piece's clock over its stretch."""
    clock, _clip_id, lo, hi, witnesses = lone
    if len(witnesses) > 1 or (witnesses and clip.id not in witnesses):
        return True
    if candidate_origin is None:
        return False
    candidate_clock = clip.start - clip.offset - candidate_origin
    return (candidate_clock != clock
            and clip.offset + candidate_origin < hi
            and lo < clip.offset + candidate_origin + clip.length
            and support.get(candidate_clock, 0) > support[clock])


def _independently_displaced(p: Project, group: SyncGroup,
                             refs: list[Clip], clip: Clip) -> set[str]:
    """Pieces of the main recording that were dragged off its clock.

    Group-wide edits - cuts, inserts - shift a whole suffix of the recording
    together, and a block moved as one keeps its pieces side by side; both
    leave internally coherent runs that remain trustworthy references even
    when another clock has more pieces. A piece dragged off on its own gives
    itself away: it plays over another piece of the same recording, sits as
    a lone piece between runs that agree on a different clock, leads the
    recording on a non-zero clock, which no suffix edit can produce, or keeps
    a shifted clock that no piece of the group's other recordings keeps,
    while they and the rest of the main recording agree on another.
    """
    displaced, lone, support = _displaced_reference(p, group, refs)
    if lone:
        found = p.sync_member(clip.media)
        candidate_origin = (flicks_to_frames(found[1], p.rate)
                            if found is not None and found[0].id == group.id
                            else None)
        for entry in lone:
            if _lone_displaced(entry, support, clip, candidate_origin):
                displaced.add(entry[1])
    return displaced


class _GroupReference:
    """One sync group's reference pieces, derived once per project.

    ``refs`` are ``(recorded start, recorded end, timeline start, clip id)``
    in track order, the order ``synced_start`` breaks score ties by.
    ``sorted_refs`` adds that order as a fifth element and sorts by recorded
    start, with ``recs`` and ``prefix_max_end`` alongside for the overlap
    window in ``SyncIndex.synced_start``.
    """

    __slots__ = ("alone", "displaced", "longest", "prefix_max_end", "recs",
                 "ref_ids", "refs", "sorted_refs", "starts", "support", "witnessed")

    def __init__(self, refs, displaced, lone, support):
        self.refs = refs
        self.sorted_refs = tuple(sorted(
            ((*entry, i) for i, entry in enumerate(refs)),
            key=lambda entry: (entry[0], entry[4])))
        self.recs = tuple(entry[0] for entry in self.sorted_refs)
        prefix = []
        top = None
        for entry in self.sorted_refs:
            top = entry[1] if top is None or entry[1] > top else top
            prefix.append(top)
        self.prefix_max_end = tuple(prefix)
        self.ref_ids = frozenset(entry[3] for entry in refs)
        self.support = support
        # Which lone pieces are displaced differs between clips in two ways only, so
        # neither needs a pass over all of them per clip (a second for 4,000 clips):
        # a clip that is a piece's one witness cannot testify against it, and a clip
        # can outvote only the pieces it overlaps on the recording clock.
        #: The pieces some witness displaces, for every clip but a lone witness.
        self.displaced = displaced | {e[1] for e in lone if e[4]}
        self.witnessed: dict[str, list] = {}
        for entry in lone:
            if len(entry[4]) == 1 and entry[1] not in displaced:
                self.witnessed.setdefault(next(iter(entry[4])), []).append(entry)
        #: The pieces no witness covers, by recorded start.
        self.alone = sorted((e for e in lone if not e[4] and e[1] not in displaced),
                            key=lambda e: e[2])
        self.starts = [e[2] for e in self.alone]
        self.longest = max((e[3] - e[2] for e in self.alone), default=0)

    def lone_for(self, clip: Clip, origin: int) -> tuple[set[str], set[str]]:
        """For ``clip``: the ids in ``displaced`` that are kept after all, and the ids
        outside it that the clip's own clock outvotes."""
        spared = {e[1] for e in self.witnessed.get(clip.id, ())
                  if not _lone_displaced(e, self.support, clip, origin)}
        lo = clip.offset + origin
        first = bisect_right(self.starts, lo - self.longest - 1)
        last = bisect_left(self.starts, lo + clip.length)
        return spared, {e[1] for e in self.alone[first:last]
                        if _lone_displaced(e, self.support, clip, origin)}


class SyncIndex:
    """``synced_start`` for every clip of one project, sharing the work.

    The overview asks for every clip after every edit. Deriving each group's
    reference pieces, displaced set and witnesses once, resolving each
    media's group origin once, and scoring only the main pieces that overlap
    the clip on the recording clock keeps that near-linear in the clips,
    instead of rescanning and re-deriving everything per clip.
    ``synced_start(clip)`` returns exactly what ``ops.synced_start(p, clip)``
    returns, including the per-clip
    witness exclusion and outvote for lone main pieces.
    """

    def __init__(self, p: Project):
        self._p = p
        self._member: dict[str, tuple[SyncGroup, int] | None] = {}
        self._media = {}
        for m in p.media:
            self._media.setdefault(m.id, m)
        self._descends: dict[tuple[str, str], bool] = {}
        self._groups: dict[int, _GroupReference] = {}

    def _member_of(self, media_id: str) -> tuple[SyncGroup, int] | None:
        """The media's group and origin in frames, resolved once per media."""
        if media_id not in self._member:
            found = self._p.sync_member(media_id)
            self._member[media_id] = (
                None if found is None
                else (found[0], flicks_to_frames(found[1], self._p.rate)))
        return self._member[media_id]

    def _reference(self, group: SyncGroup) -> _GroupReference:
        if id(group) not in self._groups:
            p = self._p
            ref_clips = [r for t in p.tracks for r in t.clips
                         if r.media == group.main]
            main = self._member_of(group.main)
            main_origin = 0 if main is None else main[1]
            refs = tuple((r.offset + main_origin,
                           r.offset + main_origin + r.length, r.start, r.id)
                          for r in ref_clips)

            def member_origin(c: Clip) -> int | None:
                found = self._member_of(c.media)
                if found is None or found[0].id != group.id:
                    return None
                return found[1]

            def descends_from_main(media_id: str) -> bool:
                key = (media_id, group.main)
                if key not in self._descends:
                    mid = media_id
                    while mid and mid != group.main:
                        media = self._media.get(mid)
                        if media is None:
                            break
                        parent = media.excerpt_of
                        if not parent or parent == mid:
                            break
                        mid = parent
                    self._descends[key] = mid == group.main
                return self._descends[key]

            displaced, lone, support = _displaced_reference(
                p, group, ref_clips, member_origin, descends_from_main)
            self._groups[id(group)] = _GroupReference(
                refs, frozenset(displaced), lone, support)
        return self._groups[id(group)]

    def synced_start(self, clip: Clip) -> int | None:
        """``ops.synced_start`` for ``clip``, through the shared index."""
        member = self._member_of(clip.media)
        if member is None:
            return None
        group, origin = member
        if clip.media == group.main:
            return None
        reference = self._reference(group)
        if not reference.refs:
            return None
        rec = clip.offset + origin
        spared, outvoted = reference.lone_for(clip, origin)
        displaced = reference.displaced
        kept = (len(reference.ref_ids) - len(displaced) + len(spared)
                - len(outvoted))
        if kept == 0:  # every piece displaced: all stay kept
            displaced = spared = outvoted = frozenset()
        rec_end = rec + clip.length
        # A piece overlapping the clip on the recording clock starts before
        # rec_end and ends after rec, so scanning the recorded-start order
        # backwards from rec_end while some earlier piece still ends after
        # rec visits every overlapping piece. A positive overlap beats every
        # piece outside that window (their overlap is at most zero), so a
        # positive best there is the exact answer. With none - the clip sits
        # in a cut gap, past the main recording, or is zero-length - fall
        # back to scoring every kept piece, as the single-clip path does.
        best_key = None
        best_start = 0
        best_rec = 0
        i = bisect_left(reference.recs, rec_end) - 1
        while i >= 0 and reference.prefix_max_end[i] > rec:
            ref_rec, ref_end, ref_start, ref_id, index = \
                reference.sorted_refs[i]
            if (ref_id not in displaced or ref_id in spared) and ref_id not in outvoted:
                overlap = ((ref_end if ref_end < rec_end else rec_end)
                           - (ref_rec if ref_rec > rec else rec))
                if overlap > 0:
                    key = (overlap, -abs(ref_start - clip.start), -index)
                    if best_key is None or key > best_key:
                        best_key, best_start, best_rec = key, ref_start, ref_rec
            i -= 1
        if best_key is None:
            for index, (ref_rec, ref_end, ref_start, ref_id) in \
                    enumerate(reference.refs):
                if (ref_id in displaced and ref_id not in spared) or ref_id in outvoted:
                    continue
                overlap = ((ref_end if ref_end < rec_end else rec_end)
                           - (ref_rec if ref_rec > rec else rec))
                score = overlap if overlap > 0 else overlap * 2
                key = (score, -abs(ref_start - clip.start), -index)
                if best_key is None or key > best_key:
                    best_key, best_start, best_rec = key, ref_start, ref_rec
        return max(0, best_start + (rec - best_rec))

def resync(p: Project, clip_ids) -> Project:
    """Move each clip back into sync with the main clip's piece it belongs with.

    Clips without a group, and the main media's own pieces, stay where they are,
    and so do clips declared free from sync (``set_free``): resync never undoes
    something the user said was deliberate.
    """
    for clip_id in clip_ids:
        c, _ = _find_clip(p, clip_id)
        if c.free:
            continue
        start = synced_start(p, c)
        if start is not None:
            p = _replace_clip(p, replace(c, start=start))
    return p


def send_home(p: Project, clip_ids) -> Project:
    """Put clips back on the track they were dragged away from, at the same time
    position. Clips that never left (or whose home track is gone) stay."""
    tracks = {t.id for t in p.tracks}
    before = p
    for clip_id in clip_ids:
        c, _ = _find_clip(p, clip_id)
        if c.home is not None and c.home in tracks:
            p = move_clip(p, clip_id, c.start, c.home)
    return _overwrite_under(before, p) if p != before else p


def set_sync_anchor(p: Project, clip_id: str) -> Project:
    """Make this clip's media the main of its sync group (the anchor that resync
    and the drift badge measure against) without moving anything: every member's
    origin is re-expressed relative to the new main, so the differences between
    them, and so every clip's sync state, stay as they are."""
    clip, _ = _find_clip(p, clip_id)
    group = p.sync_group(clip.media)
    if group is None:
        raise EditError("error.edit.no_sync_group")
    if group.main == clip.media:
        return p
    shift = dict(group.members).get(clip.media, 0)
    members = tuple(sorted(
        (m, o - shift) for m, o in {**dict(group.members), group.main: 0}.items()))
    new = replace(group, main=clip.media, members=members)
    return replace(p, sync_groups=tuple(new if g.id == group.id else g
                                        for g in p.sync_groups))


def set_free(p: Project, clip_ids, free: bool | None = None) -> Project:
    """Declare clips free from sync (or link them again). ``free=None`` toggles
    the selection: if any clip is linked they all become free, else all link."""
    ids = list(clip_ids)
    if not ids:
        raise EditError("error.edit.no_selection")
    clips = [_find_clip(p, cid)[0] for cid in ids]
    want = (not all(c.free for c in clips)) if free is None else bool(free)
    for c in clips:
        if c.free != want:
            p = _replace_clip(p, replace(c, free=want))
    return p


# -- ripple ------------------------------------------------------------------


def ripple_delete(p: Project, start: int, end: int,
                  track_ids: list[str] | None = None) -> Project:
    """Remove ``[start, end)`` from the timeline and close the gap.

    This is the transcript edit: deleting words cuts the same stretch from
    every track, so the speakers stay in sync.
    """
    start, end = int(start), int(end)
    if end <= start:
        raise EditError("error.edit.empty_range")
    gap = end - start
    scope = set(track_ids) if track_ids is not None else {t.id for t in p.tracks}
    tracks = []
    for track in p.tracks:
        if track.id not in scope:
            tracks.append(track)
            continue
        clips: list[Clip] = []
        left = right = None
        for c in track.clips:
            if c.end <= start:
                clips.append(c)
            elif c.start >= end:
                clips.append(c.at(c.start - gap))
            else:
                if c.start < start:
                    left, _ = _cut(c, start, "")
                    clips.append(left)
                if c.end > end:
                    _, right = _cut(c, end, c.id if c.start >= start else new_id("c"))
                    right = replace(right, start=start)
                    clips.append(right)
        if left is not None and right is not None:
            clips = _crossfade(p, clips, left, right)
        tracks.append(replace(track, clips=_sorted(clips),
                              automation=_ripple_points(track.automation, start, end),
                              gate=gatem.ripple(track.gate, start, end)))
    # Markers sit on the timeline, not on a track: they move only when every
    # track is cut, otherwise the audio they point at has not moved.
    moved = (markersm.ripple(p.markers, start, end)
             if scope >= {t.id for t in p.tracks} else p.markers)
    # A placeholder is a range of one track (WP43): it follows its own track.
    return replace(p, tracks=tuple(tracks), markers=moved,
                   placeholders=placeholdersm.ripple(p.placeholders, scope, start, end))


def _crossfade(p: Project, clips: list[Clip], left: Clip, right: Clip) -> list[Clip]:
    """Centre a crossfade on the join of ``left`` and ``right``.

    Each side plays half the fade from audio beyond its edge, so the length
    is limited by how much source each has there; both use the same length,
    which is what keeps the summed gain constant.
    """
    if left.muted or right.muted:
        return clips
    tail = p.media_item(left.media).frames - (left.offset + left.length)
    head = right.offset
    xf = min(round(CROSSFADE_SEC * p.rate), 2 * tail, 2 * head,
             left.length, right.length)
    xf -= xf % 2
    if xf <= 0:
        return clips
    out = []
    for clip in clips:
        edited = clip
        if clip is left:
            edited = replace(clip, xfade_out=xf)
        elif clip is right:
            edited = replace(clip, xfade_in=xf)
        out.append(edited)
    return out


def _ripple_points(points, start: int, end: int) -> tuple[Point, ...]:
    if not points:
        return ()
    gap = end - start
    before = [pt for pt in points if pt[0] < start]
    after = [(f - gap, db) for f, db in points if f >= end]
    joint = [(start, curves.value_at(points, start)),
             (start, curves.value_at(points, end))]
    out: list[Point] = []
    for pt in [*before, *joint, *after]:
        if not out or out[-1] != pt:
            out.append(pt)
    return tuple(out)


# -- dragging a clip edge (WP6) ---------------------------------------------------


def _edge(edge: str) -> str:
    if edge not in ("start", "end"):
        raise EditError("error.edit.bad_edge", edge=edge)
    return edge


def _source_span(p: Project, clip: Clip) -> tuple[int, int]:
    """The timeline frames ``clip`` can be stretched to without needing source
    material before the media's first frame or after its last."""
    media = p.media_item(clip.media)
    origin = clip.start - clip.offset  # where the media's first frame would sit
    return max(origin, 0), origin + media.frames


def _touching(track: Track, clip: Clip, edge: str) -> Clip | None:
    """The clip on the same track that meets ``clip`` exactly at ``edge``."""
    for other in track.clips:
        if other.id == clip.id:
            continue
        if edge == "end" and other.start == clip.end:
            return other
        if edge == "start" and other.end == clip.start:
            return other
    return None


def roll_trim(p: Project, clip_id: str, edge: str, frame: int,
              overwrite: bool = True, alone: bool = False) -> Project:
    """Drag one edge of a clip to ``frame``; nothing else on the timeline moves.

    ``alone`` (Cmd/Ctrl+drag): trim only this clip. A touching neighbour is not
    rolled (shortening leaves a gap) and nothing is overwritten (lengthening
    stops at the nearest clip on the track; a touching one leaves no room).
    The clip's media and one frame still bound it. ``overwrite`` is ignored.

    ``overwrite`` (the default, as a clip move does): an edge dragged outwards
    covers its neighbours like a moved clip does (no layers): what it covers is
    trimmed or, when covered whole, removed, across several clips. Only the
    clip's own media limits the drag. ``overwrite=False`` (Alt) stops at the
    neighbour as below. Shrinking an edge is the same either way.

    If a clip on the same track touches that edge, the cut point between the
    two moves: one grows, the other shrinks, each source offset keeping the
    audio where it was. With nothing touching it is a plain trim into (or out
    of) the gap. ``frame`` is clamped so no clip drops below one frame and no
    clip needs source beyond its media.
    """
    edge = _edge(edge)
    clip, track = _find_clip(p, clip_id)
    if overwrite and not alone:
        own_low, own_high = _source_span(p, clip)
        if edge == "end":
            target = max(clip.start + 1, min(own_high, int(frame)))
            if target > clip.end:
                p = trim_clip(p, clip_id, end=target)
                return _overwrite_under(p, p, {clip_id})
        else:
            target = max(own_low, min(clip.end - 1, int(frame)))
            if target < clip.start:
                p = trim_clip(p, clip_id, start=target)
                return _overwrite_under(p, p, {clip_id})
    other = None if alone else _touching(track, clip, edge)
    low, high = _source_span(p, clip)
    if edge == "end":
        low = clip.start + 1
    else:
        high = clip.end - 1
    if other is not None:
        o_low, o_high = _source_span(p, other)
        if edge == "end":
            # The neighbour's start moves: it keeps 1 frame, or needs its source.
            low, high = max(low, o_low), min(high, other.end - 1)
        else:
            low, high = max(low, other.start + 1), min(high, o_high)
    elif edge == "end":  # a gap: stop at the next clip, as the drag does
        high = min([high, *(c.start for c in track.clips
                            if c.id != clip_id and c.start >= clip.end)])
    else:
        low = max([low, *(c.end for c in track.clips
                          if c.id != clip_id and c.end <= clip.start)])
    if low > high:
        raise EditError("error.edit.trim_empty")
    frame = max(low, min(high, int(frame)))
    if edge == "end":
        p = trim_clip(p, clip_id, end=frame)
        return p if other is None else trim_clip(p, other.id, start=frame)
    p = trim_clip(p, clip_id, start=frame)
    return p if other is None else trim_clip(p, other.id, end=frame)


def ripple_trim(p: Project, clip_id: str, edge: str, frame: int,
                extend_partners: bool = False,
                track_ids: list[str] | None = None) -> Project:
    """Drag one edge of a clip to ``frame``; everything after the clip, on every
    track, moves by the change in its length, so the tracks stay in sync.

    The clip keeps its start on the timeline. Dragging its start edge to
    ``frame`` takes (or gives back) the source between its start and ``frame``,
    and what follows moves by that much. A shorter clip closes the gap as a
    ripple delete does (the stretch it lost goes from every track); a longer
    one opens a gap of the same length on every track, with markers,
    automation and gates following.

    ``track_ids``: the tracks that shift (None: all, as above).

    ``extend_partners`` (a longer end edge): the clips on the other tracks that end
    at the same splice (within 50 ms) grow by the same amount instead of leaving a
    gap, as far as their recordings reach: the material cut from every track at
    once comes back on every track at once.
    """
    edge = _edge(edge)
    clip, _ = _find_clip(p, clip_id)
    if edge == "end":
        new_end = max(clip.start + 1, min(_source_span(p, clip)[1], int(frame)))
        take = 0
    else:
        # frame - start is the source taken from the head; negative gives it back.
        frame = max(clip.start - clip.offset, min(clip.end - 1, int(frame)))
        take = frame - clip.start
        new_end = clip.end - take
    delta = new_end - clip.end
    if delta == 0:
        return p
    if delta > 0:
        from .paste_apply import _open_gap  # noqa: PLC0415 - paste_apply imports ops
        scope = {t.id for t in p.tracks} if track_ids is None else set(track_ids)
        for track in p.tracks:
            if track.id in scope:
                p = _open_gap(p, track.id, clip.end, delta)
        if scope >= {t.id for t in p.tracks}:  # markers move only when every track does
            p = replace(p, markers=markersm.open_gap(p.markers, clip.end, delta))
    length = new_end - clip.start
    changed = replace(
        clip, offset=clip.offset + take, length=length,
        fade_in=min(clip.fade_in, length), fade_out=min(clip.fade_out, length),
        xfade_in=clip.xfade_in if take == 0 else 0,
        xfade_out=clip.xfade_out if delta == 0 else 0)
    p = _replace_clip(p, changed)
    if delta < 0:
        p = ripple_delete(p, new_end, clip.end, track_ids)
    elif extend_partners and edge == "end":
        near = p.rate // 20
        for track in p.tracks:
            for other in track.clips:
                if other.id != clip_id and abs(other.end - clip.end) <= near:
                    p = trim_clip(p, other.id, end=other.end + delta)
    return p


# -- markers, regions, chapters (WP19h) -----------------------------------------


def _find_marker(p: Project, marker_id: str) -> Marker:
    for m in p.markers:
        if m.id == marker_id:
            return m
    raise EditError("error.marker.missing", marker_id=marker_id)


def _put_marker(p: Project, marker: Marker) -> Project:
    others = tuple(m for m in p.markers if m.id != marker.id)
    return replace(p, markers=markersm.ordered((*others, marker)))


def _checked(marker: Marker) -> Marker:
    if marker.kind not in markersm.KINDS:
        raise EditError("error.marker.bad_kind", kind=marker.kind)
    if marker.start < 0 or (marker.kind == "region") != (marker.end is not None) or (
            marker.end is not None and marker.end <= marker.start):
        raise EditError("error.marker.bad_range")
    return marker


def add_marker(p: Project, marker_id: str | None, name: str, start: int,
               end: int | None = None, kind: str = "marker") -> Project:
    """A marker, chapter (``end`` None) or region (``end`` after ``start``)."""
    marker_id = marker_id or new_id("k")
    if marker_id in {m.id for m in p.markers}:
        raise EditError("error.marker.exists", marker_id=marker_id)
    return _put_marker(p, _checked(Marker(
        id=marker_id, name=str(name).strip(), start=int(start),
        end=None if end is None else int(end), kind=kind)))


def rename_marker(p: Project, marker_id: str, name: str) -> Project:
    """Rename a marker."""
    return _put_marker(p, replace(_find_marker(p, marker_id), name=str(name).strip()))


def move_marker(p: Project, marker_id: str, start: int) -> Project:
    """Move to ``start``; a region keeps its length."""
    m = _find_marker(p, marker_id)
    start = int(start)
    end = None if m.end is None else start + (m.end - m.start)
    return _put_marker(p, _checked(replace(m, start=start, end=end)))


def set_region_end(p: Project, marker_id: str, end: int) -> Project:
    """Set where a region marker ends."""
    m = _find_marker(p, marker_id)
    if m.kind != "region":
        raise EditError("error.marker.not_region", marker_id=marker_id)
    return _put_marker(p, _checked(replace(m, end=int(end))))


def set_marker_kind(p: Project, marker_id: str, kind: str,
                    end: int | None = None) -> Project:
    """Change the kind. To a region it needs an ``end`` (or already has one);
    from a region the end is dropped."""
    m = _find_marker(p, marker_id)
    end = (m.end if end is None else int(end)) if kind == "region" else None
    return _put_marker(p, _checked(replace(m, kind=kind, end=end)))


def delete_marker(p: Project, marker_id: str) -> Project:
    """Delete a marker."""
    _find_marker(p, marker_id)
    return replace(p, markers=tuple(m for m in p.markers if m.id != marker_id))


# -- narration placeholders (WP43) ----------------------------------------------


def _find_placeholder(p: Project, placeholder_id: str) -> Placeholder:
    for h in p.placeholders:
        if h.id == placeholder_id:
            return h
    raise EditError("error.placeholder.missing", placeholder_id=placeholder_id)


def _put_placeholder(p: Project, h: Placeholder) -> Project:
    others = tuple(x for x in p.placeholders if x.id != h.id)
    return replace(p, placeholders=placeholdersm.ordered((*others, h)))


def _clean_text(text) -> str:
    """Script text needs at least one word, or there is nothing to estimate."""
    text = str(text).strip()
    if narration.count_words(text) == 0:
        raise EditError("error.placeholder.empty_text")
    return text


def _clean_length(length) -> int:
    length = int(length)
    if length <= 0:
        raise EditError("error.placeholder.bad_length")
    return length


def add_placeholder(p: Project, track_id: str, start: int, text: str,
                    length: int | None = None, placeholder_id: str | None = None,
                    language: str = "") -> Project:
    """Script text at ``start`` on a track. Without ``length`` it is estimated
    from the text (``narration.estimate_frames``) and stays an estimate."""
    _find_track(p, track_id)
    text = _clean_text(text)
    placeholder_id = placeholder_id or new_id("h")
    if placeholder_id in {h.id for h in p.placeholders}:
        raise EditError("error.placeholder.exists", placeholder_id=placeholder_id)
    if int(start) < 0:
        raise EditError("error.placeholder.bad_start")
    estimated = length is None
    frames = (narration.estimate_frames(text, p.rate) if estimated
              else _clean_length(length))
    return _put_placeholder(p, Placeholder(
        id=placeholder_id, track=track_id, start=int(start), length=frames, text=text,
        estimated=estimated, language=str(language)))


def edit_placeholder_text(p: Project, placeholder_id: str, text: str) -> Project:
    """New text; the length follows it while it is still an estimate."""
    h = _find_placeholder(p, placeholder_id)
    text = _clean_text(text)
    if h.estimated:
        h = replace(h, length=narration.estimate_frames(text, p.rate))
    return _put_placeholder(p, replace(h, text=text))


def set_placeholder_length(p: Project, placeholder_id: str, length: int) -> Project:
    """A hand-set length: no longer an estimate, so editing the text keeps it."""
    h = _find_placeholder(p, placeholder_id)
    return _put_placeholder(p, replace(h, length=_clean_length(length), estimated=False))


def move_placeholder(p: Project, placeholder_id: str, start: int,
                     track_id: str | None = None) -> Project:
    """Move a narration placeholder to frame ``start``, optionally onto another track."""
    h = _find_placeholder(p, placeholder_id)
    if int(start) < 0:
        raise EditError("error.placeholder.bad_start")
    if track_id is not None:
        _find_track(p, track_id)
    return _put_placeholder(p, replace(h, start=int(start), track=track_id or h.track))


def delete_placeholder(p: Project, placeholder_id: str) -> Project:
    """Delete a narration placeholder."""
    _find_placeholder(p, placeholder_id)
    return replace(p, placeholders=tuple(h for h in p.placeholders
                                         if h.id != placeholder_id))


def replace_placeholder(p: Project, placeholder_id: str, media_id: str,
                        offset: int = 0, track_ids=None) -> Project:
    """Record it: the placeholder becomes a clip of ``media_id`` (from
    ``offset``) at the same start on the same track, and the later material
    moves by the take's length minus the placeholder's, on ``track_ids`` (``None``:
    all tracks, ``edit_scope.range_tracks``). One pure step, so one undo.

    A longer take opens a gap where the placeholder ended, a shorter one
    ripple-deletes the leftover; anything on the track inside that leftover
    goes with it, as with any ripple delete.
    """
    # Imported here: paste_apply imports ops.
    from .paste_apply import _open_gap  # noqa: PLC0415 - paste_apply imports ops

    h = _find_placeholder(p, placeholder_id)
    try:
        media = p.media_item(media_id)
    except KeyError:
        raise EditError("error.edit.no_media", media_id=media_id) from None
    offset = int(offset)
    take = media.frames - offset
    if offset < 0 or take <= 0:
        raise EditError("error.edit.clip_outside_media")
    p = delete_placeholder(p, placeholder_id)
    delta = take - h.length
    if delta > 0:
        scope = range_tracks(p, track_ids)
        for track in p.tracks:
            if track.id in scope:
                p = _open_gap(p, track.id, h.end, delta)
        if set(scope) >= {t.id for t in p.tracks}:
            p = replace(p, markers=markersm.open_gap(p.markers, h.end, delta))
    elif delta < 0:
        cut_from, cut_to = h.start + take, h.end
        scope = range_tracks(p, track_ids)
        p = ripple_delete(p, cut_from, cut_to, scope)
    return add_clip(p, h.track, media_id, h.start, offset, take)


# -- dispatch ----------------------------------------------------------------

OPS = {
    f.__name__: f
    for f in (
        add_track, delete_track, delete_empty_tracks, set_track, solo, move_track,
        set_track_automation, set_speech_repair,
        add_bus, set_bus, delete_bus, set_master, reset_gains,
        add_clip, delete_clip, move_clip, trim_clip, split_clip, set_clip,
        set_fade_at, set_clip_envelope, ripple_delete, mute_ranges,
        set_gate, set_track_auto_silence, add_gate_range, remove_gate_range,
        set_clips_ungated, open_gated_region, trim_auto_silence_edge,
        replace_clip_media,
        use_variant,
        add_marker, rename_marker, move_marker, set_region_end, delete_marker,
        set_marker_kind,
        add_placeholder, edit_placeholder_text, set_placeholder_length,
        move_placeholder, delete_placeholder, replace_placeholder,
        shift_clips, set_clips, delete_clips, align_points, mark_in_sync,
        resync, set_free,
        send_home, set_sync_anchor,
        split_clips, mute_range, clear_range, cut_range, nudge_clips, move_clips_to_track,
        trim_clips, adjust_clip_gain,
        restore_cuts, roll_trim, ripple_trim, group_clips, ungroup_clips, merge_clips,
    )
}


def apply(p: Project, name: str, args: dict) -> Project:
    try:
        op = OPS[name]
    except KeyError:
        raise EditError("error.edit.unknown", name=name) from None
    try:
        return op(p, **args)
    except TypeError as e:
        raise EditError("error.edit.bad_arguments", name=name, detail=str(e)) from None
