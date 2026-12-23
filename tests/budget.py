"""How the suite holds code to a time budget (ground rule 14) on a machine that is busy
with other work.

A wall clock counts whatever else the computer does, so a budget checked with it fails
at random under load. ``cpu_ms`` counts only the work of the calling thread, and takes
the best of a few runs: a real cost is in all of them. It does not see waiting (a lock, a
disk, a sleep); a test that something does not wait holds that thing up with an event
and checks that the caller still gets through.
"""

import threading
import time
from collections.abc import Callable
from typing import Any


def cpu_ms(call: Callable[[], Any], runs: int = 3) -> tuple[float, Any]:
    """The least CPU time in ms this thread needed for ``call`` in ``runs`` runs, and
    what the last run returned."""
    best = float("inf")
    got = None
    for _ in range(runs):
        began = time.thread_time()
        got = call()
        best = min(best, (time.thread_time() - began) * 1e3)
    return best, got


class LockCpu:
    """Stands in for ``target``, a lock, and notes the CPU time in ms of every outermost
    hold in ``held``: the work done under the lock, per thread. A nested release of an
    RLock does not end the outer hold."""

    def __init__(self, target: Any) -> None:
        self._target = target
        self._mine = threading.local()
        self.held: list[float] = []

    def acquire(self, *args: Any, **kwargs: Any) -> bool:
        got = self._target.acquire(*args, **kwargs)
        if got:
            depth = getattr(self._mine, "depth", 0)
            if depth == 0:
                self._mine.began = time.thread_time()
            self._mine.depth = depth + 1
        return got

    def release(self) -> None:
        if self._mine.depth == 1:
            self.held.append((time.thread_time() - self._mine.began) * 1e3)
        self._mine.depth -= 1
        self._target.release()

    def __enter__(self) -> "LockCpu":
        self.acquire()
        return self

    def __exit__(self, *_args: object) -> None:
        self.release()
