"""Filled pauses (uhms) found from the audio itself (WP56).

Transcription engines tidy speech up and leave most uhms out of the text, so the
transcript cannot show where they are. A small model listens to each recording instead
and marks every 20 ms as a filled pause or not. What it finds becomes ordinary cut
candidates (``candidates.detect(heard=...)``): proposed, never cut by itself.

Prior art, 2026-12-23. Used: ``classla/wav2vecbert2-filledPause`` (Apache 2.0), trained on
Slovenian. Its authors report F1 0.94 there. On 20 minutes of Finnish conversation (two
mics) it found 77 pauses; the owner listened to 8 and all were uhms. Misses are not
measured. Not used: CrisperWhisper 2.0, which writes uhms into the text, because its
licence is for non-commercial research; and Whisper with its token suppression off, which
still leaves uhms out.

The model runs in a helper process with an environment of its own (``uv``, pinned), like
Orukeet: torch stays out of the app. The audio never leaves the computer. Results are
cached by the content of the recording, so each is listened to once.
"""

from __future__ import annotations

import json
import logging
import os
import platform
import shutil
import tempfile
import threading
from collections.abc import Callable
from pathlib import Path

import numpy as np

from . import caches, local_models
from .automix import run_process
from .clock import FLICKS
from .filled_pause_worker import RECEIPT
from .jobs import JobCancelledError
from .media import MediaStore
from .messages import t
from .model import Project

log = logging.getLogger("kuulas.filled_pauses")

REVISION = "de8def4ea3c32254a78a6bfdcb34a81ae13e5663"
SOURCE = "https://huggingface.co/classla/wav2vecbert2-filledPause"
WORKER = Path(__file__).with_name("filled_pause_worker.py")
#: torch as Orukeet pins it, so the two share one download. This pair is the one the
#: half-precision model was compared with the full one on.
PACKAGES = (local_models.ORUKEET_TORCH, "transformers==5.27.1", "safetensors==0.8.0",
            "numpy==2.4.2", "soundfile==0.14.0", "soxr==1.1.0", "certifi==2026.10.23")
#: The download (2.3 GB) and the half-size copy (1.2 GB) exist side by side for a moment.
INSTALL_BYTES = 4 * 1000**3

#: Bump when the worker's code changes what it finds.
ALGORITHM = "filled-pauses@1"
#: Level blocks per second of the recording (10 ms).
LEVELS_PER_S = 100
#: How far a cut edge may move outward to a quieter point. Measured on 54 pauses: at the
#: model's own edges the level is 32-34 dB under loud speech (median), after at most
#: 100 ms 36-39 dB; 300 ms gains under 2 dB more. The edges moved 25-40 ms (median).
SNAP_S = 0.1
#: Where another mic of the group is this much louder, each against its own loud speech,
#: and heard no uhm there, the uhm is the other speaker leaking in. An uhm that both mics
#: heard needs no margin, the louder keeps it: on the test recording 13 such pairs were
#: only 0 to 6 dB apart.
LEAK_DB = 6.0
#: Loud speech on a mic: this percentile of its levels.
LOUD_PERCENTILE = 95

_LOCK = threading.Lock()

Spans = list[tuple[int, int]]
#: What the model heard, per recording: seconds from its start.
Heard = dict[str, list[tuple[float, float]]]


# -- the model -----------------------------------------------------------------


def folder() -> Path:
    override = os.environ.get("KUULAS_FILLED_PAUSE_MODEL")
    return Path(override).expanduser() if override else (
        Path.home() / ".cache" / "kuulas" / "filled-pauses" / REVISION[:12])


def _ready() -> bool:
    try:
        receipt = json.loads((folder() / RECEIPT).read_text(encoding="utf-8"))
        size = (folder() / "model.safetensors").stat().st_size
    except (OSError, ValueError):
        return False
    return (isinstance(receipt, dict) and receipt.get("revision") == REVISION
            and receipt.get("bytes") == size)


def status() -> dict:
    supported = platform.system() == "Darwin" and platform.machine() == "arm64"
    return {"ready": supported and _ready(), "supported": supported,
            "path": str(folder()), "source": SOURCE}


def worker_command(*args: str) -> list[str]:
    packages = [part for package in PACKAGES for part in ("--with", package)]
    return ["uv", "run", "--no-project", "--python", "3.13", *packages,
            "python", "-u", str(WORKER), *args]


def _run(args: list[str], progress, error_key: str) -> None:
    """The helper to its end, its progress lines passed on; its last lines on failure."""
    lines: list[str] = []

    def on_line(line: str) -> None:
        try:
            value = json.loads(line)["progress"]
        except (ValueError, KeyError, TypeError):
            lines.append(line)
            del lines[:-20]
            return
        progress(float(value))

    try:
        code = run_process(worker_command(*args), None, on_line,
                           local_models._Cancel(progress))
    except OSError as error:
        raise local_models.ModelError(error_key, error=str(error)) from error
    if getattr(progress, "cancelled", False):
        raise JobCancelledError
    if code != 0:
        # The worker knows no languages: it names the message and we say it.
        if any("error.filled_pauses.checksum" in line for line in lines):
            raise local_models.ModelError("error.filled_pauses.checksum")
        raise local_models.ModelError(error_key, error="\n".join(lines))


def install(progress) -> dict:
    if not status()["supported"]:
        raise local_models.ModelError("error.filled_pauses.platform")
    if not _LOCK.acquire(blocking=False):
        raise local_models.ModelError("error.filled_pauses.busy")
    try:
        folder().mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(folder()).free < INSTALL_BYTES:
            raise local_models.ModelError("error.filled_pauses.disk",
                                          gb=INSTALL_BYTES // 1000**3)
        _run(["install", str(folder()), REVISION], progress,
             "error.filled_pauses.install")
        if not _ready():
            raise local_models.ModelError("error.filled_pauses.install",
                                          error=str(folder()))
        return status()
    finally:
        _LOCK.release()


def require_model() -> None:
    if not status()["ready"]:
        raise local_models.ModelError("error.filled_pauses.no_model")


# -- listening, once per recording -----------------------------------------------


def _cache_path(store: MediaStore, media_id: str) -> Path | None:
    try:
        key = caches.key([store.cache_identity(media_id)], {"model": REVISION}, ALGORITHM)
    except caches.CacheKeyError:
        log.warning(t("log.cache.no_key", kind="filled pauses", media_id=media_id))
        return None
    return caches.path(store.cache_root, "analysis", key, "json")


def cached(store: MediaStore, media_id: str) -> list[tuple[float, float]] | None:
    """What an earlier run heard in the recording (seconds), or None."""
    path = _cache_path(store, media_id)
    try:
        rows = json.loads(path.read_text(encoding="utf-8")) if path else None
        return None if rows is None else [(float(a), float(b)) for a, b in rows]
    except (OSError, ValueError, TypeError):
        return None


def listen(store: MediaStore, files: dict[str, Path], progress) -> set[str]:
    """Listen to ``files`` (media id -> path) and cache what is heard. Returns the ids
    that could not be read; they stay uncached, so the next run tries them again."""
    with tempfile.TemporaryDirectory(prefix="kuulas-uhm-") as temp:
        manifest, out = Path(temp) / "files.json", Path(temp) / "found.json"
        manifest.write_text(json.dumps(
            {"files": {m: str(p) for m, p in files.items()}}), encoding="utf-8")
        _run(["detect", str(folder()), str(manifest), str(out)], progress,
             "error.filled_pauses.failed")
        found = json.loads(out.read_text(encoding="utf-8"))
    failed = set()
    for media_id in files:
        rows = found.get(media_id, {}).get("events")
        path = _cache_path(store, media_id)
        if rows is None or path is None:
            failed.add(media_id)
            continue
        caches.write_atomic(path, lambda f, r=rows: f.write(json.dumps(r).encode()))
    return failed


def levels(store: MediaStore, media_id: str) -> np.ndarray | None:
    """The recording's level in dB per 10 ms, or None when it cannot be measured."""
    block = store.rate // LEVELS_PER_S
    energy = store.envelope(media_id, block)
    return None if energy is None else 10 * np.log10(energy / block + 1e-10)


# -- from what was heard to what is proposed ----------------------------------------


def _mean(db: np.ndarray, start: float, end: float) -> float | None:
    """The level over ``[start, end)`` seconds against the mic's own loud speech."""
    part = db[max(0, round(start * LEVELS_PER_S)):max(0, round(end * LEVELS_PER_S))]
    if part.size == 0:
        return None
    return float(part.mean() - np.percentile(db, LOUD_PERCENTILE))


def _leaks(p: Project, media_id: str, start: float, end: float, own: np.ndarray,
           db: Callable[[str], np.ndarray | None], heard: Heard) -> bool:
    """Is this another speaker's uhm? When it was heard on their mic too, yes if that
    copy is any louder (a tie goes to one of them, by id); when it was not, yes if
    their mic is much louder there: they were talking, and this is that."""
    found = p.sync_member(media_id)
    here = _mean(own, start, end)
    if found is None or here is None:
        return False
    group, origin = found
    for other, other_origin in group.members:
        if other == media_id or (theirs := db(other)) is None:
            continue
        shift = (origin - other_origin) / FLICKS
        copies = [_mean(theirs, a, b) for a, b in heard.get(other, ())
                  if a < end + shift and start + shift < b]
        if copies:
            # Each copy is measured over its own span, one number per copy, so the
            # loudest of them always stays (two spans compared could cost both).
            if any(c is not None and (c, other) > (here, media_id) for c in copies):
                return True
            continue
        there = _mean(theirs, start + shift, end + shift)
        if there is not None and there > here + LEAK_DB:
            return True
    return False


def _quietest(db: np.ndarray, lo: float, hi: float, *, last: bool) -> float:
    """The quietest 10 ms in ``[lo, hi]`` seconds; its outer edge, so all of it is cut."""
    a = max(0, int(np.ceil(lo * LEVELS_PER_S - 1e-6)))
    b = min(db.size, int(hi * LEVELS_PER_S + 1e-6))
    if b <= a:
        return hi if not last else lo
    at = a + int(db[a:b].argmin())
    return (at + 1 if last else at) / LEVELS_PER_S


def refine(p: Project, heard: Heard,
           db: Callable[[str], np.ndarray | None],
           transcripts: dict[str, list[dict]]) -> dict[str, Spans]:
    """The heard pauses (seconds) as candidate ranges (flicks): those that are another
    speaker's leak left out, the edges moved out to a quiet point but never into a word.
    ``db``: a recording's levels (``levels``), or None when they are unknown."""
    out: dict[str, Spans] = {}
    for media_id, rows in heard.items():
        own = db(media_id)
        words = transcripts.get(media_id, ())
        ends = np.sort([int(w["e"]) for w in words]) / FLICKS
        starts = np.sort([int(w["s"]) for w in words]) / FLICKS
        spans: Spans = []
        for start, end in rows:
            if own is not None:
                if _leaks(p, media_id, start, end, own, db, heard):
                    continue
                before = ends[ends <= start]
                after = starts[starts >= end]
                lo = max(start - SNAP_S, 0.0, *before[-1:].tolist())
                hi = min(end + SNAP_S, *after[:1].tolist(), np.inf)
                start = min(start, _quietest(own, lo, start, last=False))  # noqa: PLW2901
                end = max(end, _quietest(own, end, hi, last=True))  # noqa: PLW2901
            spans.append((round(start * FLICKS), round(end * FLICKS)))
        out[media_id] = spans
    return out
