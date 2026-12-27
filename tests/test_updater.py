"""Sparkle auto-update in the packaged Mac app (WP90)."""

from __future__ import annotations

import typing
from pathlib import Path

import pytest

from kuulas import selftest, updater


@pytest.fixture(autouse=True)
def _no_controller(monkeypatch):
    updater._state.clear()
    monkeypatch.setattr(updater, "menu_target", lambda run: run)  # PyObjC on a Mac
    monkeypatch.setattr(updater, "feed_delegate", lambda channels: channels)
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
        self.session = False
        self.can_check = True
        FakeController.instances.append(self)

    @classmethod
    def alloc(cls):
        return cls()

    def initWithStartingUpdater_updaterDelegate_userDriverDelegate_(  # noqa: N802
            self, start, delegate, driver):
        self.started = start
        self.delegate = delegate
        return self

    def checkForUpdates_(self, sender):  # noqa: N802
        self.checked += 1

    def updater(self):
        return self

    def sessionInProgress(self):  # noqa: N802
        return self.session

    def canCheckForUpdates(self):  # noqa: N802
        return self.can_check


def now(fn):
    fn()


def test_the_framework_is_found_outside_the_folders_briefcase_signs(tmp_path):
    exe = bundle(tmp_path)
    assert updater.framework_path(exe) == (
        tmp_path / "Kuulas.app" / "Contents" / "Library" / "Frameworks"
        / "Sparkle.framework")


def test_the_feed_is_the_appcast_branch_served_by_github_pages():
    assert updater.FEED_URL == "https://ollisulopuisto.github.io/kuulas/appcast.xml"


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


def test_sparkle_asks_kuulas_which_channels_to_offer(tmp_path):
    updater.start(platform="darwin", executable=bundle(tmp_path), info=INFO,
                  load=lambda path: FakeController, main_thread=now)
    assert FakeController.instances[-1].delegate is updater.update_channel.channels
    assert updater._state["delegate"] is FakeController.instances[-1].delegate


def test_a_running_updater_is_in_the_app_menu_before_any_project_is_open(
        tmp_path, monkeypatch):
    added = []
    monkeypatch.setattr(updater.native_menu, "add_app_item",
                        lambda *args: added.append(args) or True)
    updater.start(platform="darwin", executable=bundle(tmp_path), info=INFO,
                  load=lambda path: FakeController, main_thread=now)
    [(label, action, run)] = added
    # Our own target, not Sparkle's controller: that one greys the item out while a
    # check of its own runs, as it does at every start (owner 2026-12-26).
    assert (label, action) == (updater.t("cmd.app.check_updates"), "checkUpdates:")
    run()
    assert FakeController.instances[-1].checked == 1


def test_a_menu_failure_leaves_the_updater_running(tmp_path, monkeypatch):
    def broken(*args):
        raise RuntimeError("no menu")

    monkeypatch.setattr(updater.native_menu, "add_app_item", broken)
    updater.start(platform="darwin", executable=bundle(tmp_path), info=INFO,
                  load=lambda path: FakeController, main_thread=now)
    assert updater.available()


class FakeDefaults(dict):
    def objectForKey_(self, key):  # noqa: N802
        return self.get(key)

    def setObject_forKey_(self, value, key):  # noqa: N802
        self[key] = value

    def removeObjectForKey_(self, key):  # noqa: N802
        self.pop(key, None)


def test_the_language_chosen_in_kuulas_is_also_sparkles(tmp_path):
    exe = bundle(tmp_path)
    defaults = FakeDefaults()

    def match(setting, **kw):
        return updater.match_language(
            setting, **{"platform": "darwin", "executable": exe,
                        "defaults": defaults, **kw})

    assert match("fi")
    assert defaults["AppleLanguages"] == ["fi"]
    assert match("auto")  # back to the system: our own choice goes
    assert defaults == {}
    # A language chosen for Kuulas in System Settings uses the same key and stays.
    defaults["AppleLanguages"] = ["sv"]
    assert not match("auto")
    assert defaults == {"AppleLanguages": ["sv"]}
    assert not match("fi", platform="linux")
    assert not match("fi", executable=tmp_path / "python")  # not python's own settings
    assert defaults == {"AppleLanguages": ["sv"]}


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


@pytest.mark.parametrize(("session", "key"), [
    (True, "desktop.update.busy"), (False, "ui.update.unavailable")])
def test_a_check_that_cannot_start_says_why(tmp_path, monkeypatch, session, key):
    said = []
    monkeypatch.setattr(updater, "_say", lambda title, text: said.append((title, text)))
    updater.start(platform="darwin", executable=bundle(tmp_path), info=INFO,
                  load=lambda path: FakeController, main_thread=now)
    controller = FakeController.instances[-1]
    controller.session, controller.can_check = session, False
    assert updater.check_now(main_thread=now) is True  # answered here, not by the page
    assert controller.checked == 0
    assert said == [(updater.t("desktop.update.title"), updater.t(key))]


def test_an_update_window_already_open_comes_forward(tmp_path):
    updater.start(platform="darwin", executable=bundle(tmp_path), info=INFO,
                  load=lambda path: FakeController, main_thread=now)
    controller = FakeController.instances[-1]
    controller.session = True  # Sparkle shows an update: asking again focuses it
    updater.check_now(main_thread=now)
    assert controller.checked == 1


# -- the packaged app's selftest ------------------------------------------------------

def test_selftest_loads_sparkle_inside_the_app(monkeypatch, tmp_path):
    exe = bundle(tmp_path)
    monkeypatch.setattr(selftest, "_in_bundle", lambda: True)
    monkeypatch.setattr(updater.sys, "executable", str(exe))
    monkeypatch.setattr(updater, "load_controller_class", lambda path: FakeController)
    monkeypatch.setattr(updater, "_bundle_info", lambda: INFO)

    class Delegate:  # PyObjC on a Mac
        def __init__(self, channels):
            self.allowedChannelsForUpdater_ = lambda _updater: channels()

    monkeypatch.setattr(updater, "feed_delegate", Delegate)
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


class FakeError:
    """An NSError as PyObjC gives it."""

    def __init__(self, domain, code, text, under=None):
        self._it = domain, code, text
        self._under = under

    def domain(self):
        return self._it[0]

    def code(self):
        return self._it[1]

    def localizedDescription(self):  # noqa: N802
        return self._it[2]

    def userInfo(self):  # noqa: N802
        return {"NSUnderlyingError": self._under} if self._under else None


def test_the_log_says_why_sparkle_gave_up():
    network = FakeError("NSURLErrorDomain", -1200, "A TLS error")
    error = FakeError("SUSparkleErrorDomain", 2001, "An error occurred", network)
    assert updater.failure_reason(error) == (
        "SUSparkleErrorDomain 2001: An error occurred <- "
        "NSURLErrorDomain -1200: A TLS error")


@pytest.mark.parametrize("code", [1001, 4007])
def test_nothing_newer_or_a_cancelled_update_is_no_failure(code):
    assert updater.failure_reason(FakeError("SUSparkleErrorDomain", code, "x")) == ""
    assert updater.failure_reason(None) == ""
