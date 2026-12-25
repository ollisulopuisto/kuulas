"""Full garbage collections wait for a pause (``kuulas.collector``)."""

import gc
import weakref
from types import SimpleNamespace

import pytest

from kuulas import collector, priority
from kuulas.engine import Engine
from kuulas.server import create_app
from kuulas.session import Session


@pytest.fixture
def python_gc(monkeypatch):
    """A collector whose counts the test sets; what was called is in ``calls``."""

    fake = SimpleNamespace(count=(0, 0, 0), calls=[])
    monkeypatch.setattr(collector.gc, "get_count", lambda: fake.count)
    for name in ("unfreeze", "collect", "freeze"):
        monkeypatch.setattr(collector.gc, name, lambda name=name: fake.calls.append(name))
    monkeypatch.setattr(priority, "GATE", priority.PlaybackGate())
    return fake


def ticks(n, made=None):
    made = made or collector.Collector()
    return [made.tick() for _ in range(n)]


def test_it_collects_once_after_a_quiet_while(python_gc):
    python_gc.count = (5, 5, 40)
    assert ticks(collector.QUIET_TICKS + 1) == [False] * collector.QUIET_TICKS + [True]
    assert python_gc.calls == ["unfreeze", "collect", "freeze"]


def test_never_while_audio_plays(python_gc):
    python_gc.count = (5, 5, 40)
    priority.GATE.watch(lambda: True)
    assert not any(ticks(50))


def test_work_starts_the_wait_again(python_gc):
    made = collector.Collector()
    for n in range(40, 60):  # new objects at every tick: somebody edits
        python_gc.count = (0, 0, n)
        assert not made.tick()
    assert python_gc.calls == []


def test_a_small_heap_is_left_alone(python_gc):
    python_gc.count = (5, 5, collector.DUE - 1)
    assert not any(ticks(50))


def test_postponed_collections_still_come_in_the_end():
    before = gc.get_threshold()
    try:
        collector.postpone()
        assert gc.get_threshold() == (*before[:2], collector.AT_LATEST)
        assert gc.isenabled()
    finally:
        gc.set_threshold(*before)


def test_the_app_postpones_and_the_session_ticks(tmp_path, monkeypatch):
    called = []
    monkeypatch.setattr(collector, "postpone", lambda: called.append("postpone"))
    monkeypatch.setattr(collector, "tick", lambda: called.append("tick"))
    monkeypatch.setattr(Session, "BACKGROUND_POLL_S", 0.01)
    session = Session(tmp_path / "A.kuulas")
    try:
        create_app(session, Engine(session))
        session._watch_stop.wait(0.3)
    finally:
        session.close()
    assert "postpone" in called
    assert "tick" in called


def test_a_closed_project_leaves_the_memory_at_once():
    class Node:
        pass

    one, other = Node(), Node()
    one.other, other.one = other, one  # a circle, as a session and its store are
    gone = weakref.ref(one)
    gc.freeze()  # the engine did this at the first play
    del one, other
    try:
        assert collector.Collector().project_closed()
        assert gone() is None
    finally:
        gc.unfreeze()


def test_closing_waits_when_another_window_plays(python_gc):
    priority.GATE.watch(lambda: True)
    assert not collector.Collector().project_closed()
    assert python_gc.calls == []
