"""Slow hold-to-play listening (WP26): Shift+J / Shift+L play slowed down while held.

The engine side is tape-rate play at a signed slow speed and a stop on release,
with a fake device (nothing is played). Stop must leave the playhead where the
audio stopped. The key state machine lives in ui/slow-hold.js.
"""

import pytest
from test_engine import RATE, Clock, install_rig, make

from kuulas import messages

#: ui/slow-hold.js: the speeds it asks for, backwards with Shift+J.
SLOW_SPEEDS = (0.25, 0.5, 0.75)


@pytest.fixture(autouse=True)
def english():
    messages.set_language("en")
    yield
    messages.set_language("en")


@pytest.fixture
def rig(monkeypatch):
    return install_rig(monkeypatch)


@pytest.mark.parametrize("sign", [1, -1])
@pytest.mark.parametrize("setting", SLOW_SPEEDS)
def test_stop_leaves_the_playhead_where_the_audio_stopped(rig, sign, setting):
    engine, _, _ = make(rig, Clock())
    start = RATE
    speed = sign * setting
    engine.play(start, rate=speed, preserve_pitch=False)
    for _ in range(10):
        engine._render(1000)
    engine.stop()
    status = engine.status()
    assert not status["playing"]
    assert abs(status["position"] - (start + 10000 * speed)) <= 1
