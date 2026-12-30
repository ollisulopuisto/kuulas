"""Spike: is local Whisper faster on the GPU than on the processor, with the same words?

    uv run --extra transcribe python scripts/spikes/whisper_mlx_compare.py AUDIO \\
        [--minutes 5] [--start 0] [--language fi] [--repeat 3]

Runs the same excerpt through kuulas's own two recognisers: faster-whisper on the
processor once and mlx-whisper on the GPU ``--repeat`` times, each in a process of its
own, then gives them to the same word-time correction the editor uses. Prints the times,
how far the starts of the same words are apart, and the words that differ. Neither
transcript is the truth: listen where they differ. Unlike the editor, it does not fall
back: a GPU failure is shown as one.

AUDIO is only read. The processor's model is downloaded before the clock starts; the
first GPU run also fetches its packages and model (1.6 GB), so judge by the later ones.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import re
import statistics
import subprocess
import sys
import tempfile
import time
from difflib import SequenceMatcher
from pathlib import Path

#: A start that moved more than this is counted; about one frame of 24 fps video.
MOVED_MS = 50
SHOWN = 30
MODEL = "large-v3-turbo"


def _plain(word: str) -> str:
    return re.sub(r"[^\w]", "", word).casefold()


def compare(cpu: list[dict], gpu: list[dict]) -> dict:
    """Shifts (ms, sorted) between the starts of the same words, and what differs."""
    matcher = SequenceMatcher(None, [_plain(w["word"]) for w in cpu],
                              [_plain(w["word"]) for w in gpu], autojunk=False)
    pairs, differences = [], []
    for tag, a0, a1, b0, b1 in matcher.get_opcodes():
        if tag == "equal":
            pairs += zip(cpu[a0:a1], gpu[b0:b1], strict=True)
            continue
        first = cpu[a0] if a1 > a0 else gpu[b0]
        differences.append((first["start"],
                            " ".join(w["word"].strip() for w in cpu[a0:a1]),
                            " ".join(w["word"].strip() for w in gpu[b0:b1])))
    shifts = [round(abs(a["start"] - b["start"]) * 1000) for a, b in pairs]
    return {"same": len(shifts), "shifts_ms": sorted(shifts),
            "moved": [(a["start"], b["start"], a["word"].strip())
                      for (a, b), shift in zip(pairs, shifts, strict=True)
                      if shift > MOVED_MS],
            "differences": differences}


def run_one(args) -> int:
    """One engine, in its own process: recognise, time it, write the raw segments."""
    from kuulas import local_whisper  # noqa: PLC0415

    started = time.perf_counter()
    if args.device == "gpu":
        segments = local_whisper.recognise_mlx(args.audio, args.language, None)
    else:
        segments = local_whisper.recognise_cpu(args.audio, MODEL, args.language, None,
                                               args.threads)
    Path(args.out).write_text(json.dumps(
        {"seconds": time.perf_counter() - started, "segments": segments}),
        encoding="utf-8")
    return 0


def _excerpt(source: Path, target: Path, start: float, minutes: float) -> float:
    import soundfile  # noqa: PLC0415
    from speechmix.binaries import get_binary_path  # noqa: PLC0415

    subprocess.run(  # noqa: S603 - the ffmpeg speechmix found, no shell
        [get_binary_path("ffmpeg"), "-v", "error", "-nostdin", "-ss", str(start * 60),
         "-t", str(minutes * 60), "-i", str(source), "-vn", "-ac", "1", "-ar", "16000",
         "-y", str(target)], check=True)
    return soundfile.info(target).duration


def _measure(device: str, audio: Path, seconds: float, language: str | None,
             threads: int) -> dict | None:
    from kuulas import local_whisper  # noqa: PLC0415

    print(f"Whisper: {device} ...", flush=True)
    out = audio.with_name(f"{device}.json")
    command = [sys.executable, __file__, str(audio), "--device", device,
               "--out", str(out), "--threads", str(threads)]
    if language:
        command += ["--language", language]
    done = subprocess.run(command, check=False)  # noqa: S603 - this script, no shell
    if done.returncode:
        print(f"{device} FAILED (exit code {done.returncode}); its error is above.")
        return None
    found = json.loads(out.read_text(encoding="utf-8"))
    print(f"Word times: {device} ...", flush=True)
    found["words"], found["rejected"] = local_whisper._align_words(
        audio, {"segments": found["segments"]}, threads=threads)
    print(speed(device, found, seconds), flush=True)
    return found


def speed(device: str, run: dict, seconds: float) -> str:
    return (f"{device:4} {run['seconds']:7.1f} s for {seconds:.0f} s of audio "
            f"({seconds / run['seconds']:.1f} x real time), {len(run['words'])} words, "
            f"{run['rejected']} without a corrected time")


def _clock(seconds: float) -> str:
    return f"{int(seconds // 60)}:{seconds % 60:05.2f}"


def report(name: str, cpu: dict, gpu: dict) -> None:
    print()
    print(f"{name} is {cpu['seconds'] / gpu['seconds']:.2f} x the processor's speed.")
    found = compare(cpu["words"], gpu["words"])
    shifts = found["shifts_ms"]
    print(f"The same word in both: {found['same']}")
    if shifts:
        print(f"Start times apart: median {statistics.median(shifts):.0f} ms, "
              f"95 % within {shifts[int(0.95 * (len(shifts) - 1))]} ms, "
              f"most {shifts[-1]} ms; over {MOVED_MS} ms: {len(found['moved'])}")
    for ours, theirs, word in found["moved"][:SHOWN]:
        print(f"  {word}: cpu {_clock(ours)}  |  {name} {_clock(theirs)}")
    print(f"Places where the words differ: {len(found['differences'])}")
    for start, ours, theirs in found["differences"][:SHOWN]:
        print(f"  {_clock(start)}  cpu: {ours or '-'}"
              f"  |  {name}: {theirs or '-'}")
    if len(found["differences"]) > SHOWN:
        print(f"  ... and {len(found['differences']) - SHOWN} more")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Compare local Whisper on the processor and on the GPU.")
    parser.add_argument("audio", type=Path)
    parser.add_argument("--minutes", type=float, default=5)
    parser.add_argument("--start", type=float, default=0, help="minutes into the file")
    parser.add_argument("--language", help="for example fi; default: detected")
    parser.add_argument("--repeat", type=int, default=3, help="how many GPU runs")
    parser.add_argument("--device", choices=("cpu", "gpu"), help=argparse.SUPPRESS)
    parser.add_argument("--out", help=argparse.SUPPRESS)
    parser.add_argument("--threads", type=int, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.device:
        return run_one(args)

    from faster_whisper import download_model  # noqa: PLC0415

    from kuulas import bgjobs  # noqa: PLC0415

    threads = bgjobs.transcription_threads(os.cpu_count())
    print(f"macOS {platform.mac_ver()[0] or '-'} {platform.machine()}, {MODEL}, "
          f"{threads} threads")
    print("Fetching the processor's model if it is not here yet ...", flush=True)
    download_model(MODEL)
    with tempfile.TemporaryDirectory(prefix="kuulas-whisper-compare-") as folder:
        audio = Path(folder) / "excerpt.wav"
        seconds = _excerpt(args.audio.expanduser(), audio, args.start, args.minutes)
        cpu = _measure("cpu", audio, seconds, args.language, threads)
        if cpu is None:
            return 1
        failed = 0
        for _ in range(args.repeat):
            found = _measure("gpu", audio, seconds, args.language, threads)
            if found is None:
                failed += 1
            else:
                report("gpu", cpu, found)
    print(f"gpu: {failed} of {args.repeat} runs failed")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
