"""Write a file whole or not at all.

Every settings file and small project file goes through ``write_text``: a crash, a full
disk or a second window writing at the same moment leaves the old file or a new one,
never half of one and never a mix of two.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path


def write_text(path: str | Path, text: str, *, make_folder: bool = False) -> None:
    """Temp file of its own beside ``path``, fsync, rename. ``OSError`` when it cannot be
    written; the old file is then untouched.

    ``make_folder`` is for settings, whose folder is ours to make. A project's folder
    is not: when it is gone the project was moved, and a new one in its old place would
    hold nothing but this file.
    """
    path = Path(path)
    if make_folder:
        path.parent.mkdir(parents=True, exist_ok=True)
    # mkstemp: a name nobody else has, never an existing file or link.
    fd, name = tempfile.mkstemp(prefix=f"{path.name}.", suffix=".tmp", dir=path.parent)
    temp = Path(name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    sync_folder(path.parent)


def sync_folder(folder: str | Path) -> None:
    """Make a rename or a new file in ``folder`` itself durable (POSIX)."""
    if not hasattr(os, "O_DIRECTORY"):
        return
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
