"""A toolbar button's short name is a short form of its command's name, in every
language: the same feature must not be "Auto-Silence" on the toolbar and something else
in the menu and the palette (owner 2026-12-11)."""

import json
import re
from pathlib import Path

import pytest

LOCALES = Path(__file__).resolve().parents[1] / "src" / "kuulas" / "locales"
PREFIX = "ui.rail.short."


def words(text: str) -> list[str]:
    return re.findall(r"[\w-]+", text.lower())


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_the_toolbar_name_starts_like_the_command_name(lang):
    catalog = json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
    for key, short in catalog.items():
        if not key.startswith(PREFIX):
            continue
        command = catalog.get("cmd." + key[len(PREFIX):])
        assert command, key
        first = words(short)[0]
        # "Automix" for "Export mix (automixer)": the short word is inside one of them.
        assert any(w.startswith(first) or first.startswith(w) for w in words(command)), (
            f"{lang}: toolbar {short!r} vs command {command!r}")


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_auto_silence_has_one_name_everywhere(lang):
    catalog = json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
    for key in ("cmd.app.auto_silence", "ui.rail.short.app.auto_silence",
                "history.auto_silence"):
        assert catalog[key] == "Auto-Silence", (lang, key)
