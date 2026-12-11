"""A command has one name, and it lives in the command db: `cmd.<id>`, with
`cmd.<id>.short` for the toolbar and `cmd.<id>.hint` for the tip. The same feature must
not be "Auto-Silence" on the toolbar and something else in the menu, the palette or the
history (owner 2026-12-11)."""

import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
LOCALES = ROOT / "src" / "kuulas" / "locales"
SUFFIX = ".short"


def catalog(lang: str) -> dict[str, str]:
    return json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))


def words(text: str) -> list[str]:
    return re.findall(r"[\w-]+", text.lower())


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_the_toolbar_name_starts_like_the_command_name(lang):
    messages = catalog(lang)
    shorts = [k for k in messages if k.startswith("cmd.") and k.endswith(SUFFIX)]
    assert shorts
    for key in shorts:
        command = messages.get(key[: -len(SUFFIX)])
        assert command, key
        first = words(messages[key])[0]
        # "Automix" for "Export mix (automixer)": the short word is inside one of them.
        assert any(w.startswith(first) or first.startswith(w) for w in words(command)), (
            f"{lang}: toolbar {messages[key]!r} vs command {command!r}"
        )


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_command_names_have_no_second_home(lang):
    """No toolbar table of its own, and no history name for a step one command makes."""
    messages = catalog(lang)
    assert not [k for k in messages if k.startswith("ui.rail.short.")]
    commands = {
        k.rsplit(".", 1)[-1]
        for k in messages
        if k.startswith("cmd.") and not k.endswith((".hint", SUFFIX))
    }
    for old in ("auto_silence", "automix", "duck_music", "match_loudness", "open_gates"):
        assert f"history.{old}" not in messages, (lang, old)
    # A fixed history name named like a command is the duplicate this test exists
    # for. A step with numbers or text in it ("v{n} exported") keeps a history key.
    doubled = [
        k
        for k, v in messages.items()
        if k.startswith("history.")
        and k.count(".") == 1
        and k.split(".", 1)[1] in commands
        and isinstance(v, str)
        and "{" not in v
    ]
    assert not doubled, (lang, doubled)


def test_history_steps_of_commands_use_the_command_name():
    source = (ROOT / "src" / "kuulas" / "session.py").read_text(encoding="utf-8")
    app = (ROOT / "ui" / "app.js").read_text(encoding="utf-8")
    for key in (
        "cmd.app.auto_silence",
        "cmd.app.automix",
        "cmd.app.duck_music",
        "cmd.clip.match_loudness",
        "cmd.gate.open_all",
    ):
        assert f't("{key}")' in source, key
    assert 't("cmd.app.auto_silence")' in app


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_auto_silence_has_one_name_everywhere(lang):
    messages = catalog(lang)
    for key in ("cmd.app.auto_silence", "cmd.app.auto_silence.short"):
        assert messages[key] == "Auto-Silence", (lang, key)
