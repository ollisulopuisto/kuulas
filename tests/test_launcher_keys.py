"""The start page's button keys: Open, New and Import Hindenburg (owner, 2026-11-29).

The page cannot import ``ui/keymap-default.js`` (it is inlined), so
``ui/launcher-model.js`` mirrors the three combos in ``BUTTON_KEYS``; the drift
test keeps the mirror honest.
"""

import json
import re

from kuulas import desktop
from kuulas.paths import find_ui_dir


def test_start_page_marks_each_button_with_its_key():
    page = desktop.launcher_html([])
    for button in ("open", "new", "import-session"):
        assert f'id="{button}"' in page
    # Chips and aria-keyshortcuts come from the shared BUTTON_KEYS data, and a
    # button's key clicks it.
    assert "buttonChip(combo, platform)" in page
    assert 'node.setAttribute("aria-keyshortcuts", buttonAria(combo, platform))' in page
    assert "buttonForKey(event, platform)" in page


def test_button_keys_match_the_keymap():
    """The mirrored combos equal keymap-default.js's app.open/app.new/app.import_nhsx."""
    ui = find_ui_dir(desktop.__file__)
    keymap = (ui / "keymap-default.js").read_text(encoding="utf-8")
    model = (ui / "launcher-model.js").read_text(encoding="utf-8")
    mirrored = dict(re.findall(r'\{ button: "(\S+)", combo: "(\S+)" \}', model))
    assert set(mirrored) == {"open", "new", "import-session"}
    for button, command in (
        ("open", "app.open"),
        ("new", "app.new"),
        ("import-session", "app.import_nhsx"),
    ):
        match = re.search(
            rf'id: "{command}",\s*keys: \{{ mac: (?P<keys>"[^"]+"|\[.*?\]|null)',
            keymap,
        )
        assert match, command
        keys = json.loads(match["keys"]) if match["keys"].startswith('"') else None
        assert keys == mirrored[button], f"{command}: keymap has {keys}"
