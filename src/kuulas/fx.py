"""Track effect layers, tier 1 (WP23a first slice): one causal effect, a high-pass.

A layer is a frozen record on a ``Track`` (``model.FxLayer``): kind, cutoff and
bypass, saved with the project. ``FxState`` holds the running filter state per
track and per layer for live playback. Filters are built off the callback by
``FxState.prepare`` (called from ``Engine.set_project``); an unprepared track
falls back to building its filter on the first block. The filter runs in C
(``scipy.signal.lfilter``), about 0.02 ms per track and block, measured headless
2026-12-11 (docs/PLAYBACK-PRIORITY.md); it still allocates its output per block,
and a timing profile on the owner's Mac and output device is still to be done.

Configuration: ``ops.set_track(fx=[...])`` is the only route today. There is no
UI to add or edit a layer, so this is not a user-ready interactive effect.

State rules:
- Blocks must arrive in order. If a block does not start where the last one
  ended (a seek, a loop wrap, a different run), the state resets: the filter
  starts from silence, which is what a fresh offline render does at frame 0.
- A bypassed layer returns the dry signal and keeps its state at rest, so
  turning it on later starts clean.
- Block size does not change the output: processing a signal in any split
  gives the same samples as processing it whole (``process_whole``).

Latency: a biquad high-pass adds no latency of its own. Plugin latency
compensation is NOT done here (needs its own impulse-alignment test first).
"""

from __future__ import annotations

import math

import numpy as np
from scipy.signal import lfilter as _lfilter

HIGHPASS = "highpass"
KINDS = (HIGHPASS,)
MIN_HZ, MAX_HZ = 20.0, 400.0
Q = 1.0 / math.sqrt(2.0)  # Butterworth


def highpass_coefficients(hz: float, rate: int) -> tuple[float, ...]:
    """RBJ high-pass biquad ``(b0, b1, b2, a1, a2)`` with a0 divided out."""
    w = 2.0 * math.pi * hz / rate
    alpha = math.sin(w) / (2.0 * Q)
    cw = math.cos(w)
    a0 = 1.0 + alpha
    return ((1.0 + cw) / 2.0 / a0, -(1.0 + cw) / a0, (1.0 + cw) / 2.0 / a0,
            -2.0 * cw / a0, (1.0 - alpha) / a0)


class _Biquad:
    """Transposed direct form II, float64, one state pair per channel.

    ``scipy.signal.lfilter`` runs the recurrence in C. Until 2026-12-11 it was a
    per-sample Python loop on the audio thread: ~0.2 ms per track and block, all of it
    holding the GIL, so another busy Python thread made blocks late (measured: 16
    tracks with the layer, 34 of 1500 blocks late; with ``lfilter`` 0.02 ms). The
    result equals the loop's within 1e-13 (``tests/test_fx.py``). scipy is already in
    the editor process (speechmix), so this adds no dependency and no import time."""

    __slots__ = ("a", "b", "z")

    def __init__(self, coef, channels: int = 2):
        b0, b1, b2, a1, a2 = coef
        self.b = np.array([b0, b1, b2])
        self.a = np.array([1.0, a1, a2])
        self.z = np.zeros((channels, 2))

    @property
    def coef(self) -> tuple[float, ...]:
        return (*self.b.tolist(), *self.a[1:].tolist())

    def reset(self) -> None:
        self.z[:] = 0.0

    def run(self, x: np.ndarray) -> np.ndarray:
        """``x`` is ``(channels, n)``; returns a new float64 array."""
        y, self.z = _lfilter(self.b, self.a, np.asarray(x, dtype=np.float64), axis=1,
                             zi=self.z)
        return y


def process_whole(layer, signal: np.ndarray, rate: int) -> np.ndarray:
    """The reference: ``signal`` ``(channels, n)`` through ``layer`` in one go."""
    if layer.bypass or layer.kind != HIGHPASS:
        return signal
    return _Biquad(highpass_coefficients(layer.hz, rate), signal.shape[0]).run(
        np.asarray(signal, dtype=np.float64))


class FxState:
    """Running state of every layer of every track, for one playing run."""

    def __init__(self, rate: int):
        self.rate = rate
        self._next: dict[str, int] = {}
        self._filters: dict[tuple[str, int], tuple[tuple, _Biquad]] = {}

    def prepare(self, project) -> None:
        """Build the filters of ``project`` off the audio callback (control
        thread). The new table replaces the old one in one assignment; state of
        an unchanged layer is kept, so an edit elsewhere does not click."""
        old = self._filters
        new: dict[tuple[str, int], tuple[tuple, _Biquad]] = {}
        for track in project.tracks:
            for index, layer in enumerate(track.fx):
                if layer.bypass or layer.kind != HIGHPASS:
                    continue
                key = (track.id, index)
                sig = (layer.kind, layer.hz)
                held = old.get(key)
                if held is None or held[0] != sig:
                    held = (sig, _Biquad(highpass_coefficients(layer.hz, self.rate)))
                new[key] = held
        self._filters = new

    def reset(self) -> None:
        self._next.clear()
        for _sig, filt in list(self._filters.values()):
            filt.reset()

    def process(self, track, buf: np.ndarray, first: int) -> np.ndarray:
        """``buf`` ``(2, n)`` float64 of ``track`` at timeline frame ``first``."""
        layers = track.fx
        if not layers:
            return buf
        if self._next.get(track.id) != first:  # not the block that follows: a seek
            for key, (_sig, filt) in list(self._filters.items()):
                if key[0] == track.id:
                    filt.reset()
        self._next[track.id] = first + buf.shape[1]
        for index, layer in enumerate(layers):
            key = (track.id, index)
            if layer.bypass or layer.kind != HIGHPASS:
                held = self._filters.get(key)
                if held is not None:  # at rest: a later switch-on starts clean
                    held[1].reset()
                continue
            sig = (layer.kind, layer.hz)
            held = self._filters.get(key)
            if held is None or held[0] != sig:
                held = (sig, _Biquad(highpass_coefficients(layer.hz, self.rate)))
                self._filters[key] = held
            buf = held[1].run(buf)
        return buf
