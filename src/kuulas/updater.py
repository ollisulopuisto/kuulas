"""Sparkle auto-update for the packaged Mac app (WP90, docs/desktop.md "Updates").

``scripts/build_dmg.sh`` puts Sparkle.framework in
``Kuulas.app/Contents/Library/Frameworks`` and signs it there itself (Briefcase's
parallel signing of Contents/Frameworks broke it), and ``scripts/stage_bundle.py``
writes the feed and the public key into Info.plist.
Sparkle does the rest: it checks the feed once a day, shows the release notes, downloads
the signed .dmg, checks its EdDSA signature against the key, replaces the app and
starts it again. Check for Updates… in the Kuulas menu and in Help asks at once.

Test versions: one feed, and Sparkle's channels (``update_channel.py``). ``feed_delegate``
answers which channels this user asked for, at every check.

The feed (``appcast.xml`` on the repository's ``appcast`` branch, served by GitHub
Pages; docs/desktop.md says why not by raw.githubusercontent.com) is written by the
``appcast`` workflow whenever a release is published, so a draft never reaches testers.

Off macOS, in a development run (no framework beside the executable) and in a build
without a public key, nothing starts and the menu item says why. Nothing here may stop
the window: every failure is logged.
"""

from __future__ import annotations

import logging
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from . import native_menu, update_channel
from .messages import AUTO, t

log = logging.getLogger("kuulas.updater")

FEED_URL = "https://ollisulopuisto.github.io/kuulas/appcast.xml"

#: The running controller (``SPUStandardUpdaterController``); Sparkle keeps no
#: reference of its own, so dropping it stops the updater.
_state: dict[str, Any] = {}

#: Set beside ``AppleLanguages`` when the value there is ours (``match_language``).
_OUR_LANGUAGE = "KuulasSetAppleLanguages"


def framework_path(executable: str | Path | None = None) -> Path:
    """Where build_dmg.sh puts Sparkle: Contents/MacOS/Kuulas ->
    Contents/Library/Frameworks/Sparkle.framework."""
    exe = Path(executable if executable is not None else sys.executable)
    return exe.parent.parent / "Library" / "Frameworks" / "Sparkle.framework"


def configured(info: dict) -> bool:
    """Sparkle 2 refuses an update without an EdDSA key, so both must be there."""
    return bool(info.get("SUFeedURL")) and bool(info.get("SUPublicEDKey"))


def _bundle_info() -> dict:
    from Foundation import NSBundle  # noqa: PLC0415

    info = NSBundle.mainBundle().infoDictionary() or {}
    return {str(k): info[k] for k in info}


def load_controller_class(path: Path) -> Any:
    """Load Sparkle.framework and return its SPUStandardUpdaterController class.
    Raises when the framework does not load (a bad signature, a wrong architecture)."""
    import objc  # noqa: PLC0415

    names: dict[str, Any] = {}
    objc.loadBundle("Sparkle", names, bundle_path=str(path))
    return objc.lookUpClass("SPUStandardUpdaterController")


def _main_thread() -> Callable[[Callable[[], None]], None]:
    from PyObjCTools import AppHelper  # noqa: PLC0415

    return AppHelper.callAfter


_target_class: Any = None


def menu_target(run: Callable[[], None]) -> Any:
    """The object behind Check for Updates… in the Kuulas menu. Sparkle's controller as
    the target greys the item out, with no reason given, while a check of its own runs
    (at every start, and through a whole automatic download). Ours never does."""
    global _target_class  # noqa: PLW0603 - one PyObjC class per process
    if _target_class is None:
        from Foundation import NSObject  # noqa: PLC0415

        class KuulasUpdateTarget(NSObject):
            def checkUpdates_(self, _sender):  # noqa: N802
                self.run()

        _target_class = KuulasUpdateTarget
    target = _target_class.alloc().init()
    target.run = run
    return target


#: Sparkle's error codes that are no failure: nothing newer, and the user cancelled.
_NO_FAILURE = {1001, 4007}


def failure_reason(error: Any) -> str:
    """Why Sparkle gave up, for the log: its own window says only that something went
    wrong. The cause is in the errors underneath (the network's own code). Empty when it
    was no failure. No addresses: only domains, codes and Apple's descriptions."""
    if error is None or (str(error.domain()) == "SUSparkleErrorDomain"
                         and int(error.code()) in _NO_FAILURE):
        return ""
    parts = []
    while error is not None and len(parts) < 5:  # never a loop
        parts.append(f"{error.domain()} {int(error.code())}: "
                     f"{error.localizedDescription()}")
        error = (error.userInfo() or {}).get("NSUnderlyingError")
    return " <- ".join(parts)


_delegate_class: Any = None


def feed_delegate(channels: Callable[[], list[str]]) -> Any:
    """The delegate Sparkle asks which channels it may offer (none: releases only)."""
    global _delegate_class  # noqa: PLW0603 - one PyObjC class per process
    if _delegate_class is None:
        from Foundation import NSObject, NSSet  # noqa: PLC0415

        class KuulasUpdateDelegate(NSObject):
            def allowedChannelsForUpdater_(self, _updater):  # noqa: N802
                try:
                    return NSSet.setWithArray_(self.channels())
                except Exception as e:  # noqa: BLE001 - releases are still offered
                    log.warning(t("log.updater.failed", error=str(e)))
                    return NSSet.set()

            def updater_didAbortWithError_(self, _updater, error):  # noqa: N802
                try:
                    reason = failure_reason(error)
                    if reason:
                        log.warning(t("log.updater.check_failed", error=reason))
                except Exception as e:  # noqa: BLE001 - only the log line is lost
                    log.warning(t("log.updater.failed", error=str(e)))

        _delegate_class = KuulasUpdateDelegate
    delegate = _delegate_class.alloc().init()
    delegate.channels = channels
    return delegate


def _say(title: str, text: str) -> None:
    """A plain Mac alert: the start page has no notices of its own."""
    import AppKit  # noqa: PLC0415

    alert = AppKit.NSAlert.alloc().init()
    alert.setMessageText_(title)
    alert.setInformativeText_(text)
    alert.runModal()


def _check() -> None:
    """Ask Sparkle, or say why it cannot be asked now. Main thread. Never raises."""
    try:
        controller = _state["controller"]
        sparkle = controller.updater()
        if sparkle.canCheckForUpdates():
            controller.checkForUpdates_(None)
            return
        busy = sparkle.sessionInProgress()
        _say(t("desktop.update.title"),
             t("desktop.update.busy" if busy else "ui.update.unavailable"))
    except Exception as e:  # noqa: BLE001
        log.warning(t("log.updater.failed", error=str(e)))


def start(*, platform: str | None = None, executable: str | Path | None = None,
          info: dict | None = None, load: Callable[[Path], Any] | None = None,
          main_thread: Callable[[Callable[[], None]], None] | None = None) -> bool:
    """Start Sparkle's standard updater (its own daily check and its own windows).
    True once queued; False off macOS, outside the app bundle, without a key, or when
    the framework does not load. Never raises."""
    platform = sys.platform if platform is None else platform
    if platform != "darwin":
        return False
    path = framework_path(executable)
    if not path.is_dir():
        return False
    try:
        info = _bundle_info() if info is None else info
        if not configured(info):
            log.info(t("log.updater.not_configured"))
            return False
        cls = (load or load_controller_class)(path)
        main_thread = main_thread or _main_thread()
    except Exception as e:  # noqa: BLE001 - the app runs without updates
        log.warning(t("log.updater.failed", error=str(e)))
        return False

    def work() -> None:
        try:
            # Sparkle keeps no reference to its delegate, so _state does.
            _state["delegate"] = feed_delegate(update_channel.channels)
            _state["controller"] = (
                cls.alloc().initWithStartingUpdater_updaterDelegate_userDriverDelegate_(
                    True, _state["delegate"], None))
            # A menu item does not keep its target, so _state does.
            _state["target"] = menu_target(_check)
            native_menu.add_app_item(
                t("cmd.app.check_updates"), "checkUpdates:", _state["target"])
        except Exception as e:  # noqa: BLE001
            log.warning(t("log.updater.failed", error=str(e)))

    main_thread(work)
    return True


def match_language(setting: str, *, platform: str | None = None,
                   executable: str | Path | None = None, defaults: Any = None) -> bool:
    """Give macOS the language chosen in View > Language, so Sparkle's windows and the
    system's own menu items use it too. System Settings keeps a per-app language in the
    same place (``AppleLanguages`` in the app's own preferences), so with ``"auto"`` only
    a value we wrote ourselves is removed. Call before the window is made; what macOS has
    already read by then follows at the next start. Packaged app only. True when it
    changed something. Never raises."""
    platform = sys.platform if platform is None else platform
    if platform != "darwin" or not framework_path(executable).is_dir():
        return False
    try:
        if defaults is None:
            from Foundation import NSUserDefaults  # noqa: PLC0415

            defaults = NSUserDefaults.standardUserDefaults()
        if setting != AUTO:
            defaults.setObject_forKey_([setting], "AppleLanguages")
            defaults.setObject_forKey_(True, _OUR_LANGUAGE)
            return True
        if not defaults.objectForKey_(_OUR_LANGUAGE):
            return False
        defaults.removeObjectForKey_("AppleLanguages")
        defaults.removeObjectForKey_(_OUR_LANGUAGE)
    except Exception as e:  # noqa: BLE001 - the app runs in either language
        log.warning(t("log.updater.failed", error=str(e)))
        return False
    return True


def available() -> bool:
    return _state.get("controller") is not None


def check_now(main_thread: Callable[[Callable[[], None]], None] | None = None) -> bool:
    """Help > Check for Updates…: Sparkle's own window says what it found,
    or an alert why it cannot look now. False when
    the updater is not running (the page says why)."""
    if not available():
        return False
    try:
        (main_thread or _main_thread())(_check)
    except Exception as e:  # noqa: BLE001
        log.warning(t("log.updater.failed", error=str(e)))
        return False
    return True
