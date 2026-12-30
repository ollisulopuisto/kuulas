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

    whisper_mlx_worker.py <audio> <out.json> <model> <revision> <language or "">

``<audio>`` is mono 16 kHz float32 without a header. Progress goes to stdout as
``{"downloaded": 0..1}`` lines while the model is fetched, the first time only, and then
as ``{"progress": 0..1}`` lines; anything else printed is a log.
"""

from __future__ import annotations

import json
import sys
from dataclasses import replace
from pathlib import Path

#: Whisper's own limits, and the temperatures it tries a window at until one passes.
TEMPERATURES = (0.0, 0.2, 0.4, 0.6, 0.8, 1.0)
COMPRESSION, LOGPROB, NO_SPEECH = 2.4, -1.0, 0.6
#: How much memory it is done with mlx may keep for later. Without a limit it keeps all of
#: it: at most 5.4 GB in use in place of 2.7 GB for 8 minutes (M1 Max, 2026-12-30).
KEPT_BYTES = 100_000_000


class Progress:
    """Stands in for the tqdm bar mlx-whisper moves after each window."""

    def __init__(self, total=0, **_options):
        self.total, self.done = total, 0

    def __enter__(self):
        return self

    def __exit__(self, *_error):
        return None

    def update(self, count) -> None:
        self.done += count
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


def main(argv: list[str]) -> int:
    from types import SimpleNamespace  # noqa: PLC0415

    import mlx.core as mx  # noqa: PLC0415 - the helper environment only
    import mlx_whisper  # noqa: PLC0415 - the helper environment only
    import numpy as np  # noqa: PLC0415
    from huggingface_hub import snapshot_download  # noqa: PLC0415

    audio, out, model, revision, language = argv
    mx.set_cache_limit(KEPT_BYTES)
    folder = snapshot_download(model, revision=revision,
                               allow_patterns=["config.json", "weights.*"],
                               tqdm_class=Download)
    print(json.dumps({"progress": 0.0}), flush=True)
    # The package's name ``transcribe`` is the function; its module is only here.
    sys.modules["mlx_whisper.transcribe"].tqdm = SimpleNamespace(tqdm=Progress)
    whisper = sys.modules["mlx_whisper.whisper"].Whisper
    whisper.decode = least_bad(whisper.decode)
    found = mlx_whisper.transcribe(np.fromfile(audio, dtype=np.float32),
                                   path_or_hf_repo=folder, language=language or None,
                                   word_timestamps=True, temperature=TEMPERATURES,
                                   compression_ratio_threshold=COMPRESSION,
                                   logprob_threshold=LOGPROB,
                                   no_speech_threshold=NO_SPEECH)
    Path(out).write_text(json.dumps({"segments": words_of(found["segments"])}),
                         encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
