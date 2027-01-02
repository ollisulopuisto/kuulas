"""Transcription as a detached background job, the editor side (WP79).

The worker runs inline in a thread here (conftest) with a fake engine: no Colab, no
audio decoding. The detached process itself is tested in test_transcribe_worker.py."""

import re
import subprocess
import sys
import threading
import time
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from kuulas import bgjobs, ops
from kuulas.clock import FLICKS
from kuulas.messages import t
from kuulas.server import create_app
from kuulas.session import Session
from kuulas.transcribe_worker import run_job

RATE = 48000


class Engine:
    def status(self):
        return {"playing": False, "position": 0, "until": None, "notices": []}


def fake_local(path, model="small", language=None, progress=None, **kwargs):
    return [{"w": Path(str(path)).stem, "s": FLICKS // 4, "e": FLICKS // 2, "spk": ""}]


@pytest.fixture(autouse=True)
def engine(monkeypatch):
    monkeypatch.setattr("kuulas.transcribe.local", fake_local)
    monkeypatch.setattr(Session, "BACKGROUND_POLL_S", 0.05)


def build(tmp_path):
    s = Session(tmp_path / "Episode.kuulas")
    src = tmp_path / "src"
    src.mkdir(exist_ok=True)
    paths = []
    for i, name in enumerate(("Olli", "Maija")):
        audio = (np.random.default_rng(i).standard_normal(RATE) * 0.1).astype(np.float32)
        sf.write(src / f"{name}.wav", audio, RATE, subtype="PCM_16")
        paths.append(str(src / f"{name}.wav"))
    s.import_media(paths)
    return s


@pytest.fixture(params=[False, True], ids=["import-order", "reverse-library-order"])
def session(tmp_path, request):
    s = build(tmp_path)
    # A library can list files differently from the import request. Exercise
    # both orders on every workflow test instead of relying on clock precision.
    names = ("Maija.wav", "Olli.wav") if request.param else ("Olli.wav", "Maija.wav")
    for index, name in enumerate(names):
        s.history.db.execute("update media set added_utc=? where name=?",
                             (f"2026-01-01T00:00:0{index}Z", name))
    s.history.db.commit()
    s.history._composed = None
    yield s
    s.close()


def ids(session):
    # The media library is ordered by timestamp and then content ID, not by
    # import order. Resolve the fixture's names instead, including when two
    # imports have the same timestamp on a fast filesystem.
    by_name = {m.name: m.id for m in session.state.media}
    return [by_name[name] for name in ("Olli.wav", "Maija.wav")]


def wait(check, timeout=30):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        got = check()
        if got:
            return got
        time.sleep(0.02)
    raise AssertionError("condition not reached")


class Holder:
    """Submit but do not run while ``hold``: the test plays the worker itself."""

    hold = True

    def __call__(self, path):
        if not self.hold:
            threading.Thread(target=run_job, args=(path,),
                             kwargs={"status_interval": 0}, daemon=True).start()


def hold_worker(monkeypatch):
    holder = Holder()
    monkeypatch.setattr(bgjobs, "launch_worker", holder)
    return holder


def test_transcribe_writes_a_job_file_in_the_project(session, monkeypatch):
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), "small", "fi", local_engine="orukeet")
    job = bgjobs.read_json(bgjobs.job_file(session.package.path, job_id))
    assert job["backend"] == "local"
    assert job["model"] == "small"
    assert job["language"] == "fi"
    assert job["host"]
    assert [i["id"] for i in job["items"]] == ids(session)
    assert set(job["previous"]) == set(ids(session))
    assert session.background_jobs()[0]["state"] == "queued"


def test_a_finished_transcript_is_added_automatically_with_a_notice(session):
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")

    notices = []

    def finished():
        if len(session.transcripts()) != 2:
            return False
        notices.extend(session.drain_notices())
        return bool(notices)

    wait(finished)
    assert [w["w"] for w in session.transcripts()[ids(session)[0]]] == ["Olli"]
    # One notice, or one for each recording when a poll came between the two.
    assert {n["job"] for n in notices} == {job_id}
    assert {n["kind"] for n in notices} == {"ok"}
    assert "Olli" in " ".join(n["text"] for n in notices)
    assert session.drain_notices() == []
    assert not bgjobs.job_file(session.package.path, job_id).exists()  # cleaned up


def test_each_media_is_one_undo_step_and_local_keeps_orukeet_timing(session):
    session.transcribe(ids(session), local_engine="orukeet")
    wait(lambda: len(session.transcripts()) == 2)
    assert {m.timing for m in session.state.media} == {"orukeet"}
    session.undo()
    assert len(session.transcripts()) == 1
    session.undo()
    assert session.transcripts() == {}


def test_a_job_finished_while_closed_is_added_on_open(tmp_path, monkeypatch):
    first = build(tmp_path)
    hold_worker(monkeypatch)
    (job_id,) = first.transcribe(ids(first), local_engine="orukeet")
    folder = first.package.path
    first.close()
    run_job(bgjobs.job_file(folder, job_id), local=fake_local)  # the worker, no editor
    reopened = Session(folder)
    try:
        assert len(reopened.transcripts()) == 2
        assert [n["job"] for n in reopened.drain_notices()] == [job_id]
    finally:
        reopened.close()


def test_a_running_job_is_picked_up_after_reopening(tmp_path, monkeypatch):
    first = build(tmp_path)
    hold_worker(monkeypatch)
    (job_id,) = first.transcribe(ids(first), local_engine="orukeet")
    folder = first.package.path
    first.close()
    reopened = Session(folder)
    try:
        listed = reopened.background_jobs()
        assert [j["id"] for j in listed] == [job_id]
        assert listed[0]["state"] == "queued"
    finally:
        reopened.close()


def test_a_transcript_changed_meanwhile_is_kept_and_the_result_too(session, monkeypatch):
    hold_worker(monkeypatch)
    first, second = ids(session)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    session.set_transcript(first, [{"w": "mine", "s": 0, "e": 5, "spk": ""}], "manual")
    run_job(bgjobs.job_file(session.package.path, job_id), local=fake_local)
    session.poll_background()
    assert session.transcripts()[first][0]["w"] == "mine"
    assert session.transcripts()[second][0]["w"] == "Maija"  # the others still go in
    shown = next(j for j in session.background_jobs() if j["id"] == job_id)
    assert shown["state"] == "failed"
    assert shown["error"]["key"] == "error.transcribe.changed"
    assert bgjobs.result_file(session.package.path, job_id, first).is_file()
    notices = session.drain_notices()
    assert any(n["kind"] == "error" for n in notices)
    session.poll_background()  # not tried again and again
    assert session.transcripts()[first][0]["w"] == "mine"
    assert session.drain_notices() == []


def test_restart_after_a_conflict_replaces_the_newer_transcript(session, monkeypatch):
    holder = hold_worker(monkeypatch)
    first = ids(session)[0]
    (job_id,) = session.transcribe([first], local_engine="orukeet")
    session.set_transcript(first, [{"w": "mine", "s": 0, "e": 5, "spk": ""}], "manual")
    run_job(bgjobs.job_file(session.package.path, job_id), local=fake_local)
    session.poll_background()
    holder.hold = False
    session.restart_background(job_id)
    wait(lambda: session.transcripts()[first][0]["w"] == "Olli")


def test_a_restart_waits_for_a_poll_that_is_running(session, monkeypatch):
    # A restart deletes the job's marker, status and result and writes them again.
    # The 50 ms watcher that polled in the middle saw the old result with no marker,
    # recorded the old conflict again, and the new result was then skipped for good
    # ("condition not reached" in CI, 2026-12-09). So the restart takes the ingest lock:
    # while a poll holds it, the restart waits.
    hold_worker(monkeypatch)
    first = ids(session)[0]
    (job_id,) = session.transcribe([first], local_engine="orukeet")
    session.set_transcript(first, [{"w": "mine", "s": 0, "e": 5, "spk": ""}], "manual")
    run_job(bgjobs.job_file(session.package.path, job_id), local=fake_local)
    session.poll_background()  # the result conflicts with the newer transcript
    restarted = threading.Event()

    def restart():
        session.restart_background(job_id)
        restarted.set()

    with session._ingest_lock:
        thread = threading.Thread(target=restart, daemon=True)
        thread.start()
        assert not restarted.wait(0.5)
    assert restarted.wait(30)
    thread.join(30)


def test_a_read_only_project_does_not_ingest(session, monkeypatch):
    # This test owns the poll. Otherwise the 50 ms watcher may ingest a ready
    # result before we switch to read-only, which is valid but breaks this test.
    session._watch_stop.set()
    session._watcher.join(timeout=30)
    assert not session._watcher.is_alive()
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    run_job(bgjobs.job_file(session.package.path, job_id), local=fake_local)
    monkeypatch.setattr(type(session), "read_only", property(lambda self: True))
    session.poll_background()
    assert session.transcripts() == {}
    assert bgjobs.job_file(session.package.path, job_id).is_file()


# -- several computers ---------------------------------------------------------


def foreign_job(session, state):
    media = ids(session)[0]
    job_id = bgjobs.create_job(
        session.package.path, backend="local",
        items=[{"id": media, "name": "Olli.wav", "path": "/x/Olli.wav"}],
        previous={media: None}, names=["Olli.wav"], model=None, language=None,
        settings=None)
    path = bgjobs.job_file(session.package.path, job_id)
    data = bgjobs.read_json(path)
    bgjobs.write_json_atomic(path, {
        **data, "host": "other-mac.local", "machine": "other-machine"})
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": state, "progress": 0.4, "pid": 1, "host": "other-mac.local"})
    return job_id, media


def test_another_computers_running_job_is_shown_but_not_run_or_restarted(session):
    job_id, _ = foreign_job(session, "running")
    shown = session.background_jobs()[0]
    assert shown["foreign"] is True
    assert shown["state"] == "running"  # a pid of another machine says nothing
    with pytest.raises(bgjobs.BackgroundJobError) as e:
        session.restart_background(job_id)
    assert e.value.key == "error.transcribe.foreign_host"
    assert session.transcripts() == {}  # and no ingest while its worker runs


def test_another_computers_running_job_can_be_cancelled_here(session):
    """The owner, 2026-11-19: "transcription is logged as having started on a
    separate computer, so i can't stop it on my computer, ever. that's a BUG."
    The cancel file asks the remote worker to stop over the synced project, and
    the status is marked cancelled here, so a machine that never comes back
    stops showing the job as running forever."""
    job_id, _ = foreign_job(session, "running")
    session.cancel_background(job_id)
    assert session.background_jobs()[0]["state"] == "cancelled"
    folder = session.package.path
    # The stop request for the other computer's worker (it polls for this file).
    assert bgjobs.cancel_file(folder, job_id).is_file()
    status = bgjobs.read_json(bgjobs.status_file(folder, job_id))
    assert status["state"] == "cancelled"
    assert status["finished"] is not None
    session.cancel_background(job_id)  # a second press dismisses it
    assert session.background_jobs() == []
    # ...but the stop request stays until the remote worker takes it: dismissing
    # before the project syncs must not erase it, or the other computer keeps
    # transcribing (Devin review on #238).
    assert bgjobs.cancel_file(folder, job_id).is_file()


def test_dismissing_a_cancelled_local_job_clears_its_stop_request(session):
    folder = session.package.path
    job_id = bgjobs.create_job(
        folder, backend="local",
        items=[{"id": "m1", "name": "A.wav", "path": "/x/A.wav"}],
        previous={"m1": None}, names=["A.wav"], model=None, language=None,
        settings=None)
    bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id),
                             {"state": "cancelled", "progress": 0.2})
    bgjobs.cancel_file(folder, job_id).write_text("cancel\n", encoding="utf-8")
    session.cancel_background(job_id)  # dismiss
    assert session.background_jobs() == []
    # Nothing is left to poll the file, so no tombstone is kept on this machine.
    assert not bgjobs.cancel_file(folder, job_id).exists()
    assert not bgjobs.job_file(folder, job_id).exists()


def test_remove_files_can_keep_the_stop_request(tmp_path):
    job_id = bgjobs.create_job(
        tmp_path, backend="local",
        items=[{"id": "m1", "name": "A.wav", "path": "/x/A.wav"}],
        previous={"m1": None}, names=["A.wav"], model=None, language=None,
        settings=None)
    bgjobs.request_cancel(tmp_path, job_id)
    assert bgjobs.cancel_file(tmp_path, job_id).is_file()
    bgjobs.remove_files(tmp_path, job_id, keep_cancel=True)
    assert bgjobs.job_file(tmp_path, job_id).exists() is False
    assert bgjobs.cancel_file(tmp_path, job_id).is_file()
    bgjobs.remove_files(tmp_path, job_id)
    assert not bgjobs.cancel_file(tmp_path, job_id).exists()


def test_the_kept_stop_request_survives_a_symlinked_project_path(tmp_path):
    # cancel_file resolves symlinks (realpath), the cleanup glob does not, so
    # comparing whole paths lost the request on a symlinked project folder
    # (Devin review on dc87648b).
    real = tmp_path / "real"
    real.mkdir()
    link = tmp_path / "link"
    link.symlink_to(real)
    job_id = bgjobs.create_job(
        link, backend="local",
        items=[{"id": "m1", "name": "A.wav", "path": "/x/A.wav"}],
        previous={"m1": None}, names=["A.wav"], model=None, language=None,
        settings=None)
    bgjobs.request_cancel(link, job_id)
    bgjobs.remove_files(link, job_id, keep_cancel=True)
    assert bgjobs.cancel_file(real, job_id).is_file()


def test_another_computers_queued_job_can_be_cancelled_here(session):
    job_id, _ = foreign_job(session, "queued")
    session.cancel_background(job_id)
    assert session.background_jobs()[0]["state"] == "cancelled"
    assert bgjobs.cancel_file(session.package.path, job_id).is_file()


def test_a_result_synced_from_another_computer_is_ingested_here(session):
    job_id, media = foreign_job(session, "completed")
    bgjobs.write_json_atomic(
        bgjobs.result_file(session.package.path, job_id, media),
        bgjobs.words_to_file(fake_local("Olli.wav"), timing="whisper", language="fi"))
    session.poll_background()
    assert session.transcripts()[media][0]["w"] == "Olli"


# -- stale state after a reboot ----------------------------------------------------


def test_a_running_job_from_an_earlier_boot_is_interrupted(session, monkeypatch):
    """A reboot can hand the recorded pid to a live, unrelated process, so a pid
    alone cannot keep a job "running" across boots: the worker's boot token
    decides. The job can then be cancelled, not just shown."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    monkeypatch.setattr(bgjobs, "boot_id", lambda: "this-boot")
    alive = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    try:
        bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
            "state": "running", "progress": 0.2, "pid": alive.pid,
            "host": bgjobs._hostname(), "boot": "an-earlier-boot"})
        shown = session.background_jobs()[0]
        assert shown["state"] == "interrupted"
        session.cancel_background(job_id)
        assert session.background_jobs()[0]["state"] == "cancelled"
    finally:
        alive.kill()


def test_a_hostname_spelt_with_a_local_suffix_is_this_computer(session, monkeypatch):
    """macOS reports one Mac as ``name`` and ``name.local`` (and case varies), so
    an exact string compare made the owner's own job "foreign": shown as running
    on his computer and refusing to cancel."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    base = re.sub(r"\.local$", "", bgjobs._hostname(), flags=re.IGNORECASE)
    variant = base.upper() + ".LOCAL"
    path = bgjobs.job_file(session.package.path, job_id)
    job = bgjobs.read_json(path)
    bgjobs.write_json_atomic(path, {**job, "host": variant})
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": "running", "progress": 0.2, "pid": gone.pid, "host": variant})
    shown = session.background_jobs()[0]
    assert shown["foreign"] is False
    assert shown["state"] == "interrupted"
    session.cancel_background(job_id)  # no foreign_host refusal
    assert session.background_jobs()[0]["state"] == "cancelled"


def test_a_legacy_btime_token_falls_back_to_the_pid_check(session, monkeypatch):
    """The first cut of the boot token used /proc/stat btime, a wall clock that
    moves with clock sync; such a token proves nothing, so the pid check decides."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    monkeypatch.setattr(bgjobs, "boot_id", lambda: "linux-a-real-uuid")
    alive = subprocess.Popen(  # noqa: S603 - own interpreter, fixed argv
        [sys.executable, "-c", "import time; time.sleep(30)",
         "kuulas.transcribe_worker", "run", f"/jobs/{job_id}.json"])
    try:
        bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
            "state": "running", "progress": 0.2, "pid": alive.pid,
            "host": bgjobs._hostname(), "boot": "linux-1794300000"})
        assert session.background_jobs()[0]["state"] == "running"
    finally:
        alive.kill()


def test_a_recycled_pid_does_not_keep_a_dead_workers_job_running(session, monkeypatch):
    """App quit and restart within one boot: the dead worker's pid can belong to
    an unrelated process by then, and a bare pid-alive kept the job "running"
    forever (owner report 2026-11-18, build fafd021: a run the Colab timeout
    killed still showed Litteroidaan… after a restart). A live pid is trusted
    only when its command line names this job's worker."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    impostor = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    try:
        bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
            "state": "running", "progress": 0.1, "pid": impostor.pid,
            "host": bgjobs._hostname(), "boot": bgjobs.boot_id(),
            "machine": bgjobs.machine_id(), "message": "[1/1] Olli.wav"})
        shown = session.background_jobs()[0]
        assert shown["state"] == "interrupted"
        assert shown["error"]["key"] == "error.transcribe.interrupted"
        session.cancel_background(job_id)  # offered, and it works
        assert session.background_jobs()[0]["state"] == "cancelled"
    finally:
        impostor.kill()


def test_a_live_worker_process_keeps_its_job_running(session, monkeypatch):
    """The identity check must not reconcile a genuinely running job: a process
    whose command line names this worker and this job file is its worker."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    worker = subprocess.Popen(  # noqa: S603 - own interpreter, fixed argv
        [sys.executable, "-c", "import time; time.sleep(30)",
         "kuulas.transcribe_worker", "run", f"/jobs/{job_id}.json"])
    try:
        bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
            "state": "running", "progress": 0.1, "pid": worker.pid,
            "host": bgjobs._hostname(), "boot": bgjobs.boot_id(),
            "machine": bgjobs.machine_id()})
        assert session.background_jobs()[0]["state"] == "running"
    finally:
        worker.kill()


def test_a_console_script_worker_keeps_its_job_running(session, monkeypatch):
    """The installed console script runs as ``kuulas-worker run <job file>``:
    its command line names no ``transcribe_worker`` module, and it is still
    this job's worker (Devin review on 1cc16d9)."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    worker = subprocess.Popen(  # noqa: S603 - own interpreter, fixed argv
        [sys.executable, "-c", "import time; time.sleep(30)",
         "/venv/bin/kuulas-worker", "run", f"/jobs/{job_id}.json"])
    try:
        bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
            "state": "running", "progress": 0.1, "pid": worker.pid,
            "host": bgjobs._hostname(), "boot": bgjobs.boot_id(),
            "machine": bgjobs.machine_id()})
        assert session.background_jobs()[0]["state"] == "running"
    finally:
        worker.kill()


@pytest.mark.parametrize(("command", "named"), [
    ("ab12.json", True),
    ("run /p/jobs/ab12.json", True),
    ("run /p/jobs/ab12.json --quiet", True),
    ("run /p/jobs/9ab12.json", False),  # a longer id that ends in this one
    ("run /p/jobs/x-ab12.json", False),
    ("run /p/jobs/x_ab12.json", False),
    ("run /p/jobs/ab12.json.bak", False),
    ("run /p/9ab12.json /p/ab12.json", True),  # the lookalike first, then the file
])
def test_a_job_file_counts_only_as_a_name_of_its_own(command, named):
    assert bgjobs._mentions(command, "ab12.json") is named


def test_a_longer_lookalike_job_file_does_not_count(session, monkeypatch):
    """The job must be named by its own file, not as a substring: another
    job whose id merely STARTS with this one is not this job's worker
    (review on 1885688)."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    other = subprocess.Popen(  # noqa: S603 - own interpreter, fixed argv
        [sys.executable, "-c", "import time; time.sleep(30)",
         "-m", "kuulas.transcribe_worker", "run", f"/jobs/{job_id}4.json"])
    try:
        bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
            "state": "running", "progress": 0.1, "pid": other.pid,
            "host": bgjobs._hostname(), "boot": bgjobs.boot_id(),
            "machine": bgjobs.machine_id()})
        assert session.background_jobs()[0]["state"] == "interrupted"
    finally:
        other.kill()


def test_an_unanswerable_pid_probe_keeps_the_job_running(session, monkeypatch):
    """When the OS cannot say whether the pid lives (an EPERM, a half-mounted
    /proc), nothing is proven dead either: the job stays "running"."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    monkeypatch.setattr(bgjobs, "pid_alive", lambda pid: None)
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": "running", "progress": 0.1, "pid": 424242,
        "host": bgjobs._hostname(), "boot": bgjobs.boot_id(),
        "machine": bgjobs.machine_id()})
    assert session.background_jobs()[0]["state"] == "running"


def test_a_hostname_collision_does_not_grant_a_foreign_machines_job(session, monkeypatch):
    """Two Macs can collide as ``studio`` and ``studio.local``; when both sides
    record a machine token, that decides, and the other machine's job stays
    foreign even under a normalized hostname: never run or restarted here. The
    owner can still cancel it (2026-11-19) - the cancel file asks the remote
    worker to stop."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    monkeypatch.setattr(bgjobs, "machine_id", lambda: "machine-a")
    base = re.sub(r"\.local$", "", bgjobs._hostname(), flags=re.IGNORECASE)
    path = bgjobs.job_file(session.package.path, job_id)
    job = bgjobs.read_json(path)
    bgjobs.write_json_atomic(path, {
        **job, "host": base.upper() + ".LOCAL", "machine": "machine-b"})
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": "running", "progress": 0.2, "pid": 1,
        "host": base.upper() + ".LOCAL"})
    shown = session.background_jobs()[0]
    assert shown["foreign"] is True
    assert shown["state"] == "running"
    with pytest.raises(bgjobs.BackgroundJobError) as e:
        session.restart_background(job_id)
    assert e.value.key == "error.transcribe.foreign_host"
    session.cancel_background(job_id)
    assert session.background_jobs()[0]["state"] == "cancelled"
    assert bgjobs.cancel_file(session.package.path, job_id).is_file()


def test_a_matching_machine_token_keeps_a_hostname_variant_mine(session, monkeypatch):
    """The same Mac under another hostname spelling is still this computer when
    the machine tokens agree; its dead worker reconciles and can be cancelled."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    monkeypatch.setattr(bgjobs, "machine_id", lambda: "machine-a")
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    base = re.sub(r"\.local$", "", bgjobs._hostname(), flags=re.IGNORECASE)
    variant = base.upper() + ".LOCAL"
    path = bgjobs.job_file(session.package.path, job_id)
    job = bgjobs.read_json(path)
    bgjobs.write_json_atomic(path, {**job, "host": variant, "machine": "machine-a"})
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": "running", "progress": 0.2, "pid": gone.pid, "host": variant})
    shown = session.background_jobs()[0]
    assert shown["foreign"] is False
    assert shown["state"] == "interrupted"
    session.cancel_background(job_id)
    assert session.background_jobs()[0]["state"] == "cancelled"


def test_an_unreadable_machine_token_means_foreign_not_hostname(session, monkeypatch):
    """A job that names its machine can only be proven ours by a matching token:
    when the local probe fails, the hostname fallback must not hand us control
    (hostnames collide); the job is foreign until the probe recovers."""
    hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    monkeypatch.setattr(bgjobs, "machine_id", lambda: None)
    path = bgjobs.job_file(session.package.path, job_id)
    job = bgjobs.read_json(path)
    bgjobs.write_json_atomic(path, {**job, "machine": "machine-a"})
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": "running", "progress": 0.2, "pid": 1, "host": bgjobs._hostname()})
    shown = session.background_jobs()[0]
    assert shown["foreign"] is True
    assert shown["state"] == "running"
    with pytest.raises(bgjobs.BackgroundJobError) as e:
        session.restart_background(job_id)
    assert e.value.key == "error.transcribe.foreign_host"
    session.cancel_background(job_id)  # cancel works regardless (owner, 2026-11-19)
    assert session.background_jobs()[0]["state"] == "cancelled"


# -- interrupted, cancel, restart ------------------------------------------------


def interrupted(session, monkeypatch):
    holder = hold_worker(monkeypatch)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id), {
        "state": "running", "progress": 0.2, "pid": gone.pid,
        "host": bgjobs._hostname()})
    return job_id, holder


def test_an_interrupted_job_can_be_restarted(session, monkeypatch):
    job_id, holder = interrupted(session, monkeypatch)
    assert session.background_jobs()[0]["state"] == "interrupted"
    holder.hold = False
    session.restart_background(job_id)
    wait(lambda: len(session.transcripts()) == 2)


def test_cancelling_an_interrupted_job_ends_it_then_dismisses(session, monkeypatch):
    job_id, _ = interrupted(session, monkeypatch)
    session.cancel_background(job_id)
    assert session.background_jobs()[0]["state"] == "cancelled"
    session.cancel_background(job_id)  # on a finished job: dismiss
    assert session.background_jobs() == []
    assert not bgjobs.job_file(session.package.path, job_id).exists()


def test_cancel_stops_a_running_engine_and_stores_nothing(session, monkeypatch):
    def slow(path, model="small", language=None, progress=None, **kwargs):
        progress(0.1)
        wait(lambda: progress.cancelled, 5)
        return fake_local(path)

    monkeypatch.setattr("kuulas.transcribe.local", slow)
    (job_id,) = session.transcribe(ids(session), local_engine="orukeet")
    wait(lambda: session.background_jobs()[0]["state"] == "running")
    session.cancel_background(job_id)
    wait(lambda: session.background_jobs()[0]["state"] == "cancelled")
    assert session.transcripts() == {}


# -- what a stop leaves behind (owner, 2026-12-30) ----------------------------------


class Second:
    """An engine that finishes the first recording and holds the second one."""

    def __init__(self):
        self.ran, self.go = [], threading.Event()

    def __call__(self, path, progress=None, **_options):
        self.ran.append(path)
        if len(self.ran) == 2:
            wait(lambda: progress.cancelled or self.go.is_set())
        return fake_local(path)


@pytest.fixture
def second(monkeypatch):
    engine = Second()
    monkeypatch.setattr("kuulas.transcribe.local", engine)
    return engine


def test_a_finished_recording_goes_in_while_the_next_one_runs(session, second):
    first, other = ids(session)
    (job_id,) = session.transcribe([first, other], local_engine="orukeet")
    wait(lambda: first in session.transcripts())
    assert session.background_jobs()[0]["state"] == "running"
    notices = wait(session.drain_notices)
    assert "Olli" in notices[0]["text"]
    assert "Maija" not in notices[0]["text"]
    second.go.set()
    wait(lambda: other in session.transcripts())
    wait(lambda: not bgjobs.job_file(session.package.path, job_id).exists())
    assert ["Maija" in n["text"] for n in wait(session.drain_notices)] == [True]


def test_the_last_recording_waits_for_its_job_to_end(session, monkeypatch):
    """Its notice says that all is done, so the job's files must be gone by then. The
    worker writes the last result a moment before it writes that the job ended."""
    hold_worker(monkeypatch)
    first, other = ids(session)
    (job_id,) = session.transcribe([first, other], local_engine="orukeet")
    folder = session.package.path
    status = bgjobs.status_file(folder, job_id)
    running = {"state": "running", "pid": None, "host": bgjobs._hostname()}
    with session._ingest_lock:
        bgjobs.write_json_atomic(status, running)
        for media, name in ((first, "Olli.wav"), (other, "Maija.wav")):
            bgjobs.write_json_atomic(
                bgjobs.result_file(folder, job_id, media),
                bgjobs.words_to_file(fake_local(name), timing="orukeet", language="fi"))
    session.poll_background()
    assert session.transcripts() == {}
    assert session.drain_notices() == []
    # The job can end between the poll's two looks at its status.
    with monkeypatch.context() as between, session._ingest_lock:
        between.setattr(bgjobs, "describe", lambda *_args: {"state": "completed"})
        session._ingest(job_id)
        assert session.transcripts() == {}
    bgjobs.write_json_atomic(status, {**running, "state": "completed"})
    wait(lambda: len(session.transcripts()) == 2)
    wait(session.drain_notices)
    assert not bgjobs.job_file(folder, job_id).exists()


def test_cancelling_the_second_recording_keeps_the_first(session, second):
    first, other = ids(session)
    (job_id,) = session.transcribe([first, other], local_engine="orukeet")
    wait(lambda: len(second.ran) == 2)
    session.cancel_background(job_id)
    wait(lambda: session.background_jobs()[0]["state"] == "cancelled")
    assert list(session.transcripts()) == [first]
    session.undo()  # its owner's to take back, and it does not come again
    session.poll_background()
    assert session.transcripts() == {}


@pytest.mark.parametrize("state", ["cancelled", "failed", "interrupted"])
def test_a_result_is_taken_in_before_its_job_is_dismissed_or_restarted(
        session, monkeypatch, state):
    holder = hold_worker(monkeypatch)
    monkeypatch.setattr(session, "poll_background", lambda: None)  # nobody looked yet
    first, other = ids(session)
    (job_id,) = session.transcribe([first, other], local_engine="orukeet")
    folder = session.package.path
    bgjobs.write_json_atomic(bgjobs.result_file(folder, job_id, first),
                             bgjobs.words_to_file(fake_local("Olli.wav"),
                                                  timing="orukeet", language="fi"))
    bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id), {
        "state": state, "progress": 0.5, "host": bgjobs._hostname()})
    if state == "interrupted":
        bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id), {
            "state": "running", "pid": 2 ** 22 + 1, "host": bgjobs._hostname()})
        session.restart_background(job_id)
        job = bgjobs.read_json(bgjobs.job_file(folder, job_id))
        assert [item["id"] for item in job["items"]] == [other], "not done twice"
        assert job["names"] == ["Maija.wav"]
    else:
        session.cancel_background(job_id)
        assert not bgjobs.job_file(folder, job_id).exists()
    assert list(session.transcripts()) == [first]
    assert holder.hold


def test_the_text_of_a_stopped_word_timing_goes_in_and_says_so(session, monkeypatch):
    hold_worker(monkeypatch)
    first = ids(session)[0]
    (job_id,) = session.transcribe([first], local_engine="whisper")
    folder = session.package.path
    bgjobs.write_json_atomic(bgjobs.result_file(folder, job_id, first),
                             bgjobs.words_to_file(fake_local("Olli.wav"),
                                                  timing="whisper", language="fi"))
    bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id), {
        "state": "cancelled", "progress": 0.7, "host": bgjobs._hostname()})
    session.poll_background()
    assert session.state.media_item(first).timing == "whisper"
    (notice,) = session.drain_notices()
    assert notice["text"] == str(t("notice.transcribe.text_kept", names="Olli.wav"))
    # The times are not done, so a restart does this recording again.
    session.restart_background(job_id)
    job = bgjobs.read_json(bgjobs.job_file(folder, job_id))
    assert [item["id"] for item in job["items"]] == [first]


# -- the API ---------------------------------------------------------------------


@pytest.fixture
def client(session, tmp_path):
    with TestClient(create_app(session, Engine(), language="en", ui_dir=tmp_path)) as c:
        yield c


def test_jobs_endpoint_lists_background_jobs_and_drains_notices(session, client):
    r = client.post("/api/transcribe",
                    json={"media_ids": ids(session), "local_engine": "orukeet"})
    (job_id,) = r.json()["jobs"]
    seen = []
    wait(lambda: seen.extend(client.get("/api/jobs/notices").json()["notices"]) or seen)
    assert seen[0]["job"] == job_id
    assert client.get("/api/jobs/notices").json()["notices"] == []
    # The transcript panel polls /api/jobs: it must not swallow the notices.
    assert "notices" not in client.get("/api/jobs").json()


def test_deleting_an_unknown_job_is_refused(client):
    assert client.delete("/api/jobs/nope").status_code == 404


def test_restart_all_interrupted(session, client, monkeypatch):
    _, holder = interrupted(session, monkeypatch)
    holder.hold = False
    r = client.post("/api/jobs/restart-interrupted")
    assert len(r.json()["restarted"]) == 1
    wait(lambda: len(session.transcripts()) == 2)


@pytest.mark.parametrize("memory", [None, 8 * 1024**3])
def test_memory_policy_refuses_before_worker_creation(session, monkeypatch, memory):
    from kuulas import local_memory  # noqa: PLC0415
    monkeypatch.setattr(local_memory, "physical_memory", lambda: memory)
    monkeypatch.setattr(session, "_launch_background",
                        lambda *_: pytest.fail("worker launched"))
    with pytest.raises(ops.EditError) as error:
        session.transcribe(ids(session), local_engine="orukeet")
    assert error.value.key == "error.orukeet.memory"
    assert bgjobs.job_ids(session.package.path) == []


def test_memory_override_is_one_job_not_restart_permission(session, monkeypatch):
    from kuulas import local_memory  # noqa: PLC0415
    monkeypatch.setattr(local_memory, "physical_memory", lambda: 8 * 1024**3)
    monkeypatch.setattr(session, "_launch_background", lambda *_: None)
    job_id = session.transcribe(ids(session), allow_low_memory=True,
                                local_engine="orukeet")[0]
    job = bgjobs.read_json(bgjobs.job_file(session.package.path, job_id))
    assert job["allow_low_memory"] is True
    status = bgjobs.read_json(bgjobs.status_file(session.package.path, job_id))
    bgjobs.write_json_atomic(bgjobs.status_file(session.package.path, job_id),
                            {**status, "state": "failed"})
    with pytest.raises(ops.EditError) as error:
        session.restart_background(job_id)
    assert error.value.key == "error.orukeet.memory"


# -- fast transcript first, exact starts later (WP88) ----------------------------------


FAST = [{"w": w, "s": (n + 1) * FLICKS, "e": (n + 1) * FLICKS + FLICKS // 2, "spk": ""}
        for n, w in enumerate(["yksi", "kaksi", "kolme"])]


def align_job(session, media, state="completed", aligned=True):
    folder = session.package.path
    job_id = bgjobs.create_job(
        folder, backend="colab-align",
        items=[{"id": media, "name": "Olli.wav", "path": "/x/Olli.wav"}],
        previous={media: None}, names=["Olli.wav"], model=None, language="fi",
        settings=None, after="0123456789abcdef")
    bgjobs.write_json_atomic(bgjobs.fast_file(folder, job_id, media),
                             bgjobs.words_to_file(FAST, timing="whisper", language="fi"))
    if aligned:
        moved = [{**w, "s": w["s"] - FLICKS // 10, "i": n} for n, w in enumerate(FAST)]
        bgjobs.write_json_atomic(bgjobs.result_file(folder, job_id, media),
                                 bgjobs.words_to_file(moved, timing="ctc-v1",
                                                      language="fi"))
    bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id),
                             {"state": state, "progress": 1.0})
    return job_id


def test_aligned_times_replace_the_fast_ones_and_keep_a_correction(session):
    media = ids(session)[0]
    session.set_transcript(media, FAST, "fast", timing="whisper")
    session.correct_words(media, 1, 1, "kakkonen")
    job_id = align_job(session, media)
    session.poll_background()
    words = session.transcripts()[media]
    assert [w["w"] for w in words] == ["yksi", "kakkonen", "kolme"]
    assert [w["s"] for w in words] == [w["s"] - FLICKS // 10 for w in FAST]
    assert all("i" not in w for w in words)
    assert session.state.media_item(media).timing == "ctc-v1"
    notices = session.drain_notices()
    assert notices
    assert notices[0]["kind"] == "ok"
    assert not bgjobs.job_file(session.package.path, job_id).exists()
    session.undo()  # one undo step brings the fast times back
    assert session.transcripts()[media][0]["s"] == FAST[0]["s"]


def test_a_transcript_replaced_meanwhile_keeps_its_words(session):
    media = ids(session)[0]
    other = [{"w": "aivan", "s": 0, "e": FLICKS, "spk": ""},
             {"w": "muuta", "s": FLICKS, "e": 2 * FLICKS, "spk": ""}]
    session.set_transcript(media, other, "another", timing="")
    align_job(session, media)
    session.poll_background()
    assert session.transcripts()[media] == other
    assert session.drain_notices()[0]["kind"] == "error"


def test_a_failed_align_job_keeps_the_fast_words_and_says_so(session):
    media = ids(session)[0]
    session.set_transcript(media, FAST, "fast", timing="whisper")
    align_job(session, media, state="failed", aligned=False)
    session.poll_background()
    assert session.transcripts()[media] == FAST
    assert session.drain_notices()[0]["kind"] == "error"


def test_an_align_job_is_listed_with_its_own_title(session):
    media = ids(session)[0]
    session.set_transcript(media, FAST, "fast", timing="whisper")
    job_id = align_job(session, media, state="running", aligned=False)
    listed = {j["id"]: j for j in session.background_jobs()}
    assert listed[job_id]["backend"] == "colab-align"
    assert listed[job_id]["title"].startswith("Correcting")


def test_tinyasr_runs_and_restarts_however_little_memory_there_is(session, monkeypatch):
    from kuulas import local_memory  # noqa: PLC0415
    monkeypatch.setattr(local_memory, "physical_memory", lambda: 8 * 1024**3)
    monkeypatch.setattr(session, "_launch_background", lambda *_: None)
    job_id = session.transcribe(ids(session), local_engine="tinyasr")[0]
    path = session.package.path
    job = bgjobs.read_json(bgjobs.job_file(path, job_id))
    assert (job["local_engine"], job["model"]) == ("tinyasr", "hu-fi-et")
    status = bgjobs.read_json(bgjobs.status_file(path, job_id))
    bgjobs.write_json_atomic(bgjobs.status_file(path, job_id),
                             {**status, "state": "failed"})
    session.restart_background(job_id)
