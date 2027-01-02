"""``kuulas --selftest``: a headless smoke check of an installed build (WP73).

Run by ``scripts/build_dmg.sh`` against the built app, and by a tester who wants to know
whether a build works at all. No window and no audio device: it checks that the libraries
load from where they are installed, that ffmpeg is found, that the UI files are served,
that a project opens and the server answers, and that the numba-compiled loudness meter
runs. The report lines are a fixed format for the build script to read, not user text, so
they are not translated: ``ok   <check>: <detail>`` / ``FAIL <check>: <error>``, then one
summary line.
"""

from __future__ import annotations

import importlib
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from types import SimpleNamespace

#: Imported to prove the compiled libraries and their bundled dylibs load.
LIBRARIES = ("numpy", "scipy", "numba", "pedalboard", "soundfile", "soxr", "lxml",
             "sounddevice", "speechmix", "nhsx", "silencelearn", "wordalign",
             "fastapi", "uvicorn")

TIMEOUT = 20


class SelftestError(Exception):
    """A failed check. Its text is a diagnostic line for the build script and for the
    bug report, in English like the rest of the report (see the module docstring)."""


def check_build() -> str:
    from .build_info import build_label  # noqa: PLC0415

    return build_label()


def check_libraries() -> str:
    libraries = LIBRARIES
    if _in_bundle():
        libraries += ("faster_whisper", "torch", "torchaudio")
    for name in libraries:
        importlib.import_module(name)
    import soundfile  # noqa: PLC0415

    return f"{len(libraries)} imported, libsndfile {soundfile.__libsndfile_version__}"


def check_ffmpeg() -> str:
    from speechmix.binaries import get_binary_path  # noqa: PLC0415

    lines = []
    for tool in ("ffmpeg", "ffprobe"):
        path = get_binary_path(tool)
        done = subprocess.run(  # noqa: S603 - the tool speechmix found, fixed argument
            [path, "-version"], capture_output=True, text=True, timeout=TIMEOUT,
            check=True, stdin=subprocess.DEVNULL)
        lines.append(f"{done.stdout.splitlines()[0].split(' Copyright')[0]} ({path})")
    return "; ".join(lines)


def check_ui() -> str:
    from .server import UI_DIR  # noqa: PLC0415

    index = UI_DIR / "index.html"
    if not index.is_file():
        problem = f"no index.html in {UI_DIR}"
        raise SelftestError(problem)
    return str(UI_DIR)


def check_server() -> str:
    """A tiny project, opened as the window opens it: the same thread and app."""
    from .desktop import RunningProject  # noqa: PLC0415

    with tempfile.TemporaryDirectory(prefix="kuulas-selftest-") as tmp:
        running = RunningProject(str(Path(tmp) / "Selftest.kuulas"))
        try:
            # Keeps the cookie the window's address gives, as the window does.
            window = urllib.request.build_opener(urllib.request.HTTPCookieProcessor())
            with window.open(running.window_url, timeout=TIMEOUT) as r:
                page = r.read().decode("utf-8", "replace")
            with window.open(running.url + "api/state", timeout=TIMEOUT) as r:
                state = json.loads(r.read())
        finally:
            running.stop()
    if "<html" not in page.lower():
        problem = "the UI page was not served"
        raise SelftestError(problem)
    return f"/api/state answered ({len(state)} keys), UI page served"


def check_meter() -> str:
    """The loudness meter compiles with numba on first use: the library most likely to
    fail only once installed (a missing cache folder, a blocked JIT)."""
    import numpy as np  # noqa: PLC0415
    from speechmix.meter import IntegratedMeter  # noqa: PLC0415

    rate = 48000
    t = np.arange(rate * 2) / rate
    meter = IntegratedMeter(rate)
    meter.add(0.1 * np.sin(2 * np.pi * 440 * t))
    value = meter.value()
    if value is None or not -40 < value < 0:
        problem = f"implausible loudness {value}"
        raise SelftestError(problem)
    return f"{value:.1f} LUFS for a 440 Hz sine at 0.1"


def check_speech() -> str:
    """Whisper's speech detector and the word aligner's step run, not only import: their
    libraries are slimmed for the app (scripts/slim_bundle.py), and a part missing from
    one shows only when it is used. No model is downloaded."""
    if not _in_bundle():
        return "not bundled (running from source: the engines are optional)"
    import numpy as np  # noqa: PLC0415
    import torch  # noqa: PLC0415
    from faster_whisper.vad import get_speech_timestamps  # noqa: PLC0415
    from torchaudio.functional import forced_align  # noqa: PLC0415

    found = get_speech_timestamps(np.zeros(16000, dtype=np.float32))
    if found:
        problem = f"the detector heard speech in silence: {found}"
        raise SelftestError(problem)
    layer = torch.nn.TransformerEncoderLayer(8, 2, batch_first=True).eval()
    with torch.inference_mode():
        scores = torch.log_softmax(layer(torch.zeros(1, 20, 8)), dim=-1)
        path, _ = forced_align(scores, torch.tensor([[1, 2, 3]]), blank=0)
    if path.shape != (1, 20):
        problem = f"the aligner gave {tuple(path.shape)}"
        raise SelftestError(problem)
    return "speech detector and aligner run"


def check_tinyasr() -> str:
    """Bundled TinyASR starts, loads its model and hears nothing in silence."""
    if not _in_bundle():
        return "not bundled (running from source: scripts/build_tinyasr.sh makes it)"
    import numpy as np  # noqa: PLC0415
    import soundfile as sf  # noqa: PLC0415

    from . import local_tinyasr  # noqa: PLC0415

    with tempfile.TemporaryDirectory(prefix="kuulas-selftest-") as tmp:
        path = Path(tmp) / "silence.wav"
        sf.write(path, np.zeros(96_000, dtype=np.float32), 48_000)
        words = local_tinyasr.local(path)
    if words:
        problem = f"TinyASR heard words in silence: {[word['w'] for word in words]}"
        raise SelftestError(problem)
    return "the program runs and its model loads"


def check_recorder() -> str:
    """The recorder (WP12a) starts from this installation as its own process and records
    one second from its fake source (no microphone, no permission prompt): proof that the
    bundle can start ``python -m kuulas_recorder`` and its worker."""
    if sys.platform == "win32":
        return "not supported on Windows (recorder uses Unix sockets)"
    import os  # noqa: PLC0415
    import time  # noqa: PLC0415

    from kuulas_recorder.client import RecorderClient, spawn_supervisor  # noqa: PLC0415

    # A short folder: a socket path must stay under 104 bytes on macOS.
    with tempfile.TemporaryDirectory(prefix="kr", dir="/tmp") as tmp:
        root = Path(tmp)
        spec = root / "fake.json"
        spec.write_text(json.dumps({
            "devices": [{"index": 0, "name": "Selftest", "channels": 1,
                         "default_rate": 48000.0, "hostapi": "fake", "default": True}],
            "epoch_ns": time.monotonic_ns()}), encoding="utf-8")
        env = {**os.environ, "KUULAS_RECORDER_FAKE": str(spec)}
        sock = root / "s.sock"
        proc = spawn_supervisor(sock, state_dir=root / "state", env=env)
        try:
            with RecorderClient.connect(sock, timeout=TIMEOUT) as rec:
                rec.request("start", folder=str(root), take="Take 1", channels=[1],
                            names=["Selftest"])
                time.sleep(1.0)
                take = rec.request("stop")["take"]
                rec.request("quit")
            proc.wait(timeout=TIMEOUT)
        finally:
            if proc.poll() is None:
                proc.kill()
        if take["frames"] < 48000 // 2:
            problem = f"only {take['frames']} frames recorded in a second"
            raise SelftestError(problem)
    return f"{take['take']}: {take['frames']} frames, {take['stop_reason']}"


def check_worker() -> str:
    """The transcription worker (WP79) starts from this installation, as the editor starts
    it, and runs a job with the ``selftest`` backend (no engine, no audio, no network) to
    ``completed``. In the app ``sys.executable`` is the bundle's launcher, not a Python:
    this is the check that a background transcription can run at all (it did not, once:
    every job showed as interrupted)."""
    import time  # noqa: PLC0415

    from . import bgjobs, colab_transcribe  # noqa: PLC0415

    with tempfile.TemporaryDirectory(prefix="kuulas-selftest-") as tmp:
        folder = Path(tmp) / "Selftest.kuulas"
        job_id = bgjobs.create_job(
            folder, backend="selftest",
            items=[{"id": "m0", "name": "selftest", "path": "selftest.wav"}],
            previous={}, names=["selftest"], model=None, language=None, settings=None)
        bgjobs.start_worker_process(bgjobs.job_file(folder, job_id))
        deadline = time.monotonic() + 3 * TIMEOUT
        status: dict = {}
        while time.monotonic() < deadline:
            status = bgjobs.read_json(bgjobs.status_file(folder, job_id)) or {}
            if status.get("state") in bgjobs.FINISHED:
                break
            time.sleep(0.1)
        if status.get("state") != "completed":
            problem = (f"the worker did not complete the job (state "
                       f"{status.get('state')}, pid {status.get('pid')}, "
                       f"error {status.get('error')})")
            raise SelftestError(problem)
        words = colab_transcribe.read_words_json(
            bgjobs.result_file(folder, job_id, "m0"))["words"]
    return f"completed, {len(words)} word(s) in the result file"


def check_tools() -> str:
    """Where the programs Colab transcription needs are found with the PATH an app
    started from Finder has. Information only: a missing one is reported when a job
    needs it, with the command and the folder (``error.colab.not_found``)."""
    import os  # noqa: PLC0415

    from . import bundle, colab_signin, colab_transcribe, toolpath  # noqa: PLC0415
    from .messages import t  # noqa: PLC0415

    program = colab_transcribe.default_command()[0]
    found = toolpath.resolve(program)
    parts = [f"{program}: {found or 'not found'}",
             f"colab: {toolpath.resolve('colab') or 'not found'}",
             f"google sign-in: {'yes' if colab_signin.signed_in() else 'no'}",
             f"PATH has {len(toolpath.search_path(os.environ).split(os.pathsep))}"
             " folders"]
    resources = bundle.resources_dir(__file__)
    if resources is not None:
        for name in ("uv", "uvx"):
            tool = resources / "bin" / name
            if not tool.is_file():
                problem = t("error.selftest.tool_missing", name=name)
                raise SelftestError(problem)
            done = subprocess.run(  # noqa: S603 - exact path inside this bundle
                [str(tool), "--version"], capture_output=True, text=True,
                timeout=TIMEOUT, check=False, stdin=subprocess.DEVNULL,
                env={**os.environ, "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"})
            if done.returncode != 0 or not done.stdout.startswith(f"{name} "):
                problem = t("error.selftest.tool_failed", name=name,
                            error=done.stderr.strip())
                raise SelftestError(problem)
            parts.append(done.stdout.strip())
    return "; ".join(parts)


def check_model_tls() -> str:
    """Check packaged roots offline; DMG builds also probe the SDK wheel CDN."""
    import os  # noqa: PLC0415
    import ssl  # noqa: PLC0415

    import certifi  # noqa: PLC0415

    from . import local_models  # noqa: PLC0415
    from .messages import t  # noqa: PLC0415

    context = ssl.create_default_context()
    context.load_verify_locations(cafile=certifi.where())
    count = len(context.get_ca_certs())
    if (not context.check_hostname or context.verify_mode != ssl.CERT_REQUIRED
            or not count):
        problem = t("error.selftest.tls_invalid")
        raise SelftestError(problem)
    detail = f"{count} trusted roots"
    if os.environ.get("KUULAS_SELFTEST_HTTPS") == "1":
        url = local_models.ORUKEET_WHEEL
        # Fixed official Orukeet SDK wheel URL; no request-supplied URL.
        request = urllib.request.Request(  # noqa: S310
            url, headers={"Range": "bytes=0-7"})
        with urllib.request.urlopen(  # noqa: S310 - fixed HTTPS URL above
            request, timeout=TIMEOUT, context=context
        ) as response:
            response.read(8)
        detail += "; Orukeet SDK HTTPS verified"
    return detail


def _in_bundle() -> bool:
    from . import bundle  # noqa: PLC0415

    return bundle.resources_dir(__file__) is not None


def check_automixer() -> str:
    """The bundled automixer starts as Kuulas starts it (the launcher with ``-m
    automixer``) and answers ``--help`` with its usage: its package and every library
    its command line imports load from the bundle. From source there is no bundled one
    (Kuulas then runs ``uv run automixer`` in the podcast checkout): information only."""
    from . import automix  # noqa: PLC0415

    command = automix.bundled_command()
    if not _in_bundle():
        return "not bundled (running from source: the settings or uv run in the checkout)"
    if command is None:
        problem = "the automixer package is not in the bundle"
        raise SelftestError(problem)
    done = subprocess.run(  # noqa: S603 - the bundle's own launcher, fixed arguments
        [*command, "--help"], capture_output=True, text=True, timeout=3 * TIMEOUT,
        check=False, stdin=subprocess.DEVNULL)
    out = done.stdout + done.stderr
    if done.returncode != 0 or "usage: automixer" not in out:
        last = (out.strip().splitlines() or ["no output"])[-1]
        problem = f"automixer --help exited {done.returncode}: {last}"
        raise SelftestError(problem)
    flags = [f for f in ("--keep-music-level", "--events", "--progress") if f in out]
    return f"--help answered ({' '.join(flags) or 'no gated flags'})"


#: In the order they run; each is the function ``check_<name>`` in this module, looked
#: up when it runs (so a test can replace one).
CHECKS = ("build", "libraries", "ffmpeg", "ui", "server", "meter", "speech", "tinyasr",
          "recorder", "worker", "analysis_worker", "automixer", "tools", "model_tls",
          "updater", "mac_menus")


def check_updater() -> str:
    """Sparkle.framework is in the app and loads with the app's signature (WP90): a
    framework the build dropped, or one macOS refuses to load, would leave testers on
    their version for good without anyone noticing."""
    from . import updater  # noqa: PLC0415

    if not _in_bundle():
        return "not bundled (running from source: no updates)"
    path = updater.framework_path()
    if not path.is_dir():
        problem = f"Sparkle.framework is not in the app ({path})"
        raise SelftestError(problem)
    updater.load_controller_class(path)
    for channels in ([], ["test"]):
        asked = updater.feed_delegate(lambda c=channels: c)
        if [str(c) for c in asked.allowedChannelsForUpdater_(None)] != channels:
            problem = f"Sparkle would not be told the update channels {channels}"
            raise SelftestError(problem)
    if updater.configured(updater._bundle_info()):
        return "Sparkle loads; update key in Info.plist"
    return "Sparkle loads; no update key (updates off)"


def check_mac_menus() -> str:
    """The menu bar with the real AppKit and pywebview's own menus, which no Linux test
    has: "Edit" and "View" in English stayed in the bar twice (2026-12-12, 2026-12-21).
    Also the app's languages, which decide what language Sparkle's window is in."""
    if not _in_bundle():
        return "not bundled (running from source)"
    import AppKit  # noqa: PLC0415
    from webview.platforms.cocoa import BrowserView  # noqa: PLC0415

    from . import desktop, messages, native_menu, updater  # noqa: PLC0415

    for bundle in (AppKit.NSBundle.mainBundle(),
                   AppKit.NSBundle.bundleWithPath_(str(updater.framework_path()))):
        have = {str(x) for x in bundle.localizations()}
        if not set(messages.LANGUAGES) <= have:
            problem = f"{bundle.bundlePath()} lacks a language: {sorted(have)}"
            raise SelftestError(problem)

    app = AppKit.NSApplication.sharedApplication()
    main = AppKit.NSMenu.alloc().init()
    top = AppKit.NSMenuItem.alloc().init()
    top.setSubmenu_(AppKit.NSMenu.alloc().init())
    top.submenu().addItemWithTitle_action_keyEquivalent_("About", None, "")
    main.addItem_(top)
    view = SimpleNamespace(localization=desktop.pywebview_words())
    BrowserView._add_view_menu(view, main)
    BrowserView._add_edit_menu(view, main)
    app.setMainMenu_(main)
    untitled = str(main.itemArray()[1].title())

    def item(ident: str) -> dict:
        return {"kind": "item", "id": ident, "label": ident, "keys": "", "enabled": True}

    spec = [{"id": "edit", "label": "E", "items": [item(i) for i in
                                                    native_menu.NATIVE_EDITS]},
            {"id": "view", "label": "V", "items": [item("view.x")]},
            {"id": native_menu.APP_MENU_ID, "label": "K", "items": [item("Settings")]}]
    failed: list[bool] = []
    native_menu.install(spec, lambda _choice: None, main_thread=lambda fn: fn(),
                        on_done=lambda ok: failed.append(not ok))
    update_target = updater.menu_target(lambda: None)
    native_menu.add_app_item("Update", "checkUpdates:", update_target)
    main.itemArray()[0].submenu().update()
    if not main.itemArray()[0].submenu().itemArray()[1].isEnabled():
        problem = "Check for Updates… is greyed out"
        raise SelftestError(problem)
    bar = [str(i.title()) for i in main.itemArray()][1:]
    hidden = [native_menu._action(i) for i in main.itemArray()[1].submenu().itemArray()
              if i.isHidden() and i.allowsKeyEquivalentWhenHidden()]
    app_menu = [str(i.title()) for i in main.itemArray()[0].submenu().itemArray()]
    if (failed != [False] or bar != ["E", "V"]
            or app_menu[1:4] != ["Update", "", "Settings"]
            or hidden != list(native_menu.NATIVE_EDITS.values())):
        problem = f"menu bar {bar}, hidden {hidden}, app menu {app_menu}, {failed}"
        raise SelftestError(problem)
    return f"one Edit and one View (untitled bar item reads {untitled!r})"


def check_analysis_worker() -> str:
    """The analysis worker (``offload``, docs/PLAYBACK-PRIORITY.md) starts from this
    installation as the editor starts it, and runs at its lowered priority
    (``offload.WORKER_NICE``). Without it Auto-Silence and the loudness curves fall
    back to the editor process, where they compete with playback."""
    if sys.platform == "win32":
        return "priority controls are not available on Windows"
    from . import offload  # noqa: PLC0415

    info = offload.probe({"what": "priority"}, pause=False)
    nice = info.get("nice")
    if nice != offload.WORKER_NICE:
        problem = f"the analysis worker runs at nice {nice}, not {offload.WORKER_NICE}"
        raise SelftestError(problem)
    return f"nice {info['nice']}, darwin background {info.get('darwin_background')}"


def run() -> int:
    """Run every check, print one line each, return 0 when all passed."""
    failed = 0
    for name in CHECKS:
        try:
            print(f"ok   {name}: {globals()[f'check_{name}']()}", flush=True)
        except Exception as e:  # noqa: BLE001 - every failure is a line in the report
            failed += 1
            print(f"FAIL {name}: {type(e).__name__}: {e}", flush=True)
    print("selftest passed" if not failed else f"selftest FAILED ({failed})", flush=True)
    return 1 if failed else 0
