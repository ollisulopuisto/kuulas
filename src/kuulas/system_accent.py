"""The accent colour the person chose in System Settings, for the page (Selkeä, owner
2026-12-12: the apps use the system's accent, teal only where there is none).

The page (ui/system-accent.js) turns it into its accent tokens at the lightness the
themes were tuned for. A web view's CSS ``AccentColor`` is not relied on: whether it
reports the person's choice is up to the engine, while AppKit's ``controlAccentColor``
is the choice itself.
"""

from __future__ import annotations

import logging
import sys
from typing import Any

log = logging.getLogger(__name__)


def _byte(component: float) -> int:
    return round(min(1.0, max(0.0, float(component))) * 255)


def system_accent(*, platform: str | None = None, appkit: Any = None) -> str | None:
    """``#rrggbb`` of the system accent in sRGB, or None off macOS or when AppKit cannot
    say. Never raises: without an answer the page keeps its teal."""
    platform = sys.platform if platform is None else platform
    if platform != "darwin":
        return None
    try:
        if appkit is None:
            import AppKit as appkit  # noqa: PLC0415, N813
        color = appkit.NSColor.controlAccentColor()
        rgb = color.colorUsingColorSpace_(appkit.NSColorSpace.sRGBColorSpace())
        if rgb is None:
            return None
        parts = (rgb.redComponent(), rgb.greenComponent(), rgb.blueComponent())
        return "#" + "".join(f"{_byte(c):02x}" for c in parts)
    except Exception as e:  # noqa: BLE001 - any AppKit failure means "no accent"
        log.debug("system accent: %s", e)
        return None
