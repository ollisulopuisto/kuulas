"""Local Whisper transcription with Podcast's measured CTC word-time correction.

Whisper inference runs in this worker. The shared ``wordalign`` package runs in a
child process so its PyTorch libraries cannot conflict with CTranslate2.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from . import local_memory
from .clock import FLICKS
from .jobs import JobCancelledError
from .messages import KuulasError

log = logging.getLogger(__name__)

DEFAULT_MODEL = "large-v3-turbo"
#: A trial, off by default: ``mps`` (or ``metal``) runs Whisper on the Apple GPU.
#: Not for real work: CTranslate2 4.9.5 failed there at random on minutes of audio (M2 and
#: M1 Max, 2026-12-29), once with nan scores and no error, which no fallback can catch.
DEVICE_ENV = "KUULAS_WHISPER_DEVICE"
#: CTranslate2 (4.9.5, docs/hardware_support.md) advises float16 on Metal: its int8 is
#: slower there and can change what is decoded.
COMPUTE_TYPES = {"cpu": "int8", "mps": "float16"}
#: A model is one of faster-whisper's own sizes. Any other name would be a folder or
#: somebody's Hugging Face repository, and the name can come from a job file, so from a
#: project that someone sent.
MODELS = frozenset({
    "tiny", "tiny.en", "base", "base.en", "small", "small.en", "medium", "medium.en",
    "large-v1", "large-v2", "large-v3", "large", "large-v3-turbo", "turbo",
    "distil-small.en", "distil-medium.en", "distil-large-v2", "distil-large-v3",
    "distil-large-v3.5"})



class WhisperError(KuulasError, RuntimeError):
    """Local Whisper or its required word alignment could not run."""


def _model_factory():
    try:
        from faster_whisper import WhisperModel  # noqa: PLC0415 - optional extra
    except ImportError as exc:
        raise WhisperError("error.transcribe.whisper_missing") from exc
    return WhisperModel


#: The thread-count variables of the math libraries under torch (OpenMP, MKL, Accelerate).
THREAD_VARS = ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS")


def _thread_env(threads: int | None) -> dict[str, str]:
    return {name: str(max(1, int(threads))) for name in THREAD_VARS} if threads else {}


def _align_words(path: Path, raw: dict, progress=None, *,
                 threads: int | None = None) -> tuple[list[dict], int]:
    """Use Podcast's wordalign in an isolated process and return corrected words.

    ``threads``: the cores the transcription may use. The process is Kuulas's, so Kuulas
    sets its budget, as for the recogniser; torch takes every core otherwise (owner,
    2026-12-11: the alignment at 14 min of CPU while the computer stalled)."""
    try:
        import wordalign  # noqa: F401, PLC0415 - optional local dependency
    except ImportError as exc:
        raise WhisperError("error.transcribe.whisper_alignment_missing") from exc

    with tempfile.TemporaryDirectory(prefix="kuulas-whisper-align-") as directory:
        root = Path(directory)
        raw_path, output_path = root / "raw.json", root / "aligned.json"
        raw_path.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")
        result = subprocess.run(  # noqa: S603 - fixed interpreter and script, no shell
            [sys.executable, "-m", "kuulas.whisper_align_worker",
             str(path), str(raw_path), str(output_path)],
            capture_output=True,
            text=True,
            check=False,
            env={**os.environ, **_thread_env(threads)},
        )
        if result.returncode:
            detail = (
                result.stderr or result.stdout or "word alignment exited unsuccessfully"
            )[-2000:]
            raise WhisperError("error.transcribe.whisper_alignment", error=detail.strip())
        try:
            aligned = json.loads(output_path.read_text(encoding="utf-8"))
            words = aligned["words"]
            rejected = int(aligned["rejected"])
        except (OSError, ValueError, KeyError, TypeError) as exc:
            raise WhisperError("error.transcribe.whisper_alignment",
                               error=f"Invalid wordalign result: {exc}") from exc
    if progress is not None:
        progress(0.99)
    return words, rejected


def local(path: str | Path, model: str = DEFAULT_MODEL,
          language: str | None = None, progress=None,
          cpu_threads: int | None = None, *,
          allow_low_memory: bool = False) -> list[dict]:
    """Transcribe with faster-whisper, then correct word starts with Podcast.

    On the processor (int8), or on the Apple GPU when ``DEVICE_ENV`` asks for it.

    The turbo model is deliberately used without Whisper's short-audio ``-ac``
    optimization: podcast recordings must be decoded end to end.
    """
    try:
        return _transcribe(path, model, language, progress, cpu_threads, allow_low_memory)
    except (WhisperError, JobCancelledError):
        raise
    except Exception as exc:
        raise WhisperError("error.transcribe.whisper_failed",
                           error=f"{type(exc).__name__}: {exc}") from exc


def _device() -> str:
    asked = os.environ.get(DEVICE_ENV, "").strip().lower()
    return "mps" if asked in ("mps", "metal") else "cpu"


def _recognise_or_fall_back(source, model, language, progress, cpu_threads) -> list[dict]:
    """Metal support is experimental, so a failure there costs time, not the transcript:
    the file is done again from the start on the processor."""
    device = _device()
    if device != "cpu":
        try:
            return recognise(source, model, language, progress, cpu_threads, device)
        except JobCancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - any GPU failure has the same answer
            log.warning("Whisper on Metal failed, using the processor: %s: %s",
                        type(exc).__name__, exc)
    # Outside the handler, whose traceback would keep the GPU's model in memory.
    return recognise(source, model, language, progress, cpu_threads, "cpu")


def recognise(source: Path, model: str, language: str | None, progress,
              cpu_threads: int | None, device: str,
              compute_type: str | None = None) -> list[dict]:
    """Whisper's own segments and word times on ``device``, before the correction."""
    options = {"device": device, "compute_type": compute_type or COMPUTE_TYPES[device]}
    if cpu_threads:
        options["cpu_threads"] = max(1, int(cpu_threads))
    recognizer = _model_factory()(model, **options)
    segments, info = recognizer.transcribe(
        str(source), language=language or None, word_timestamps=True,
        vad_filter=True,
    )
    raw_segments = []
    duration = max(0.0, float(getattr(info, "duration", 0) or 0))
    for segment in segments:
        if progress is not None and getattr(progress, "cancelled", False):
            raise JobCancelledError
        words = []
        for word in segment.words or []:
            if word.start is None or not str(word.word).strip():
                continue
            end = word.end if word.end is not None else word.start
            words.append({"word": word.word, "start": float(word.start),
                          "end": float(end)})
        if words:
            raw_segments.append({"words": words})
        if progress is not None and duration:
            progress(min(0.9, max(0.0, float(segment.end) / duration * 0.9)))
    if not raw_segments:
        raise WhisperError("error.transcribe.whisper_failed",
                           error="Whisper returned no word-timed speech.")
    return raw_segments


def _transcribe(path, model, language, progress, cpu_threads, allow_low_memory):
    if not allow_low_memory and not local_memory.eligible():
        raise WhisperError("error.whisper.memory")
    if (model or DEFAULT_MODEL) not in MODELS:
        raise WhisperError("error.transcribe.whisper_model", model=str(model)[:80])
    source = Path(path).resolve()
    if not source.is_file():
        raise WhisperError("error.transcribe.whisper_failed",
                           error=f"Audio file not found: {source}")
    raw_segments = _recognise_or_fall_back(source, model or DEFAULT_MODEL, language,
                                           progress, cpu_threads)
    try:
        aligned, _rejected = _align_words(source, {"segments": raw_segments}, progress,
                                         threads=cpu_threads)
    except WhisperError:
        raise
    except Exception as exc:
        raise WhisperError("error.transcribe.whisper_alignment",
                           error=f"{type(exc).__name__}: {exc}") from exc
    if not aligned:
        raise WhisperError("error.transcribe.whisper_alignment",
                           error="Word alignment returned no words.")
    output = []
    for word in aligned:
        start = round(float(word["start"]) * FLICKS)
        end = max(start + 1, round(float(word["end"]) * FLICKS))
        output.append({"w": str(word["word"]).strip(), "s": start,
                       "e": end, "spk": ""})
    output.sort(key=lambda item: (item["s"], item["e"]))
    if progress is not None:
        progress(1.0)
    return output
