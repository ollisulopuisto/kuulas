"""The detached transcription worker (WP79): ``kuulas-worker run <job file>``.

Started by the editor in its own session (``bgjobs.launch_worker``), so it keeps
going when the window, the app or the project is closed. It reads the job file,
runs the engine (local Whisper, Orukeet or TinyASR, or ``colab-transcribe`` through the
WP78 runner), keeps ``<id>.status.json`` current and writes one
``<id>.<media>.words.json`` per media. It never opens the project database or
takes its lock: the editor ingests the results (``Session``).

Cancel: SIGTERM/SIGINT, or the editor's ``<id>.cancel`` file (polled). Both stop
the engine the same way (the Colab runner stops its Colab session). A worker that
is killed or lost with the machine leaves a ``running`` status with a dead pid,
which the editor shows as "interrupted".

Imports only ``bgjobs``, ``transcribe`` and ``colab_transcribe``, never the session.
"""

from __future__ import annotations

import argparse
import collections
import contextlib
import logging
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

from . import (
    bgjobs,
    colab_signin,
    colab_transcribe,
    kept_work,
    local_engines,
    local_tinyasr,
    local_transcription_queue,
    local_whisper,
    offload,
    priority,
    transcribe,
)
from .clock import FLICKS
from .jobs import JobCancelledError
from .messages import KuulasError, t
from .package import write_json_atomic

log = logging.getLogger("kuulas.worker")

#: Status writes are at most this far apart (every one is sync traffic in a
#: Dropbox project); state changes are written at once.
STATUS_INTERVAL_S = 1.0
CANCEL_POLL_S = 0.2
LOG_KEPT = 20


class _Status:
    """``<id>.status.json``, replaced atomically; throttled unless forced."""

    def __init__(self, path: Path, interval: float):
        self.path, self.interval = path, interval
        self.lock = threading.Lock()
        self.data: dict = {"state": "queued", "progress": 0.0, "message": "",
                           "indeterminate": True, "log": [], "pid": os.getpid(),
                           "host": bgjobs._hostname(), "boot": bgjobs.boot_id(),
                           "machine": bgjobs.machine_id(),
                           "started": bgjobs.now_iso(),
                           "finished": None, "error": None}
        self.last = 0.0
        self.dirty = False
        self.lines: collections.deque[str] = collections.deque(maxlen=LOG_KEPT)

    def update(self, *, force: bool = False, **fields) -> None:
        with self.lock:
            self.data.update(fields)
            self.data["log"] = list(self.lines)
            now = time.monotonic()
            if not force and now - self.last < self.interval:
                self.dirty = True  # ``flush_due`` writes it once the interval is up
                return
            self._write(now)

    def _write(self, now: float) -> None:
        self.last, self.dirty = now, False
        try:
            write_json_atomic(self.path, self.data)
        except OSError as e:  # a full disk must not kill a long transcription
            log.warning("cannot write %s: %s", self.path, e)

    def flush_due(self) -> None:
        """Write a change that arrived inside the interval (else the last progress
        line of a quiet engine would never show)."""
        with self.lock:
            if self.dirty and time.monotonic() - self.last >= self.interval:
                self._write(time.monotonic())

    def line(self, message: str) -> None:
        if message:
            self.lines.append(message)


class _KeepAwake:
    """macOS: ``caffeinate -i -m -w <our pid>`` while a job runs, like the recorder's
    (``kuulas_recorder.power``; the editor package may not import the recorder but its
    client, so this is a small copy). ``-w`` ends it with this process, even after a
    SIGKILL. Other systems: nothing yet."""

    def __init__(self) -> None:
        self._proc: subprocess.Popen | None = None

    def start(self) -> None:
        tool = shutil.which("caffeinate") if sys.platform == "darwin" else None
        if tool is None or self._proc is not None:
            return
        try:
            self._proc = subprocess.Popen(  # noqa: S603 - fixed argv, no shell
                [tool, "-i", "-m", "-w", str(os.getpid())], stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError as e:
            log.warning("could not start caffeinate: %s", e)

    def stop(self) -> None:
        proc, self._proc = self._proc, None
        if proc is not None:
            with contextlib.suppress(OSError):
                proc.terminate()


class _Progress:
    """What ``transcribe.local`` calls: ``progress(fraction)``, ``.cancelled`` and
    ``note(text)``, for a time with no fraction to tell (a model is downloaded).
    ``stage(text)`` names the step the fractions after it belong to."""

    def __init__(self, cancel: threading.Event, report: Callable[[float, str], None],
                 note: Callable[[str], None]):
        self._cancel, self._report, self.note = cancel, report, note
        self._stage = ""

    def stage(self, text: str) -> None:
        self._stage = text

    @property
    def cancelled(self) -> bool:
        return self._cancel.is_set()

    def __call__(self, value: float, *_rest, **_kw) -> None:
        self._report(value, self._stage)


def _error(exc: Exception) -> dict:
    if isinstance(exc, KuulasError):
        return {"key": exc.key, "params": exc.params,
                "text": str(t(exc.key, **exc.params))}
    params = {"error": f"{type(exc).__name__}: {exc}"}
    return {"key": "error.job.failed", "params": params,
            "text": str(t("error.job.failed", **params))}


def _write_result(folder: Path, job_id: str, media_id: str, found: dict,
                  language: str) -> None:
    write_json_atomic(bgjobs.result_file(folder, job_id, media_id),
                      bgjobs.words_to_file(found["words"], timing=found["timing"],
                                           language=found.get("language") or language,
                                           rejected=found.get("rejected", 0),
                                           engine=found.get("engine")))


def _stop_if_cancelled(cancel: threading.Event) -> None:
    if cancel.is_set():
        raise JobCancelledError


def _run_engines(job: dict, folder: Path, status: _Status, cancel: threading.Event,
                 local: Callable | None, whisper: Callable | None,
                 colab: Callable | None,
                 tinyasr: Callable | None = None) -> str | None:
    """Run the chosen engine over the job's media and write the result files. Returns the
    id of the align job to run next, when this one queued it."""
    job_id, items = str(job["id"]), job["items"]
    language = job.get("language") or ""
    if job["backend"] == "selftest":
        # ``kuulas --selftest``: proves the worker starts and finishes in this
        # installation; no engine, no audio, no network.
        for item in items:
            _write_result(folder, job_id, item["id"], {"words": [
                {"w": "selftest", "s": 0, "e": FLICKS // 2, "spk": ""}],
                "timing": "whisper", "engine": {"backend": "selftest",
                                                       "tool": "selftest"}}, language)
        return None
    if job["backend"] in ("colab", "colab-align"):
        if colab is None and not colab_signin.signed_in():
            # The sign-in is interactive and this process has no terminal: the editor
            # does it before the job (Colab dialog); say so, do not hang on a prompt.
            raise colab_transcribe.ColabError("error.colab.not_signed_in")
        engine = colab or colab_transcribe.run

        def report(fraction, message="", indeterminate=False):
            status.line(message)
            status.update(progress=max(status.data["progress"], min(1.0, fraction)),
                          message=message, indeterminate=bool(indeterminate),
                          updated=bgjobs.now_iso())

        params = {"model": job.get("model"), "language": job.get("language")}
        # What is run comes from this user's own settings, never from the job file: the
        # job lies in the project folder, and a project can come from anyone.
        settings = colab_transcribe.resolve_settings(colab_transcribe.load_settings())
        asked = job.get("settings")
        settings["align"] = isinstance(asked, dict) and asked.get("align") is True
        # A selected cloud job must not inherit a local backend from the environment
        # or old settings. Append last so argparse selects this authoritative route.
        settings["extra_args"] = [*settings["extra_args"], "--backend", "colab"]
        # WP88 (owner, 2026-12-16: the transcript as soon as possible, exact word starts
        # afterwards): with the correction on, transcribe without it first, then an align
        # job of its own runs --align-only on the same Colab session.
        if job["backend"] == "colab-align":
            params.update(mode="align", fast_files={
                i["id"]: str(bgjobs.fast_file(folder, job_id, i["id"])) for i in items})
        elif settings["align"]:
            params["mode"] = "fast"
        found = engine(items, params, settings, report, cancel)
        _stop_if_cancelled(cancel)
        provenance = {"backend": "colab", "tool": "whisper",
                      "model": job.get("model"), "language": language or None}
        for item in items:
            result = dict(found["results"][item["id"]])
            result["engine"] = provenance
            _write_result(folder, job_id, item["id"], result, language)
        return _queue_align(job, folder) if params.get("mode") == "fast" else None
    # A job file with no engine predates the selector (local_engines.LEGACY); new Session
    # jobs persist the explicit local_engine value.
    tool = local_engines.of_job(job)
    use_whisper = tool == "whisper"
    engine = {"whisper": whisper or local_whisper.local,
              "orukeet": local or transcribe.local,
              "tinyasr": tinyasr or local_tinyasr.local}[tool]
    model = job.get("model") or local_engines.MODELS[tool]
    for index, item in enumerate(items):
        status.update(force=True, current=item["id"])

        def share(fraction, stage="", index=index, name=item["name"]):
            status.update(progress=max(status.data["progress"], min(
                1.0, (index + min(1.0, max(0.0, fraction))) / len(items))),
                indeterminate=False, message=f"[{index + 1}/{len(items)}] {name}"
                + (f" · {stage}" if stage else ""))

        def note(text):
            status.update(indeterminate=True, message=text)

        memory_options = ({"allow_low_memory": True}
                          if job.get("allow_low_memory") is True else {})
        provenance = {"backend": "local", "tool": tool,
                      "model": model, "language": job.get("language")}
        kept = (kept_work.of(item["id"], item["path"], model, job.get("language"))
                if use_whisper else None)
        try:
            words = engine(item["path"], model=model,
                           language=job.get("language"),
                           progress=_Progress(cancel, share, note),
                           cpu_threads=job.get("cpu_threads"), **memory_options,
                           **({"kept": kept} if kept else {}))
            _stop_if_cancelled(cancel)
        except JobCancelledError:
            raw = kept.raw() if kept else None
            # The text is whole, only its times are not corrected. Not over a transcript
            # there was: a stopped rerun may be one that was regretted.
            if raw and (job.get("previous") or {}).get(item["id"]) is None:
                _write_result(folder, job_id, item["id"], {
                    "words": local_whisper.stored(
                        [word for segment in raw for word in segment["words"]]),
                    "timing": "whisper", "engine": provenance}, language)
            raise
        timing = "ctc-v1" if use_whisper else tool
        _write_result(folder, job_id, item["id"], {"words": words, "timing": timing,
                                                   "engine": provenance}, language)
        if kept:
            kept.discard()
    return None


def _queue_align(job: dict, folder: Path) -> str:
    """Create the align job that follows a fast Colab job (WP88), with a copy of each
    fast result: the editor takes in and deletes the fast job's own files."""
    job_id = str(job["id"])
    follow = bgjobs.create_job(
        folder, backend="colab-align", items=job["items"],
        previous={i["id"]: None for i in job["items"]}, names=job.get("names") or [],
        model=job.get("model"), language=job.get("language"),
        settings=job.get("settings"), after=job_id)
    for item in job["items"]:
        data = bgjobs.read_json(bgjobs.result_file(folder, job_id, item["id"]))
        write_json_atomic(bgjobs.fast_file(folder, follow, item["id"]), data or {})
    return follow


def run_job(job_path: Path | str, *, local: Callable | None = None,
            whisper: Callable | None = None,
            colab: Callable | None = None, tinyasr: Callable | None = None,
            status_interval: float = STATUS_INTERVAL_S,
            cancel: threading.Event | None = None, keep_awake=None) -> str:
    """Run the job to its end and return the final state (``completed``, ``failed``
    or ``cancelled``). Engine arguments replace their backends (tests)."""
    job_path = Path(job_path)
    job = bgjobs.read_json(job_path)
    if job is None:
        raise bgjobs.BackgroundJobError("error.transcribe.bad_job", path=str(job_path))
    folder, job_id = job_path.parent.parent, str(job["id"])
    cancel = cancel or threading.Event()
    status = _Status(bgjobs.status_file(folder, job_id), status_interval)
    stop_watch = threading.Event()

    def cancel_requested() -> bool:
        # Only look, do not take: the request file is deleted once the job has
        # actually stopped, so a crash before that cannot lose it (review on
        # #238).
        return bgjobs.cancel_file(folder, job_id).exists()

    def watch() -> None:
        while not stop_watch.wait(CANCEL_POLL_S):
            status.flush_due()
            if cancel_requested():
                cancel.set()

    watcher = threading.Thread(target=watch, daemon=True, name="kuulas-cancel-watch")
    if keep_awake is not None:
        keep_awake.start()
    status.update(force=True, state="queued" if job["backend"] == "local" else "running")
    watcher.start()
    follow = None
    final, fields = "completed", {"progress": 1.0, "message": ""}
    try:
        if cancel_requested():
            cancel.set()
        _stop_if_cancelled(cancel)
        if job["backend"] == "local":
            status.update(force=True, message=str(t("job.transcribe.waiting_local")))
            with local_transcription_queue.slot(cancel):
                status.update(force=True, state="running", message="")
                kept_work.sweep()
                _run_engines(job, folder, status, cancel, local, whisper, colab,
                             tinyasr)
        else:
            follow = _run_engines(job, folder, status, cancel, local, whisper, colab,
                                  tinyasr)
    except JobCancelledError:
        final, fields = "cancelled", {}
    except Exception as exc:
        log.exception("job %s failed", job_id)
        final, fields = "failed", {"error": _error(exc)}
    finally:
        stop_watch.set()
        if keep_awake is not None:
            keep_awake.stop()
    status.update(force=True, state=final, indeterminate=False, current=None,
                  finished=bgjobs.now_iso(), **fields)
    # The job stopped (one way or another): take the stop request now.
    bgjobs.acknowledge_cancel(folder, job_id)
    if final == "completed" and follow is not None:
        # The align job this fast run queued goes on in this process, after the fast words
        # are marked done so the editor can show them meanwhile. Only that one: another
        # job in the folder that says it follows this one may be the sender's, with a path
        # of their choice.
        run_job(bgjobs.job_file(folder, follow), colab=colab,
                status_interval=status_interval, keep_awake=keep_awake)
    return final


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="kuulas-worker")
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="run one transcription job file")
    run.add_argument("job_file")
    args = parser.parse_args(argv)
    # Background work, like the analysis worker: the editor, the playback and the rest of
    # the computer come first (owner, 2026-12-11: "my computer is practically stuck").
    # Its alignment subprocess inherits the level.
    priority.lower_this_process(darwin_background=False, nice=offload.WORKER_NICE)
    cancel = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: cancel.set())
    with contextlib.suppress(AttributeError):
        signal.signal(signal.SIGHUP, signal.SIG_IGN)  # closing a terminal is not cancel
    state = run_job(args.job_file, cancel=cancel, keep_awake=_KeepAwake())
    return 1 if state == "failed" else 0


if __name__ == "__main__":
    sys.exit(main())
