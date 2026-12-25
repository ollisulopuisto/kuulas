"""WP26: grain renderer for shuttle speeds above 2x (60 ms grains with a skip)."""

from __future__ import annotations

import numpy as np

from kuulas.scrub_grains import GRAIN_S, XFADE_S

RATE = 48000


def _ramp(n: int) -> np.ndarray:
    """A stereo mix whose value is the frame index, so positions can be read back."""
    x = np.arange(n, dtype=np.float32)
    return np.stack([x, x], axis=1)


def _read(mix):
    def read(first: int, count: int) -> np.ndarray:
        out = np.zeros((count, 2), dtype=np.float32)
        lo, hi = max(first, 0), min(first + count, len(mix))
        if hi > lo:
            out[lo - first:hi - first] = mix[lo:hi]
        return out
    return read


def test_crossfade_is_shorter_than_a_grain():
    assert 0 < XFADE_S < GRAIN_S / 2
