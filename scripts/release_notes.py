#!/usr/bin/env python3
"""Print the CHANGELOG section a build's release text is made of.

What is under ``[Unreleased]`` when there is something: the build is then a test version
of what comes next, and its version number is still the last release's. Otherwise the
section of the version itself: a release.

    release_notes.py CHANGELOG.md 26.12.27.1
"""

from __future__ import annotations

import re
import sys
from pathlib import Path


def section(text: str, name: str) -> str | None:
    heading = re.search(r"(?m)^## \[" + re.escape(name) + r"\].*$", text)
    if not heading:
        return None
    return re.split(r"(?m)^## ", text[heading.end():], maxsplit=1)[0].strip()


def notes(text: str, version: str) -> str:
    released = section(text, f"v{version}")
    if released is None:
        raise SystemExit("Current version has no changelog heading")
    return section(text, "Unreleased") or released


if __name__ == "__main__":
    print(notes(Path(sys.argv[1]).read_text(encoding="utf-8"), sys.argv[2]))
