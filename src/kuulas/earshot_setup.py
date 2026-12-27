"""Installing Earshot and keeping it current, from inside Kuulas (owner 2026-12-27).

Earshot is a program of its own (``speechmix.earshot``): speechmix names the one commit it
was measured with, and every Kuulas release carries a speechmix. So Kuulas never follows
Earshot's newest version by itself. It compares what is installed with that pin and offers
the pinned one; a new Earshot reaches the user as Kuulas -> pin -> this button. Never
unasked: another version gives another sound, and every track is then repaired again.

The installed version is read from the package's own metadata beside the program, without
starting it (starting it loads PyTorch).
"""

from __future__ import annotations

import json
import re
import shlex
import threading
from pathlib import Path

from . import toolpath
from .automix import run_process
from .jobs import JobCancelledError
from .local_models import _Cancel
from .messages import KuulasError

_LOCK = threading.Lock()
#: The end of uv's output that is shown when it fails.
TAIL_LINES = 12


class EarshotError(KuulasError, ValueError):
    """Earshot could not be installed or updated."""


def _numbers(text: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", text))


def _dotted(numbers: tuple[int, ...]) -> str:
    return ".".join(map(str, numbers))


def installed(program: str) -> dict:
    """``{"version", "commit"}`` of the Earshot at ``program``, from the environment it is
    in; empty strings when that cannot be told (never an error, and never a guess)."""
    found = {"version": "", "commit": ""}
    try:
        root = Path(program).resolve().parent.parent
        info = sorted(root.glob("lib/python*/site-packages/earshot-*.dist-info"))
    except OSError:
        return found
    if len(info) != 1:
        return found
    found["version"] = info[0].name.removeprefix("earshot-").removesuffix(".dist-info")
    try:
        origin = json.loads((info[0] / "direct_url.json").read_text(encoding="utf-8"))
        found["commit"] = str(origin["vcs_info"]["commit_id"])
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return found


def status() -> dict:
    """``state``: ``unsupported`` (not on this computer), ``missing``, ``outdated``,
    ``current`` or ``unknown`` (installed in some other way). ``too_old``: a mix with it
    would be refused. ``wanted`` is the version this Kuulas was made with, ``command``
    what installs it. A newer one than that is left alone."""
    from speechmix import earshot  # noqa: PLC0415 - numpy, not needed at import

    wanted = getattr(earshot, "VERSION", earshot.MIN_VERSION)
    said = {"state": "unsupported", "version": "", "wanted": _dotted(wanted),
            "too_old": False, "command": earshot.INSTALL, "updating": _LOCK.locked()}
    if not earshot.supported():
        return said
    program = earshot.program()
    if program is None:
        return {**said, "state": "missing"}
    found = installed(program)
    said["version"] = found["version"]
    if not found["version"]:
        return {**said, "state": "unknown"}
    old = _numbers(found["version"]) < wanted and found["commit"] != earshot.COMMIT
    return {**said, "state": "outdated" if old else "current",
            "too_old": _numbers(found["version"]) < earshot.MIN_VERSION}


def busy() -> bool:
    return _LOCK.locked()


def install(progress) -> dict:
    """Install the pinned Earshot, or bring an older one to it: uv does both with the same
    command. Returns the new :func:`status`."""
    if status()["state"] == "unsupported":
        raise EarshotError("error.earshot.platform")
    if not _LOCK.acquire(blocking=False):
        raise EarshotError("error.earshot.busy")
    try:
        command = shlex.split(status()["command"])
        if toolpath.resolve(command[0]) is None:
            raise EarshotError("error.earshot.no_uv")
        lines: list[str] = []

        def on_line(line: str) -> None:
            if line.strip():
                lines.append(line)
                del lines[:-TAIL_LINES]

        progress(0.0, "", True)  # uv counts nothing when it does not write to a terminal
        try:
            code = run_process(command, None, on_line, _Cancel(progress))
        except OSError as error:
            raise EarshotError("error.earshot.install", error=str(error)) from error
        if getattr(progress, "cancelled", False):
            raise JobCancelledError
        if code != 0:
            raise EarshotError("error.earshot.install", error="\n".join(lines))
    finally:
        _LOCK.release()
    after = status()
    if after["state"] in ("missing", "outdated"):  # it went somewhere else
        raise EarshotError("error.earshot.install", error="\n".join(lines))
    return after
