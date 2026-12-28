"""Preview mix (owner, 2026-12-25: "render a selection of the session and hear it with
auto mix and all the goodies enabled"): a short range goes through the automixer with the
user's own settings and plays at its place on the timeline, instead of the edit.

It is the range run of ``automix`` and the stand-in of ``render_listen`` with three
differences, which are the point of it:

* the file is a cache entry (``caches/mix-preview/``), not a mix beside the project. One
  is kept at a time, and closing the project removes it;
* the record is in memory: no undo step, and ``mix_done.render`` (the last real mix) is
  left alone;
* it is old only when something heard IN the range changed (``heard_key``), so work on the
  rest of the episode does not cost a new render.

The levels, the speaker balance and the mastering are measured on the excerpt alone.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from . import automix, export, ops, render_listen
from .jobs import JobCancelledError
from .messages import KuulasError, t
from .model import Clip, Project

log = logging.getLogger("kuulas.mix_preview")

#: The folder under ``caches/``.
FOLDER = "mix-preview"
#: A shorter range is widened to this, around its middle: loudness is measured in 3 s
#: windows (EBU R 128 short-term), and a shorter excerpt gives the mastering nothing.
LEAST_S = 3
#: What is this far outside the range still counts as heard in it: gate and duck ramps.
AROUND_S = 5
#: The run's parameters a preview takes; a finished file and an ad spot are for the mix.
_PARAMS = ("target_lufs", "options")
_KINDS = ("automix", "mix_preview")


class MixPreviewError(KuulasError, RuntimeError):
    """No preview to listen to, or it no longer matches the edit (a message key)."""


@dataclass(frozen=True)
class Preview:
    path: str
    size: int
    range: tuple[int, int]
    #: The range as it was asked for, before ``span``: what the marks are compared with.
    asked: tuple[int, int]
    key: str
    settings: str


def span(asked: Any, length: int, rate: int) -> tuple[int, int]:
    """The range to mix: ``asked`` cut at the edit's ends, at least ``LEAST_S`` long."""
    found = automix.validate_range({"range": asked})
    if found is None or found[0] >= length:
        raise automix.AutomixError("error.automix.bad_range", range=str(asked)[:40])
    start, end = found[0], min(found[1], length)
    least = min(LEAST_S * rate, length)
    if end - start < least:
        start = min(max(0, (start + end - least) // 2), length - least)
        end = start + least
    return start, end


# -- does it still sound the same there ------------------------------------------------


def _near(points: tuple, lo: int, hi: int) -> tuple:
    """The breakpoints in ``[lo, hi]`` and the one on each side, which the lines in the
    window come from and go to."""
    at = [i for i, point in enumerate(points) if lo <= point[0] <= hi]
    if not at:
        before = [i for i, point in enumerate(points) if point[0] < lo]
        first = before[-1] if before else 0
        return tuple(points[first:first + 2])
    return tuple(points[max(0, at[0] - 1):at[-1] + 2])


def _overlap(ranges: tuple, lo: int, hi: int) -> tuple:
    return tuple((max(a, lo), min(b, hi)) for a, b in ranges if a < hi and b > lo)


def _plain(clip: Clip) -> Clip:
    """The clip without what is not sound (ids, names, groups, sync) and without what
    lies outside its own window."""
    lo, hi = clip.offset, clip.offset + clip.length
    return replace(clip, id="", name="", group=None, home=None, free=False,
                   envelope=_near(clip.envelope, lo, hi),
                   auto_silence=_overlap(clip.auto_silence, lo, hi))


def heard_key(project: Project, first: int, end: int) -> str:
    """``export.audio_key`` of what is heard in ``[first, end)``: equal key, equal sound
    there. Clips are cut to a window ``AROUND_S`` wider, so a split, a trim or a new clip
    elsewhere changes nothing; a change that moves the audio under the range does."""
    around = AROUND_S * project.rate
    lo, hi = max(0, first - around), end + around
    tracks, fades, used = [], [], set()
    for track in project.tracks:
        clips = ops.range_clips(project, track.id, lo, hi)
        used.update(clip.media for clip in clips)
        tracks.append(replace(
            track, clips=tuple(_plain(clip) for clip in clips),
            gate=_overlap(track.gate, lo, hi),
            automation=_near(track.automation, lo, hi)))
        # A cut takes the fade at the cut end away; one that reaches the window is heard.
        for clip in track.clips:
            if clip.start < lo < clip.start + clip.fade_in:
                fades.append((track.id, "in", clip.start, clip.fade_in))
            if clip.end - clip.fade_out < hi < clip.end:
                fades.append((track.id, "out", clip.end, clip.fade_out))
    window = replace(project, tracks=tuple(tracks), sync_groups=(), series={},
                     media=tuple(m for m in project.media if m.id in used))
    raw = json.dumps([export.audio_key_of(window), fades])
    return hashlib.sha256(raw.encode()).hexdigest()


# -- the session's part ----------------------------------------------------------------


class PreviewSession:
    """The part of ``Session`` that makes and remembers the preview."""

    _preview: Preview | None = None
    #: The last ``heard_key``: every state answer asks for it, and most change nothing.
    _preview_seen: tuple[Project, tuple[int, int], str] | None = None
    #: What the engine was last told to play in place of the edit: "preview" or "render".
    listening_to: str | None = None

    def _preview_folder(self) -> Path:
        return Path(self.package.path) / "caches" / FOLDER

    def _heard_key(self, project: Project, rng: tuple[int, int]) -> str:
        seen = self._preview_seen
        if seen is not None and seen[0] is project and seen[1] == rng:
            return seen[2]
        key = heard_key(project, *rng)
        self._preview_seen = (project, rng, key)
        return key

    def _preview_reason(self, found: Preview, project: Project) -> str | None:
        """Why the preview is not what the edit sounds like now; None: it is."""
        try:
            size = Path(found.path).stat().st_size
        except OSError:
            return "missing"
        if size != found.size:
            return "missing"
        return None if self._heard_key(project, found.range) == found.key else "edited"

    def mix_preview_status(self) -> dict[str, Any]:
        """What the page draws: ``available``, ``current``, ``range``, ``asked`` and
        ``reason`` (``edited`` or ``missing``: why it is not current)."""
        found = self._preview
        if found is None:
            return {"available": False, "current": False, "range": None, "asked": None,
                    "reason": None}
        reason = self._preview_reason(found, self.state)
        return {"available": True, "current": reason is None,
                "range": list(found.range), "asked": list(found.asked), "reason": reason}

    def mix_preview(self, params: dict) -> dict[str, Any]:
        """Mix ``params["range"]`` for listening: ``{"jobs": [id], "range": [a, b]}``, or
        no job when the preview at hand is that already. ``target_lufs`` and ``options``
        are those of ``automix``; everything else comes from the automixer's settings."""
        wanted = {k: params[k] for k in _PARAMS if params.get(k) is not None}
        automix.validate_params(wanted)
        automix.check_rate(self)
        state = self.state
        rng = span(params.get("range"), state.length, state.rate)
        asked = (int(params["range"][0]), int(params["range"][1]))
        settings = {**automix.load_settings(), "output_dir": str(self._preview_folder())}
        used = self._preview_settings(
            settings, {**wanted, "repair": [[x.id, x.repair] for x in state.tracks]})
        have = self._preview
        if (have is not None and have.range == rng and have.settings == used
                and self._preview_reason(have, state) is None):
            self._preview = replace(have, asked=asked)
            return {"jobs": [], "range": list(rng)}
        with self.lock:
            self.history._check_writable()
        # One automixer at a time: they would fight over the machine and the live log.
        if any(job["kind"] in _KINDS and job["state"] in {"queued", "running"}
               for job in self.jobs.list()):
            raise automix.AutomixError("error.mix_preview.busy")

        def run(progress):
            self._automix_live_state(True, fresh=True)
            try:
                self._sweep_previews()
                project = self.state
                result = automix.run(
                    self, {**wanted, "range": list(rng)}, settings,
                    lambda fraction, message="", indeterminate=False: progress(
                        fraction, message, indeterminate),
                    progress.cancelled_event, live=self.automix_live_add,
                    eta=progress.set_eta, detail=progress.set_detail)
            finally:
                self._automix_live_state(False)
            if progress.cancelled_event.is_set():
                raise JobCancelledError
            # An edit in the instant before the stems were taken: its key is not known,
            # and one that matches nothing says "mix again".
            same = result["edit_key"] == export.audio_key(project)
            self._preview = Preview(
                path=result["path"], size=Path(result["path"]).stat().st_size,
                range=tuple(result["range"]), asked=asked,
                key=heard_key(project, *rng) if same else "", settings=used)
            self._sweep_previews()
            return {"range": result["range"], "warnings": result["warnings"]}

        return {"jobs": [self.jobs.submit("mix_preview", t("job.mix_preview"), run,
                                          keep_result=True)],
                "range": list(rng)}

    @staticmethod
    def _preview_settings(settings: dict, wanted: dict) -> str:
        """What the sound depends on besides the edit: the settings, this run's own and
        the age of the automixer itself."""
        resolved = automix.resolve_settings(settings)
        tool = automix._probe_key(resolved["command"], resolved["cwd"])
        return json.dumps([resolved, wanted, tool], sort_keys=True, default=str)

    def _sweep_previews(self) -> None:
        """Remove the previews that are not remembered: they can be made again, and
        nobody looks for them in a cache. Only files, and only in our own folder."""
        kept = Path(self._preview.path).stem if self._preview else None
        folder = self._preview_folder()
        with contextlib.suppress(OSError):
            for path in list(folder.iterdir()):
                if kept is not None and path.name.startswith(kept):
                    continue
                with contextlib.suppress(OSError):
                    path.unlink()

    def forget_preview(self) -> None:
        self._preview = None
        if not self.read_only:
            self._sweep_previews()

    # -- listening ---------------------------------------------------------------------

    def listen_to_preview(self, engine) -> None:
        """Play the preview in place of the edit, for as long as it matches. Raises
        ``MixPreviewError``: ``none``, ``stale`` (edited there since) or ``missing``."""
        with self.lock:
            project, found = self.state, self._preview
        if found is None:
            raise MixPreviewError("error.mix_preview.none")
        reason = self._preview_reason(found, project)
        if reason == "edited":
            raise MixPreviewError("error.mix_preview.stale")
        if reason is not None:
            raise MixPreviewError("error.mix_preview.missing")
        try:
            source = render_listen.FileSource(found.path, project.rate)
        except (OSError, RuntimeError) as e:
            log.warning("the preview cannot be read: %s", e)
            raise MixPreviewError("error.mix_preview.missing") from e

        def keep(p: Project) -> bool:
            return self._preview is found and self._preview_reason(found, p) is None

        self.listening_to = "preview"
        engine.set_listen_source(
            render_listen.listen_project(project.rate, source, found.range[0],
                                         project.length),
            {source.media_id: source}, keep=keep)
