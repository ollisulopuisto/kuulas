"""Shared test setup."""

import gc
import getpass
import os
import signal
import sys
import tempfile
from pathlib import Path

import pytest

from kuulas import messages

_SCRIPTS_DIR = str(Path(__file__).resolve().parents[1] / "scripts")
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)
from run_changed_pytests import shard_items, subset_items  # noqa: E402

# A shell makes a job started with ``&`` ignore SIGINT, and the processes a test starts
# inherit that: a tool asked to stop with SIGINT then never does. Start every run alike
# (tests/test_suite_setup.py).
if signal.getsignal(signal.SIGINT) is signal.SIG_IGN:
    signal.signal(signal.SIGINT, signal.default_int_handler)


def pytest_addoption(parser):
    parser.addoption(
        "--kuulas-shard",
        default=None,
        help="Run one deterministic shard of the collected test suite (N/M)",
    )
    parser.addoption(
        "--kuulas-subset",
        default="",
        help="Run only a subset of the test files: 'mac' = those that touch the "
        "operating system (scripts/run_changed_pytests.py); empty = all",
    )


def pytest_collection_modifyitems(config, items):
    # The subset first, then the shard: the shards split the subset, not the whole suite.
    selected, deselected = subset_items(list(items), config.getoption("--kuulas-subset"))
    if deselected:
        items[:] = selected
        config.hook.pytest_deselected(items=deselected)
    shard = config.getoption("--kuulas-shard")
    if shard is None:
        return
    selected, deselected = shard_items(items, shard)
    items[:] = selected
    config.hook.pytest_deselected(items=deselected)


def _writable(path: Path) -> bool:
    """Can we create and delete a file in ``path`` (creating it if needed)? The file has
    its own name: runs in parallel check the same folder at the same time."""
    try:
        path.mkdir(parents=True, exist_ok=True)
        handle, probe = tempfile.mkstemp(prefix=".write-probe-", dir=path)
        os.close(handle)
        Path(probe).unlink()
    except OSError:
        return False
    return True


def _numba_cache_dir() -> Path:
    """A writable Numba cache folder, chosen before Numba is imported.

    The mastering tests compile Numba kernels. On a clean machine or in a
    restricted sandbox the default cache next to the source is not writable.
    An explicit ``NUMBA_CACHE_DIR`` is used if it works; otherwise a per-user
    folder in the temp directory (per user, so one account's folder never
    blocks or poisons another's).
    """
    try:
        user = getpass.getuser()
    except (KeyError, OSError):
        user = "shared"
    for candidate in (os.environ.get("NUMBA_CACHE_DIR"),
                      Path(tempfile.gettempdir()) / f"kuulas-numba-{user}"):
        if candidate and _writable(Path(candidate)):
            return Path(candidate)
    raise RuntimeError("no writable folder for the Numba cache; set NUMBA_CACHE_DIR")


os.environ["NUMBA_CACHE_DIR"] = str(_numba_cache_dir())


@pytest.fixture(autouse=True)
def _english_messages():
    """Every test starts in English and leaves the language as it found it.

    The default language follows the machine (Finnish on the owner's Mac), and
    ``set_language`` is process-wide, so without this a test that asserts
    English text passes or fails depending on which test ran before it.
    Tests that need Finnish call ``set_language("fi")`` themselves.
    """
    before = messages.language()
    messages.set_language("en")
    try:
        yield
    finally:
        messages.set_language(before)


@pytest.fixture(autouse=True)
def _playback_gate(monkeypatch):
    """Every test starts with a fresh playback gate (no engine watched, no input),
    and heavy analysis runs inline: no test starts the analysis worker process by
    accident (``tests/test_analysis_worker.py`` starts it on purpose)."""
    from kuulas import offload, priority  # noqa: PLC0415 - after NUMBA_CACHE_DIR

    monkeypatch.setattr(offload, "MODE", "inline")
    priority.GATE.reset()
    collecting = gc.get_threshold()  # ``create_app`` changes it for the whole process
    yield
    gc.set_threshold(*collecting)
    priority.GATE.reset()


@pytest.fixture(scope="session")
def _private_user_state_root(tmp_path_factory):
    """Allocate one shared root for isolated per-test user state."""
    return tmp_path_factory.mktemp("private-user-state")


@pytest.fixture
def _private_user_state_dir(_private_user_state_root):
    """Give a test a fresh folder without another numbered pytest temp dir."""
    return Path(tempfile.mkdtemp(dir=_private_user_state_root))


@pytest.fixture(autouse=True)
def _private_clipboard(_private_user_state_dir, monkeypatch):
    """The clipboard history is a per-user file: no test may touch the real one."""
    folder = _private_user_state_dir / "clipboard"
    folder.mkdir()
    monkeypatch.setenv("KUULAS_CLIPBOARD_FILE", str(folder / "clipboard.json"))


@pytest.fixture(autouse=True)
def _private_recents(_private_user_state_dir, monkeypatch):
    """The recent projects are a per-user file: no test may read the real one."""
    folder = _private_user_state_dir / "recents"
    folder.mkdir()
    monkeypatch.setenv("KUULAS_RECENTS_FILE", str(folder / "recent.json"))


@pytest.fixture(autouse=True)
def _private_app_settings(_private_user_state_dir, monkeypatch):
    """The app settings (language) are a per-user file: no test may read the real one."""
    folder = _private_user_state_dir / "settings"
    folder.mkdir()
    monkeypatch.setenv("KUULAS_SETTINGS_FILE", str(folder / "settings.json"))


@pytest.fixture(autouse=True)
def _private_series(_private_user_state_dir, monkeypatch):
    """The series library is a per-user folder: no test may touch the real one."""
    folder = _private_user_state_dir / "series"
    folder.mkdir()
    monkeypatch.setenv("KUULAS_SERIES_DIR", str(folder))


@pytest.fixture(autouse=True)
def _private_view_memory(_private_user_state_dir, monkeypatch):
    """The remembered views are a per-user file: no test may touch the real one."""
    folder = _private_user_state_dir / "view-memory"
    folder.mkdir()
    monkeypatch.setenv("KUULAS_VIEW_MEMORY_FILE", str(folder / "view-memory.json"))


@pytest.fixture(autouse=True)
def _signed_in_to_colab(_private_user_state_dir, monkeypatch):
    """Colab sign-in is a file in the user's config; a test never reads the real one.
    Signed in by default (tests of the sign-in point ``KUULAS_COLAB_TOKEN`` elsewhere)."""
    folder = _private_user_state_dir / "colab-token"
    folder.mkdir()
    token = folder / "token.json"
    token.write_text('{"refresh_token": "test"}', encoding="utf-8")
    monkeypatch.setenv("KUULAS_COLAB_TOKEN", str(token))


@pytest.fixture(autouse=True)
def _private_other_files(_private_user_state_dir, monkeypatch):
    """The rest of the per-user files: the Colab and automixer settings, the UI choices,
    the transcription queue, and the media folders (found through XDG_CONFIG_HOME)."""
    folder = _private_user_state_dir / "other"
    folder.mkdir()
    for name, file in (("KUULAS_COLAB_FILE", "colab.json"),
                       ("KUULAS_AUTOMIXER_FILE", "automixer.json"),
                       ("KUULAS_UI_PREFS_FILE", "ui-prefs.json"),
                       ("KUULAS_LOCAL_QUEUE_DIR", "queue"),
                       ("KUULAS_UNFINISHED_DIR", "unfinished"),
                       ("XDG_CONFIG_HOME", "config")):
        monkeypatch.setenv(name, str(folder / file))


@pytest.fixture(autouse=True)
def _inline_transcription_worker(monkeypatch):
    """A background transcription job (WP79) runs in a thread of the test process,
    so no test starts a detached process by accident and a test can patch the
    engine (``kuulas.transcribe.local``). Tests of the real worker program start it
    themselves (tests/test_transcribe_worker.py)."""
    import threading  # noqa: PLC0415

    from kuulas import bgjobs  # noqa: PLC0415
    from kuulas.transcribe_worker import run_job  # noqa: PLC0415

    def launch(path):
        threading.Thread(target=run_job, args=(path,), kwargs={"status_interval": 0},
                         daemon=True).start()

    monkeypatch.setattr(bgjobs, "launch_worker", launch)

    # The inline worker's status carries the TEST PROCESS's pid, so the liveness
    # identity check (bgjobs._worker_alive) must see a worker's command line for
    # that pid and no other: real pids (a spawned impostor or lookalike) keep
    # their real command lines.
    created: list[str] = []
    real_create = bgjobs.create_job

    def recording_create(folder, **kwargs):
        job_id = real_create(folder, **kwargs)
        created.append(job_id)
        return job_id

    real_command_line = bgjobs.process_command_line
    own_pid = os.getpid()

    def inline_command_line(pid):
        if pid == own_pid:
            return "python -m kuulas.transcribe_worker run " + " ".join(
                f"/jobs/{job}.json" for job in created)
        return real_command_line(pid)

    monkeypatch.setattr(bgjobs, "create_job", recording_create)
    monkeypatch.setattr(bgjobs, "process_command_line", inline_command_line)


@pytest.fixture(autouse=True)
def _isolated_orukeet_setting(tmp_path_factory, monkeypatch):
    """Tests never read a real Orukeet installation receipt or cache."""
    folder = tmp_path_factory.mktemp("orukeet-setting")
    monkeypatch.setenv("ORUKEET_INSTALLATION", str(folder / "installation.json"))


@pytest.fixture(autouse=True)
def physical_memory_fixture(monkeypatch):
    """Keep non-hardware tests independent of the host memory/platform."""
    from kuulas import local_memory  # noqa: PLC0415
    monkeypatch.setattr(local_memory, "physical_memory", lambda: 16 * 1024**3)
