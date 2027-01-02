"""Local transcription with TinyASR: a 38 MB Finnish recogniser on the processor.

A small program of its own (``native/tinyasr``) runs it and gives the word times. It uses
about 200 MB of memory, so it has no memory limit like the other two local engines. The
app carries the program and the model; a source checkout gets them with
``scripts/build_tinyasr.sh``. ``docs/TINYASR.md`` has the measurements against Orukeet.
"""

from __future__ import annotations

import json
import math
import os
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
import soxr

from . import bundle
from .automix import run_process
from .jobs import JobCancelledError
from .messages import KuulasError
from .transcribe import _word

#: One model file for Hungarian, Finnish and Estonian. Each run is in one language, and
#: Finnish is the only one measured here.
MODEL = "hu-fi-et"
LANGUAGE = "fi"
PROGRAM = "kuulas-tinyasr.exe" if os.name == "nt" else "kuulas-tinyasr"
VAD = "silero_vad.onnx"
RATE = 16_000
#: Seconds of the recording in memory at a time, on the way to the program.
BLOCK_S = 30
#: More threads than this did not help in the maker's own measurements (Apple M5 Pro).
MAX_THREADS = 4


class TinyasrError(KuulasError, RuntimeError):
    """TinyASR could not run here, or failed."""


class _Cancel:
    def __init__(self, progress):
        self.progress = progress

    def is_set(self) -> bool:
        return bool(getattr(self.progress, "cancelled", False))


def folder() -> Path:
    """Where the program and its model are: in the app, or a checkout's build folder."""
    resources = bundle.resources_dir(__file__)
    return (resources / "tinyasr" if resources is not None
            else Path(__file__).resolve().parents[2] / "build" / "tinyasr")


def files() -> tuple[Path, Path, Path]:
    """The program, the model and the speech detector; an error when one is missing."""
    found = tuple(folder() / name for name in (PROGRAM, f"{MODEL}.tzf", VAD))
    for path in found:
        if not path.is_file():
            raise TinyasrError("error.tinyasr.missing", path=str(path))
    return found


def _write_pcm(source: Path, out: Path, cancel: _Cancel) -> float:
    """``source`` as mono 16 kHz float32 without a header; its length in seconds."""
    with sf.SoundFile(source) as audio, out.open("wb") as file:
        rate = audio.samplerate
        resampler = (soxr.ResampleStream(rate, RATE, 1, dtype="float32")
                     if rate != RATE else None)
        total = len(audio)
        while True:
            if cancel.is_set():
                raise JobCancelledError
            block = audio.read(rate * BLOCK_S, dtype="float32", always_2d=True)
            last = audio.tell() >= total or len(block) == 0
            mono = block.mean(axis=1, dtype=np.float32)
            if resampler is not None:
                mono = resampler.resample_chunk(mono, last=last)
            mono.astype("<f4").tofile(file)
            if last:
                return total / rate


def local(path: str | Path, language: str | None = None, progress=None,
          cpu_threads: int | None = None, **_options) -> list[dict]:
    """The recording's words with TinyASR's own times, in flicks. There is one model here,
    whatever name the job has."""
    if language not in (None, "", LANGUAGE):
        raise TinyasrError("error.tinyasr.language", language=language)
    program, weights, detector = files()
    cancel = _Cancel(progress)
    lines: list[str] = []

    def on_line(line: str) -> None:
        try:
            value = float(json.loads(line)["progress"])
        except (ValueError, KeyError, TypeError):
            lines.append(line)
            del lines[:-20]
            return
        if progress is not None:
            progress(value)

    threads = min(MAX_THREADS, max(1, cpu_threads or 1))
    with tempfile.TemporaryDirectory(prefix="kuulas-tinyasr-") as directory:
        pcm, out = Path(directory) / "speech.f32", Path(directory) / "words.json"
        try:
            seconds = _write_pcm(Path(path), pcm, cancel)
            code = run_process([str(program), str(weights), str(detector), str(pcm),
                                str(out), LANGUAGE, str(threads)], None, on_line, cancel)
            if cancel.is_set():
                raise JobCancelledError
            if code != 0:
                raise TinyasrError("error.tinyasr.failed", error="\n".join(lines))
            found = json.loads(out.read_text(encoding="utf-8"))["words"]
        except (OSError, ValueError, KeyError) as error:
            raise TinyasrError("error.tinyasr.failed",
                               error=f"{type(error).__name__}: {error}") from error
    for word in found:
        start, end = word["start"], word["end"]
        if not (math.isfinite(start) and math.isfinite(end)
                and 0 <= start <= end <= seconds + 1):
            raise TinyasrError("error.tinyasr.failed",
                               error=f"Impossible word times: {start}..{end}")
    if progress is not None:
        progress(1.0)
    return [_word(word["word"], word["start"], word["end"]) for word in found]
