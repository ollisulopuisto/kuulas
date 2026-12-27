"""Installing Earshot and keeping it current (``earshot_setup``), with a stand-in uv and a
stand-in tool folder: nothing is downloaded and Earshot is never started."""

import json
import os
import sys
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from speechmix import earshot as program
from test_server import FakeEngine

from kuulas import automix, earshot_setup, plugins
from kuulas.jobs import JobCancelledError
from kuulas.server import create_app
from kuulas.session import Session

PIN = "c" * 40

pytestmark = pytest.mark.skipif(sys.platform == "win32", reason="Earshot is Mac only")


def put(home: Path, version: str, commit: str = "0" * 40) -> Path:
    """What ``uv tool install`` leaves behind: its environment and a link to it."""
    tool = home / "tools" / "earshot"
    for old in tool.glob("lib/python3.13/site-packages/earshot-*"):
        for file in old.iterdir():
            file.unlink()
        old.rmdir()
    info = tool / "lib/python3.13/site-packages" / f"earshot-{version}.dist-info"
    info.mkdir(parents=True)
    (info / "direct_url.json").write_text(json.dumps({"vcs_info": {"commit_id": commit}}))
    (tool / "bin").mkdir(exist_ok=True)
    (tool / "bin" / "earshot").write_text("#!/bin/sh\nexit 1\n")  # must never be started
    link = home / "bin" / "earshot"
    link.parent.mkdir(exist_ok=True)
    if not link.is_symlink():
        link.symlink_to(tool / "bin" / "earshot")
    return link


@pytest.fixture
def mac(tmp_path, monkeypatch):
    """An Apple silicon Mac by day, made with Earshot 26.12.27.1, needing 26.12.26.1."""
    link = tmp_path / "bin" / "earshot"
    monkeypatch.setattr(program, "supported", lambda: True)
    monkeypatch.setattr(program, "paused", lambda: False)
    monkeypatch.setattr(program, "program", lambda: str(link) if link.exists() else None)
    monkeypatch.setattr(program, "VERSION", (26, 12, 27, 1), raising=False)
    monkeypatch.setattr(program, "MIN_VERSION", (26, 12, 26, 1))
    monkeypatch.setattr(program, "COMMIT", PIN)
    monkeypatch.setattr(program, "INSTALL", f'uv tool install "earshot[x] @ git+https://e@{PIN}"')
    monkeypatch.setattr(plugins, "scan", list)
    monkeypatch.setattr(plugins, "_cache", None)
    return tmp_path


def uv(home: Path, monkeypatch, script: str) -> Path:
    """A stand-in ``uv`` first on PATH; it notes the words it was given."""
    folder = home / "uv"
    folder.mkdir()
    (folder / "uv").write_text(
        f'#!/bin/sh\nprintf "%s\\n" "$@" > {home}/words\n{script}\n')
    (folder / "uv").chmod(0o755)
    monkeypatch.setenv("PATH", f"{folder}{os.pathsep}{os.environ['PATH']}")
    return home / "words"


class Progress:
    cancelled = False

    def __call__(self, *_said):
        pass


@pytest.mark.parametrize(("version", "commit", "state", "too_old"), [
    ("26.12.25.1", "0" * 40, "outdated", True),
    ("26.12.26.1", "0" * 40, "outdated", False),
    ("26.12.27.1", "0" * 40, "current", False),
    ("26.12.26.1", PIN, "current", False),  # the pin itself, whatever it calls itself
    ("27.1.3.1", "0" * 40, "current", False),  # newer than the pin: the user's own choice
])
def test_the_installed_version_is_compared_with_the_pin(
        mac, version, commit, state, too_old):
    put(mac, version, commit)
    said = earshot_setup.status()
    assert (said["state"], said["too_old"], said["version"]) == (state, too_old, version)
    assert said["wanted"] == "26.12.27.1"


def test_missing_unknown_and_unsupported_are_told_apart(mac, monkeypatch):
    assert earshot_setup.status()["state"] == "missing"
    link = mac / "bin" / "earshot"
    link.parent.mkdir()
    link.write_text("#!/bin/sh\n")  # some other way: nothing is claimed
    said = earshot_setup.status()
    assert (said["state"], said["too_old"]) == ("unknown", False)
    monkeypatch.setattr(program, "supported", lambda: False)
    assert earshot_setup.status()["state"] == "unsupported"


def test_a_speechmix_that_names_no_version_is_compared_with_the_oldest_it_takes(
        mac, monkeypatch):
    monkeypatch.delattr(program, "VERSION")
    put(mac, "26.12.26.1")
    assert earshot_setup.status()["state"] == "current"


def test_the_dialog_is_told_of_an_older_one(mac):
    put(mac, "26.12.26.1")
    entry = plugins.earshot_entry()[0]
    assert entry["installed"]
    assert entry["install"] == program.INSTALL
    assert entry["update"] == {"version": "26.12.26.1", "wanted": "26.12.27.1",
                               "too_old": False}
    put(mac, "26.12.27.1")
    assert "update" not in plugins.earshot_entry()[0]


def test_one_too_old_never_stops_a_mix_it_was_not_chosen_for(mac):
    put(mac, "26.12.26.1")
    assert automix.speech_default(remote=False) == {"plugins": [plugins.EARSHOT]}
    put(mac, "26.12.25.1")
    assert automix.speech_default(remote=False) == {
        "plugins": [], "install": program.INSTALL}


def test_update_runs_the_pinned_command_and_checks_what_came_of_it(mac, monkeypatch):
    put(mac, "26.12.25.1")
    site = mac / "tools/earshot/lib/python3.13/site-packages"
    words = uv(mac, monkeypatch,
               f"cd {site}; mv earshot-26.12.25.1.dist-info earshot-26.12.27.1.dist-info")
    assert earshot_setup.install(Progress())["state"] == "current"
    assert words.read_text().splitlines() == [
        "tool", "install", f"earshot[x] @ git+https://e@{PIN}"]
    assert not earshot_setup.busy()


@pytest.mark.parametrize("script", ["echo no network; exit 2", "echo no network"])
def test_a_failed_or_useless_run_says_what_uv_said(mac, monkeypatch, script):
    uv(mac, monkeypatch, script)
    with pytest.raises(earshot_setup.EarshotError) as e:
        earshot_setup.install(Progress())
    assert e.value.key == "error.earshot.install"
    assert "no network" in e.value.params["error"]
    assert not earshot_setup.busy()


def test_without_uv_it_says_what_is_needed(mac, monkeypatch):
    monkeypatch.setattr(earshot_setup.toolpath, "resolve", lambda _name: None)
    with pytest.raises(earshot_setup.EarshotError) as e:
        earshot_setup.install(Progress())
    assert e.value.key == "error.earshot.no_uv"


def test_a_cancelled_install_ends_the_program(mac, monkeypatch):
    uv(mac, monkeypatch, "sleep 60")
    progress = Progress()
    threading.Timer(0.3, lambda: setattr(progress, "cancelled", True)).start()
    with pytest.raises(JobCancelledError):
        earshot_setup.install(progress)
    assert not earshot_setup.busy()


def test_no_mix_starts_on_a_half_replaced_earshot(mac, monkeypatch):
    monkeypatch.setattr(program, "check", lambda: {"usable": True})
    automix.check_earshot()
    with earshot_setup._LOCK, pytest.raises(automix.AutomixError) as e:
        automix.check_earshot()
    assert e.value.key == "error.automix.earshot"
    with earshot_setup._LOCK, pytest.raises(earshot_setup.EarshotError) as e:
        earshot_setup.install(Progress())
    assert e.value.key == "error.earshot.busy"


def test_the_api_installs_once_and_not_during_a_mix(mac, tmp_path, monkeypatch):
    session = Session(tmp_path / "p.kuulas")
    go = threading.Event()
    monkeypatch.setattr(earshot_setup, "install",
                        lambda _progress: go.wait(10) and {"version": "26.12.27.1"})
    try:
        with TestClient(create_app(session, FakeEngine())) as client:
            assert client.get("/api/earshot").json()["job"] is None
            first = client.post("/api/earshot/install").json()["job"]
            assert client.post("/api/earshot/install").json()["job"] == first
            assert client.get("/api/earshot").json()["job"] == first
            go.set()
            for _ in range(200):
                if session.jobs.list()[-1]["state"] == "completed":
                    break
                time.sleep(0.02)
            assert session.jobs.list()[-1]["result"] == {"version": "26.12.27.1"}
            mixing = threading.Event()
            session.jobs.submit("mix_preview", "mix", lambda _p: mixing.wait(10))
            answer = client.post("/api/earshot/install")
            mixing.set()
            assert answer.status_code == 409
            assert answer.json()["error"]["key"] == "error.earshot.mixing"
    finally:
        go.set()
        session.close()
