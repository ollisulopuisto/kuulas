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
``{"progress": 0..1}`` lines; anything else printed is a log.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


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


def words_of(segments: list[dict]) -> list[dict]:
    """The segments that have timed words, with those alone."""
    kept = ([{"word": word["word"], "start": float(word["start"]),
              "end": float(word["end"])}
             for word in segment.get("words", []) if word["word"].strip()]
            for segment in segments)
    return [{"words": words} for words in kept if words]


def main(argv: list[str]) -> int:
    from types import SimpleNamespace  # noqa: PLC0415

    import mlx_whisper  # noqa: PLC0415 - the helper environment only
    import numpy as np  # noqa: PLC0415
    from huggingface_hub import snapshot_download  # noqa: PLC0415

    audio, out, model, revision, language = argv
    folder = snapshot_download(model, revision=revision,
                               allow_patterns=["config.json", "weights.*"])
    # The package's name ``transcribe`` is the function; its module is only here.
    sys.modules["mlx_whisper.transcribe"].tqdm = SimpleNamespace(tqdm=Progress)
    found = mlx_whisper.transcribe(np.fromfile(audio, dtype=np.float32),
                                   path_or_hf_repo=folder, language=language or None,
                                   word_timestamps=True)
    Path(out).write_text(json.dumps({"segments": words_of(found["segments"])}),
                         encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
