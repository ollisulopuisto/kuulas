"""The suite's own setup (``conftest.py``): a test's result must not depend on how the
run was started. Each case starts pytest again in the state that used to break it."""

import multiprocessing
import signal
import subprocess
import sys
from pathlib import Path

import conftest
import pytest

REPO = Path(__file__).resolve().parents[1]

#: What a shell does to a job it starts with ``&``: the job ignores SIGINT, and every
#: process it starts inherits that.
IN_BACKGROUND = """
import os, signal, sys
signal.signal(signal.SIGINT, signal.SIG_IGN)
os.execv(sys.executable, [sys.executable, "-m", "pytest", "-q", *sys.argv[1:]])
"""


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX signal inheritance")
def test_a_run_started_in_the_background_can_still_interrupt_its_children(tmp_path):
    # The two Colab cancel tests were called flaky "under load" from 2026-10-20 to
    # 2026-12-23. Load had nothing to do with it: kuulas asks the tool to stop with
    # SIGINT and waits 30 s for it, and in a run started with ``&`` the tool ignored
    # it. They failed 4 times of 4 that way and passed 4 of 4 in the foreground.
    result = subprocess.run(  # noqa: S603 - this interpreter, a fixed test
        [sys.executable, "-c", IN_BACKGROUND, f"--basetemp={tmp_path / 'inner'}",
         "tests/test_colab_transcribe.py::"
         "test_cancel_stops_the_process_and_removes_the_folder"],
        cwd=REPO, capture_output=True, text=True, timeout=120, check=False)
    assert result.returncode == 0, result.stdout + result.stderr


def test_the_run_itself_does_not_ignore_an_interrupt():
    assert signal.getsignal(signal.SIGINT) is not signal.SIG_IGN


def _probe(folder: str, rounds: int) -> int:
    return sum(not conftest._writable(Path(folder)) for _ in range(rounds))


def test_parallel_runs_do_not_spoil_each_others_cache_folder_check(tmp_path):
    # Every run probes the shared Numba cache folder by writing and deleting a file.
    # With one name for all, a run could delete another's probe, and that run stopped
    # with "no writable folder for the Numba cache" (2 of 24 runs, 2026-12-23).
    with multiprocessing.get_context("spawn").Pool(4) as pool:
        refused = pool.starmap(_probe, [(str(tmp_path), 300)] * 4)
    assert refused == [0, 0, 0, 0]
    assert list(tmp_path.iterdir()) == []


def test_a_folder_that_cannot_be_written_is_still_refused(tmp_path):
    a_file = tmp_path / "file"
    a_file.write_text("x")
    assert conftest._writable(a_file) is False
