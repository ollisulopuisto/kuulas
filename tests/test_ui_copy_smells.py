"""Guard against the generic-UI smells in the UI texts (en and fi locales).

Kuulas is a tool, not a landing page: no emoji in the chrome and no marketing
words. A check mark or cross as a state glyph is fine, so those stay allowed.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

LOCALES = Path(__file__).resolve().parent.parent / "src" / "kuulas" / "locales"

# Pictographs and dingbats, minus the plain state glyphs (check mark, cross).
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-✒✔-✖✘-➿⭐]")
MARKETING = re.compile(
    r"\b(supercharge[ds]?|unleash(?:ed)?|elevate[ds]?|seamless(?:ly)?|"
    r"blazing|effortless(?:ly)?|magical(?:ly)?)\b",
    re.IGNORECASE,
)


def _texts(lang: str):
    data = json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
    return [(k, v) for k, v in data.items() if isinstance(v, str)]


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_no_emoji_in_ui_texts(lang):
    bad = [k for k, v in _texts(lang) if EMOJI.search(v)]
    assert not bad, f"emoji in {lang} texts: {bad}"


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_no_marketing_words_in_ui_texts(lang):
    bad = [k for k, v in _texts(lang) if MARKETING.search(v)]
    assert not bad, f"marketing words in {lang} texts: {bad}"
