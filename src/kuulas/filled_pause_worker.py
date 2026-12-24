# /// script
# requires-python = "==3.13.*"
# dependencies = [
#   "torch==2.8.0",
#   "transformers==5.27.1",
#   "safetensors==0.8.0",
#   "numpy==2.4.2",
#   "soundfile==0.14.0",
#   "soxr==1.1.0",
#   "certifi==2026.10.23",
# ]
# ///
"""The helper process that finds filled pauses (uhms) in recordings.

Standalone on purpose, like ``orukeet_live_worker``: ``filled_pauses`` runs this file by
path in an environment of its own that has torch, so it must not import kuulas. The
versions and checksums are in ``filled_pause_worker.py.lock``, renewed with
``uv lock --script``. Two operations::

    install <folder> <revision>               download, verify, store at half precision
    detect <folder> <manifest.json> <out>     {"files": {id: path}} in,
                                              {id: {"events": [[start, end]]}} out

Progress goes to stdout as ``{"progress": 0..1}`` lines; anything else printed is a log.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

import numpy as np

REPO = "https://huggingface.co/classla/wav2vecbert2-filledPause/resolve"
SHA256 = "ce45cba63a78291b87bc881efb999a5b6fa690c582a849bd0b146c77c0e07a00"
CONFIGS = ("config.json", "preprocessor_config.json")
RECEIPT = "installation.json"

#: The rate the model hears, and its frames per second (20 ms each).
RATE = 16000
FPS = 50
#: The model was trained on pieces of at most 30 s.
WINDOW_S = 30
#: Each window's first and last seconds are taken from its neighbour, where they have
#: context on both sides.
EDGE_S = 2
THRESHOLD = 0.5
#: A window with no sample above this (-80 dBFS) is not worth listening to: a platform
#: that writes pauses as zeros, or the part of an excerpt that was not copied.
SILENT = 1e-4


def download(url: str, target: Path, sha256: str, progress) -> None:
    """``url`` into ``target``, refused (and removed) unless its SHA-256 matches."""
    try:
        found = _fetch(url, target, progress)
    except BaseException:
        target.unlink(missing_ok=True)
        raise
    if found != sha256:
        target.unlink()
        raise ValueError("error.filled_pauses.checksum")


def _fetch(url: str, target: Path, progress) -> str:
    """``url`` into ``target``; returns the SHA-256 of what came."""
    digest = hashlib.sha256()
    # A pinned https address (a file address in the tests), never user input.
    with (urllib.request.urlopen(url, timeout=60, context=_tls()) as source,  # noqa: S310
          target.open("wb") as out):
        total = int(source.headers.get("Content-Length") or 0)
        done = 0
        while chunk := source.read(1 << 20):
            out.write(chunk)
            digest.update(chunk)
            done += len(chunk)
            progress(done / total if total else 0.0)
    return digest.hexdigest()


def install(folder: Path, revision: str) -> None:
    """The model in ``folder``, at half precision: half the disk and memory (2.4 GB
    instead of 4.8), and on 20 minutes of Finnish it found the same 77 pauses as the full
    one. The receipt is written last, so half an installation is never taken for one."""
    import torch  # noqa: PLC0415 - the helper environment only
    from safetensors.torch import load_file, save_file  # noqa: PLC0415

    folder.mkdir(parents=True, exist_ok=True)
    (folder / RECEIPT).unlink(missing_ok=True)
    full, half = folder / "full.part", folder / "half.part"
    try:
        _progress(0.0)
        download(f"{REPO}/{revision}/model.safetensors", full, SHA256,
                 _every_percent(lambda x: _progress(0.95 * x)))
        for name in CONFIGS:
            with urllib.request.urlopen(f"{REPO}/{revision}/{name}",  # noqa: S310 - pinned
                                        timeout=60, context=_tls()) as source:
                (folder / name).write_bytes(source.read())
        weights = {k: v.to(torch.float16) if v.is_floating_point() else v
                   for k, v in load_file(full).items()}
        save_file(weights, half, metadata={"format": "pt"})
        model = folder / "model.safetensors"
        half.replace(model)
    finally:
        full.unlink(missing_ok=True)
        half.unlink(missing_ok=True)
    (folder / RECEIPT).write_text(json.dumps(
        {"revision": revision, "bytes": model.stat().st_size}), encoding="utf-8")
    _progress(1.0)


def stitch(seconds: float, infer) -> np.ndarray:
    """The probability per frame over the whole file. ``infer(start_s, length_s)`` gives
    one window's frames; windows overlap by twice ``EDGE_S``."""
    out = np.zeros(int(seconds * FPS), dtype=np.float32)
    step = WINDOW_S - 2 * EDGE_S
    at = 0
    while at * FPS < len(out):
        first = max(0, at - EDGE_S)
        part = np.asarray(infer(first, min(WINDOW_S, seconds - first)))
        last = first + WINDOW_S >= seconds
        end = len(out) if last else min(len(out), (at + step) * FPS)
        piece = part[(at - first) * FPS:end - first * FPS]
        out[at * FPS:at * FPS + len(piece)] = piece
        if last:
            break
        at += step
    return out


def events(probs: np.ndarray) -> list[list[float]]:
    """``[start, end]`` in seconds of each run of frames above ``THRESHOLD``."""
    on = np.flatnonzero(np.diff(np.concatenate(([0], probs > THRESHOLD, [0]))))
    return [[round(a / FPS, 3), round(b / FPS, 3)]
            for a, b in zip(on[::2].tolist(), on[1::2].tolist(), strict=True)]


class Detector:
    def __init__(self, folder: Path):
        import torch  # noqa: PLC0415 - the helper environment only
        from transformers import (  # noqa: PLC0415
            AutoFeatureExtractor,
            Wav2Vec2BertForAudioFrameClassification,
        )

        self.torch = torch
        self.device = "mps" if torch.backends.mps.is_available() else "cpu"
        # Half precision is slow or missing for some operations on a CPU.
        self.dtype = torch.float16 if self.device == "mps" else torch.float32
        self.extract = AutoFeatureExtractor.from_pretrained(folder)
        self.model = Wav2Vec2BertForAudioFrameClassification.from_pretrained(
            folder, use_safetensors=True, dtype=self.dtype).eval().to(self.device)

    def __call__(self, samples: np.ndarray) -> np.ndarray:
        inputs = {k: (v.to(self.dtype) if v.is_floating_point() else v).to(self.device)
                  for k, v in self.extract([samples], sampling_rate=RATE,
                                           return_tensors="pt").items()}
        with self.torch.inference_mode():
            logits = self.model(**inputs).logits
        return logits.float().softmax(-1)[0, :, 1].cpu().numpy()


def listen(path: str, detector, progress) -> list[list[float]]:
    """The filled pauses of one file, read a window at a time (hours fit in memory)."""
    import soundfile as sf  # noqa: PLC0415 - not needed to install
    import soxr  # noqa: PLC0415

    with sf.SoundFile(path) as file:
        rate, seconds = file.samplerate, file.frames / file.samplerate

        def infer(start: float, length: float) -> np.ndarray:
            file.seek(round(start * rate))
            audio = file.read(round(length * rate), dtype="float32", always_2d=True)
            progress((start + length) / seconds)
            mono = audio.mean(axis=1)
            frames = int(length * FPS)
            # Under half a second there is nothing the model can judge.
            if mono.size < rate // 2 or np.abs(mono).max() < SILENT:
                return np.zeros(frames, dtype=np.float32)
            if rate != RATE:
                mono = soxr.resample(mono, rate, RATE, quality="HQ")
            return detector(mono)

        return events(stitch(seconds, infer))


def detect(folder: Path, manifest: Path, out: Path) -> None:
    """Every file of the manifest; a file that cannot be read costs only itself."""
    files = json.loads(manifest.read_text(encoding="utf-8"))["files"]
    detector = Detector(folder)
    found: dict[str, dict] = {}
    for index, (media, path) in enumerate(files.items()):
        report = _every_percent(lambda x, i=index: _progress((i + x) / len(files)))
        try:
            found[media] = {"events": listen(path, detector, report)}
        except (OSError, RuntimeError, ValueError) as error:
            print(f"{media}: {error}", flush=True)
            found[media] = {"error": str(error)}
    out.write_text(json.dumps(found), encoding="utf-8")


def _tls():
    """Trust from certifi: a Python that uv manages has no system certificates."""
    import ssl  # noqa: PLC0415

    import certifi  # noqa: PLC0415

    return ssl.create_default_context(cafile=certifi.where())


def _progress(value: float) -> None:
    print(json.dumps({"progress": round(min(1.0, value), 4)}), flush=True)


def _every_percent(report):
    """``report`` called at most once per whole percent."""
    last = [-1]

    def step(value: float) -> None:
        percent = int(value * 100)
        if percent != last[0]:
            last[0] = percent
            report(value)

    return step


def main(args: list[str]) -> int:
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
    operation, folder, *rest = args
    if operation == "install":
        install(Path(folder), rest[0])
    elif operation == "detect":
        detect(Path(folder), Path(rest[0]), Path(rest[1]))
    else:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
