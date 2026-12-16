"""Exact word starts carried onto a transcript the user may have edited (WP88).

A Colab transcription first brings Whisper's own word times (shown at once), then a
second run brings the same words with starts corrected by the podcast aligner, each
word marked with ``i``: its index in the first run's ``words``
(podcast ``docs/KUULAS-COLAB.md``, "Fast transcript first, exact starts later").

Between the two the user may have corrected words. A correction replaces a range of
words with new tokens that share the range's time span (``Session.correct_words``), so
the stored words carry no index. ``carry`` lines the current words up with the first
run's words by their text (``difflib``), gives a matched word the aligned time of its
fast word, and maps a replaced range linearly from its old span onto the aligned span
of the words it replaced. Pure: lists of ``{"w", "s", "e", ...}`` in flicks.
"""

from __future__ import annotations

from difflib import SequenceMatcher


def _matcher(fast: list[dict], current: list[dict]) -> SequenceMatcher:
    # autojunk off: in an hour of speech "ja" and "niin" are frequent, not junk.
    return SequenceMatcher(None, [x["w"] for x in fast], [x["w"] for x in current],
                           autojunk=False)


def matched_share(fast: list[dict], current: list[dict]) -> float:
    """How much of the first run's words the current transcript still has (0..1): a
    low share means another transcript replaced it, not a few corrections."""
    if not fast:
        return 0.0
    blocks = _matcher(fast, current).get_matching_blocks()
    return sum(b.size for b in blocks) / len(fast)


def _span(times: list[tuple[int, int]]) -> tuple[int, int]:
    return min(s for s, _ in times), max(e for _, e in times)


def carry(fast: list[dict], aligned: list[dict], current: list[dict]) -> list[dict]:
    """The current words with the aligned times, in time order. A fast word the aligner
    did not return keeps its fast time; every other field of a current word stays."""
    new = {i: (x["s"], x["e"]) for i, x in enumerate(fast)}
    for x in aligned:
        i = x.get("i")
        if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < len(fast):
            new[i] = (x["s"], x["e"])
    out: list[dict] = []
    for tag, i1, i2, j1, j2 in _matcher(fast, current).get_opcodes():
        if tag == "equal":
            for k in range(j2 - j1):
                s, e = new[i1 + k]
                out.append({**current[j1 + k], "s": s, "e": e})
        elif tag == "replace":
            old_s, old_e = _span([(fast[i]["s"], fast[i]["e"]) for i in range(i1, i2)])
            new_s, new_e = _span([new[i] for i in range(i1, i2)])
            scale = (new_e - new_s) / (old_e - old_s) if old_e > old_s else 0.0

            def moved(t: int, old_s=old_s, new_s=new_s, scale=scale) -> int:
                return new_s + round((t - old_s) * scale)

            out.extend({**word, "s": moved(word["s"]), "e": moved(word["e"])}
                       for word in current[j1:j2])
        elif tag == "insert":
            out.extend(dict(word) for word in current[j1:j2])
        # "delete": the user removed those words; they stay removed.
    for word in out:
        word.pop("i", None)
        word["e"] = max(word["e"], word["s"] + 1)
    out.sort(key=lambda x: x["s"])  # stable: equal starts keep their order
    return out
