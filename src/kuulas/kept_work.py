"""What a local Whisper run has done so far, kept so that a stop does not lose it.

An hour of speech takes minutes to recognise and minutes more to time, and a cancel, a
crash or a restart of the computer threw all of it away (owner, 2026-12-30). The engine
writes its work here as it goes, and the next run of the same recording with the same
choices goes on from there. The files of one recording, in a folder of their own:

* ``gpu-<speech>.jsonl`` / ``cpu.jsonl``: a line for each finished stretch of speech.
* ``raw.json``: every recognised word, before the correction of the word times.
* ``aligned.jsonl``: a line for each piece of speech whose word times are corrected.

In the user's own folder, not in the project: a project can come from anyone and is synced
between computers. ``discard`` removes a recording's folder once its words are in the
project folder, and ``sweep`` what nobody came back for. One local model runs at a time
(``local_transcription_queue``), so a folder has one writer.

Keeping work must never cost the work: a write that fails is logged, and a file that
cannot be read is no work.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
import time
from pathlib import Path

from .messages import config_dir
from .package import write_json_atomic

log = logging.getLogger(__name__)

#: Part of the key: a change in what the files mean makes the old ones unfindable.
VERSION = 1
KEPT_DAYS = 14


def _root() -> Path:
    override = os.environ.get("KUULAS_UNFINISHED_DIR")
    return Path(override) if override else config_dir() / "unfinished-transcripts"


class Kept:
    def __init__(self, folder: Path):
        self.folder = folder

    def path(self, name: str) -> Path:
        """Where ``name`` is, or will be: a helper process writes there itself."""
        try:
            self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        except OSError as exc:
            log.warning("cannot keep unfinished work: %s", exc)
        return self.folder / name

    def lines(self, name: str) -> list[dict]:
        """The whole lines of ``name``; the one a stop cut short is not among them."""
        try:
            text = (self.folder / name).read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            return []
        found = []
        for line in text.splitlines():
            try:
                item = json.loads(line)
            except ValueError:
                continue
            if isinstance(item, dict):
                found.append(item)
        return found

    def add(self, name: str, item: dict) -> None:
        try:
            with self.path(name).open("a+b") as file:
                if file.tell():
                    file.seek(-1, os.SEEK_END)
                    if file.read(1) != b"\n":  # a line cut short: not joined to it
                        file.write(b"\n")
                file.write(json.dumps(item, ensure_ascii=False).encode() + b"\n")
        except OSError as exc:
            log.warning("cannot keep unfinished work: %s", exc)

    def drop(self, pattern: str) -> None:
        for path in self.folder.glob(pattern):
            path.unlink(missing_ok=True)

    def raw(self) -> list[dict] | None:
        """Every recognised word, when the recognition got to its end."""
        try:
            data = json.loads((self.folder / "raw.json").read_text(encoding="utf-8"))
            segments = [{"words": [{"word": str(word["word"]),
                                    "start": float(word["start"]),
                                    "end": float(word["end"])}
                                   for word in segment["words"]]}
                        for segment in data["segments"]]
        except (OSError, ValueError, KeyError, TypeError):
            return None
        return segments or None

    def save_raw(self, segments: list[dict]) -> None:
        self.drop("aligned.jsonl")  # those are the times of other words
        try:
            write_json_atomic(self.path("raw.json"), {"segments": segments})
        except OSError as exc:
            log.warning("cannot keep unfinished work: %s", exc)

    def discard(self) -> None:
        shutil.rmtree(self.folder, ignore_errors=True)


def of(media_id: str, path: Path | str, model: str, language: str | None) -> Kept:
    """The kept work of one recording, transcribed with these choices."""
    try:
        size = Path(path).stat().st_size
    except OSError:
        size = None
    key = json.dumps([VERSION, media_id, size, model, language or None])
    return Kept(_root() / hashlib.sha256(key.encode()).hexdigest()[:32])


def sweep() -> None:
    """Remove the work nobody came back for in ``KEPT_DAYS`` days."""
    oldest = time.time() - KEPT_DAYS * 86400
    try:
        for folder in _root().iterdir():
            files = [folder, *folder.iterdir()] if folder.is_dir() else []
            # The files' own times: a folder's does not change when a line is added.
            times = [file.stat().st_mtime for file in files[1:] or files]
            if times and max(times) < oldest:
                shutil.rmtree(folder, ignore_errors=True)
    except OSError as exc:
        if not isinstance(exc, FileNotFoundError):
            log.warning("cannot sweep unfinished work: %s", exc)
