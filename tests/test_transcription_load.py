"""A local transcription must leave the computer usable (owner, 2026-12-11: "my computer
is practically stuck now, and no work is progressing").

The recordings of one job run one at a time, and the jobs queue for one model at a
time, but each ran at full priority on every core. Now the worker runs at the
analysis worker's nice level, the engine leaves cores free, and the job says which
recording it is on, so the panel shows the others as waiting, not all as running."""

import json

from kuulas import bgjobs, offload, transcribe_worker
from kuulas.clock import FLICKS
from kuulas.transcribe_worker import run_job

WORDS = [{"w": "hello", "s": FLICKS // 4, "e": FLICKS // 2, "spk": ""}]


def make(folder, names=("a", "b", "c")):
    items = [{"id": f"m{i}", "name": f"{n}.wav", "path": str(folder / f"{n}.wav")}
             for i, n in enumerate(names)]
    return bgjobs.create_job(
        folder, backend="local", items=items, previous={i["id"]: None for i in items},
        names=[i["name"] for i in items], model="small", language="fi",
        settings=None)


def test_the_job_says_which_recording_it_is_on(tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_LOCAL_QUEUE_DIR", str(tmp_path / "queue"))
    folder = tmp_path / "P.kuulas"
    job_id = make(folder)
    seen = []

    def local(path, progress=None, **kwargs):
        progress(0.5)
        status = json.loads(bgjobs.status_file(folder, job_id).read_text("utf-8"))
        seen.append((status.get("current"), bgjobs.describe(folder, job_id)["current"]))
        return WORDS

    assert run_job(bgjobs.job_file(folder, job_id), local=local, status_interval=0) \
        == "completed"
    assert seen == [("m0", "m0"), ("m1", "m1"), ("m2", "m2")]
    assert bgjobs.describe(folder, job_id)["current"] is None, "nothing once it is done"


def test_the_engine_leaves_cores_for_the_rest_of_the_computer():
    assert bgjobs.transcription_threads(10) == 10 - bgjobs.SPARE_CORES
    assert bgjobs.transcription_threads(4) == 2
    assert bgjobs.transcription_threads(2) == 1
    assert bgjobs.transcription_threads(1) == 1
    assert bgjobs.transcription_threads(None) == 1


def test_the_worker_lowers_its_priority_before_any_work(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(transcribe_worker.priority, "lower_this_process",
                        lambda **kw: calls.append(kw) or {})
    # main() installs signal handlers and ignores SIGHUP; in the test process that would
    # outlive the test and be inherited by every later child (test_worker_manager's
    # orphaned worker then never got its SIGHUP).
    monkeypatch.setattr(transcribe_worker.signal, "signal", lambda *a: None)
    monkeypatch.setattr(transcribe_worker, "run_job",
                        lambda *a, **kw: calls.append("run") or "completed")
    assert transcribe_worker.main(["run", str(tmp_path / "job.json")]) == 0
    assert calls == [{"darwin_background": False, "nice": offload.WORKER_NICE}, "run"]


def test_the_word_alignment_keeps_to_the_same_cores(tmp_path, monkeypatch):
    # The alignment runs in a process of its own (torch), which by default takes every
    # core: the owner's ps showed it at 14 min of CPU while the computer stalled.
    import sys  # noqa: PLC0415
    import types  # noqa: PLC0415

    from kuulas import local_whisper  # noqa: PLC0415

    monkeypatch.setitem(sys.modules, "wordalign", types.ModuleType("wordalign"))
    # A real process in the place of Python: what it is given is what counts. Only these
    # variables are written: a failed test prints them, and others can be secrets.
    env, program = tmp_path / "env", tmp_path / "python"
    program.write_text(f'''#!/bin/sh
env | grep -E '_THREADS=|^KUULAS_TEST_KEPT=' > "{env}"
for out; do :; done
echo '{{"words": [], "rejected": 0}}' > "$out"
''', encoding="utf-8")
    program.chmod(0o755)
    monkeypatch.setattr(sys, "executable", str(program))
    monkeypatch.setenv("KUULAS_TEST_KEPT", "yes")
    local_whisper._align_words(tmp_path / "a.wav", {"segments": []}, threads=6)
    seen = env.read_text(encoding="utf-8").splitlines()
    for name in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
        assert f"{name}=6" in seen, name
    assert "KUULAS_TEST_KEPT=yes" in seen, "the rest is kept"
