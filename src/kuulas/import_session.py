"""Bringing another editor's session into the project: ``Session``'s share of it.

A session comes in as one undo step, on tracks of its own, beside what the project
already holds. The recordings are linked where they are, never copied or changed.
"""

from __future__ import annotations

import json
import logging
import math
import re
from collections import Counter
from dataclasses import replace
from pathlib import Path
from typing import Any

from lxml import etree
from nhsx import NhsxError
from nhsx import locate as nhsx_locate
from nhsx import read as read_nhsx
from nhsx import tracks as nhsx_tracks
from nhsx.mix import level_at as nhsx_level_at
from nhsx.mix import plan as nhsx_mix_plan
from nhsx.read import children as nhsx_children
from nhsx.read import descendants as nhsx_descendants
from nhsx.read import localname as nhsx_localname
from nhsx.read import time_to_seconds as nhsx_time_to_seconds

from . import db as dbm
from . import import_plan, ops, sesx
from .clipboard import ClipRef, Entry, entry_from_refs
from .clock import FLICKS
from .media import ImportResult, MediaError
from .messages import KuulasError, t
from .model import Clip, Project
from .resume import merge_view, read_resume
from .view_memory import ViewMemory

log = logging.getLogger("kuulas.session")


class SessionImportError(KuulasError, ValueError):
    """The file is no session Kuulas can read (the API answers 400)."""


def _db_value(value: str | None) -> float:
    try:
        result = float(value) if value is not None else 0.0
    except ValueError:
        return 0.0
    return result if math.isfinite(result) else 0.0


def _time_value(value: str | None) -> float:
    try:
        return max(0.0, nhsx_time_to_seconds(value))
    except ValueError:
        return 0.0


def truth(value: str | None) -> bool:
    return (value or "").strip().lower() in {"true", "1", "yes"}


def _region_levels(elem, rate: int) -> dict:
    """The gain, pan, fades and mute a Hindenburg region element carries, in
    the keyword names clips and clipboard references share."""
    clip_gain = elem.get("ClipGain")
    gain = _db_value(clip_gain) if clip_gain is not None else _db_value(elem.get("Gain"))
    return {"gain_db": gain,
            "pan": max(-1.0, min(1.0, _db_value(elem.get("Pan")))),
            "fade_in": round(_time_value(elem.get("FadeIn")) * rate),
            "fade_out": round(_time_value(elem.get("FadeOut")) * rate),
            "muted": truth(elem.get("Muted"))}


def _nhsx_clipboard_clips(root) -> list[tuple[int, Any]]:
    """``(clipboard number, Clip element)`` for every clip in the session's
    ``<Clipboard>``; the number counts groups from 1, empty ones included."""
    out = []
    for board in nhsx_children(root, "Clipboard"):
        for number, group in enumerate(
                (g for g in board if nhsx_localname(g) == "Group"), start=1):
            out.extend((number, clip) for clip in nhsx_children(group, "Clip"))
    return out


def _nhsx_markers(project: Project, root) -> tuple[Project, dict]:
    """Hindenburg IDs 1/2 are transport marks, not numbered sidebar markers.

    Bad optional marker times must not discard valid audio or land at zero.
    The untouched source XML still carries every vendor field for round trips.
    """
    marks = {}
    for group in nhsx_children(root, "Markers"):
        for element in nhsx_children(group, "Marker"):
            raw = element.get("Time")
            if raw is None:
                continue
            try:
                seconds = nhsx_time_to_seconds(raw)
            except ValueError:
                continue
            if not math.isfinite(seconds * project.rate) or seconds < 0:
                continue
            frame = round(seconds * project.rate)
            identity = element.get("Id")
            if identity in {"1", "2"}:
                marks["inPoint" if identity == "1" else "outPoint"] = frame
            else:
                project = ops.add_marker(project, None, element.get("Name", ""), frame)
    if marks:
        marks = {"inPoint": marks.get("inPoint"), "outPoint": marks.get("outPoint")}
        if (marks["inPoint"] is not None and marks["outPoint"] is not None
                and marks["outPoint"] < marks["inPoint"]):
            marks = {}
    return project, marks


def _element_xml(elem) -> str:
    if elem is None:
        return ""
    return etree.tostring(elem, encoding="unicode", with_tail=False)


def _ramp_points(ramps, offset: float, rate: int) -> tuple[tuple[int, float], ...]:
    """Sample nhsx's raised-cosine ramps for kuulas's source-clock envelope."""
    if not ramps:
        return ()
    points = {}
    for ramp in ramps:
        steps = max(2, math.ceil(ramp.length * 50))
        for index in range(steps + 1):
            when = ramp.start + ramp.length * index / steps
            level = max(1e-6, nhsx_level_at(ramps, when))
            frame = round((offset + when) * rate)
            points[frame] = 20 * math.log10(level)
    return tuple(sorted(points.items()))


def _nhsx_words(file_info) -> list[dict]:
    node = file_info.transcription
    if node is None:
        return []
    words = []
    for elem in nhsx_descendants(node, "w"):
        text = (elem.text or "").strip()
        if not text:
            continue
        try:
            start = round(nhsx_time_to_seconds(elem.get("s")) * FLICKS)
            length = round(nhsx_time_to_seconds(elem.get("l")) * FLICKS)
        except ValueError:
            continue
        words.append({"w": text, "s": start, "e": max(start + 1, start + length),
                      "spk": elem.get("sp", "")})
    return words


#: How many names a note lists before it only counts the rest.
_NAMES = 5


def _names(names) -> str:
    listed = ", ".join(names[:_NAMES])
    more = len(names) - _NAMES
    return t("import.left.more", names=listed, count=more) if more > 0 else listed


def _left_behind(report, read: sesx.Sesx | None = None) -> list[str]:
    notes = []
    # A session made on Windows names its files with backslashes.
    if lost := [re.split(r"[\\/]", str(r.path))[-1] for r in report if not r.ok]:
        notes.append(t("import.left.recordings", names=_names(lost)))
    if read is not None:
        if read.effects:
            notes.append(t("import.left.effects", names=_names(read.effects)))
        if read.stretched:
            notes.append(t("import.left.stretched", count=read.stretched))
        if read.panned:
            notes.append(t("import.left.panned", count=read.panned))
        if read.unread:
            notes.append(t("import.left.unread", count=read.unread))
    return notes


def _sesx_clip(piece: sesx.Clip, media_id: str, file_name: str) -> Clip:
    length = piece.end - piece.start
    return Clip(
        id=ops.new_id("c"), media=media_id, start=piece.start, offset=piece.source,
        length=length, gain_db=piece.gain_db, pan=piece.pan, muted=piece.muted,
        fade_in=min(piece.fade_in, length), fade_out=min(piece.fade_out, length),
        xfade_in=piece.xfade_in, xfade_out=piece.xfade_out, envelope=piece.envelope,
        # Audition names a clip after its file; only a name somebody wrote says more.
        name="" if piece.name in (file_name, "") else piece.name[:200])


class ImportSession:
    #: What the last session import left behind, a sentence for each kind; the page,
    #: the command line and the start page all show these. Empty: it all came.
    last_import_notes: list[str]

    def import_session(self, path: str | Path) -> Project:
        """Import another editor's session: which one is told by the file's ending."""
        kind = Path(path).suffix.lower()
        if kind == ".nhsx":
            return self.import_nhsx(path)
        if kind == ".sesx":
            return self.import_sesx(path)
        raise SessionImportError("error.import.session_failed", path=str(path))

    def import_sesx(self, path: str | Path) -> Project:
        """Import an Adobe Audition session: tracks, clips, levels, fades, markers."""
        source = Path(path)
        try:
            read = sesx.read(source)
        except sesx.SesxError:
            raise SessionImportError("error.import.session_failed",
                                     path=str(source)) from None
        media_by_file = self._sesx_media(source, read)
        rate, theirs = self.history.rate, read.rate
        p = self.history.state
        for media in media_by_file.values():
            if not any(item.id == media.id for item in p.media):
                p = ops.add_media(p, media)
        file_names = {f.id: Path(f.name).stem for f in read.files}
        for track in read.tracks:
            pieces = []
            for clip in track.clips:
                media = media_by_file.get(clip.file)
                if media is not None:
                    pieces += sesx.unroll(sesx.at_rate(clip, rate, theirs), media.frames)
            pieces = sesx.lay(pieces)
            if not pieces:
                continue
            track_id = ops.new_id("t")
            p = ops.add_track(p, track_id, track.name or "Track",
                              import_plan.guess_kind(track.name))
            p = ops.set_track(p, track_id, gain_db=track.gain_db, pan=track.pan,
                              mute=track.mute, solo=track.solo)
            p = ops.put_clips(p, track_id, (
                _sesx_clip(piece, media_by_file[piece.file].id, file_names[piece.file])
                for piece in pieces))
            if track.automation:
                p = ops.set_track_automation(
                    p, track_id, sesx.points_at_rate(track.automation, rate, theirs))
        for marker in read.markers:
            start, end = (round(at * rate) for at in (
                marker.start, marker.start + marker.length))
            region = end > start
            p = ops.add_marker(p, None, marker.name, start, end if region else None,
                               "region" if region else "marker")
        self.last_import_marker_count = len(read.markers)
        self.last_import_marks = {}
        self.last_import_clipboard = 0
        self.last_import_interview = None
        self.last_import_stereo = []
        self.last_import_notes = _left_behind(self.last_import_report, read)
        if p != self.history.state:
            p = self._commit(t("history.sesx_import", name=source.name), p,
                             "import_sesx", {"path": str(source)})
        return p

    def _sesx_media(self, source: Path, read: sesx.Sesx) -> dict:
        """The session's recordings linked in place, by their ids in the session; those
        that no clip plays stay out, and those that are not found are reported."""
        played = {clip.file for track in read.tracks for clip in track.clips}
        files = [f for f in read.files if f.id in played]
        names = Counter(f.name for f in files)
        paths, missing = {}, []
        for file in files:
            found = sesx.locate(source, file, alone=names[file.name] == 1)
            if found is None:
                missing.append(ImportResult(Path(file.name), error=MediaError(
                    "error.import.session_missing_media", name=file.name)))
            else:
                paths[file.id] = str(found.resolve())
        unique = list(dict.fromkeys(paths.values()))
        imported = self.store.import_batch(unique, copy=False) if unique else []
        self.last_import_report = [*missing, *imported]
        by_path = dict(zip(unique, imported, strict=True))
        return {file_id: by_path[path].media for file_id, path in paths.items()
                if by_path[path].ok and by_path[path].media is not None}

    def import_nhsx(self, path: str | Path) -> Project:
        """Import a Hindenburg session with regions and words on source clocks."""
        source = Path(path)
        try:
            nhsx_session = read_nhsx(source)
            pipeline_tracks = nhsx_tracks(nhsx_session, with_probe=False)
            mix_clips = nhsx_mix_plan(nhsx_session).clips
            source_xml = _element_xml(nhsx_session.tree.getroot())
        except (NhsxError, OSError, ValueError):
            raise SessionImportError("error.import.session_failed",
                                     path=str(source)) from None

        available = {str(Path(track.path).resolve()) for track in pipeline_tracks}
        # A clipboard clip may use a recording that no track plays ("kari intro"):
        # those files come in too, so the clip can become a clipboard entry.
        clipboard_refs = {
            region.get("Ref", "")
            for _, clip in _nhsx_clipboard_clips(nhsx_session.tree.getroot())
            for region in nhsx_children(clip, "Region")
        }
        paths = {}
        missing = []
        for file_info in nhsx_session.files:
            found = nhsx_locate(nhsx_session, file_info)
            if (found and file_info.id in clipboard_refs
                    and Path(found).is_file()):
                available.add(str(Path(found).resolve()))
            if found and str(Path(found).resolve()) in available:
                paths[file_info.id] = str(Path(found).resolve())
            else:
                missing.append(ImportResult(
                    Path(file_info.path or file_info.name),
                    error=MediaError("error.import.session_missing_media",
                                     name=file_info.name)))

        resolved_paths = list(dict.fromkeys(paths.values()))
        imported = (self.store.import_batch(resolved_paths, copy=False)
                    if resolved_paths else [])
        self.last_import_report = [*missing, *imported]
        media_by_path = {str(Path(result.path).resolve()): result.media
                         for result in imported if result.ok and result.media is not None}
        media_by_file = {file_id: media_by_path[file_path]
                         for file_id, file_path in paths.items()
                         if file_path in media_by_path}

        p = self.history.state
        for file_info in nhsx_session.files:
            media = media_by_file.get(file_info.id)
            if media is None:
                continue
            enriched = replace(media, extra={**media.extra, "nhsx": {
                "source_xml": _element_xml(file_info.elem)}})
            stored_extra = json.loads(self.store.meta(media.id)["extra"] or "{}")
            stored_extra["nhsx"] = enriched.extra["nhsx"]
            self.store.set_extra(media.id, stored_extra)
            media_by_file[file_info.id] = enriched
            media_by_path[paths[file_info.id]] = enriched

        for media in media_by_path.values():
            if not any(item.id == media.id for item in p.media):
                p = ops.add_media(p, media)

        mix_by_region = {}
        for clip in mix_clips:
            key = (clip.speaker, str(Path(clip.path).resolve()), clip.start,
                   clip.length, clip.file_offset)
            mix_by_region.setdefault(key, []).append(clip)

        for source_track in nhsx_session.tracks:
            track_id = None
            track_elem = source_track.elem
            track_gain = (_db_value(track_elem.get("Gain"))
                          + _db_value(track_elem.get("Volume")))
            track_pan = max(-1.0, min(1.0, _db_value(track_elem.get("Pan"))))
            track_muted = truth(track_elem.get("Muted"))
            for region in source_track.regions:
                file_path = paths.get(region.ref)
                media = media_by_file.get(region.ref)
                if file_path is None or media is None:
                    continue
                start = round(region.start * self.history.rate)
                offset = round(region.offset * self.history.rate)
                length = round(region.length * self.history.rate)
                if offset < 0 or offset >= media.frames or length <= 0:
                    continue
                length = min(length, media.frames - offset)
                if length <= 0:
                    continue
                if track_id is None:
                    track_id = ops.new_id("t")
                    kind = import_plan.guess_kind(source_track.name or "")
                    p = ops.add_track(p, track_id, source_track.name or "Track", kind)
                    p = ops.set_track(p, track_id, gain_db=track_gain, pan=track_pan,
                                      mute=track_muted)
                    p = ops.set_track_extra(p, track_id, "nhsx", {
                        "source_xml": _element_xml(track_elem)})
                clip_id = ops.new_id("c")
                p = ops.add_clip(p, track_id, media.id, start=start, offset=offset,
                                 length=length, clip_id=clip_id)
                elem = region.elem
                levels = _region_levels(elem, self.history.rate)
                p = ops.set_clip(p, clip_id, gain_db=levels["gain_db"],
                                 pan=levels["pan"], fade_in=levels["fade_in"],
                                 fade_out=levels["fade_out"], muted=levels["muted"])
                p = ops.set_clip_extra(p, clip_id, "nhsx", {
                    "source_xml": _element_xml(elem)})
                key = (source_track.name, file_path, region.start, region.length,
                       region.offset)
                ramps = mix_by_region.get(key, [])
                if ramps:
                    ramp = ramps.pop(0)
                    points = _ramp_points(ramp.ramps, region.offset, self.history.rate)
                    if points:
                        p = ops.set_clip_envelope(p, clip_id, points)

        root = self.history.material
        with dbm.tx(self.history.db):
            for file_id, media in media_by_file.items():
                if media.id in root["transcripts"]:
                    continue
                file_info = nhsx_session.file_by_id(file_id)
                words = _nhsx_words(file_info)
                if not words:
                    continue
                digest = dbm.put_blob(self.history.db, "words", words)
                cur = self.history.db.execute(
                    "insert into transcript_revs(media, parent, words, engine, "
                    "created_utc)"
                    " values (?,?,?,?,?)",
                    (media.id, None, digest, '{"tool":"nhsx"}', dbm.utc_now()))
                root["transcripts"][media.id] = int(cur.lastrowid)

        self.last_import_clipboard = self._import_nhsx_clipboard(
            nhsx_session, media_by_file)
        marker_count = len(p.markers)
        p, self.last_import_marks = _nhsx_markers(p, nhsx_session.tree.getroot())
        self.last_import_marker_count = len(p.markers) - marker_count + sum(
            value is not None for value in self.last_import_marks.values())
        p = replace(p, extra={**p.extra, "nhsx": {"source_xml": source_xml}})
        self.last_import_interview = None
        self.last_import_stereo = []
        self.last_import_notes = _left_behind(self.last_import_report)
        if p != self.history.state or root != self.history.material:
            p = self._commit(t("history.nhsx_import", name=source.name), p,
                             "import_nhsx", {"path": str(source)}, material=root)
        if self.last_import_marks:
            # The launcher/CLI imports before a page exists. Seed its remembered
            # transport marks too; these are view state, not another undo step.
            view = self.resume.view or merge_view(
                ViewMemory().get(self.package.manifest["id"]),
                read_resume(self.package.path)) or {}
            self.resume.remember({**view, **self.last_import_marks}, now=True)
            self.flush_view()
        return p

    def _import_nhsx_clipboard(self, nhsx_session, media_by_file: dict) -> int:
        """Turn the session's non-empty clipboard clips into pinned entries of
        the user's clipboard history; return how many came in. A clip that
        cannot become an entry is skipped with a log line, never an error."""
        entries = []
        for number, clip in _nhsx_clipboard_clips(nhsx_session.tree.getroot()):
            name = t("clipboard.nhsx_entry", number=number, name=clip.get("Name", ""))
            try:
                entries.append(self._nhsx_clipboard_entry(
                    clip, name, media_by_file, nhsx_session))
            except ValueError as e:
                reason = str(e)
                if reason.startswith("log.import."):
                    reason = t(reason)
                log.warning(t("log.import.nhsx_clipboard_skipped", name=name,
                              error=reason))
        if not entries:
            return 0
        try:
            # The first group ends up on top of the history.
            for entry in reversed(entries):
                self.clipboard.update(lambda h, e=entry: h.add(e))
        except OSError as e:
            log.warning(t("log.clipboard.copy_failed", error=str(e)))
            return 0
        return len(entries)

    def _nhsx_clipboard_entry(self, clip, name: str, media_by_file: dict,
                              nhsx_session) -> Entry:
        rate = self.history.rate
        tracks = sorted({r.get("Track", "0") for r in nhsx_children(clip, "Region")})
        refs = []
        for region in nhsx_children(clip, "Region"):
            media = media_by_file.get(region.get("Ref", ""))
            if media is None:
                raise ValueError("log.import.nhsx_clipboard_unknown_ref")
            offset = round(nhsx_time_to_seconds(region.get("Offset", "0")) * rate)
            length = round(nhsx_time_to_seconds(region.get("Length")) * rate)
            if offset < 0 or offset >= media.frames or length <= 0:
                raise ValueError("log.import.nhsx_clipboard_bad_region")
            levels = _region_levels(region, rate)
            refs.append(ClipRef(
                media.sha256, offset, min(length, media.frames - offset),
                rel_start=round(nhsx_time_to_seconds(region.get("Start", "0")) * rate),
                track_slot=tracks.index(region.get("Track", "0")), **levels))
        if not refs:
            raise ValueError("log.import.nhsx_clipboard_bad_region")
        end = max(ref.rel_start + ref.length for ref in refs)
        end = max(end, round(_time_value(clip.get("Length")) * rate))
        names = []
        for index in tracks:
            try:
                names.append(nhsx_session.tracks[int(index)].name)
            except (ValueError, IndexError):
                names.append("")
        return entry_from_refs(refs, name=name, span=(0, end), pinned=True,
                               source_project=str(self.package.path),
                               extra={"tracks": names})
