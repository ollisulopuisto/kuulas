"""Transcription as a detached background job (WP79): the job files.

A job is a few files in ``<project>.kuulas/jobs/``, so it lives with the project
and outlives the editor:

* ``<id>.json``: what to do (written once, before anything starts): backend,
  audio paths as resolved, model, language, whether Colab corrects the word
  starts, the host that owns it and the transcript revision each media had at
  submit. Never the Colab command: this file travels with the project, so the
  worker takes the command from this user's own settings
  (``colab_transcribe.settings_for_job``).
* ``<id>.status.json``: the worker's own progress, replaced atomically. Its
  ``host``, ``machine``, ``pid`` and ``boot`` say who runs it; a
  ``queued``/``running`` job whose boot token is not this machine's current one
  is ``interrupted``, because a rebooted machine can reuse the pid for an
  unrelated process.
* ``<id>.<media>.words.json``: the result per media, in the Colab contract's
  shape (``colab_transcribe.read_words_json`` reads it strictly). The worker
  never opens the project database; the editor ingests (``Session``).
* ``<id>.<media>.fast.json`` (an align job only, WP88): the fast result the job
  corrects, so the editor can carry the user's corrections over.

The editor also writes ``<id>.cancel`` (a request the worker polls; a file and
not a signal, so it works the same for every launcher and never needs a pid)
and ``<id>.ingested.json`` (which media were added, which found a newer
transcript). Nothing here imports the editor session; the worker imports this
module and ``colab_transcribe`` only.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import secrets
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import toolpath
from .clock import FLICKS
from .messages import KuulasError, t
from .package import _hostname, write_json_atomic
from .processes import boot_id, machine_id, pid_alive, process_command_line

log = logging.getLogger("kuulas.bgjobs")

JOBS_DIR = "jobs"
VERSION = 1
#: A queued job whose worker never wrote its pid is called interrupted after this
#: long (the launch itself failed or the machine went down at once).
QUEUED_GRACE_S = 60
_SAFE = re.compile(r"[A-Za-z0-9._-]+")
FINISHED = frozenset({"completed", "failed", "cancelled", "interrupted"})


class BackgroundJobError(KuulasError, RuntimeError):
    """A background job could not be started or changed (a message key)."""


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse(text: object) -> datetime | None:
    try:
        return datetime.strptime(str(text), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
    except ValueError:
        return None


def jobs_dir(folder: Path | str) -> Path:
    return Path(folder) / JOBS_DIR


def _same_host(a: object, b: object) -> bool:
    """Do two recorded hostnames name the same computer?

    macOS reports one Mac as ``name`` and ``name.local`` (and the case varies with
    the network), so an exact string compare made the owner's own jobs "foreign":
    shown as running on his computer, refusing to cancel or restart. Differences
    of case and of one trailing ``.local`` are the same machine; anything more is
    not (two Macs sharing a Dropbox project must keep their own jobs).
    """
    if not isinstance(a, str) or not isinstance(b, str) or not a or not b:
        return False

    def norm(host: str) -> str:
        host = host.strip().lower()
        return host[:-6] if host.endswith(".local") else host

    return norm(a) == norm(b)


def job_is_mine(job: dict) -> bool:
    """Does this machine own the job?

    A recorded machine token decides when both sides have one: hostnames lie in
    both directions (one Mac is ``name`` and ``name.local``; two Macs can also
    collide under exactly those spellings, and normalization alone would hand
    each the other's jobs). When the job names its machine but the local probe
    fails, ownership is unproven and the job is foreign until the probe
    recovers; falling back to a collidable hostname would hand control to the
    wrong computer. The hostname compare is the fallback only for jobs written
    before the token existed.
    """
    recorded = job.get("machine")
    if isinstance(recorded, str):
        current = machine_id()
        return current is not None and recorded == current
    return _same_host(job.get("host"), _hostname())


def _boot_from_an_earlier_boot(recorded: object, current: str | None) -> bool:
    """Does a recorded boot token prove a reboot? Only a comparable token can:
    the short-lived ``linux-<btime>`` form was a wall clock that moved with clock
    sync, so it proves nothing and falls back to the pid check."""
    if not isinstance(recorded, str) or current is None:
        return False
    if re.fullmatch(r"linux-\d+", recorded):  # the unreleased btime form
        return False
    return recorded != current


def _job_path(folder: Path | str, job_id: str, suffix: str) -> Path:
    # IDs reach both path joins and a cleanup glob. Separators and glob syntax
    # are never valid IDs, including Windows separators on a Unix server.
    if (not isinstance(job_id, str) or not _SAFE.fullmatch(job_id)
            or job_id in {".", ".."}):
        raise BackgroundJobError("error.server.bad_request", detail="job id")
    root = jobs_dir(folder)
    base_dir = os.path.realpath(root)
    fullpath = os.path.normpath(os.path.join(base_dir, f"{job_id}{suffix}"))
    if not fullpath.startswith(base_dir + os.sep):
        raise BackgroundJobError("error.server.bad_request", detail="job path")
    path = Path(fullpath)
    if path.is_symlink() or path.resolve().parent != Path(base_dir):
        raise BackgroundJobError("error.server.bad_request", detail="job path")
    return path


def job_file(folder: Path | str, job_id: str) -> Path:
    return _job_path(folder, job_id, ".json")


def status_file(folder: Path | str, job_id: str) -> Path:
    return _job_path(folder, job_id, ".status.json")


def cancel_file(folder: Path | str, job_id: str) -> Path:
    return _job_path(folder, job_id, ".cancel")


def marker_file(folder: Path | str, job_id: str) -> Path:
    return _job_path(folder, job_id, ".ingested.json")


def result_file(folder: Path | str, job_id: str, media_id: str) -> Path:
    if not _SAFE.fullmatch(media_id):
        raise BackgroundJobError("error.server.bad_request", detail="media id")
    return _job_path(folder, job_id, f".{media_id}.words.json")


def fast_file(folder: Path | str, job_id: str, media_id: str) -> Path:
    """An align job's input (WP88): the fast result it corrects, kept until the
    aligned words are in, so the editor can line up the user's corrections."""
    if not _SAFE.fullmatch(media_id):
        raise BackgroundJobError("error.server.bad_request", detail="media id")
    return _job_path(folder, job_id, f".{media_id}.fast.json")


def read_json(path: Path) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def create_job(folder: Path | str, *, backend: str, items: list[dict],
               previous: dict, names: list[str], model: str | None,
               language: str | None, settings: dict | None,
               cpu_threads: int | None = None, forced: bool = False,
               allow_low_memory: bool = False,
               local_engine: str | None = None, after: str | None = None) -> str:
    """Write the job file and an initial ``queued`` status; returns the id. Nothing
    runs yet: ``launch_worker`` does that."""
    job_id = secrets.token_hex(8)
    jobs_dir(folder).mkdir(parents=True, exist_ok=True)
    write_json_atomic(job_file(folder, job_id), {
        "version": VERSION, "id": job_id, "backend": backend,
        "items": [{"id": i["id"], "name": i["name"], "path": str(i["path"])}
                  for i in items],
        "names": names, "model": model, "language": language,
        "settings": settings, "cpu_threads": cpu_threads,
        "local_engine": local_engine,
        "previous": previous, "forced": forced,
        "allow_low_memory": bool(allow_low_memory),
        # An align job (WP88) names the fast job it follows.
        **({"after": after} if after else {}),
        "host": _hostname(),
        "machine": machine_id(), "created": now_iso()})
    write_json_atomic(status_file(folder, job_id), {
        "state": "queued", "progress": 0.0, "message": "", "indeterminate": True,
        "log": [], "pid": None, "host": _hostname(), "boot": boot_id(),
        "machine": machine_id(), "finished": None})
    return job_id


def job_ids(folder: Path | str) -> list[str]:
    """The ids of the jobs in the project, oldest first."""
    try:
        files = list(jobs_dir(folder).glob("*.json"))
    except OSError:
        return []
    found = []
    for path in files:
        name = path.name
        if path.is_symlink() or not _SAFE.fullmatch(name[:-5]):
            continue
        if name.endswith((".status.json", ".ingested.json", ".words.json",
                          ".fast.json")):
            continue
        data = read_json(path)
        if data and data.get("id") == name[:-5]:
            found.append((str(data.get("created", "")), name[:-5]))
    return [job_id for _, job_id in sorted(found)]


#: What names the worker in its command line, alongside the job file's own
#: name. Two launch forms exist: the app spawns
#: ``-m kuulas.transcribe_worker run <job file>``; the installed console
#: script runs as ``kuulas-worker run <job file>``.
_WORKER_MARKS = ("transcribe_worker", "kuulas-worker")


def _mentions(cmdline: str, token: str) -> bool:
    """``token`` as its own word in ``cmdline``: bounded by the string's ends
    or by a character no path, module or file name continues with. A bare
    substring test would take a longer lookalike id or name for the thing
    itself (review on 1885688)."""
    i = cmdline.find(token)
    while i != -1:
        before = i == 0 or not (cmdline[i - 1].isalnum() or cmdline[i - 1] in "_-")
        end = i + len(token)
        after = end == len(cmdline) or not (
            cmdline[end].isalnum() or cmdline[end] in "_-.")
        if before and after:
            return True
        i = cmdline.find(token, i + 1)
    return False


def _worker_alive(job_id: str, pid: object) -> bool:
    """Is ``pid`` this job's live worker?

    A bare pid only says SOME process runs: within one boot a dead worker's
    number is handed to an unrelated process, and a stored ``running`` then
    never reconciles (owner report 2026-11-18: a run the Colab timeout killed
    still showed as transcribing after the app closed and restarted). A live
    pid must also NAME this worker (either launch form) and this job's own
    file, each as its own word. An unreadable command line
    keeps the pid's own answer - an uninspectable process is not proven dead -
    and so does a probe the OS cannot answer at all."""
    if not isinstance(pid, int) or isinstance(pid, bool):
        return False
    alive = pid_alive(pid)
    if alive is False:
        return False
    if alive is None:
        return True
    cmdline = process_command_line(pid)
    if cmdline is None:
        return True
    return any(_mentions(cmdline, mark) for mark in _WORKER_MARKS) \
        and _mentions(cmdline, f"{job_id}.json")


def _error_of(error: object) -> dict | None:
    if not isinstance(error, dict) or not isinstance(error.get("key"), str):
        return None
    params = error.get("params") if isinstance(error.get("params"), dict) else {}
    try:
        text = str(t(error["key"], **params))
    except Exception:  # noqa: BLE001 - a key from a newer version: show it as is
        text = str(error.get("text") or error["key"])
    return {"key": error["key"], "params": params, "text": text}


#: Cores a local transcription leaves for the editor, the playback and the rest of
#: the computer (owner, 2026-12-11: with every core taken it was "practically stuck").
SPARE_CORES = 2


def transcription_threads(cores: int | None) -> int:
    """The engine's CPU threads on a computer with ``cores`` cores: all but
    ``SPARE_CORES``, never fewer than one."""
    return max(1, (cores or 1) - SPARE_CORES)


def describe(folder: Path | str, job_id: str) -> dict | None:
    """The job as ``/api/jobs`` lists it, or None when its job file is gone.
    ``state`` is the worker's, except that a ``queued``/``running`` job on this
    host whose worker is gone is ``interrupted`` (killed, logout, reboot);
    ``foreign`` marks a job another computer owns (it is shown, not run)."""
    job = read_json(job_file(folder, job_id))
    if job is None:
        return None
    status = read_json(status_file(folder, job_id)) or {}
    mine = job_is_mine(job)
    state = status.get("state") if isinstance(status.get("state"), str) else "queued"
    error = _error_of(status.get("error"))
    if state in {"queued", "running"} and mine:
        pid = status.get("pid")
        created = _parse(job.get("created"))
        old = created is not None and (
            datetime.now(UTC) - created).total_seconds() > QUEUED_GRACE_S
        if (_boot_from_an_earlier_boot(status.get("boot"), boot_id())
                or (isinstance(pid, int) and not _worker_alive(job_id, pid))
                or (pid is None and old)):
            # The worker is gone (killed, logout, reboot). A bare pid cannot say so:
            # the number may belong to an unrelated process, after a reboot or a
            # recycle within the same boot.
            state = "interrupted"
            error = _error_of({"key": "error.transcribe.interrupted"})
    marker = read_json(marker_file(folder, job_id)) or {}
    outcome = marker.get("media") if isinstance(marker.get("media"), dict) else {}
    if state == "completed" and len(outcome) >= len(job.get("items", [])) > 0 \
            and any(v != "added" for v in outcome.values()):
        # Finished, but some results were not stored (a newer transcript, a bad file).
        state = "failed"
        error = _error_of({"key": "error.transcribe.changed"})
    names = ", ".join(job.get("names") or [])
    key = {"colab": "job.transcribe_colab", "colab-align": "job.align_colab"}.get(
        str(job.get("backend")), "job.transcribe")
    progress = status.get("progress")
    return {"id": job_id, "kind": "transcribe", "title": str(t(key, names=names,
                                                               name=names)),
            "backend": job.get("backend"), "state": state,
            "media": [i["id"] for i in job.get("items", []) if "id" in i],
            "progress": float(progress) if isinstance(progress, int | float) else 0.0,
            "message": str(status.get("message") or ""),
            # The recording the worker is on; the job's others wait or are done.
            "current": status.get("current") if state in {"queued", "running"}
            and isinstance(status.get("current"), str) else None,
            "indeterminate": bool(status.get("indeterminate")),
            # When the Colab tool last said anything (Colab jobs), for "last update".
            "updated": status.get("updated") if isinstance(status.get("updated"), str)
            else None,
            "remaining_seconds": None, "error": error, "foreign": not mine,
            "host": job.get("host"), "background": True}


def request_cancel(folder: Path | str, job_id: str) -> None:
    """Ask the worker to stop (it polls for this file). A job nobody is running
    is marked cancelled at once. Another computer's job can be cancelled too
    (owner, 2026-11-19: a job he could never stop from his own machine is a
    bug): the request file reaches the remote worker over the synced project,
    and the status is marked cancelled here, so a machine that never comes back
    stops showing the job as running forever. Restarting stays refused there."""
    info = describe(folder, job_id)
    if info is None:
        return
    if info["state"] == "interrupted":
        status = read_json(status_file(folder, job_id)) or {}
        write_json_atomic(status_file(folder, job_id), {
            **status, "state": "cancelled", "finished": now_iso(), "error": None})
        return
    if info["state"] in {"queued", "running"}:
        cancel_file(folder, job_id).write_text("cancel\n", encoding="utf-8")
        if info["foreign"]:
            # The remote worker may never answer (asleep, sold, off the sync):
            # do not let its last write pin this machine's view at "running".
            status = read_json(status_file(folder, job_id)) or {}
            write_json_atomic(status_file(folder, job_id), {
                **status, "state": "cancelled", "finished": now_iso(),
                "error": None})


def remove_files(folder: Path | str, job_id: str, *, keep_cancel: bool = False) -> None:
    """Delete every file of the job (dismissing it, or after its results are in).
    ``keep_cancel`` leaves the stop request standing: dismissing another
    computer's cancelled job here must not erase a request its worker has not
    seen yet (the project sync may be paused), or it keeps transcribing. The
    remote worker deletes the file once it has stopped
    (``acknowledge_cancel``), so the tombstone cleans itself up."""
    _job_path(folder, job_id, ".json")  # validate before interpolating the glob
    root = jobs_dir(folder)
    base_dir = os.path.realpath(root)
    for path in root.glob(f"{job_id}.*"):
        # By name: cancel_file resolves symlinks, the glob does not (Devin
        # review on dc87648b). The id is already validated glob-safe above.
        if keep_cancel and path.name == f"{job_id}.cancel":
            continue
        if os.path.realpath(path.parent) == base_dir:
            with contextlib.suppress(OSError):
                path.unlink()


def acknowledge_cancel(folder: Path | str, job_id: str) -> None:
    """Delete the stop request once the job has actually stopped: a crash
    before that must not lose it (review on #238). The request is kept by a
    dismissal on another computer until this, so it still reaches a worker
    whose project sync was paused (Devin review on #238)."""
    with contextlib.suppress(OSError):
        cancel_file(folder, job_id).unlink()


def worker_argv(path: Path | str) -> list[str]:
    """The command that runs the worker on a job file: ``<sys.executable> -m
    kuulas.transcribe_worker run <file>``. In the Briefcase app ``sys.executable`` is the
    bundle's launcher, which always runs ``python -m kuulas`` with the arguments it is
    given, so ``bundle.main`` hands these on to the worker (as it does for the recorder);
    from a checkout it is the interpreter and ``-m`` is plain Python."""
    return [sys.executable, "-m", "kuulas.transcribe_worker", "run", str(path)]


def start_worker_process(path: Path | str) -> None:
    """Start the worker on the job file, detached in its own session, so it keeps going
    when the editor window, the app or the project is closed. Nothing waits for it."""
    subprocess.Popen(  # noqa: S603 - our own module, fixed argv
        worker_argv(path), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, start_new_session=True, close_fds=True,
        env=toolpath.tool_env())


def launch_worker(path: Path | str) -> None:
    """What the editor calls to run a job. Tests replace this function (so no test
    starts a process by accident); ``start_worker_process`` is the real one."""
    start_worker_process(path)


def words_to_file(words: list[dict], *, timing: str, language: str,
                  rejected: int = 0, engine: dict | None = None) -> dict[str, Any]:
    """The Colab contract's shape (seconds) from stored words (flicks)."""
    doc: dict[str, Any] = {
        "version": 1, "timing": timing, "language": language,
        # ``i`` (an aligned word's index in the fast file, WP88) rides along.
        "words": [{"w": w["w"], "s": w["s"] / FLICKS, "e": w["e"] / FLICKS,
                   **({"i": w["i"]} if "i" in w else {})} for w in words]}
    if rejected:
        doc["rejected"] = rejected
    if engine:
        doc["engine"] = engine
    return doc
