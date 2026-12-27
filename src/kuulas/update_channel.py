"""Which builds the updater offers: published releases, or test versions as well
(``test_updates`` in settings.json, Help > Offer test versions too; owner 2026-12-27).

A test version is a GitHub release published as a pre-release. ``make_appcast.py`` puts
it in the one feed with ``<sparkle:channel>test</sparkle:channel>``, and Sparkle passes
over every item whose channel the app does not name, so without the setting (and in
every Kuulas older than it) nothing changes.
"""

from __future__ import annotations

import json

from . import messages, whole_file

#: The channel's name in the feed (``scripts/make_appcast.py``; a test checks they agree).
CHANNEL = "test"
KEY = "test_updates"


def _settings() -> dict:
    try:
        data = json.loads(messages.settings_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def wanted() -> bool:
    """Only a clear yes counts: a damaged file never brings test versions."""
    return _settings().get(KEY) is True


def save(on: bool) -> None:
    """Remember the choice for this user. ``OSError`` if the file cannot be written."""
    whole_file.write_text(messages.settings_file(),
                          json.dumps({**_settings(), KEY: bool(on)}, indent=2),
                          make_folder=True)


def channels() -> list[str]:
    """The channels Sparkle may offer beside the releases, asked at every check."""
    return [CHANNEL] if wanted() else []
