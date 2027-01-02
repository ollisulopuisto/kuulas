"""Which local transcription engine runs when nobody said: the one place that decides.

Two questions, two answers (both are names of the engines the UI offers):

* ``DEFAULT``: a new request that names no engine (the HTTP route, ``Session.transcribe``,
  the agent tools). The page names one too (``DEFAULT_ENGINE`` in
  ``ui/transcript-offer.js``, the same one); when it does not, the server decides.
  Whisper: it is the more accurate one (owner, 2026-12-30); Orukeet is faster.
* ``LEGACY``: a job file that has no ``local_engine``. Such files were written before the
  engine selector existed, when the only local engine was Orukeet, so the worker still
  runs them as Orukeet. It is not the default for new requests and must not follow it.
"""

from __future__ import annotations

#: Each engine and the model a request that names none gets.
MODELS = {"whisper": "large-v3-turbo", "orukeet": "small", "tinyasr": "hu-fi-et"}
ENGINES = tuple(MODELS)
DEFAULT = "whisper"
LEGACY = "orukeet"
#: The engines with a model of gigabytes: they need the memory ``local_memory`` asks for.
_LARGE = frozenset({"whisper", "orukeet"})


def needs_memory(engine: str) -> bool:
    """Is the engine refused on a computer with little memory?"""
    return engine in _LARGE


def of_job(job: dict) -> str:
    """The engine a job file asks for: its own ``local_engine``, else ``LEGACY``."""
    return job.get("local_engine") or LEGACY
