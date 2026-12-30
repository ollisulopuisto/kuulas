"""Isolated Podcast word alignment, also routed by the macOS app launcher.

How far it is goes to the stream the process was started with as ``{"aligned": 0..1}``
lines, the first one when the model is ready. Not to ``sys.stdout``: in the app that is
the log file (``bundle._open_log``).

A fourth path (``kept_work``) gets a line for each corrected piece, and the pieces whose
lines are there already are not corrected again.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from .kept_work import Kept
from .messages import KuulasError

KEPT = "aligned.jsonl"


def _tell(done: int, total: int) -> None:
    if sys.__stdout__ is not None:
        print(json.dumps({"aligned": min(1.0, done / max(1, total))}),
              file=sys.__stdout__, flush=True)


def _asked(aligner, chunk, words) -> dict:
    try:
        return {"spans": [[float(start), float(end)]
                          for start, end in aligner(chunk, words)]}
    except Exception as exc:  # noqa: BLE001 - wordalign takes any as "no times here"
        return {"error": str(exc)}


def _counted(aligner, total: int, kept: Kept | None = None):
    """``aligner`` that tells after each of its ``total`` pieces, and keeps them. The
    words are the same as when a piece was kept (``Kept.save_raw``), so its number is."""
    done = 0
    before = kept.lines(KEPT) if kept is not None else []
    _tell(0, total)

    def align(chunk, words):
        nonlocal done
        try:
            if kept is None:
                return aligner(chunk, words)
            if done < len(before):
                found = before[done]
            else:
                found = _asked(aligner, chunk, words)
                kept.add(KEPT, found)
            why = found.get("error")
            if why is not None:  # one piece without its times, as wordalign has it
                raise RuntimeError(why)
            return [(start, end) for start, end in found["spans"]]
        finally:
            done += 1
            _tell(done, total)

    return align


def main(args: list[str] | None = None) -> int:
    import soundfile as sf  # noqa: PLC0415 - only in the alignment process
    import soxr  # noqa: PLC0415
    from wordalign import (  # noqa: PLC0415
        align_raw,
        groups_of,
        make_aligner,
        refined,
        split_at_pauses,
    )

    audio_path, raw_path, out_path, *kept = sys.argv[1:] if args is None else args
    samples, rate = sf.read(audio_path, dtype="float32", always_2d=True)
    mono = samples.mean(axis=1)
    audio = soxr.resample(mono, rate, 16000, quality="HQ") if rate != 16000 else mono
    raw = json.loads(Path(raw_path).read_text(encoding="utf-8"))
    errors = []
    aligner = _counted(make_aligner(), len(split_at_pauses(groups_of(raw))),
                       Kept(Path(kept[0]).parent) if kept else None)
    rows = align_raw(raw, audio, aligner, errors=errors)
    aligned = sum(row["ctc_start"] is not None for row in rows)
    if rows and not aligned:
        raise KuulasError("error.transcribe.whisper_alignment",
                          error="No Whisper words could be aligned: " + "; ".join(errors))
    Path(out_path).write_text(
        json.dumps({"words": refined(rows), "rejected": len(rows) - aligned},
                   ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
