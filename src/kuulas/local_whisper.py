"""Local Whisper transcription with Podcast's measured CTC word-time correction.

On an Apple-silicon Mac with macOS 14 or newer Whisper runs on the GPU, through
mlx-whisper in a process of its own (``whisper_mlx_worker``). Everywhere else, and
whenever that fails, faster-whisper runs in this worker on the processor. The shared
``wordalign`` package runs in a child process so its PyTorch libraries cannot conflict
with CTranslate2.
"""

from __future__ import annotations

import bisect
import hashlib
import json
import logging
import math
import os
import platform
import sys
import tempfile
from itertools import accumulate
from pathlib import Path

import numpy as np

from . import local_memory
from .automix import run_process
from .clock import FLICKS
from .jobs import JobCancelledError
from .kept_work import Kept
from .messages import KuulasError, t

log = logging.getLogger(__name__)

DEFAULT_MODEL = "large-v3-turbo"
#: ``cpu`` keeps Whisper off the GPU, for comparing the two and for a Mac where mlx fails.
DEVICE_ENV = "KUULAS_WHISPER_DEVICE"
MLX_WORKER = Path(__file__).with_name("whisper_mlx_worker.py")
#: The same weights as faster-whisper's turbo, converted for mlx (1.6 GB). A commit, so
#: what is downloaded cannot change.
MLX_MODEL = "mlx-community/whisper-large-v3-turbo"
MLX_REVISION = "a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb"
#: The names of the one model that has an mlx copy here; the others run on the processor.
MLX_NAMES = frozenset({"large-v3-turbo", "turbo"})
#: The oldest macOS mlx has a wheel for.
MLX_MACOS = 14
RATE = 16000
#: Where on the bar the word times start. For 56 minutes the GPU took 275 s to recognise
#: and the correction 300 s (M1 Max, 2026-12-30); the processor recognises more slowly.
TIMING_FROM = 0.6
#: Seconds of speech with no word that are done again on the processor. mlx-whisper left
#: out 26 s of clear speech at once (M2, 2026-12-30); the pauses in the same recording,
#: read sentences one after another, were at most 6 s.
GAP = 10.0
#: The longest one word can take: a longer one is stretched over words that are missing.
LONGEST_WORD = 2.0
#: Seconds of a recording too short to go on with: no word is in them.
SHORTEST = 0.1
#: How much before a gap its new try starts. The model itself skips speech when a window
#: starts at an unlucky place, on the processor too: the same 26.7 s gave 17 words from
#: the gap's own start and 50 from 3 s earlier (2026-12-30).
LEADS = (3.0, 1.0, 5.0)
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
                 threads: int | None = None,
                 kept: Kept | None = None) -> tuple[list[dict], int]:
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
        lines: list[str] = []

        def on_line(line: str) -> None:
            try:
                value = float(json.loads(line)["aligned"])
            except (ValueError, KeyError, TypeError):
                lines.append(line)
                del lines[:-20]
                return
            if progress is not None:
                if value == 0:
                    _stage(progress, "job.whisper.timing")
                progress(value)

        _say(progress, "job.whisper.timing_preparing")  # its model may be fetched first
        code = run_process(
            [sys.executable, "-m", "kuulas.whisper_align_worker",
             str(path), str(raw_path), str(output_path),
             *([str(kept.path("aligned.jsonl"))] if kept else [])],
            None, on_line, _Cancel(progress), env=_thread_env(threads))
        if getattr(progress, "cancelled", False):
            raise JobCancelledError
        if code:
            detail = "\n".join(lines)[-2000:] or "word alignment exited unsuccessfully"
            raise WhisperError("error.transcribe.whisper_alignment", error=detail.strip())
        try:
            aligned = json.loads(output_path.read_text(encoding="utf-8"))
            words = aligned["words"]
            rejected = int(aligned["rejected"])
        except (OSError, ValueError, KeyError, TypeError) as exc:
            raise WhisperError("error.transcribe.whisper_alignment",
                               error=f"Invalid wordalign result: {exc}") from exc
    return words, rejected


def local(path: str | Path, model: str = DEFAULT_MODEL,
          language: str | None = None, progress=None,
          cpu_threads: int | None = None, *,
          allow_low_memory: bool = False, kept: Kept | None = None) -> list[dict]:
    """Transcribe with Whisper, then correct word starts with Podcast.

    ``kept``: where the work is kept as it goes, and gone on from when some is there.

    The turbo model is deliberately used without Whisper's short-audio ``-ac``
    optimization: podcast recordings must be decoded end to end.
    """
    try:
        return _transcribe(path, model, language, progress, cpu_threads,
                           allow_low_memory, kept)
    except (WhisperError, JobCancelledError):
        raise
    except Exception as exc:
        raise WhisperError("error.transcribe.whisper_failed",
                           error=f"{type(exc).__name__}: {exc}") from exc


def uses_mlx(model: str) -> bool:
    """Whether this Mac runs ``model`` on its GPU."""
    if os.environ.get(DEVICE_ENV, "").strip().lower() == "cpu" or model not in MLX_NAMES:
        return False
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        return False
    major = platform.mac_ver()[0].partition(".")[0]
    return major.isdigit() and int(major) >= MLX_MACOS


def _recognise(source: Path, model: str, language, progress, cpu_threads, *,
               kept: Kept | None = None) -> list[dict]:
    """A failure on the GPU costs time, not the transcript: the file is done again from
    the start on the processor (also when the model or its packages cannot be fetched)."""
    if uses_mlx(model):
        try:
            return recognise_mlx(source, language, progress, cpu_threads, kept=kept)
        except JobCancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - every GPU failure has the same answer
            log.warning("mlx-whisper failed, using the processor: %s: %s",
                        type(exc).__name__, exc)
            if kept is not None:  # it may be what is wrong
                kept.drop("gpu-*")
    return recognise_cpu(source, model, language, progress, cpu_threads, kept=kept)


def _say(progress, key: str, **params) -> None:
    """Tell the user what goes on while there is no progress to show: the first use
    fetches a model, and minutes of an empty bar look like a crash (owner, 2026-12-30)."""
    note = getattr(progress, "note", None)
    if note is not None:
        note(str(t(key, **params)))


def _stage(progress, key: str) -> None:
    """Name the step whose progress comes next, beside the recording's name."""
    stage = getattr(progress, "stage", None)
    if stage is not None:
        stage(str(t(key)))


class _Share:
    """One step's part of the bar: its 0..1 is ``start``..``end`` of the recording's."""

    def __init__(self, progress, start: float, end: float):
        self.progress, self.start, self.end = progress, start, end

    @property
    def cancelled(self) -> bool:
        return bool(getattr(self.progress, "cancelled", False))

    def __call__(self, value: float) -> None:
        if self.progress is not None:
            self.progress(self.start + (self.end - self.start) * value)

    def note(self, text: str) -> None:
        note = getattr(self.progress, "note", None)
        if note is not None:
            note(text)

    def stage(self, text: str) -> None:
        stage = getattr(self.progress, "stage", None)
        if stage is not None:
            stage(text)


def mlx_command(*args: str) -> list[str]:
    return ["uv", "run", "--frozen", "--script", str(MLX_WORKER), *args]


class _Cancel:
    def __init__(self, progress):
        self.progress = progress

    def is_set(self) -> bool:
        return bool(getattr(self.progress, "cancelled", False))


def recognise_mlx(source: Path, language: str | None, progress,
                  cpu_threads: int | None = None, *,
                  kept: Kept | None = None) -> list[dict]:
    """Whisper's segments and word times from the GPU, before the correction.

    mlx-whisper has no speech detector, and Whisper makes up words in silence (a mic whose
    speaker is quiet for minutes). So it hears only what faster-whisper's detector passes,
    joined together, and the times are put back afterwards."""
    from faster_whisper.audio import decode_audio  # noqa: PLC0415 - optional extra
    from faster_whisper.vad import get_speech_timestamps  # noqa: PLC0415

    audio = decode_audio(str(source), sampling_rate=RATE)
    speech = [(part["start"], part["end"]) for part in get_speech_timestamps(audio)]
    if not speech:
        raise WhisperError("error.transcribe.whisper_failed",
                           error="Whisper returned no word-timed speech.")
    lines: list[str] = []

    def on_line(line: str) -> None:
        try:
            told = json.loads(line)
            downloaded = "downloaded" in told
            value = float(told["downloaded" if downloaded else "progress"])
        except (ValueError, KeyError, TypeError):
            lines.append(line)
            del lines[:-20]
            return
        if downloaded:
            _say(progress, "job.whisper.downloading", percent=round(100 * value))
        elif progress is not None:
            progress(min(0.9, max(0.0, value * 0.9)))

    with tempfile.TemporaryDirectory(prefix="kuulas-whisper-mlx-") as directory:
        heard, out = Path(directory) / "speech.f32", Path(directory) / "words.json"
        joined = np.concatenate([audio[start:end] for start, end in speech]).astype(
            np.float32)
        joined.tofile(heard)
        _say(progress, "job.whisper.preparing")  # uv may fetch the packages first
        done = []
        if kept is not None:
            # The times in it are in the joined speech, so it is for these cuts alone.
            cuts = hashlib.sha256(json.dumps([MLX_REVISION, speech]).encode())
            done = [str(kept.path(f"gpu-{cuts.hexdigest()[:16]}.jsonl"))]
        code = run_process(
            mlx_command(str(heard), str(out), MLX_MODEL, MLX_REVISION, language or "",
                        *done),
            None, on_line, _Cancel(progress))
        if getattr(progress, "cancelled", False):
            raise JobCancelledError
        if code != 0:
            raise WhisperError("error.transcribe.whisper_failed", error="\n".join(lines))
        segments = json.loads(out.read_text(encoding="utf-8"))["segments"]
    _check_times(segments, len(joined) / RATE)
    segments = _fill_gaps(segments, joined, language, progress, cpu_threads)
    _put_back(segments, speech)
    return segments


class _Piece:
    """The progress of one piece: it can be cancelled, but its share is not the file's."""

    def __init__(self, progress):
        self.progress = progress

    def __call__(self, _value) -> None:
        return None

    @property
    def cancelled(self) -> bool:
        return bool(getattr(self.progress, "cancelled", False))


def _longest_gap(words: list[dict], begin: float, end: float) -> float:
    begins, ends = _gaps(words, begin, end)
    return max(after - before for before, after in zip(begins, ends, strict=True))


def _gaps(words: list[dict], begin: float, end: float) -> tuple[list, list]:
    """Where each stretch without a word begins, and where each ends."""
    return ([begin, *(min(word["end"], word["start"] + LONGEST_WORD) for word in words)],
            [*(word["start"] for word in words), end])


def _fill_gaps(segments: list[dict], joined, language: str | None, progress,
               cpu_threads: int | None) -> list[dict]:
    """The stretches of speech the GPU gave no words for, from the processor.

    Whisper can pass over most of a window and say nothing of it, and a reader of the
    transcript cannot see that something is missing."""
    words = [word for segment in segments for word in segment["words"]]
    filled = list(segments)
    gaps = [(begin, end) for begin, end
            in zip(*_gaps(words, 0.0, len(joined) / RATE), strict=True)
            if end - begin >= GAP]
    if not gaps:
        return filled
    _say(progress, "job.whisper.filling")  # the processor's model may be fetched first
    for begin, end in gaps:
        log.warning("mlx-whisper left out %.1f s of speech, asking the processor",
                    end - begin)
        found = _words_between(joined, begin, end, language, _Piece(progress),
                               cpu_threads)
        if found:
            filled.append({"words": found})
    if progress is not None:
        progress(0.9)  # the recording's own progress again, in place of the message
    return sorted(filled, key=lambda segment: segment["words"][0]["start"])


def _words_between(joined, begin: float, end: float, language: str | None, progress,
                   cpu_threads: int | None) -> list[dict]:
    """The words of one gap: the fullest try, up to the first that has no gap itself."""
    best: list[dict] = []
    for start in dict.fromkeys(max(0.0, begin - lead) for lead in LEADS):
        try:
            segments = recognise_cpu(joined[int(start * RATE):int(end * RATE)],
                                     DEFAULT_MODEL, language, progress, cpu_threads)
        except JobCancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - laughter and music have no words
            log.warning("No words for it on the processor: %s: %s",
                        type(exc).__name__, exc)
            break
        words = [{**word, "start": word["start"] + start, "end": word["end"] + start}
                 for segment in segments for word in segment["words"]]
        # The words before the gap are there already.
        words = [word for word in words if (word["start"] + word["end"]) / 2 > begin]
        best = max(best, words, key=len)
        if _longest_gap(words, begin, end) < GAP:
            break
    return best


def _put_back(segments: list[dict], speech: list[tuple[int, int]]) -> None:
    """Times in the joined speech become times in the recording. A word belongs to the
    part its middle is in, so one is never stretched over a silence."""
    ends = list(accumulate(end - start for start, end in speech))
    for word in (word for segment in segments for word in segment["words"]):
        middle = (word["start"] + word["end"]) / 2 * RATE
        part = min(bisect.bisect(ends, middle), len(ends) - 1)
        skipped = (speech[part][1] - ends[part]) / RATE
        word["start"] += skipped
        word["end"] += skipped


def _check_times(segments: list[dict], seconds: float) -> None:
    """Refuse a result that would pass for a transcript: a GPU engine can return numbers
    that are not numbers without an error (CTranslate2 4.9.5 on Metal did, 2026-12-29)."""
    words = [word for segment in segments for word in segment["words"]]
    if not words:
        raise WhisperError("error.transcribe.whisper_failed",
                           error="Whisper returned no word-timed speech.")
    for word in words:
        start, end = word["start"], word["end"]
        # One second over: Whisper's last window is padded to 30 s.
        if not (math.isfinite(start) and math.isfinite(end)
                and 0 <= start <= seconds + 1 and end <= seconds + 1):
            raise WhisperError("error.transcribe.whisper_failed",
                               error=f"Impossible word time: {start} to {end} s")
        word["end"] = max(start, end)


def recognise_cpu(source: Path | np.ndarray, model: str, language: str | None, progress,
                  cpu_threads: int | None, *, kept: Kept | None = None) -> list[dict]:
    """The same from faster-whisper on the processor; ``source`` is a file or samples.
    With ``kept`` it goes on from the end of the last segment that was finished."""
    done = kept.lines("cpu.jsonl") if kept is not None else []
    raw_segments = [{"words": item["words"]} for item in done if item["words"]]
    begin = float(done[-1]["end"]) if done else 0.0
    if done:
        from faster_whisper.audio import decode_audio  # noqa: PLC0415 - optional extra
        source = decode_audio(str(source), sampling_rate=RATE)[int(begin * RATE):]
        language = language or done[-1].get("language")
        if len(source) < RATE * SHORTEST:
            return raw_segments
    options = {"device": "cpu", "compute_type": "int8"}
    if cpu_threads:
        options["cpu_threads"] = max(1, int(cpu_threads))
    _say(progress, "job.whisper.preparing")  # the first use of a model downloads it
    recognizer = _model_factory()(model, **options)
    segments, info = recognizer.transcribe(
        source if isinstance(source, np.ndarray) else str(source),
        language=language or None, word_timestamps=True,
        vad_filter=True,
    )
    duration = max(0.0, float(getattr(info, "duration", 0) or 0))
    for segment in segments:
        if progress is not None and getattr(progress, "cancelled", False):
            raise JobCancelledError
        words = []
        for word in segment.words or []:
            if word.start is None or not str(word.word).strip():
                continue
            end = word.end if word.end is not None else word.start
            words.append({"word": word.word, "start": begin + float(word.start),
                          "end": begin + float(end)})
        if words:
            raw_segments.append({"words": words})
        if kept is not None:
            kept.add("cpu.jsonl", {"words": words, "end": begin + float(segment.end),
                                   "language": getattr(info, "language", None)})
        if progress is not None and duration:
            progress(min(0.9, max(0.0, (begin + float(segment.end))
                                  / (begin + duration) * 0.9)))
    if not raw_segments:
        raise WhisperError("error.transcribe.whisper_failed",
                           error="Whisper returned no word-timed speech.")
    return raw_segments


def _transcribe(path, model, language, progress, cpu_threads, allow_low_memory, kept):
    if not allow_low_memory and not local_memory.eligible():
        raise WhisperError("error.whisper.memory")
    if (model or DEFAULT_MODEL) not in MODELS:
        raise WhisperError("error.transcribe.whisper_model", model=str(model)[:80])
    source = Path(path).resolve()
    if not source.is_file():
        raise WhisperError("error.transcribe.whisper_failed",
                           error=f"Audio file not found: {source}")
    # The recognisers end at 0.9.
    raw_segments = kept.raw() if kept is not None else None
    if raw_segments is None:
        raw_segments = _recognise(source, model or DEFAULT_MODEL, language,
                                  _Share(progress, 0.0, TIMING_FROM / 0.9), cpu_threads,
                                  kept=kept)
        if kept is not None:
            kept.save_raw(raw_segments)
    try:
        aligned, _rejected = _align_words(source, {"segments": raw_segments},
                                          _Share(progress, TIMING_FROM, 0.99),
                                          threads=cpu_threads, kept=kept)
    except (WhisperError, JobCancelledError):
        raise
    except Exception as exc:
        raise WhisperError("error.transcribe.whisper_alignment",
                           error=f"{type(exc).__name__}: {exc}") from exc
    if not aligned:
        raise WhisperError("error.transcribe.whisper_alignment",
                           error="Word alignment returned no words.")
    output = stored(aligned)
    if progress is not None:
        progress(1.0)
    return output


def stored(words: list[dict]) -> list[dict]:
    """Words in seconds as a transcript stores them, in order."""
    output = []
    for word in words:
        start = round(float(word["start"]) * FLICKS)
        end = max(start + 1, round(float(word["end"]) * FLICKS))
        output.append({"w": str(word["word"]).strip(), "s": start,
                       "e": end, "spk": ""})
    output.sort(key=lambda item: (item["s"], item["e"]))
    return output
