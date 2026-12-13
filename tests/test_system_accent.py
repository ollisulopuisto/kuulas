"""The system's accent colour for the page (Selkeä, owner 2026-12-12): the Mac app reads
``NSColor.controlAccentColor`` and the page builds its accent tokens from it
(ui/system-accent.js). Off macOS, or when AppKit fails, the answer is None and the page
keeps its teal."""

from __future__ import annotations

from types import SimpleNamespace

from kuulas import desktop
from kuulas.system_accent import system_accent


class FakeColor:
    def __init__(self, rgb, *, convertible=True):
        self._rgb = rgb
        self._convertible = convertible

    def colorUsingColorSpace_(self, space):  # noqa: N802 - AppKit's name
        assert space == "sRGB"
        return FakeColor(self._rgb) if self._convertible else None

    def redComponent(self):  # noqa: N802
        return self._rgb[0]

    def greenComponent(self):  # noqa: N802
        return self._rgb[1]

    def blueComponent(self):  # noqa: N802
        return self._rgb[2]


def fake_appkit(color):
    def accent():
        if isinstance(color, Exception):
            raise color
        return color

    return SimpleNamespace(
        NSColor=SimpleNamespace(controlAccentColor=accent),
        NSColorSpace=SimpleNamespace(sRGBColorSpace=lambda: "sRGB"),
    )


def test_the_accent_is_read_as_srgb_hex_on_macos():
    appkit = fake_appkit(FakeColor((0.0, 122 / 255, 1.0)))
    assert system_accent(platform="darwin", appkit=appkit) == "#007aff"


def test_components_outside_zero_to_one_are_clamped():
    appkit = fake_appkit(FakeColor((1.2, -0.1, 0.5)))
    assert system_accent(platform="darwin", appkit=appkit) == "#ff0080"


def test_there_is_no_accent_off_macos():
    appkit = fake_appkit(FakeColor((0.0, 0.5, 1.0)))
    assert system_accent(platform="linux", appkit=appkit) is None
    assert system_accent(platform="win32", appkit=appkit) is None


def test_a_failing_appkit_gives_no_accent_instead_of_an_error():
    assert (
        system_accent(platform="darwin", appkit=fake_appkit(RuntimeError("boom"))) is None
    )
    unconvertible = fake_appkit(FakeColor((0, 0, 0), convertible=False))
    assert system_accent(platform="darwin", appkit=unconvertible) is None


def test_the_bridge_offers_the_accent_to_the_page(monkeypatch, tmp_path):
    monkeypatch.setattr(desktop, "system_accent", lambda: "#e0383e")
    bridge = desktop.Bridge(webview=None, recents=tmp_path / "recent.json")
    assert bridge.system_accent() == "#e0383e"
