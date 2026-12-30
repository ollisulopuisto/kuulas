# /// script
# requires-python = "==3.13.*"
# dependencies = [
#   "mlx-whisper==0.4.3",
#   "mlx==0.32.4",
# ]
#
# [tool.uv]
# exclude-dependencies = ["torch"]
# ///
"""The helper process that runs Whisper on the Apple GPU (mlx-whisper).

Standalone on purpose, like ``filled_pause_worker``: ``local_whisper`` runs this file by
path in an environment of its own that has mlx, so it must not import kuulas. The versions
and checksums are in ``whisper_mlx_worker.py.lock``, renewed with ``uv lock --script``.
mlx 0.32 is the last line for macOS 14 (0.33 needs 15). mlx-whisper asks for torch, but
only its model converter imports it::

    whisper_mlx_worker.py <audio> <out.json> <model> <revision> <language or ""> [<kept>]

``<audio>`` is mono 16 kHz float32 without a header. Progress goes to stdout as
``{"downloaded": 0..1}`` lines while the model is fetched, the first time only, and then
as ``{"progress": 0..1}`` lines; anything else printed is a log.

``<kept>`` gets a line after each window of speech, and a run that finds lines there goes
on from the last of them: a stop loses one window (at most 30 s of speech), not the hour.
"""

from __future__ import annotations

import json
import sys
from dataclasses import replace
from functools import partial
from pathlib import Path

#: Whisper's own limits, and the temperatures it tries a window at until one passes.
TEMPERATURES = (0.0, 0.2, 0.4, 0.6, 0.8, 1.0)
COMPRESSION, LOGPROB, NO_SPEECH = 2.4, -1.0, 0.6
#: mlx-whisper does not tell the next window the text of one warmer than this.
GUESSED = 0.5
#: How much memory it is done with mlx may keep for later. Without a limit it keeps all of
#: it: at most 5.4 GB in use in place of 2.7 GB for 8 minutes (M1 Max, 2026-12-30).
KEPT_BYTES = 100_000_000


class Progress:
    """Stands in for the tqdm bar mlx-whisper moves after each window."""

    def __init__(self, total=0, windows=None, **_options):
        self.total, self.windows = total, windows
        self.done = windows.begin if windows is not None else 0

    def __enter__(self):
        if self.done:  # where an earlier run got to
            self._say()
        return self

    def __exit__(self, *_error):
        return None

    def update(self, count) -> None:
        self.done += count
        if self.windows is not None:
            self.windows.finished(count)
        self._say()

    def _say(self) -> None:
        if self.total:
            print(json.dumps({"progress": min(1.0, self.done / self.total)}), flush=True)


def least_bad(decode):
    """``decode`` that gives the likeliest try for a window where every one failed.

    mlx-whisper then keeps the last, drawn at temperature 1.0, which is random words and
    different ones on each run. faster-whisper chooses like this."""
    tries: list = []

    def wrapped(model, window, options):
        if options.temperature == TEMPERATURES[0]:
            tries.clear()
        found = decode(model, window, options)
        tries.append(found)
        if (options.temperature < TEMPERATURES[-1] or found.no_speech_prob > NO_SPEECH
                or (found.compression_ratio <= COMPRESSION
                    and found.avg_logprob >= LOGPROB)):
            return found
        varied = [one for one in tries if one.compression_ratio <= COMPRESSION]
        best = max(varied or tries, key=lambda one: one.avg_logprob)
        # The last temperature keeps an uncertain text out of the next window's context.
        return replace(best, temperature=options.temperature)

    return wrapped


class Download:
    """Stands in for the tqdm bars of ``snapshot_download``, of which there are three: the
    files, the bytes received, and the bytes written, which alone is reported here.
    Nothing is said when the model is on the disk already."""

    #: The settings file comes with it and is small: 100 % of that says nothing.
    WORTH_SAYING = 10_000_000

    def __init__(self, iterable=None, total=0, desc="", initial=0, **_options):
        self.iterable, self.total, self.n = iterable, total, initial
        self.counts = str(desc).startswith("Reconstructing")
        self.said = -1
        self.format_dict: dict = {}

    def __iter__(self):
        return iter(self.iterable or ())

    def __enter__(self):
        return self

    def __exit__(self, *_error):
        return None

    def update(self, count=1) -> None:
        self.n += count or 0
        if not self.counts or (self.total or 0) < self.WORTH_SAYING:
            return
        percent = min(100, int(100 * self.n / self.total))
        if percent > self.said:
            self.said = percent
            print(json.dumps({"downloaded": percent / 100}), flush=True)

    def refresh(self, *_args, **_options) -> None:
        """Drawn by nobody."""

    close = set_description = set_description_str = set_postfix_str = refresh


def words_of(segments: list[dict]) -> list[dict]:
    """The segments that have timed words, with those alone."""
    kept = ([{"word": word["word"], "start": float(word["start"]),
              "end": float(word["end"])}
             for word in segment.get("words", []) if word["word"].strip()]
            for segment in segments)
    return [{"words": words} for words in kept if words]


class Windows:
    """The finished windows, a line for each: its segments, where the next one starts (in
    frames of 10 ms) and what the next one is told of the text before it.

    mlx-whisper returns only when all is done. It calls ``add_word_timestamps`` for each
    window that has speech and moves its bar when the segments are final, so the two give
    each window as it is finished, and the words are the ones it would return."""

    def __init__(self, path: Path):
        self.path = path
        self.segments: list[dict] = []
        self.done: list[dict] = []
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            text = ""
        for line in text.splitlines():
            try:
                self.done.append(json.loads(line))
            except ValueError:
                break
        # Without the line a stop cut short, so that the next one is not joined to it.
        self._write("w", self.done)

    @property
    def begin(self) -> int:
        return self.done[-1]["seek"] if self.done else 0

    def watch(self, add_word_timestamps):
        def wrapped(**options):
            self.segments = options["segments"]
            return add_word_timestamps(**options)

        return wrapped

    def finished(self, count: int) -> None:
        if not self.segments:
            return
        self._write("a", [{
            "seek": int(self.segments[0]["seek"] + count),
            "text": "".join(segment["text"] for segment in self.segments),
            "guessed": self.segments[0]["temperature"] > GUESSED,
            "segments": words_of(self.segments)}])
        self.segments = []

    def _write(self, mode: str, windows: list[dict]) -> None:
        try:
            with self.path.open(mode, encoding="utf-8") as file:
                file.writelines(json.dumps(one) + "\n" for one in windows)
        except OSError as exc:  # a full disk costs the keeping, not the transcript
            print(f"cannot keep the finished windows: {exc}", flush=True)

    def options(self) -> dict:
        """What makes ``transcribe`` go on from the last window."""
        if not self.done:
            return {}
        before: list[str] = []
        for one in self.done:
            before = [] if one["guessed"] else [*before, one["text"]]
        # Whisper itself uses the last 223 tokens of it.
        prompt = "".join(before)[-2000:].strip()
        return {"clip_timestamps": str(self.begin / 100),
                **({"initial_prompt": prompt} if prompt else {})}


def main(argv: list[str]) -> int:
    from types import SimpleNamespace  # noqa: PLC0415

    import mlx.core as mx  # noqa: PLC0415 - the helper environment only
    import mlx_whisper  # noqa: PLC0415 - the helper environment only
    import numpy as np  # noqa: PLC0415
    from huggingface_hub import snapshot_download  # noqa: PLC0415

    audio, out, model, revision, language, *kept = argv
    mx.set_cache_limit(KEPT_BYTES)
    folder = snapshot_download(model, revision=revision,
                               allow_patterns=["config.json", "weights.*"],
                               tqdm_class=Download)
    # The package's name ``transcribe`` is the function; its module is only here.
    module = sys.modules["mlx_whisper.transcribe"]
    windows = Windows(Path(kept[0])) if kept else None
    module.tqdm = SimpleNamespace(tqdm=partial(Progress, windows=windows))
    if windows is not None:
        module.add_word_timestamps = windows.watch(module.add_word_timestamps)
    whisper = sys.modules["mlx_whisper.whisper"].Whisper
    whisper.decode = least_bad(whisper.decode)
    if windows is None or not windows.begin:
        print(json.dumps({"progress": 0.0}), flush=True)
    found = mlx_whisper.transcribe(np.fromfile(audio, dtype=np.float32),
                                   path_or_hf_repo=folder, language=language or None,
                                   word_timestamps=True, temperature=TEMPERATURES,
                                   compression_ratio_threshold=COMPRESSION,
                                   logprob_threshold=LOGPROB,
                                   no_speech_threshold=NO_SPEECH,
                                   **(windows.options() if windows else {}))
    before = [segment for one in windows.done for segment in one["segments"]] \
        if windows else []
    Path(out).write_text(json.dumps({"segments": before + words_of(found["segments"])}),
                         encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
