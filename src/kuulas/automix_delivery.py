"""The finished file of an automixer run: MP3, M4A or FLAC beside the WAV, with chapters.

The automixer owns this work (owner, 2026-12-24: everything after the edit belongs in
the automixer): it encodes, writes the chapters into the file, opens the result again and
checks it. Kuulas gives it the chapters and says what came of it. The contract with the
podcast repo is in docs/PODCAST-MAGIC.md, "The finished file". Pure: no files, no session.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from . import chapters as chapters_module
from . import markers as markers_module
from .messages import KuulasError, t

FORMATS = ("mp3", "m4a", "flac")
#: Formats a bit rate means something for.
LOSSY = ("mp3", "m4a")
KBPS_RANGE = (32, 320)
#: The chapters file, in the stems folder so that it travels to another Mac with them.
CHAPTERS_FILE = "chapters.json"


def parse(params: dict) -> tuple[str, int | None] | None:
    """``(format, kbps)`` a run asks for with ``deliver`` and ``deliver_kbps``, or None
    for the WAV alone. A bit rate is dropped for a format that has none."""
    wanted = params.get("deliver")
    if wanted in (None, ""):
        return None
    if wanted not in FORMATS:
        raise KuulasError("error.automix.bad_deliver", value=str(wanted)[:40])
    kbps = params.get("deliver_kbps")
    if kbps is None or wanted not in LOSSY:
        return wanted, None
    if (isinstance(kbps, bool) or not isinstance(kbps, int)
            or not KBPS_RANGE[0] <= kbps <= KBPS_RANGE[1]):
        raise KuulasError("error.automix.bad_deliver_kbps", value=str(kbps)[:40],
                          low=KBPS_RANGE[0], high=KBPS_RANGE[1])
    return wanted, kbps


def chapters(markers, rate: int, first: int = 0, end: int | None = None,
             ) -> list[tuple[int, str]]:
    """The chapter markers as ``(frame, title)`` counted from the mix's first sample, for
    a mix of ``[first, end)``. A range that starts inside a chapter starts with it.
    A chapter without a name, or two at one place, is an error that says where: it is
    checked before the run, not found out from the finished file. Places are compared in
    milliseconds, as the file holds them: the automixer refuses a run with a chapter at
    the very end."""

    def ms(frame: int) -> int:
        return round((frame - first) * 1000 / rate)

    found: list[tuple[int, str]] = []
    under: tuple[int, str] | None = None
    seen: set[int] = set()
    for frame, name in markers_module.chapters(markers):
        if end is not None and ms(frame) >= ms(end):
            continue
        title = name.strip()
        where = chapters_module._stamp(frame, rate)
        if not title:
            raise KuulasError("error.automix.chapter_unnamed", time=where)
        if ms(frame) in seen:
            raise KuulasError("error.automix.chapter_twice", time=where)
        seen.add(ms(frame))
        if frame < first:
            under = (0, title)
        else:
            found.append((frame - first, title))
    if under and not (found and ms(first + found[0][0]) == 0):
        found.insert(0, under)
    return found


def outcome(event: Any, wanted: str, path: Path | None) -> dict:
    """What came of the file, from the automixer's ``delivered`` event and where the file
    ended up (None: it is not there): ``{"format", "ok", "path", "checks", "problem"}``.
    Without both a good event and a file it did not work, whatever the exit code was."""
    event = event if isinstance(event, dict) else {}
    checks = [{"name": str(c.get("name", "")), "ok": c.get("ok") is True,
               "detail": str(c.get("detail") or "")}
              for c in event.get("checks") or [] if isinstance(c, dict)]
    ok = event.get("ok") is True and path is not None
    problem = ""
    if not ok:
        failed = [": ".join(x for x in (c["name"], c["detail"]) if x)
                  for c in checks if not c["ok"]]
        problem = (str(event.get("error") or "") or "; ".join(failed)
                   or t("automix.delivered.no_answer"))
    return {"format": wanted, "ok": ok, "path": str(path) if ok else None,
            "checks": checks, "problem": problem}


def line(result: dict, chapter_count: int) -> str:
    """One line for the notice and the log."""
    name = result["format"].upper()
    if not result["ok"]:
        return t("warn.automix.not_delivered", format=name, problem=result["problem"])
    file = Path(result["path"]).name
    if chapter_count:
        return t("automix.delivered.chapters", name=file, count=chapter_count)
    return t("automix.delivered.plain", name=file)
