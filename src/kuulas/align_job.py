"""The key that tells whether a project changed since the automatic sync measured it."""
from __future__ import annotations

import hashlib
import json

from .model import Project


def snapshot_key(project: Project) -> str:
    """Any project edit invalidates acceptance, not only a selected clip move."""
    return hashlib.sha256(json.dumps(project.to_dict(), sort_keys=True,
                                     separators=(",", ":")).encode()).hexdigest()
