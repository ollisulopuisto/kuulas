"""Python's garbage collector runs when nobody listens or edits.

A full collection walks every object of the process while it holds the GIL, so the audio
callback waits with everything else. In a 90-minute episode of 4 300 clips one took 130 to
180 ms (2026-12-24, a Linux container), came in the middle of a cut, and found ten
objects: the project is plain immutable data, freed by reference counting, and only cycles
need the collector. So the app lets full collections wait, and makes one itself once
playback and work have paused for a while.

``postpone`` is called once by the app (``server.create_app``); ``tick`` every second by
the session's watcher thread; ``project_closed`` when a window closes its project, whose
objects refer to each other in circles. Without ``postpone`` Python collects as usual and
``tick`` finds nothing to do.
"""

from __future__ import annotations

import gc
import threading

from . import priority

#: Python's own number of middle collections before a full one.
DUE = 10
#: With ``postpone``: still a full one after this many (some 500 cuts in a long episode),
#: so that hours of work without a pause cannot fill the memory with cycles.
AT_LATEST = 300
#: How many ticks in a row must be quiet.
QUIET_TICKS = 5


def postpone() -> None:
    """Leave full collections to ``tick``."""
    young, middle, _ = gc.get_threshold()
    gc.set_threshold(young, middle, AT_LATEST)


class Collector:
    """Collects once ``QUIET_TICKS`` ticks passed without playback or new objects."""

    def __init__(self) -> None:
        self._lock = threading.Lock()  # every open project's watcher ticks
        self._seen = -1
        self._quiet = 0

    def tick(self) -> bool:
        """True when it collected."""
        if not self._lock.acquire(blocking=False):
            return False
        try:
            due = gc.get_count()[2]
            if priority.gate().interactive() or due != self._seen:
                self._seen, self._quiet = due, 0
                return False
            self._quiet += 1
            if due < DUE or self._quiet < QUIET_TICKS:
                return False
            self._collect()
            return True
        finally:
            self._lock.release()

    def project_closed(self) -> bool:
        """Free it now, unless another window plays: then its next ``tick`` will."""
        with self._lock:
            if priority.gate().is_playing():
                return False
            self._collect()
            return True

    def _collect(self) -> None:
        # What an earlier freeze hid is looked at too, or a closed project would stay for
        # good. Freezing the rest keeps the next collections short, also the small ones
        # that do come during playback.
        gc.unfreeze()
        gc.collect()
        gc.freeze()
        self._seen, self._quiet = -1, 0


COLLECTOR = Collector()


def tick() -> bool:
    return COLLECTOR.tick()


def project_closed() -> bool:
    return COLLECTOR.project_closed()
