"""Spike: is local Whisper on Metal faster than on the processor, with the same words?

    uv run --extra transcribe python scripts/spikes/whisper_metal_compare.py AUDIO \\
        [--minutes 5] [--start 0] [--language fi] [--model large-v3-turbo] \\
        [--metal-type float16]

Runs the same excerpt through kuulas's own recogniser on the processor (int8) and on the
Apple GPU (float16 unless --metal-type says otherwise), each in a process of its own, then gives both to the same word-time
correction the editor uses. Prints the times, how far the starts of the same words are
apart, and the words that differ. Neither transcript is the truth: listen where they
differ. Unlike the editor, it does not fall back: a Metal failure is shown as one.

AUDIO is only read. The model is downloaded before the clock starts. Use speech of the
kind you edit; close other heavy programs first.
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


def _plain(word: str) -> str:
    return re.sub(r"[^\w]", "", word).casefold()


def compare(cpu: list[dict], metal: list[dict]) -> dict:
    """Shifts (ms, sorted) between the starts of the same words, and what differs."""
    matcher = SequenceMatcher(None, [_plain(w["word"]) for w in cpu],
                              [_plain(w["word"]) for w in metal], autojunk=False)
    shifts, differences = [], []
    for tag, a0, a1, b0, b1 in matcher.get_opcodes():
        if tag == "equal":
            shifts += [round(abs(a["start"] - b["start"]) * 1000)
                       for a, b in zip(cpu[a0:a1], metal[b0:b1], strict=True)]
            continue
        first = cpu[a0] if a1 > a0 else metal[b0]
        differences.append((first["start"],
                            " ".join(w["word"].strip() for w in cpu[a0:a1]),
                            " ".join(w["word"].strip() for w in metal[b0:b1])))
    return {"same": len(shifts), "shifts_ms": sorted(shifts),
            "moved": sum(shift > MOVED_MS for shift in shifts),
            "differences": differences}


def run_one(args) -> int:
    """One device, in its own process: recognise, time it, write the raw segments."""
    from kuulas import local_whisper  # noqa: PLC0415

    started = time.perf_counter()
    segments = local_whisper.recognise(Path(args.audio), args.model, args.language, None,
                                       args.threads, args.device, args.metal_type)
    Path(args.out).write_text(json.dumps(
        {"seconds": time.perf_counter() - started, "segments": segments},
        ensure_ascii=False), encoding="utf-8")
    return 0


def _excerpt(source: Path, target: Path, start: float, minutes: float) -> float:
    import soundfile  # noqa: PLC0415
    from speechmix.binaries import get_binary_path  # noqa: PLC0415

    subprocess.run(  # noqa: S603 - the ffmpeg speechmix found, no shell
        [get_binary_path("ffmpeg"), "-v", "error", "-nostdin", "-ss", str(start * 60),
         "-t", str(minutes * 60), "-i", str(source), "-vn", "-ac", "1", "-ar", "16000",
         "-y", str(target)], check=True)
    return soundfile.info(target).duration


def _measure(device: str, audio: Path, seconds: float, args, threads: int) -> dict | None:
    from kuulas import local_whisper  # noqa: PLC0415

    print(f"Whisper: {device} ...", flush=True)
    out = audio.with_name(f"{device}.json")
    command = [sys.executable, __file__, str(audio), "--device", device,
               "--out", str(out), "--model", args.model, "--threads", str(threads)]
    if device == "mps" and args.metal_type:
        command += ["--metal-type", args.metal_type]
    if args.language:
        command += ["--language", args.language]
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


def report(runs: dict) -> None:
    print()
    cpu, metal = runs["cpu"], runs["mps"]
    print(f"Metal is {cpu['seconds'] / metal['seconds']:.2f} x the processor's speed.")
    found = compare(cpu["words"], metal["words"])
    shifts = found["shifts_ms"]
    print(f"The same word in both: {found['same']}")
    if shifts:
        print(f"Start times apart: median {statistics.median(shifts):.0f} ms, "
              f"95 % within {shifts[int(0.95 * (len(shifts) - 1))]} ms, "
              f"most {shifts[-1]} ms; over {MOVED_MS} ms: {found['moved']}")
    print(f"Places where the words differ: {len(found['differences'])}")
    for start, ours, theirs in found["differences"][:SHOWN]:
        print(f"  {int(start // 60)}:{start % 60:04.1f}  cpu: {ours or '-'}"
              f"  |  mps: {theirs or '-'}")
    if len(found["differences"]) > SHOWN:
        print(f"  ... and {len(found['differences']) - SHOWN} more")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Compare local Whisper on the processor and on Metal.")
    parser.add_argument("audio", type=Path)
    parser.add_argument("--minutes", type=float, default=5)
    parser.add_argument("--start", type=float, default=0, help="minutes into the file")
    parser.add_argument("--language", help="for example fi; default: detected")
    parser.add_argument("--model", default="large-v3-turbo")
    parser.add_argument("--metal-type", help="CTranslate2 compute type on Metal, "
                        "for example float32; default: float16")
    parser.add_argument("--device", choices=("cpu", "mps"), help=argparse.SUPPRESS)
    parser.add_argument("--out", help=argparse.SUPPRESS)
    parser.add_argument("--threads", type=int, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.device:
        return run_one(args)

    import ctranslate2  # noqa: PLC0415
    from faster_whisper import download_model  # noqa: PLC0415

    from kuulas import bgjobs  # noqa: PLC0415

    threads = bgjobs.transcription_threads(os.cpu_count())
    print(f"macOS {platform.mac_ver()[0] or '-'} {platform.machine()}, "
          f"CTranslate2 {ctranslate2.__version__}, {args.model}, {threads} threads")
    print("Fetching the model if it is not here yet ...", flush=True)
    download_model(args.model)
    with tempfile.TemporaryDirectory(prefix="kuulas-whisper-metal-") as folder:
        audio = Path(folder) / "excerpt.wav"
        seconds = _excerpt(args.audio.expanduser(), audio, args.start, args.minutes)
        runs = {device: _measure(device, audio, seconds, args, threads)
                for device in ("cpu", "mps")}
    if None in runs.values():
        return 1
    report(runs)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
