"""Sparkle auto-update in the packaged Mac app (WP90)."""

from __future__ import annotations

import typing
from pathlib import Path

import pytest

from kuulas import selftest, updater


@pytest.fixture(autouse=True)
def _no_controller():
    updater._state.clear()
    yield
    updater._state.clear()


def bundle(tmp_path: Path) -> Path:
    """A fake Kuulas.app with Sparkle.framework where build_dmg.sh puts it."""
    exe = tmp_path / "Kuulas.app" / "Contents" / "MacOS" / "Kuulas"
    exe.parent.mkdir(parents=True)
    exe.write_text("")
    (tmp_path / "Kuulas.app" / "Contents" / "Library" / "Frameworks"
     / "Sparkle.framework").mkdir(parents=True)
    return exe


INFO = {"SUFeedURL": updater.FEED_URL, "SUPublicEDKey": "a" * 44}


class FakeController:
    instances: typing.ClassVar[list] = []

    def __init__(self):
        self.checked = 0
        FakeController.instances.append(self)

    @classmethod
    def alloc(cls):
        return cls()

    def initWithStartingUpdater_updaterDelegate_userDriverDelegate_(  # noqa: N802
            self, start, delegate, driver):
        self.started = start
        return self

    def checkForUpdates_(self, sender):  # noqa: N802
        self.checked += 1


def now(fn):
    fn()


def test_the_framework_is_found_outside_the_folders_briefcase_signs(tmp_path):
    exe = bundle(tmp_path)
    assert updater.framework_path(exe) == (
        tmp_path / "Kuulas.app" / "Contents" / "Library" / "Frameworks"
        / "Sparkle.framework")


def test_the_feed_is_the_appcast_branch_of_the_public_repository():
    assert updater.FEED_URL == (
        "https://raw.githubusercontent.com/ollisulopuisto/kuulas/appcast/appcast.xml")


def test_configured_needs_both_the_feed_and_the_public_key():
    assert updater.configured(INFO)
    assert not updater.configured({"SUFeedURL": updater.FEED_URL})
    assert not updater.configured({"SUPublicEDKey": "a" * 44})
    assert not updater.configured({})


def test_start_runs_the_updater_on_the_main_thread(tmp_path):
    exe = bundle(tmp_path)
    assert updater.start(platform="darwin", executable=exe, info=INFO,
                         load=lambda path: FakeController, main_thread=now)
    assert updater.available()
    assert FakeController.instances[-1].started is True


def test_start_does_nothing_off_mac_without_the_framework_or_without_a_key(tmp_path):
    exe = bundle(tmp_path)
    load = lambda path: FakeController  # noqa: E731
    assert not updater.start(platform="linux", executable=exe, info=INFO, load=load,
                             main_thread=now)
    assert not updater.start(platform="darwin", executable=tmp_path / "python",
                             info=INFO, load=load, main_thread=now)
    assert not updater.start(platform="darwin", executable=exe, info={}, load=load,
                             main_thread=now)
    assert not updater.available()


def test_a_framework_that_fails_to_load_never_stops_the_app(tmp_path):
    exe = bundle(tmp_path)

    def broken(path):
        raise OSError("code signature invalid")

    assert not updater.start(platform="darwin", executable=exe, info=INFO, load=broken,
                             main_thread=now)
    assert not updater.available()


def test_check_now_asks_sparkle_and_says_whether_it_could(tmp_path):
    assert updater.check_now(main_thread=now) is False
    updater.start(platform="darwin", executable=bundle(tmp_path), info=INFO,
                  load=lambda path: FakeController, main_thread=now)
    assert updater.check_now(main_thread=now) is True
    assert FakeController.instances[-1].checked == 1


# -- the packaged app's selftest ------------------------------------------------------

def test_selftest_loads_sparkle_inside_the_app(monkeypatch, tmp_path):
    exe = bundle(tmp_path)
    monkeypatch.setattr(selftest, "_in_bundle", lambda: True)
    monkeypatch.setattr(updater.sys, "executable", str(exe))
    monkeypatch.setattr(updater, "load_controller_class", lambda path: FakeController)
    monkeypatch.setattr(updater, "_bundle_info", lambda: INFO)
    assert selftest.check_updater() == "Sparkle loads; update key in Info.plist"
    monkeypatch.setattr(updater, "_bundle_info", dict)
    assert selftest.check_updater() == "Sparkle loads; no update key (updates off)"
    assert "updater" in selftest.CHECKS


def test_selftest_fails_when_the_app_lacks_or_cannot_load_sparkle(monkeypatch, tmp_path):
    monkeypatch.setattr(selftest, "_in_bundle", lambda: True)
    monkeypatch.setattr(updater.sys, "executable", str(tmp_path / "MacOS" / "Kuulas"))
    with pytest.raises(selftest.SelftestError):
        selftest.check_updater()
    monkeypatch.setattr(updater.sys, "executable", str(bundle(tmp_path)))

    def broken(path):
        raise OSError("library not loaded")

    monkeypatch.setattr(updater, "load_controller_class", broken)
    with pytest.raises(OSError, match="library not loaded"):
        selftest.check_updater()


def test_selftest_from_source_only_reports(monkeypatch):
    monkeypatch.setattr(selftest, "_in_bundle", lambda: False)
    assert selftest.check_updater().startswith("not bundled")
