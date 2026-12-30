"""Mix with the automixer from inside kuulas (WP68 step 1).

The owner's automixer (``podcast/apps/automixer``) is a command line tool that
takes audio files. This module writes the edit's stems to a temporary folder
with the real "Export all tracks" code, runs the tool on them, puts the mix
beside the project and removes the stems, so nobody handles a WAV by hand.

Nothing here knows about jobs except the cancel flag and ``JobCancelledError``;
``Session.automix`` wraps ``run`` in a job. The process runner is injectable so
a test can use a fake script (or a fake runner) and never the real automixer.

Assumptions about the tool (README, not measured): it takes the audio files as
positional arguments and decides speech or music from the file names (the
exporter already adds " MUSIC" to music stems), ``-o`` names the output WAV,
``--target-lufs``, ``--ad-spot`` and ``--ad-duration`` take numbers, it exits
non-zero on failure and prints progress lines to stdout or stderr. With
``--progress`` it prints ``PROGRESS <0-100> <message>`` lines (percentages never
fall, the last is ``PROGRESS 100 done``); any other line is only shown as the
message.
"""

from __future__ import annotations

import contextlib
import importlib.metadata
import importlib.util
import itertools
import json
import logging
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, NoReturn

import soundfile as sf

from . import (
    automix_delivery,
    automix_remote,
    block_level,
    bundle,
    export,
    export_names,
    hand_adjusted,
    music_duck,
    music_level,
    plugins,
    processes,
    toolpath,
    whole_file,
)
from . import (
    chapters as chapters_module,
)
from . import (
    eta as eta_module,
)
from .jobs import JobCancelledError
from .messages import KuulasError, t

log = logging.getLogger("kuulas.automix")

#: What "uv run automixer" means for the owner: run in the podcast checkout. Used when
#: Kuulas runs from source; the app runs its own automixer (``bundled_command``).
DEFAULT_COMMAND = ["uv", "run", "automixer"]
DEFAULT_CWD = Path("Documents") / "koodi" / "podcast"
#: Writing the stems is this much of the bar; the automixer's own run is the rest.
STEMS_SHARE = 0.4
#: On another Mac the bar is: stems, upload, the automixer's run, download.
REMOTE_STEMS_SHARE = 0.15
REMOTE_RUN_FROM = 0.25
REMOTE_RUN_TO = 0.95
#: Lines rsync -v prints that are not a file name.
_RSYNC_CHATTER = re.compile(
    r"(sending|receiving|building|created|sent |total size|rsync[:(]|\./?$|$)")
#: The log kept for the UI, and the part of it an error carries.
LOG_LINES = 200
TAIL_LINES = 15
LUFS_RANGE = (-40.0, 0.0)
_PROGRESS = re.compile(r"PROGRESS\s+(\d{1,3})(?:\s+(.*))?$")
#: The tool reports these stages per track even when the stage is switched off
#: ("Olli: debleed" with ``--no-debleed``): stage word -> the option that runs it.
_STAGE_OPTION = {"debleed": "speech_debleed", "duck": "speech_mic_duck"}
#: What ssh exits with when the connection fails or breaks.
SSH_LOST = 255
#: How long a terminated automixer gets to exit before it is killed.
GRACE_SECONDS = 5

#: ``(command, cwd, on_line, cancel) -> exit code``; see ``run_process``.
RunProcess = Callable[
    [list[str], str | None, Callable[[str], None], threading.Event], int
]
#: ``(fraction, message, indeterminate=...)``
Report = Callable[..., None]


class AutomixError(KuulasError, RuntimeError):
    """A failed automixer run (a message key, so the job shows it translated)."""


def bundled_command(module_file: str | Path = __file__,
                    find_spec: Callable[[str], Any] = importlib.util.find_spec,
                    ) -> list[str] | None:
    """The command of the automixer shipped inside Kuulas.app, or None (running from
    source, or a bundle without it). It is the app's own executable with ``-m
    automixer``: in the app that is the launcher, which hands the arguments to
    ``bundle.main`` (it runs the package's ``automixer`` console script), so the
    automixer runs on the bundle's Python and libraries, with no checkout, uv or ssh."""
    if bundle.resources_dir(module_file) is None or find_spec("automixer") is None:
        return None
    return [sys.executable, "-m", "automixer"]


def resolve_settings(stored: dict | None, *, home: Path | None = None) -> dict[str, Any]:
    """The automixer settings with their defaults filled in: ``remote`` (run on another
    Mac, see ``automix_remote``; off by default), ``command`` (list),
    ``cwd`` (folder or None), ``extra_args`` (list of strings), ``output_dir`` (where the
    mix is written; None means beside the project's ``.kuulas`` folder) and ``temp_dir``
    (where the temporary stems go; None means the system's temporary folder, as the
    OS or ``$TMPDIR`` sets it). The default folder is the podcast checkout when it
    exists. In the app, with no command set, the command is the bundled automixer
    (``bundled_command``) and there is no default folder; a command or folder set in the
    settings always wins. ``options`` are the automixer's switches as settings (see
    ``OPTIONS``): only values that differ from the tool's own defaults, and only valid
    ones."""
    stored = stored or {}
    command = stored.get("command")
    bundled = None
    if not (isinstance(command, list) and command
            and all(isinstance(x, str) and x for x in command)):
        bundled = bundled_command()
        command = bundled or list(DEFAULT_COMMAND)
    extra = stored.get("extra_args")
    if not (isinstance(extra, list) and all(isinstance(x, str) for x in extra)):
        extra = []
    cwd = stored.get("cwd")
    if not (isinstance(cwd, str) and cwd.strip()):
        default = (Path.home() if home is None else home) / DEFAULT_CWD
        cwd = str(default) if default.is_dir() and bundled is None else None
    temp = stored.get("temp_dir")
    temp = temp.strip() if isinstance(temp, str) and temp.strip() else None
    out_dir = stored.get("output_dir")
    out_dir = out_dir.strip() if isinstance(out_dir, str) and out_dir.strip() else None
    return {"command": list(command), "cwd": cwd, "extra_args": list(extra),
            "temp_dir": temp, "output_dir": out_dir,
            "options": _tolerant_options(stored.get("options")),
            "remote": automix_remote.resolve(stored.get("remote"))}


def settings_path() -> Path:
    """The user's automixer settings: ``$KUULAS_AUTOMIXER_FILE`` (tests) or
    ``automixer.json`` in the per-user config folder."""
    override = os.environ.get("KUULAS_AUTOMIXER_FILE")
    if override:
        return Path(override)
    from .desktop import config_dir  # noqa: PLC0415 - desktop imports the session

    return config_dir() / "automixer.json"


def load_settings() -> dict:
    """The stored settings (``command``, ``cwd``, ``extra_args``, any subset);
    empty when the file is missing or damaged. ``resolve_settings`` fills defaults."""
    try:
        data = json.loads(settings_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def save_settings(settings: dict) -> dict:
    """Check and store the settings (atomic write); returns what was stored.
    Raises ``AutomixError`` (``error.automix.bad_settings``) for a wrong shape."""
    command, cwd, extra, temp, out = (settings.get(k) for k in (
        "command", "cwd", "extra_args", "temp_dir", "output_dir"))
    ok = (command is None or (isinstance(command, list) and command
                              and all(isinstance(x, str) and x for x in command)))
    ok = ok and (cwd is None or isinstance(cwd, str))
    ok = ok and (temp is None or isinstance(temp, str))
    ok = ok and (out is None or isinstance(out, str))
    ok = ok and (extra is None or (isinstance(extra, list)
                                   and all(isinstance(x, str) for x in extra)))
    if not ok:
        raise AutomixError("error.automix.bad_settings")
    keys = ("command", "cwd", "extra_args", "temp_dir", "output_dir")
    clean = {k: settings[k] for k in keys if settings.get(k) is not None}
    remote_on = False
    if settings.get("remote") is not None:
        try:
            clean["remote"] = automix_remote.clean(
                settings["remote"], (load_settings().get("remote")))
        except automix_remote.RemoteError as e:
            raise AutomixError(e.key, **e.params) from e
        remote_on = clean["remote"]["enabled"]
    if settings.get("options") is not None:
        # Plug-in names are looked up on this Mac, which is not the one that renders.
        clean["options"] = normalize_options(settings["options"], resolve=not remote_on)
        # The speaker balance cap belongs to the project and the run, not the settings.
        clean["options"].pop("balance_speakers_max_db", None)
    _write_settings(clean)
    return clean


def _write_settings(clean: dict) -> None:
    path = settings_path()
    try:
        whole_file.write_text(path, json.dumps(clean, indent=2), make_folder=True)
    except OSError as e:
        raise AutomixError("error.export.cannot_write", path=str(path),
                           error=str(e)) from e


def merge_options(values: dict[str, Any]) -> dict:
    """Set some switches in the stored settings and keep everything else (the command,
    the remote, the other switches, plug-ins as stored): "Apply series settings". A
    value equal to the tool's default is removed, as ``normalize_options`` stores it.
    Raises ``AutomixError`` for a bad value, before anything is written."""
    checked = {key: normalize_options({key: value}, resolve=False).get(key)
               for key, value in values.items()}
    stored = load_settings()
    options = dict(_tolerant_options(stored.get("options")))
    for key, value in checked.items():
        if value is None:
            options.pop(key, None)
        else:
            options[key] = value
    if options.get("keep_music_level") is True:
        options.pop("bed_under_speech_db", None)  # never both: the tool fails at once
    stored = {**stored, "options": options}
    _write_settings(stored)
    return stored


def _number(params: dict, key: str, low: float | None, high: float | None,
            *, default: float | None, above: float | None = None) -> float | None:
    value = params.get(key)
    message = "error.automix.bad_" + key
    if value is None:
        return default
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise AutomixError(message, value=value) from None
    bad = number != number or number in (float("inf"), float("-inf"))  # noqa: PLR0124 - NaN
    too_low = low is not None and number < low
    too_high = high is not None and number > high
    bad = bad or too_low or too_high
    bad = bad or (above is not None and number <= above)
    if bad:
        raise AutomixError(message, value=value)
    return number


def validate_params(params: dict) -> tuple[float, float | None, float | None]:
    """``(target_lufs, ad_spot, ad_duration)`` of a run, or ``AutomixError``."""
    return (_number(params, "target_lufs", *LUFS_RANGE, default=-16.0),
            _number(params, "ad_spot", 0, None, default=None),
            _number(params, "ad_duration", None, None, default=None, above=0))


def validate_range(params: dict) -> tuple[int, int] | None:
    """The run's ``range`` (``[start_frame, end_frame]``, timeline frames): only that part
    of the edit is mixed (a quick preview). None: the whole edit. A range past the end
    is cut there by the export. Anything but two whole frames, start below end and not
    negative, is ``AutomixError`` (``error.automix.bad_range``)."""
    rng = params.get("range")
    if rng is None:
        return None
    whole = (isinstance(rng, list | tuple) and len(rng) == 2
             and all(isinstance(x, int) and not isinstance(x, bool) for x in rng))
    if not whole or rng[0] < 0 or rng[1] <= rng[0]:
        raise AutomixError("error.automix.bad_range", range=str(rng)[:40])
    return int(rng[0]), int(rng[1])


def validate_tracks(params: dict, project) -> list[str] | None:
    """The run's ``track_ids``: only these tracks are mixed (a selection of some tracks).
    None: all of them. A list that is empty, not of strings or names a track the edit does
    not have is ``AutomixError`` (``error.automix.bad_tracks``)."""
    ids = params.get("track_ids")
    if ids is None:
        return None
    have = {tr.id for tr in project.tracks}
    if (not isinstance(ids, list) or not ids
            or not all(isinstance(i, str) and i in have for i in ids)):
        raise AutomixError("error.automix.bad_tracks")
    return list(ids)


def _span(first: int, end: int, rate: int, sep: str) -> str:
    """``mm<sep>ss-mm<sep>ss`` of a range (whole seconds, minutes not wrapped at 60)."""
    def one(frame: int) -> str:
        seconds = frame // rate
        return f"{seconds // 60:02d}{sep}{seconds % 60:02d}"

    return f"{one(first)}-{one(end)}"


#: What the automixer's folder route accepts (podcast repo, docs/KUULAS-INTEGRATION.md).
MANIFEST_RATE = 48000


def check_rate(session) -> None:
    """The automixer only takes 48 kHz: refuse before anything is written."""
    rate = session.history.state.rate
    if rate != MANIFEST_RATE:
        raise AutomixError("error.automix.bad_rate", rate=rate)


def check_stems(folder: Path) -> None:
    """Check the stems folder against the rules the automixer's folder route reads
    ``tracks.json`` with, so a mismatch is our error with the field named, not a
    refusal from the tool: version 1, rate 48000, start_frame 0, processing "dry",
    ``frames`` matching every file, each file's rate and channels,
    music stereo, unique names. Raises ``AutomixError`` (``bad_stems``)."""
    def fail(detail: str) -> NoReturn:
        raise AutomixError("error.automix.bad_stems", detail=detail)

    try:
        listing = json.loads((folder / "tracks.json").read_text("utf-8"))
    except (OSError, ValueError) as e:
        fail(f"tracks.json: {e}")
    for field, wanted in (("version", 1), ("rate", MANIFEST_RATE), ("start_frame", 0),
                          ("processing", "dry")):
        if listing.get(field) != wanted:
            fail(f"{field} is {listing.get(field)!r}, must be {wanted!r}")
    names: set[str] = set()
    for track in listing.get("tracks", []):
        name = track.get("name")
        if name in names:
            fail(f"duplicate track name {name!r}")
        names.add(name)
        kind = track.get("kind")
        if kind in ("music", "mastered") and track.get("channels") != 2:
            fail(f"track {name!r}: {kind} must be stereo")
        try:
            info = sf.info(folder / track["file"])
        except (OSError, KeyError, RuntimeError) as e:
            fail(f"track {name!r}: file missing or unreadable ({e})")
        if info.frames != listing.get("frames"):
            fail(f"track {name!r}: frames {info.frames} differ from "
                 f"frames {listing.get('frames')}")
        if info.samplerate != MANIFEST_RATE:
            fail(f"track {name!r}: rate {info.samplerate}")
        if info.channels != track.get("channels"):
            fail(f"track {name!r}: channels {info.channels} differ from the list")


def export_stems(session, folder: Path | str, report=None,
                 cancel: threading.Event | None = None,
                 span: tuple[int, int] | None = None,
                 track_ids: list[str] | None = None) -> dict:
    """Write the stems for the automixer into ``folder``: the "Export all tracks"
    files (dry, equal length, 48 kHz), music as
    stereo and ``tracks.json`` as version 1. With ``span`` (timeline frames) only that
    range: the stems start at its first frame and ``tracks.json`` says ``start_frame``
    0 (the folder route requires it). Returns the export result (its ``first`` and
    ``frames`` are the range as cut at the end, ``audio_key`` what it was made from)."""
    chosen: dict[str, Any] = {"folder": str(folder)}
    if span is not None:
        chosen["range"] = list(span)
    if track_ids is not None:
        chosen["track_ids"] = list(track_ids)
    args = {**session.tracks_export_args(chosen), "for_automixer": True}
    return export.run(session, args, report, cancel, file_name="stems")


def _shown(number: float) -> str:
    return str(int(number)) if number == int(number) else str(number)


def build_command(settings: dict, folder: Path, output: Path, *,
                  target_lufs: float, ad_spot: float | None,
                  ad_duration: float | None,
                  supported: dict[str, bool] | None = None,
                  events: bool = False,
                  deliver: tuple[str, int | None] | None = None,
                  chapters: Path | None = None,
                  tags: list[str] | None = None) -> list[str]:
    """The argument list (never a shell string): the command, the stems FOLDER (the
    one with ``tracks.json``; a list of files would take the automixer's in-memory
    route), ``-o``, the options of this run, ``--progress``, the switches that differ from
    the tool's defaults (``settings["options"]``), then the user's extra arguments.
    ``supported`` (``capabilities``) leaves out gated options the tool does not know.
    ``events`` (``supports_events``) adds ``--events``: the tool also prints structured
    ``@@kuulas`` lines (``parse_event``). It is not a user option. ``deliver`` is the
    finished file to make beside the WAV and ``chapters`` its chapters file
    (``automix_delivery``). ``tags`` (``repair_tags``) stand in for the speech plug-ins:
    the tool gives those to every track without a tag."""
    cmd = [*settings["command"], str(folder), "-o", str(output),
           "--target-lufs", _shown(target_lufs), "--progress"]
    if events:
        cmd.append("--events")
    if ad_spot is not None:
        cmd += ["--ad-spot", _shown(ad_spot)]
        if ad_duration is not None:
            cmd += ["--ad-duration", _shown(ad_duration)]
    if deliver is not None:
        kind, kbps = deliver
        cmd += ["--deliver", kind]
        if kbps is not None:
            cmd += ["--deliver-kbps", str(kbps)]
        if chapters is not None:
            cmd += ["--chapters", str(chapters)]
    options = settings.get("options") or {}
    if tags is not None:
        options = {k: v for k, v in options.items() if k != "speech_plugins"}
        cmd += tags
    cmd += option_flags(options, supported)
    return [*cmd, *settings["extra_args"]]


# -- the tool's switches as settings -----------------------------------------------------
#
# Read from ``podcast/apps/automixer/src/automixer/cli_mix.py`` (argparse defaults) and
# PIPELINE.md. ``kind``: ``bool`` (a stage; when the tool default is on, the flag is the
# ``--no-<x>`` one), ``number`` (``min``/``max``), ``text`` (one argument), ``list``
# (``nargs="+"`` paths). ``parent``: the number only means something while that stage is
# on. ``minimal``: ``--minimal`` switches this stage off, so it is not sent beside it.
#: ``(key, flag, kind, default, group, extras)``
_RAW_OPTIONS: tuple[tuple[str, str, str, Any, str, dict[str, Any]], ...] = (
    ("minimal", "--minimal", "bool", False, "minimal", {}),
    ("speech_hp", "--no-speech-hp", "bool", True, "speech", {"minimal": True}),
    ("speech_peak", "--no-speech-peak", "bool", True, "speech", {"minimal": True}),
    ("speech_lev", "--no-speech-lev", "bool", True, "speech", {"minimal": True}),
    ("speech_multiband", "--speech-multiband", "bool", False, "speech", {}),
    ("balance_speakers_max_db", "--balance-speakers-max-db", "number", 6.0, "speech",
     {"min": 0.0, "max": 6.0}),
    ("speech_desmack", "--no-speech-desmack", "bool", True, "speech", {"minimal": True}),
    ("speech_desmack_sensitivity", "--speech-desmack-sensitivity", "number", 0.5,
     "speech", {"min": 0.0, "max": 1.0, "parent": "speech_desmack"}),
    ("speech_debleed", "--no-debleed", "bool", True, "debleed", {"minimal": True}),
    ("speech_rider", "--no-rider", "bool", True, "debleed", {"minimal": True}),
    ("block_level", "--no-block-level", "bool", True, "debleed", {"minimal": True}),
    ("speech_mic_duck", "--mic-duck", "bool", False, "micduck", {"minimal": True}),
    # No default in the tool's parser: it uses the measured -9 dB when this is not given.
    ("mic_duck_db", "--mic-duck-db", "number", None, "micduck",
     {"min": -60.0, "max": 0.0, "parent": "speech_mic_duck"}),
    # The tool's BED_UNDER_SPEECH_DB: where the loudest 3 s of a bed sits against the
    # speech (negative = quieter). +1 is the automixer's own value, louder than the
    # speech (the owner found it "SUPER LOUD"). Only newer automixers have the flag, so
    # it is gated (``GATED``).
    ("bed_under_speech_db", "--bed-under-speech-db", "number", 1.0, "music",
     {"min": -30.0, "max": 6.0}),
    # "Music level": keep my levels (the music gets the same change as the speech, so the
    # by-ear balance survives) against fit to speech (the rule above). The two exclude
    # each other in the tool. The default is None = unset: Kuulas then keeps when the tool
    # has the flag (``resolve_music_level``), so both True and False are stored choices.
    # Newer automixers only: probed by ``supports_keep_music_level`` (not in ``GATED``).
    ("keep_music_level", "--keep-music-level", "bool", None, "music", {}),
    ("music_carve", "--no-music-carve", "bool", True, "music", {"minimal": True}),
    ("music_carve_strength", "--music-carve-strength", "number", 0.5, "music",
     {"min": 0.0, "max": 1.0, "parent": "music_carve"}),
    ("music_duck", "--no-music-duck", "bool", True, "music", {"minimal": True}),
    ("music_duck_threshold", "--music-duck-threshold", "number", -30.0, "music",
     {"min": -80.0, "max": 0.0, "parent": "music_duck"}),
    ("speech_plugins", "--speech-plugins", "list", None, "plugins", {}),
    ("music_plugins", "--music-plugins", "list", None, "plugins", {}),
    ("plugin_params", "--plugin-params", "text", None, "plugins", {}),
    ("track_params", "--track-params", "text", None, "plugins", {}),
    ("plugin_state", "--plugin-state", "text", None, "plugins", {}),
)
OPTIONS: dict[str, dict[str, Any]] = {
    key: {"key": key, "flag": flag, "kind": kind, "default": default, "group": group,
          **extras}
    for key, flag, kind, default, group, extras in _RAW_OPTIONS}
#: Longest text or list the UI may send (a plug-in state can be long base64).
MAX_TEXT = 20000
MAX_ITEMS = 50


def option_specs() -> list[dict[str, Any]]:
    """The switches in dialog order, for the UI (it draws its controls from these)."""
    return [dict(spec) for spec in OPTIONS.values()]


def _bad_option(key: str, value: Any) -> NoReturn:
    raise AutomixError("error.automix.bad_option", option=key, value=str(value)[:80])


def _text(key: str, value: Any) -> str:
    """A text argument: no control characters, not shaped like a flag (it is a separate
    argument, so no shell, but the tool's parser would take ``--x`` for a switch)."""
    if not isinstance(value, str):
        _bad_option(key, value)
    value = value.strip()
    if (len(value) > MAX_TEXT or value.startswith("-")
            or any(ord(c) < 32 or ord(c) == 127 for c in value)):
        _bad_option(key, value)
    return value


#: The options whose items are plug-ins: typed names become the installed plug-ins' paths.
PLUGIN_KEYS = ("speech_plugins", "music_plugins")


def _plugin_path(item: str, key: str) -> str:
    """The path the tool is given for one typed plug-in: a path (has a separator) must
    exist; a name is matched to an installed plug-in (``plugins.match``). With nothing
    installed (or no scan on this platform) a name is passed on as typed, as before.
    Earshot (``plugins.EARSHOT``) is for speech only."""
    if item == plugins.EARSHOT:
        if key != "speech_plugins":
            raise AutomixError("error.automix.earshot_speech_only")
        return item
    if plugins.looks_like_path(item):
        norm = os.path.normpath(os.path.expanduser(item))
        if not os.path.exists(norm):
            plugin_missing(item)
        resolved = os.path.realpath(norm)
        # realpath follows symlinks: confirm the resolved plug-in path still
        # exists (CodeQL py/path-injection).
        if not os.path.exists(resolved):
            plugin_missing(item)
        return resolved
    installed = plugins.list_plugins()
    if not installed:
        return item
    found = plugins.resolve(item, installed)
    if found == plugins.EARSHOT:
        return _plugin_path(found, key)
    if found is None:
        plugin_missing(item)
    return found


def plugin_missing(item: str) -> NoReturn:
    """``error.automix.plugin_missing``: which plug-in, and the folders searched on this
    Mac. Plug-ins (VST3, AU) are not part of Kuulas: each user installs their own."""
    folders = ", ".join(str(r) for r in plugins.roots()) or "-"
    raise AutomixError("error.automix.plugin_missing", plugin=item, folders=folders)


def check_plugins(options: dict[str, Any]) -> None:
    """Before a local run: every plug-in the automixer is given must exist here (it
    loads plug-ins by path; a bare name, passed on when no scan found anything, never
    loads). Raises ``plugin_missing`` for the first that does not. Earshot is asked
    whether it can run now: installed, new enough, and not at night."""
    for key in PLUGIN_KEYS:
        for item in options.get(key) or []:
            if item == plugins.EARSHOT:
                _plugin_path(item, key)
                check_earshot()
                continue
            if not Path(item).expanduser().exists():
                plugin_missing(item)


def speech_default(remote: bool) -> dict[str, Any] | None:
    """What repairs the speech when the user has chosen nothing (owner 2026-12-27):
    ``{"plugins": [Earshot]}``. A default never stops a mix, so when Earshot cannot run
    ``plugins`` is empty, with ``install`` (the command: it is missing or too old) or
    ``resting`` (at night). None where it is not offered: this Mac cannot run it, or
    another Mac renders."""
    from speechmix import earshot  # noqa: PLC0415

    if remote or not earshot.supported():
        return None
    from . import earshot_setup  # noqa: PLC0415 - it imports this module

    said = earshot_setup.status()
    if said["state"] == "missing" or said["too_old"]:
        return {"plugins": [], "install": said["command"]}
    if earshot.paused():
        return {"plugins": [], "resting": True}
    return {"plugins": [plugins.EARSHOT]}


def check_earshot() -> None:
    """Raises ``error.automix.earshot`` with Earshot's own reason (already translated)
    when a mix started now would stop at it, after minutes of exporting."""
    from speechmix import earshot  # noqa: PLC0415
    from speechmix.errors import ChainError  # noqa: PLC0415

    from . import earshot_setup  # noqa: PLC0415 - it imports this module

    if earshot_setup.busy():  # half replaced
        raise AutomixError("error.automix.earshot", reason=t("error.earshot.busy"))
    try:
        earshot.check()
    except ChainError as e:
        raise AutomixError("error.automix.earshot", reason=str(e)) from e
    if earshot.paused():
        raise AutomixError("error.automix.earshot", reason=t("audio.earshot_paused"))


def _option_value(spec: dict[str, Any], value: Any, resolve: bool = True) -> Any:
    """The checked value of one option, or None for 'the default' (empty); else raises."""
    key, kind = spec["key"], spec["kind"]
    if kind == "bool":
        if value is None and spec["default"] is None:
            return None  # an unset choice (keep_music_level)
        if not isinstance(value, bool):
            _bad_option(key, value)
        return value
    if kind == "number":
        if value is None or value == "":
            return None
        if isinstance(value, bool) or not isinstance(value, int | float | str):
            _bad_option(key, value)
        try:
            number = float(value.replace(",", ".") if isinstance(value, str) else value)
        except ValueError:
            _bad_option(key, value)
        if not (spec["min"] <= number <= spec["max"]):  # NaN fails too
            _bad_option(key, value)
        return number
    if kind == "list":
        if not isinstance(value, list) or len(value) > MAX_ITEMS:
            _bad_option(key, value)
        items = [item for item in (_text(key, item) for item in value) if item]
        if resolve and key in PLUGIN_KEYS:
            items = [_plugin_path(item, key) for item in items]
        # For speech "none" is a choice: Earshot is the default (speech_default).
        return items if items or key == "speech_plugins" else None
    return _text(key, value) or None


def normalize_options(options: Any, *, resolve: bool = True) -> dict[str, Any]:
    """The options as stored: checked, and only those that differ from the tool's
    defaults. Raises ``AutomixError`` (``bad_option``) for an unknown name or a wrong
    type, an out-of-range or non-finite number, or a text that looks like a switch."""
    if not isinstance(options, dict):
        _bad_option("options", options)
    clean: dict[str, Any] = {}
    for key, value in options.items():
        spec = OPTIONS.get(key)
        if spec is None:
            _bad_option(str(key), value)
        checked = _option_value(spec, value, resolve)
        if checked is not None and checked != spec["default"]:
            clean[key] = checked
    return clean


def _tolerant_options(options: Any) -> dict[str, Any]:
    """``normalize_options`` for what was stored earlier: a damaged entry is dropped
    so one bad value never stops the dialog from opening. Plug-ins are not looked up
    again (they were resolved when stored): a plug-in that has since moved must reach the
    tool as the path it was saved with, not vanish from the command."""
    if not isinstance(options, dict):
        return {}
    clean: dict[str, Any] = {}
    for key, value in options.items():
        with contextlib.suppress(AutomixError):
            clean.update(normalize_options({key: value}, resolve=False))
    return clean


def option_flags(options: dict[str, Any],
                 supported: dict[str, bool] | None = None) -> list[str]:
    """The command-line words for the options that differ from the tool's defaults
    (checked again here: ``build_command`` takes any dict). With ``supported``, a gated
    option the tool is said not to know is left out; without it everything is sent."""
    options = _tolerant_options(options)
    if supported is not None:
        options = {k: v for k, v in options.items()
                   if k not in GATED or supported.get(k, False)}
    if options.get("keep_music_level") is True:
        options.pop("bed_under_speech_db", None)  # exclusive in the tool
    minimal = options.get("minimal") is True

    def active(key: str) -> bool:
        spec = OPTIONS[key]
        if minimal and spec.get("minimal"):
            return False
        return bool(options.get(key, spec["default"]))

    words: list[str] = []
    for key, spec in OPTIONS.items():
        if key not in options or options[key] == []:
            continue
        value = options[key]
        if spec["kind"] == "bool":
            if spec["default"] is None and value is not True:
                continue  # "fit" is the absence of the flag
            if not (minimal and spec.get("minimal")):
                words.append(spec["flag"])
        elif spec["kind"] == "number":
            if spec.get("parent") is None or active(spec["parent"]):
                words += [spec["flag"], _shown(value)]
        elif spec["kind"] == "list":
            # The automixer knows Earshot by name; it refuses what stands for its path.
            words += [spec["flag"], *("earshot" if v == plugins.EARSHOT else v
                                      for v in value)]
        else:
            words += [spec["flag"], value]
    return words


def repair_tags(options: dict[str, Any], listing: list[dict[str, Any]],
                choices: dict[str, str]) -> tuple[list[str] | None, str | None]:
    """``(words, warning key)``. The words are ``--track-plugin`` for the speech stems of
    ``listing`` (tracks.json), or None when every one is repaired on its own, as
    ``--speech-plugins`` does it. Tracks that share a run have one tag and the tool sums
    them; one of its own gets a run number; one left out gets no tag. ``choices``: track
    id -> ``Track.repair``. The warning says why a choice cannot be followed."""
    chosen = options.get("speech_plugins") or []
    voices = [x for x in listing if x.get("audible") and x.get("kind") == "speech"]
    found = [(x["name"], choices.get(x["id"], "")) for x in voices]
    if len(chosen) != 1 or not any(choice for _name, choice in found):
        return None, None
    plugin = "earshot" if chosen[0] == plugins.EARSHOT else chosen[0]
    if "=" in plugin or "#" in plugin:  # the tool splits the tag at these
        return None, "warn.automix.repair_unsupported"
    if len({name.strip().casefold() for name, _choice in found}) < len(found):
        return None, "warn.automix.repair_names"  # the tool finds a track by its name
    words: list[str] = []
    runs = itertools.count(2)
    for name, choice in found:
        if choice != "none":
            run = "" if choice == "shared" else f"#{next(runs)}"
            words += ["--track-plugin", f"{name}={plugin}{run}"]
    return words, None


def _bus_names(names: list[str], listing: list[dict[str, Any]],
               choices: dict[str, str]) -> list[str]:
    """``names`` as the tool reports them: the tracks that share a run are one."""
    shared = [x["name"] for x in listing
              if x["name"] in names and x.get("kind") == "speech"
              and choices.get(x["id"]) == "shared"]
    if len(shared) < 2:  # one track is itself
        return names
    joined = " + ".join(shared)
    return [joined if n == shared[0] else n for n in names if n not in shared[1:]]


#: Options only newer automixers accept: kuulas looks in ``--help`` before sending them.
GATED = ("bed_under_speech_db", "balance_speakers_max_db")
#: Seconds the ``--help`` probe may take (``uv run`` can need a moment to start).
PROBE_SECONDS = 10.0
#: Automixer options whose work Kuulas can already have done in the edit: option
#: key -> (the ``Project.mix_done`` entry, its field holding the option's value).
#: A number option (the beds' level) names the field. A stage switch (block
#: levelling) names ``None``: the entry says ``applied`` and the value to send is
#: ``False``, the stage off, because Kuulas did it. The music duck joins the same way.
DONE_IN_KUULAS: dict[str, tuple[str, str | None]] = {
    "bed_under_speech_db": ("bed_level", "offset_db"),
    "block_level": ("block_level", None),
    "music_duck": ("music_duck", None),
}

#: How each entry is checked as still holding (``bed_level_current`` for the beds).
_STILL_HOLDS: dict[str, Callable[[Any], Any]] = {
    "bed_level": music_level.bed_level_current,
    "block_level": block_level.block_level_current,
    "music_duck": music_duck.current,
}


def done_in_kuulas(p) -> dict[str, dict[str, Any]]:
    """``{mix_done name: {option, value, offset_db, ..., current}}`` for what the
    edit records as done. ``value`` is what the option is sent as (the offset for a
    number, ``False`` for a stage). ``current`` is False when the project changed
    since (the record no longer holds); the dialog then only hints."""
    out: dict[str, dict[str, Any]] = {}
    for option, (name, field) in DONE_IN_KUULAS.items():
        entry = (p.mix_done or {}).get(name)
        if not isinstance(entry, dict):
            continue
        if field is None:
            if entry.get("applied") is not True:
                continue
            value: Any = False
        elif (isinstance(entry.get(field), int | float)
              and not isinstance(entry[field], bool)):
            value = entry[field]
        else:
            continue
        out[name] = {"option": option, "value": value,
                     "offset_db": value if field else None,
                     "speech_lufs": entry.get("speech_lufs"),
                     "bed_lufs": entry.get("bed_lufs"), "mode": entry.get("mode"),
                     "blocks": entry.get("blocks"), "tracks": entry.get("tracks"),
                     "set_at": entry.get("set_at"),
                     "current": _STILL_HOLDS[name](p) is not None}
    return out


def _done_text(name: str, sent: Any) -> str:
    if name == "block_level":
        return "block level"
    if name == "music_duck":
        return "music ducking"
    return f"music level {_shown(sent)} dB"


def done_lines(p, options: dict[str, Any]) -> list[str]:
    """The log header lines for options sent with the value Kuulas set, while
    the record still holds."""
    lines = []
    for name, info in done_in_kuulas(p).items():
        sent = options.get(info["option"])
        # ``False == 0``: a stage's value only matches a boolean, a number a number.
        same = (isinstance(sent, bool) == isinstance(info["value"], bool)
                and isinstance(sent, bool | int | float) and sent == info["value"])
        if info["current"] and same:
            when = f" (set at {info['set_at']})" if info["set_at"] else ""
            lines.append(f"Done in Kuulas: {_done_text(name, sent)}{when}")
    return lines


def keep_lines(options: dict[str, Any], bed_ignored: bool, p) -> list[str]:
    """The log header lines of keep mode: it is on, and a music level set in Kuulas or in
    the options is not applied (the tool shifts the music with the speech instead)."""
    if options.get("keep_music_level") is not True:
        return []
    lines = [t("automix.keep.line")]
    if bed_ignored or music_level.bed_level_current(p) is not None:
        lines.append(t("automix.keep.bed_not_applied"))
    return lines


def with_project_balance(options: dict[str, Any], tracks: list) -> dict[str, Any]:
    """``options`` with the project's own speaker balance cap when none was chosen for
    the run (6 dB untouched, 2.5 dB when levels were adjusted by hand)."""
    cap = float(hand_adjusted.balance_cap(tracks))
    if "balance_speakers_max_db" in options or cap == OPTIONS[
            "balance_speakers_max_db"]["default"]:
        return options  # the automixer's own value is never sent (nor probed for)
    return {**options, "balance_speakers_max_db": cap}


def balance_cap_line(cap: float) -> str:
    """The requested speaker balance cap and the choice it represents, for log.txt."""
    if cap == 0:
        reason = t("automix.balance_cap.keep")
    elif cap == 2.5:
        reason = t("automix.balance_cap.fine_tune")
    elif cap == 6:
        reason = t("automix.balance_cap.automatic")
    else:
        reason = t("automix.balance_cap.custom")
    return t("automix.balance_cap.line", cap=_shown(cap), reason=reason)


_capability_cache: dict[tuple, dict[str, bool]] = {}
_capability_lock = threading.Lock()
_EVENTS_FLAG = re.compile(r"(?<![\w-])--events(?![\w-])")
_KEEP_FLAG = re.compile(r"(?<![\w-])--keep-music-level(?![\w-])")
_DELIVER_FLAG = re.compile(r"(?<![\w-])--deliver(?![\w-])")
_TAG_FLAG = re.compile(r"(?<![\w-])--track-plugin(?![\w-])")


def clear_capability_cache() -> None:
    with _capability_lock:
        _capability_cache.clear()


def _mtime(path: Path) -> float | None:
    try:
        return path.stat().st_mtime
    except OSError:
        return None


def _probe_key(command: list[str], cwd: str | None) -> tuple:
    """Command, folder and the age of what could change its answer: the program and, in
    the owner's checkout, the tool's own parser file (``uv run`` hides it)."""
    program = toolpath.resolve(command[0]) if command else None
    cli = (Path(cwd) / "apps" / "automixer" / "src" / "automixer" / "cli_mix.py"
           if cwd else None)
    return (tuple(command), cwd or "", _mtime(Path(program)) if program else None,
            _mtime(cli) if cli else None)


def capabilities(command: list[str], cwd: str | None, *,
                 run_process: RunProcess | None = None,
                 timeout: float = PROBE_SECONDS, scope: str = "") -> dict[str, bool]:
    """Which gated options the installed automixer accepts (see ``_probe``)."""
    found = _probe(command, cwd, run_process=run_process, timeout=timeout, scope=scope)
    return {k: found[k] for k in GATED}


def supports_events(command: list[str], cwd: str | None, *,
                    run_process: RunProcess | None = None,
                    timeout: float = PROBE_SECONDS, scope: str = "") -> bool:
    """Whether the installed automixer lists ``--events`` in its ``--help`` (the same
    cached probe as ``capabilities``; never raises, False when unknown)."""
    return _probe(command, cwd, run_process=run_process, timeout=timeout,
                  scope=scope)["events"]


def supports_keep_music_level(command: list[str], cwd: str | None, *,
                              run_process: RunProcess | None = None,
                              timeout: float = PROBE_SECONDS, scope: str = "") -> bool:
    """Whether the installed automixer lists ``--keep-music-level`` in its ``--help``
    (the same cached probe; never raises, False when unknown)."""
    return _probe(command, cwd, run_process=run_process, timeout=timeout,
                  scope=scope)["keep_music_level"]


def supports_deliver(command: list[str], cwd: str | None, *,
                     run_process: RunProcess | None = None,
                     timeout: float = PROBE_SECONDS, scope: str = "") -> bool:
    """Whether the installed automixer makes the finished file (``--deliver``; the same
    cached probe; never raises, False when unknown)."""
    return _probe(command, cwd, run_process=run_process, timeout=timeout,
                  scope=scope)["deliver"]


def supports_track_plugin(command: list[str], cwd: str | None, *,
                          run_process: RunProcess | None = None,
                          timeout: float = PROBE_SECONDS, scope: str = "") -> bool:
    """Whether the installed automixer can run a plug-in once on several tracks
    (``--track-plugin``; the same cached probe; never raises, False when unknown)."""
    return _probe(command, cwd, run_process=run_process, timeout=timeout,
                  scope=scope)["track_plugin"]


def resolve_music_level(options: dict[str, Any], keep_supported: bool,
                        ) -> tuple[dict[str, Any], str | None, bool]:
    """``(options, warning, bed_ignored)`` with the Music level choice settled. Unset
    means keep when the tool can (else today's fit rule, silently) unless a bed level is
    set, which means fit; an explicit keep the
    tool cannot do warns and falls back to fit. In keep mode the bed level is removed
    (the tool refuses both) and ``bed_ignored`` says one had been set. In fit mode the
    ``keep_music_level`` key is removed."""
    choice = options.get("keep_music_level")
    if choice is None:
        # A bed level that was set means fit (the tool refuses both flags together).
        keep = keep_supported and "bed_under_speech_db" not in options
    else:
        keep = choice and keep_supported
    warning = (t("warn.automix.keep_unsupported")
               if choice is True and not keep_supported else None)
    out = {k: v for k, v in options.items() if k != "keep_music_level"}
    if not keep:
        return out, warning, False
    ignored = out.pop("bed_under_speech_db", None) is not None
    return {**out, "keep_music_level": True}, warning, ignored


def _probe(command: list[str], cwd: str | None, *,
           run_process: RunProcess | None = None,
           timeout: float = PROBE_SECONDS, scope: str = "") -> dict[str, bool]:
    """Which gated options the installed automixer accepts, from its ``--help`` text.
    Never raises: a tool that cannot be run, fails or hangs (``timeout``) gives False for
    all (the option is then not sent, and the run itself reports a missing tool). Cached
    for the session per command, folder and program age. A non-empty ``scope`` (the host
    of a remote run, with ``run_process`` the ssh wrapper) replaces the local program age
    in the cache key, and a failed probe is not remembered: the other Mac may sleep."""
    key = (("remote", scope, tuple(command), cwd or "") if scope
           else _probe_key(command, cwd))
    with _capability_lock:
        if key in _capability_cache:
            return dict(_capability_cache[key])
    runner = run_process or globals()["run_process"]
    text: list[str] = []
    cancel = threading.Event()
    timer = threading.Timer(timeout, cancel.set)
    timer.daemon = True
    timer.start()
    code: int | None = None
    try:
        code = runner([*command, "--help"], cwd, text.append, cancel)
    except Exception:  # noqa: BLE001 - never fatal: the probe only gates a flag
        log.info("automixer --help probe failed", exc_info=True)
    finally:
        timer.cancel()
    help_text = "\n".join(text) if code == 0 and not cancel.is_set() else ""
    found = {k: OPTIONS[k]["flag"] in help_text for k in GATED}
    found["events"] = _EVENTS_FLAG.search(help_text) is not None
    found["keep_music_level"] = _KEEP_FLAG.search(help_text) is not None
    found["deliver"] = _DELIVER_FLAG.search(help_text) is not None
    found["track_plugin"] = _TAG_FLAG.search(help_text) is not None
    if scope and not help_text:
        return found
    with _capability_lock:
        _capability_cache[key] = found
    return dict(found)


def remote_capabilities(remote: dict[str, Any], *, run_process: RunProcess | None = None,
                        ) -> dict[str, bool]:
    """``capabilities`` of the automixer on the remote Mac (its own ``--help`` over ssh,
    cached per host, folder and command)."""
    wrapped = automix_remote.runner(remote, run_process or globals()["run_process"])
    return capabilities(remote["command"], remote["cwd"], run_process=wrapped,
                        scope=remote["host"])


def gate_options(options: dict[str, Any], command: list[str], cwd: str | None, *,
                 run_process: RunProcess | None = None, scope: str = "",
                 ) -> tuple[dict[str, Any], list[str]]:
    """``options`` without the gated ones the installed automixer does not accept, and a
    translated warning for each one dropped. Probes only when a gated option is set."""
    wanted = [k for k in GATED if k in options]
    if not wanted:
        return options, []
    found = capabilities(command, cwd, run_process=run_process, scope=scope)
    dropped = [k for k in wanted if not found.get(k)]
    kept = {k: v for k, v in options.items() if k not in dropped}
    return kept, [t("warn.automix.balance_unsupported"
                    if key == "balance_speakers_max_db"
                    else "warn.automix.option_unsupported") for key in dropped]


def _tool_env() -> dict[str, str]:
    """The environment for the tool: ours without ``VIRTUAL_ENV`` (it belongs to kuulas's
    own environment and makes ``uv run`` in the automixer's checkout warn that it will be
    ignored) and with the usual install folders on ``PATH`` (an app started from Finder
    has none of Homebrew's or ``~/.local/bin``)."""
    return toolpath.tool_env()


_ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b")


EVENT_PREFIX = "@@kuulas "


def is_event_line(line: str) -> bool:
    """A line the automixer printed for Kuulas (``--events``), parseable or not: it is
    never shown as text."""
    return line.startswith(EVENT_PREFIX)


def parse_event(line: str) -> dict[str, Any] | None:
    """The event of an ``@@kuulas {json}`` line, or None for any other line, invalid
    JSON, a non-object or an object without a text ``event``. Never raises. Fields
    (``schema`` included) are not checked: unknown ones are ignored by the callers."""
    if not isinstance(line, str) or not is_event_line(line):
        return None
    try:
        found = json.loads(line[len(EVENT_PREFIX):])
    except ValueError:
        return None
    if not isinstance(found, dict):
        return None
    kind = found.get("event")
    return found if isinstance(kind, str) and kind else None


def _num(value: Any, unit: str = "", *, sign: bool = False) -> str:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return "?"
    return f"{value:+.1f}{unit}" if sign else f"{value:.1f}{unit}"


def _shift(event: dict[str, Any]) -> str:
    """How far the music was shifted in keep mode, as ``+3.5``: ``change_db``, else
    ``offset_db``, else the processed speech level minus the raw one; ``?`` if none."""
    offset = event.get("change_db")
    if not isinstance(offset, int | float) or isinstance(offset, bool):
        offset = event.get("offset_db")
    if not isinstance(offset, int | float) or isinstance(offset, bool):
        after, before = event.get("speech_lufs"), event.get("speech_raw_lufs")
        if all(isinstance(x, int | float) and not isinstance(x, bool)
               for x in (after, before)):
            offset = after - before
    return _num(offset, sign=True)


def event_log_line(event: dict[str, Any]) -> str:
    """One compact line for log.txt from a ``bed``, ``balance``, ``as_is`` or ``mastered``
    event. Missing fields read as ``?``. The wording avoids the colon after ``mastered``
    and ``beds`` that ``key_lines`` looks for: the tool's own text lines say those."""
    kind = event.get("event")
    if kind == "bed" and event.get("mode") == "keep":
        return t("automix.bed.kept", shift=_shift(event))
    if kind == "bed":
        return (f"bed: loudest {_num(event.get('loudest_lufs'))} LUFS, speech "
                f"{_num(event.get('speech_lufs'))}, offset "
                f"{_num(event.get('offset_db'))} dB")
    if kind == "balance":
        return (f"balance: {event.get('track', '?')} {_num(event.get('lufs'))} LUFS, "
                f"applied {_num(event.get('applied_db'), sign=True)} dB, limit "
                f"{_num(event.get('limit_db'))} dB")
    if kind == "as_is":  # a finished track, moved as a whole to sit with the speech
        held = event.get("short_db")
        short = (f", {_num(held)} dB short of it: peaks"
                 if isinstance(held, int | float) and held > 0 else "")
        return (f"as is: {event.get('track', '?')} {_num(event.get('lufs'))} LUFS, "
                f"changed {_num(event.get('change_db'), sign=True)} dB{short}")
    return (f"mastered final {_num(event.get('lufs'))} LUFS, lift "
            f"{_num(event.get('lift_db'))} dB, limiting "
            f"{_num(event.get('limiting_lu'))} LU")


def clean_output_line(line: str) -> str:
    """A tool's output line as plain text: terminal colour, erase and title codes removed
    (progress bars print them), and only what follows the last carriage return kept."""
    return _ANSI.sub("", line.rsplit("\r", 1)[-1])


def run_process(cmd: list[str], cwd: str | None, on_line: Callable[[str], None],
                cancel: threading.Event,
                stop: Callable[[subprocess.Popen], int] | None = None,
                env: dict[str, str] | None = None) -> int:
    """Run ``cmd`` without a shell, feeding each output line (stdout and stderr
    together) to ``on_line``. When ``cancel`` is set the whole process group is
    terminated (``uv run`` starts a child that a plain terminate would orphan).
    ``env`` is added to the environment.
    Returns the exit code; ``FileNotFoundError`` if the program is missing."""
    # Resolved to an absolute path first: the program is found even when the app's own
    # PATH lacks its folder; a missing one stays a FileNotFoundError for the caller.
    found = toolpath.resolve(cmd[0]) if cmd else None
    if found:
        cmd = [found, *cmd[1:]]
    proc = subprocess.Popen(  # noqa: S603 - an argument list from settings, no shell
        cmd, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True, errors="replace", bufsize=1,
        env={**_tool_env(), **(env or {})}, **processes.process_group_options())

    def read() -> None:
        if proc.stdout is None:
            raise AutomixError("error.automix.failed")
        for line in proc.stdout:
            on_line(clean_output_line(line.rstrip("\r\n")))

    reader = threading.Thread(target=read, daemon=True, name="kuulas-automix-log")
    reader.start()
    try:
        while True:
            try:
                code = proc.wait(timeout=0.1)
                break
            except subprocess.TimeoutExpired:
                if cancel.is_set():
                    code = (stop or _stop)(proc)
                    break
    finally:
        if proc.poll() is None:  # an exception in this thread: never leave it running
            (stop or _stop)(proc)
    reader.join(timeout=5)
    return code


_IMPORT_FAILED = re.compile(r"^(?:ModuleNotFoundError|ImportError): (.+)$")


def startup_error(lines: list[str]) -> AutomixError | None:
    """``error.automix.cannot_start`` when the output ends in a failed import (a part of
    the automixer or of a library it loads is missing or broken), else None. The message
    carries the import's own last line, never the traceback (that stays in log.txt)."""
    for line in reversed(lines[-TAIL_LINES:]):
        found = _IMPORT_FAILED.match(line.strip())
        if found:
            return AutomixError("error.automix.cannot_start", detail=found.group(1))
    return None


def _signal(proc: subprocess.Popen, sig: int) -> None:
    with contextlib.suppress(OSError, ProcessLookupError, PermissionError):
        processes.signal_process_group(proc, sig)


def _stop(proc: subprocess.Popen) -> int:
    _signal(proc, signal.SIGTERM)
    try:
        return proc.wait(timeout=GRACE_SECONDS)
    except subprocess.TimeoutExpired:
        processes.kill_process_group(proc)
        return proc.wait()


def _flags_file(output: Path) -> Path:
    """Where the automixer writes its "places to listen to" for ``-o output``: the
    output's name without its extension, plus " flags.txt" (seen on the real tool)."""
    return output.with_name(f"{output.stem} flags.txt")


def _keep_flags(partial: Path, final: Path) -> str | None:
    """Rename the automixer's flags file beside the mix when it has something in it,
    else remove it. Returns the kept file's path."""
    flags = _flags_file(partial)
    try:
        text = ""
        if flags.is_file():
            text = flags.read_text(encoding="utf-8", errors="replace")
        if text.strip():
            kept = final.with_name(f"{final.stem} flags.txt")
            os.replace(flags, kept)
            return str(kept)
        flags.unlink(missing_ok=True)
    except OSError:
        log.warning("could not tidy the automixer's flags file %s", flags)
    return None


#: The lines worth showing without opening the log: how far the music was raised, the
#: mastering result and the number of places to listen to.
_KEY_LINE = re.compile(r"\b(beds:|mastered:)|places to listen", re.IGNORECASE)


def key_lines(lines) -> list[str]:
    """The automixer's output lines that say what it did to the mix."""
    return [line.strip() for line in lines if _KEY_LINE.search(line)]


def _kuulas_version() -> str:
    try:
        return importlib.metadata.version("kuulas")
    except importlib.metadata.PackageNotFoundError:
        return "unknown"


def _write_log(target: Path, *, project: str, cmd: list[str], cwd: str | None,
               lines, code: int | None, started: datetime, took: dict[str, float],
               outcome: str, done: list[str] | None = None,
               ran_on: str | None = None) -> str | None:
    """Write the automixer's whole output beside the mix, under a header that says what
    was run, and a summary. Never overwrites a file; ``target`` is only the name wanted.
    Returns the path, or None when it could not be written (the mix matters more than
    its log, so this only warns). The home folder is NOT shortened here: the file is the
    record, the screen is where paths are tidied."""
    kept = _unique(target.parent, target.name)
    header = [
        f"kuulas {_kuulas_version()}",
        f"date: {started.isoformat(timespec='seconds')}",
        f"project: {project}",
        *([f"ran on: {ran_on}"] if ran_on else []),
        f"folder: {cwd or ''}",
        f"command: {shlex.join(str(c) for c in cmd)}",
        *(done or []),
    ]
    footer = [
        f"exit code: {'none' if code is None else code}",
        f"result: {outcome}",
        *(f"{name}: {seconds:.1f} s" for name, seconds in took.items()),
    ]
    text = "\n\n".join(["\n".join(header), "\n".join(lines), "\n".join(footer)]) + "\n"
    try:
        kept.write_text(text, encoding="utf-8")
    except OSError:
        log.warning("could not write the automixer's log %s", kept)
        return None
    return str(kept)


def check_chapters(params: dict, project) -> None:
    """Raise when a chapter of this run cannot go into the finished file."""
    span = validate_range(params)
    if automix_delivery.parse(params):
        automix_delivery.chapters(project.markers, project.rate, *(span or ()))


def _keep_delivered(partial: Path, final: Path, kind: str, event: Any, *,
                    supported: bool) -> dict:
    """Name the finished file after the mix, but only one the automixer has checked: any
    other is removed, so that an unchecked file is never taken for a finished one."""
    if not supported:
        return automix_delivery.outcome(
            {"error": t("automix.delivered.unsupported")}, kind, None)
    made = partial.with_suffix(f".{kind}")
    kept = None
    if isinstance(event, dict) and event.get("ok") is True and made.is_file():
        kept = _unique(final.parent, f"{final.stem}.{kind}")
        try:
            os.replace(made, kept)
        except OSError as e:
            event, kept = {"error": str(e)}, None
    with contextlib.suppress(OSError):
        made.unlink(missing_ok=True)
    return automix_delivery.outcome(event, kind, kept)


def _unique(folder: Path, name: str) -> Path:
    target = folder / name
    n = 2
    while target.exists():
        target = folder / f"{Path(name).stem} ({n}){Path(name).suffix}"
        n += 1
    return target


#: The stages the tool prints per track, in the order they run (speechmix chain and
#: stems; ``plugin`` and ``dynamics`` only when they apply, they still keep their place).
TRACK_STAGES = ("read", "debleed", "plugin", "cleanup", "measure", "dynamics", "lag",
                "duck", "write")
PHASES = 4  # stems, analysis, tracks, mastering
#: Run on another Mac: the same, with the upload before and the download after.
PHASES_REMOTE = 6
_PHASE_NUMBER = {"stems": 1, "analysis": 2, "tracks": 3, "mastering": 4}
_PHASE_NUMBER_REMOTE = {"stems": 1, "upload": 2, "analysis": 3, "tracks": 4,
                        "mastering": 5, "download": 6}
_TRACK_LINE = re.compile(
    r"(?:^|\s)(?P<name>[^:\[\]]+?):\s+(?P<stage>" + "|".join(TRACK_STAGES) + r")\s*$")


class StepTracker:
    """Numbers the automixer's steps for the progress line. The tool does not: it
    prints a stage word per track when the stage is DONE ("Olli: debleed") and the
    mastering. So the line says what has finished and which stage works now (the slow
    plug-in stage would otherwise sit under "debleed" for minutes). Phases are 1 stems
    (Kuulas), 2 analysis, 3 tracks (track i of n, stage j of 9), 4 mastering; a line that
    names no stage keeps the phase it is in. ``options`` are the run's options: stages
    that are off are reported as skipped and not named as what works now."""

    def __init__(self, track_names: list[str], options: dict | None = None, *,
                 remote: bool = False):
        self.names = list(track_names)
        self.options = options or {}
        self._numbers = _PHASE_NUMBER_REMOTE if remote else _PHASE_NUMBER
        self.phases = PHASES_REMOTE if remote else PHASES
        self.stage = "analysis"
        #: What the last step line was about, for ``detail``: the phase it named, and
        #: in the tracks phase the track and stage (None outside it).
        self._shown = "stems"
        self._track: dict | None = None
        self._stage: dict | None = None

    @property
    def phase(self) -> int:
        return self._numbers[self.stage]

    def _step(self, stage: str, what: str) -> str:
        if stage != "tracks":
            self._track = self._stage = None
        self._shown = stage
        return t("ui.automix.step", phase=self._numbers[stage], phases=self.phases,
                 what=what)

    def stems(self, message: str = "") -> str:
        return self._step("stems", message or t("ui.automix.step_stems"))

    def upload(self, message: str = "") -> str:
        return self._step("upload", message or t("ui.automix.step_upload"))

    def download(self, message: str = "") -> str:
        return self._step("download", message or t("ui.automix.step_download"))

    def _on(self, stage: str) -> bool:
        if stage == "plugin":
            return bool(self.options.get("speech_plugins"))
        key = _STAGE_OPTION.get(stage)
        if key is None:
            return True
        on = self.options.get(key, OPTIONS[key]["default"])
        return on and not (self.options.get("minimal") and OPTIONS[key].get("minimal"))

    def _next(self, stage: str) -> str | None:
        for later in TRACK_STAGES[TRACK_STAGES.index(stage) + 1:]:
            if self._on(later):
                return later
        return None

    def _track_text(self, name: str, stage: str, key: str) -> str:
        """The step line of ``key`` for ``stage`` of the track ``name``."""
        self.stage = "tracks"
        if name not in self.names:
            self.names.append(name)
        following = self._next(stage)
        common = {"index": self.names.index(name) + 1, "total": len(self.names),
                  "name": name, "stage": stage,
                  "n": TRACK_STAGES.index(stage) + 1, "of": len(TRACK_STAGES),
                  "next": following}
        self._track = {"index": common["index"], "total": common["total"], "name": name}
        self._stage = {"name": stage, "n": common["n"], "of": common["of"],
                       "state": key,
                       "off": [s for s in TRACK_STAGES if not self._on(s)]}
        if key == "done" and following is None:
            key = "last"
        return self._step("tracks", t(f"ui.automix.step_track_{key}", **common))

    def label(self, message: str) -> str:
        found = _TRACK_LINE.search(message)
        if found:
            stage = found.group("stage")
            key = "done" if self._on(stage) else "skipped"
            return self._track_text(found.group("name").strip(), stage, key)
        if "mastering" in message.lower():
            self.stage = "mastering"
        return self._step(self.stage, message)

    def detail(self) -> dict:
        """What the last step line said, as plain data for the structured toast
        (docs/design/TOAST.md): ``{"phase", "phases", "phase_name", "track", "stage"}``;
        ``track`` ``{"index", "total", "name"}`` and ``stage`` ``{"name", "n", "of",
        "state": "working" | "done" | "skipped", "off": [stages switched off]}`` are None
        outside the tracks phase. Copies: the job list may hand it on."""
        return {"phase": self._numbers[self._shown], "phases": self.phases,
                "phase_name": self._shown,
                "track": dict(self._track) if self._track else None,
                "stage": ({**self._stage, "off": list(self._stage["off"])}
                          if self._stage else None)}

    def _name(self, track: Any) -> str | None:
        """A track given by name, or by its 1-based number, as a name."""
        if isinstance(track, str) and track.strip():
            return track.strip()
        if isinstance(track, int) and not isinstance(track, bool):
            return self.names[track - 1] if 1 <= track <= len(self.names) else None
        return None

    def event(self, event: dict[str, Any]) -> str | None:
        """Take a ``track`` or ``stage`` event (``--events``). Returns the step line
        when the event changes what works now, else None. A stage START is the point:
        the text lines only say a stage is done. Missing or odd fields never raise."""
        kind = event.get("event")
        if kind == "track":
            name = self._name(event.get("name"))
            if name is None:
                return None
            self.stage = "tracks"
            if name not in self.names:
                self.names.append(name)
            return None
        name, stage = self._name(event.get("track")), event.get("stage")
        key = {"start": "working", "done": "done", "skipped": "skipped"}.get(
            event.get("state") if isinstance(event.get("state"), str) else "")
        if kind != "stage" or name is None or stage not in TRACK_STAGES or key is None:
            return None
        return self._track_text(name, stage, key)


def _eta_json(seconds: int | None) -> list | None:
    """``remaining_parts`` with tuples as lists (as listed); None: no estimate."""
    parts = eta_module.remaining_parts(seconds)
    if parts is None:
        return None
    kind, value = parts
    return [kind, list(value) if isinstance(value, tuple) else value]


def _with_detail(report: Report, steps: StepTracker,
                 detail: Callable[[dict | None], None] | None) -> Report:
    """``report`` that also hands ``steps.detail()`` on after every line: each step line
    is built by ``steps`` before it is reported, so the two always agree."""
    if detail is None:
        return report

    def both(fraction: float, message: str = "", indeterminate: bool = False) -> None:
        report(fraction, message, indeterminate=indeterminate)
        detail(steps.detail())
    return both


def run(session, params: dict, settings: dict, report: Report,
        cancel: threading.Event, run_process: RunProcess = run_process,
        live: Callable[[str], None] | None = None,
        eta: Callable[[list | None], None] | None = None,
        clock: Callable[[], float] = time.monotonic,
        detail: Callable[[dict | None], None] | None = None) -> dict:
    """Export the stems, run the automixer, return ``{"path", "name", "log",
    "command"}``. ``params``: ``target_lufs`` (default -16), ``ad_spot``,
    ``ad_duration`` (seconds), ``extra_args`` (replaces the setting for this
    run), ``track_ids`` (only these tracks are mixed; ``validate_tracks``),
    ``deliver`` and ``deliver_kbps`` (also a finished MP3, M4A or FLAC with the chapters
    in it; ``automix_delivery``; the result's ``delivered`` says what came of it),
    ``range`` (``[start, end]`` timeline frames: only that part is mixed, a quick
    preview; ``validate_range``). A range run's stems start at the range (``tracks.json``
    says ``start_frame`` 0), its file is named ``... preview mm.ss-mm.ss.wav`` and its
    log header says the levels were measured on the excerpt. The result also has
    ``range`` (as cut at the end, or None), ``edit_key`` (``export.audio_key`` of the
    snapshot), and the file's ``frames`` and ``rate``, for listening to it
    (``render_listen``). ``report(fraction, message="", indeterminate=False)`` says how
    far it is. Raises ``AutomixError``, or ``JobCancelledError`` after cancel; the
    temporary folder and any partial output are removed in every case. ``live``,
    when given, also hears every log line as it is printed (the live log viewer).
    ``eta``, when given, hears the time left (``eta.remaining_parts`` as a JSON-friendly
    list, or None before there is an estimate) at every update of the automixer's own
    progress; ``clock`` is the time source for that. ``detail``, when given, hears
    ``StepTracker.detail()`` with every progress line (the structured toast)."""
    emit = live or (lambda _line: None)
    lufs, ad_spot, ad_duration = validate_params(params)
    span = validate_range(params)
    only = validate_tracks(params, session.state)
    check_rate(session)
    wanted = automix_delivery.parse(params)
    marks = session.state.markers
    if wanted:  # a chapter that cannot be written is said now, not after the mix
        check_chapters(params, session.state)
    settings = resolve_settings(settings)
    if isinstance(params.get("extra_args"), list):
        settings["extra_args"] = [str(x) for x in params["extra_args"]]
    remote = settings["remote"] if settings["remote"]["enabled"] else None
    if isinstance(params.get("options"), dict):
        # Plug-in names are matched on the Mac that renders (the dialog did it there).
        settings["options"] = normalize_options(params["options"], resolve=remote is None)
    if remote:
        try:
            automix_remote.check(remote)
        except automix_remote.RemoteError as e:
            raise AutomixError(e.key, **e.params) from e
        # The local automixer folder and command are not used: the remote ones are.
        settings = {**settings, "command": remote["command"],
                    "cwd": remote["cwd"] or None}
    elif settings["cwd"] and not Path(settings["cwd"]).is_dir():
        raise AutomixError("error.automix.bad_cwd", cwd=settings["cwd"])
    if not remote:
        # Before anything is exported: plug-ins are looked up on the Mac that renders.
        check_plugins(settings.get("options") or {})
    stems_share = REMOTE_STEMS_SHARE if remote else STEMS_SHARE
    run_from = REMOTE_RUN_FROM if remote else STEMS_SHARE
    run_span = (REMOTE_RUN_TO if remote else 1.0) - run_from

    lines: deque[str] = deque(maxlen=LOG_LINES)
    temp_dir = settings.get("temp_dir")
    if temp_dir and not Path(temp_dir).is_dir():
        raise AutomixError("error.automix.bad_temp_dir", path=temp_dir)
    # mkdtemp makes the folder private to the user (0700), in the chosen folder or, by
    # default, wherever the system's temporary folder is.
    try:
        scratch = Path(tempfile.mkdtemp(prefix="kuulas-automix-", dir=temp_dir or None))
    except OSError as e:
        raise AutomixError("error.automix.bad_temp_dir", path=temp_dir or "") from e
    partial: Path | None = None
    began = time.monotonic()
    steps = StepTracker([], remote=remote is not None)
    report = _with_detail(report, steps, detail)
    run_dir: str | None = None  # the folder on the other Mac, once we have made one
    remote_running = False
    try:
        report(0.0, steps.stems())
        try:
            exported = export_stems(
                session, scratch,
                lambda fraction, message="": report(
                    stems_share * fraction, steps.stems(message)),
                cancel, span, only)
        except export.ExportError:
            if cancel.is_set():
                raise JobCancelledError from None
            raise
        listing = json.loads((Path(exported["path"]) / "tracks.json").read_text("utf-8"))
        stems = Path(exported["path"])
        # The range as exported (cut at the edit's end); the stems themselves start at 0.
        rendered_range = ([exported["first"], exported["first"] + exported["frames"]]
                          if span is not None else None)
        steps.names = [x["name"] for x in listing["tracks"]
                       if x["audible"] and x["kind"] != "music"]
        if not any(t["audible"] for t in listing["tracks"]):
            raise AutomixError("error.automix.no_audible")
        check_stems(stems)

        # Beside the .kuulas package (never inside it: it is a registered file type, and
        # not in the remembered export folder, which may sit in a synced folder), unless
        # the settings name another folder.
        out_dir = settings.get("output_dir")
        folder = Path(out_dir) if out_dir else Path(session.package.path).parent
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            raise AutomixError("error.export.cannot_write", path=str(folder),
                               error=str(e)) from e
        stamp = export_names.stamp(datetime.now(UTC).astimezone())
        # Project first, the edit only when it is not the main one (export_names).
        title = listing.get("title") or listing["edit"]
        # A range render is its own file beside the full ones, never in place of one.
        preview = (f" preview {_span(*rendered_range, MANIFEST_RATE, '.')}"
                   if rendered_range else "")
        if only:
            named = ", ".join(tr.name for tr in session.state.tracks if tr.id in only)
            preview += f" ({named})"
        final = _unique(folder, export._safe(f"{title} automixer {stamp}{preview}.wav"))
        partial = final.with_name(f"{final.stem}.partial{final.suffix}")
        probe = automix_remote.runner(remote, run_process) if remote else run_process
        requested_options = with_project_balance(
            settings.get("options") or {}, session.state.to_dict()["tracks"])
        host_scope = remote["host"] if remote else ""
        music_options, keep_warning, bed_ignored = resolve_music_level(
            requested_options,
            supports_keep_music_level(settings["command"], settings["cwd"],
                                      run_process=probe, scope=host_scope))
        kept, warnings = gate_options(
            music_options, settings["command"], settings["cwd"],
            run_process=probe, scope=host_scope)
        warnings = [*([keep_warning] if keep_warning else []), *warnings]
        settings = {**settings, "options": kept}
        steps.options = kept
        repairs = {tr.id: tr.repair for tr in session.state.tracks}
        tags, untagged = repair_tags(kept, listing["tracks"], repairs)
        if tags is not None and not supports_track_plugin(
                settings["command"], settings["cwd"], run_process=probe,
                scope=host_scope):
            tags, untagged = None, "warn.automix.repair_unsupported"
        if untagged:
            warnings.append(t(untagged))
        if tags is not None:
            if not tags:  # nothing is repaired: no plug-in stage to wait for
                steps.options = {k: v for k, v in kept.items() if k != "speech_plugins"}
            steps.names = _bus_names(steps.names, listing["tracks"], repairs)
        events_on = supports_events(
            settings["command"], settings["cwd"], run_process=probe,
            scope=remote["host"] if remote else "")
        requested_cap = requested_options.get(
            "balance_speakers_max_db", OPTIONS["balance_speakers_max_db"]["default"])
        done = [balance_cap_line(requested_cap), *done_lines(session.state, kept),
                *keep_lines(kept, bed_ignored, session.state)]
        if rendered_range:
            done.insert(0, t("automix.range_line",
                             span=_span(*rendered_range, MANIFEST_RATE, ":")))
        deliver = wanted if wanted and events_on and supports_deliver(
            settings["command"], settings["cwd"], run_process=probe,
            scope=host_scope) else None
        found_chapters = automix_delivery.chapters(
            marks, MANIFEST_RATE, exported["first"],
            exported["first"] + exported["frames"]) if deliver else []
        if found_chapters:
            (stems / automix_delivery.CHAPTERS_FILE).write_text(
                chapters_module.format_chapters(found_chapters, MANIFEST_RATE, "json"),
                encoding="utf-8")
        lines.extend(f"kuulas: {w}" for w in warnings)
        for w in warnings:
            emit(f"kuulas: {w}")
        def chapters_at(folder: Path) -> Path | None:
            """The chapters file in the stems folder, as the Mac that renders sees it."""
            return folder / automix_delivery.CHAPTERS_FILE if found_chapters else None

        if remote:
            run_dir = automix_remote.new_run_dir(remote)
            cmd = build_command(settings, Path(f"{run_dir}/stems"),
                                Path(f"{run_dir}/out.wav"), target_lufs=lufs,
                                ad_spot=ad_spot, ad_duration=ad_duration,
                                events=events_on, deliver=deliver,
                                chapters=chapters_at(Path(f"{run_dir}/stems")), tags=tags)
        else:
            cmd = build_command(settings, stems, partial, target_lufs=lufs,
                                ad_spot=ad_spot, ad_duration=ad_duration,
                                events=events_on, deliver=deliver,
                                chapters=chapters_at(stems), tags=tags)
        report(stems_share, "", indeterminate=True)
        started = datetime.now(UTC).astimezone()
        stems_took = time.monotonic() - began
        project_name = str(title)

        reached = [stems_share]  # the bar never goes back, whatever the tool prints
        sampler = eta_module.EtaSampler()

        def shown(raw: str) -> str:
            """The progress line: step numbers, what is done and what works now."""
            return steps.label(raw)

        seen = {"progress": False, "stage": False}  # which event kinds arrived
        kept_events: dict[str, Any] = {}
        event_warnings: list[str] = []
        delivered_lines: list[str] = []  # the finished file, when it was made

        def advance(percent: Any, message: str) -> None:
            if isinstance(percent, bool) or not isinstance(percent, int | float):
                return
            share = min(100.0, max(0.0, float(percent))) / 100
            reached[0] = max(reached[0], run_from + run_span * 0.99 * share)
            report(reached[0], shown(message))
            if eta is not None:  # only the automixer phase gives samples
                sampler.add(clock() - ran[0], (reached[0] - run_from) / run_span)
                eta(_eta_json(sampler.estimate()))

        def on_event(event: dict[str, Any]) -> None:
            kind = event.get("event")
            if kind == "progress":
                seen["progress"] = True
                message = event.get("message")
                percent = event.get("percent")
                advance(percent, message.strip() if isinstance(message, str)
                        and message.strip() else f"{percent}%")
            elif kind in ("track", "stage"):
                seen["stage"] = True
                label = steps.event(event)
                if label:
                    report(reached[0], label, indeterminate=reached[0] <= run_from)
            elif kind == "warning":
                message = event.get("message")
                if isinstance(message, str) and message.strip():
                    text = f"kuulas: {message.strip()}"
                    lines.append(text)
                    emit(text)
                    event_warnings.append(message.strip())
            elif kind == "delivered":
                if deliver and event.get("format") == deliver[0]:
                    kept_events[kind] = event
            elif kind in ("bed", "mastered"):
                kept_events[kind] = event
                text = event_log_line(event)
                lines.append(text)
                if kind == "bed" and event.get("mode") == "keep":
                    emit(f"kuulas: {text}")  # live: what the music was told
            elif kind == "as_is":
                lines.append(event_log_line(event))
            elif kind == "balance":
                speakers = kept_events.setdefault("balance", {})
                speakers[str(event.get("track", len(speakers) + 1))] = event
                lines.append(event_log_line(event))

        def on_line(line: str) -> None:
            if is_event_line(line):  # for Kuulas only: never shown, never logged as text
                event = parse_event(line)
                if event is not None:
                    on_event(event)
                return
            if not line.strip():
                return
            lines.append(line)
            emit(line)
            found = _PROGRESS.match(line)
            if found:  # "PROGRESS 40 message"; the last is "PROGRESS 100 done"
                if not seen["progress"]:  # else the progress event said it already
                    advance(int(found.group(1)), (found.group(2) or "").strip() or line)
            elif seen["stage"] and _TRACK_LINE.search(line):
                pass  # a stage that is DONE: the stage events say what works now
            elif seen["progress"] or seen["stage"]:
                pass  # events are flowing: plain lines go to the log, not the toast
            else:  # any other line is only the message
                report(reached[0], shown(line), indeterminate=reached[0] <= run_from)

        log.info("Running %s", cmd)
        ran = [clock(), None]  # when the tool started and ended
        spent = {"upload": 0.0, "download": 0.0}
        code: int | None = None
        host = remote["host"] if remote else None
        where = f"{host}:{settings['cwd'] or ''}" if remote else settings["cwd"]

        def took() -> dict[str, float]:
            out = {"stems": stems_took}
            if remote:
                out["upload"] = spent["upload"]
            out["automixer"] = (ran[1] or clock()) - ran[0]
            if remote:
                out["download"] = spent["download"]
            return out

        def fail(error: AutomixError) -> NoReturn:
            # Kept beside where the mix would have been, so a failure can be diagnosed.
            kept = _write_log(
                final.with_name(f"{final.stem} FAILED log.txt"), project=project_name,
                cmd=cmd, cwd=where, lines=lines, code=code, started=started,
                took=took(), outcome=f"failed: {error.key}", done=done, ran_on=host)
            error.params["log_file"] = kept or ""
            raise error

        def transfer(argv: list[str], first: int, last: int, expected: int,
                     label: Callable[[str], str]) -> int:
            """One rsync, its file lines moving the bar from ``first`` to ``last``."""
            seen = [0]

            def on_file(line: str) -> None:
                if not line.strip():
                    return
                lines.append(f"rsync: {line}")
                if not _RSYNC_CHATTER.match(line):
                    seen[0] += 1
                reached[0] = max(
                    reached[0], first + (last - first) * min(1.0, seen[0] / expected))
                report(reached[0], label(line))

            report(max(reached[0], first), label(""))
            try:
                return run_process(argv, None, on_file, cancel)
            except FileNotFoundError as e:
                lines.append(f"not found: {e}")
                fail(AutomixError("error.automix.not_found", command=argv[0],
                                  cwd=""))

        def transfer_failed(code_: int) -> NoReturn:
            e = automix_remote.transfer_error(host or "", code_, lines)
            fail(AutomixError(e.key, **e.params))

        if remote and run_dir:
            began_upload = time.monotonic()
            code_, out = automix_remote.quick(
                remote, f"mkdir -p {automix_remote.word(run_dir)}")
            if code_ != 0:
                lines.append(f"ssh: {out}")
                transfer_failed(255 if code_ is None else code_)
            up = transfer(
                automix_remote.rsync_argv(
                    remote, f"{stems}/",
                    automix_remote.at(remote, f"{run_dir}/stems/")),
                stems_share, run_from, len(listing["tracks"]) + 1, steps.upload)
            spent["upload"] = time.monotonic() - began_upload
            if cancel.is_set():
                raise JobCancelledError
            if up != 0:
                transfer_failed(up)
            reached[0] = max(reached[0], run_from)
            ran[0] = clock()
            report(reached[0], steps.label(""), indeterminate=True)

        remote_running = remote is not None
        try:
            code = (automix_remote.runner(remote, run_process) if remote
                    else run_process)(cmd, settings["cwd"], on_line, cancel)
        except FileNotFoundError as e:
            lines.append(f"not found: {e}")
            emit(f"not found: {e}")
            fail(AutomixError("error.automix.not_found",
                              command=" ".join(settings["command"]) if not remote
                              else remote["ssh_command"][0],
                              cwd=settings["cwd"] or ""))
        ran[1] = clock()
        # ssh answers 255 when the link broke; the tool may still be running over there
        lost = remote is not None and code == SSH_LOST and not cancel.is_set()
        remote_running = remote is not None and (cancel.is_set() or lost)
        if cancel.is_set():
            raise JobCancelledError
        if lost:
            fail(AutomixError("error.automix.remote_lost", host=host,
                              tail="\n".join(list(lines)[-TAIL_LINES:])))
        if code != 0:
            fail(startup_error(list(lines)) or AutomixError(
                "error.automix.failed", code=code,
                tail="\n".join(list(lines)[-TAIL_LINES:])))
        if remote and run_dir:
            began_download = time.monotonic()
            incoming = scratch / "download"
            incoming.mkdir()
            down = transfer(
                automix_remote.rsync_argv(
                    remote, automix_remote.at(remote, f"{run_dir}/"), f"{incoming}/",
                    ["--exclude=/stems/"]),
                REMOTE_RUN_TO, 1.0, 2, steps.download)
            spent["download"] = time.monotonic() - began_download
            if cancel.is_set():
                raise JobCancelledError
            if down != 0:
                transfer_failed(down)
            # Only into the partial names: nothing final exists until the mix is whole.
            arrived = [(incoming / f"out.{deliver[0]}", partial.with_suffix(
                f".{deliver[0]}"))] if deliver else []
            for source, target in (*arrived, (incoming / "out.wav", partial),
                                   (_flags_file(incoming / "out.wav"),
                                    _flags_file(partial))):
                if source.is_file():
                    shutil.move(source, target)
        if not partial.is_file():
            fail(AutomixError("error.automix.no_output",
                              tail="\n".join(list(lines)[-TAIL_LINES:])))
        flags = _keep_flags(partial, final)
        os.replace(partial, final)
        delivered = None
        if wanted:
            delivered = _keep_delivered(
                partial, final, wanted[0], kept_events.get("delivered"),
                supported=deliver is not None)
            said = automix_delivery.line(delivered, len(found_chapters))
            lines.append(f"kuulas: {said}")
            (delivered_lines if delivered["ok"] else event_warnings).append(said)
        partial = None
        kept_log = _write_log(
            final.with_name(f"{final.stem} log.txt"), project=project_name, cmd=cmd,
            cwd=where, lines=lines, code=code, started=started, took=took(),
            outcome=f"mixed: {final.name}", done=done, ran_on=host)
        report(1.0, "")
        try:
            info = sf.info(str(final))
            frames, rate = int(info.frames), int(info.samplerate)
        except (OSError, RuntimeError):
            frames = rate = None  # the mix is there; listening to it will say why not
        return {"path": str(final), "name": final.name, "log": list(lines),
                "command": cmd, "flags": flags, "log_file": kept_log,
                "warnings": [*warnings, *event_warnings],
                "summary": [*warnings, *event_warnings, *delivered_lines,
                            *key_lines(lines)],
                "delivered": delivered,
                "ran_on": host, "events": kept_events,
                # What it was rendered from, for listening to it (render_listen).
                "range": rendered_range, "edit_key": exported["audio_key"],
                "frames": frames, "rate": rate}
    finally:
        if partial is not None:
            with contextlib.suppress(OSError):
                partial.unlink(missing_ok=True)
            with contextlib.suppress(OSError):
                _flags_file(partial).unlink(missing_ok=True)
            if wanted:
                with contextlib.suppress(OSError):
                    partial.with_suffix(f".{wanted[0]}").unlink(missing_ok=True)
        if remote and run_dir:
            # Best effort, and only this run's own folder (remove_remote refuses others).
            if remote_running:
                automix_remote.kill_remote(remote, run_dir)
            automix_remote.remove_remote(remote, run_dir)
        shutil.rmtree(scratch, ignore_errors=True)
