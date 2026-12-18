# Notes on cut candidates: edits an agent proposes and the owner checks

Owner request (2026-12-18): an LLM editing a session through `kuulas ctl` cut
audio directly (`cut_range`), and the owner had no way to check each edit and
why it was made. The roadmap's full answer is R37 / WP32 (suggest mode and a
review panel), which waits on WP29 and WP31. This is the small step that works
now, on top of WP18 cut candidates.

What changed:

- `candidate_mark` takes `note` (why) and `author` (who), as keyword arguments
  in `Session.candidate_mark` and as catalogue arguments for `/api/command`,
  `kuulas ctl` and the MCP server's `call_command`.
- The note is stored in the candidate's existing `reason` record as
  `{"key": "candidate.reason.note", "params": {"note", "author"}}`. No format
  change: an older Kuulas reads the record and shows its generic reason.
- The Cut candidates panel shows the reason as "Claude: Pilot-fish tangent,
  resumes at 'mä tarkoitan'" (the full text is the row's tooltip). `/api/candidates`
  also returns `note` and `author` as separate fields.
- Marking the same range again with a different note revises the note as one
  undo step; the same note again commits nothing; a plain mark over a noted
  range keeps the note. The id never depends on the note, so decisions
  (kept, cut) stay with the range.
- Notes are cleaned to one line (control characters and runs of whitespace
  become one space). A note over `MAX_NOTE` (500) characters, an author over
  `MAX_AUTHOR` (40), or either not being text is refused with a translated
  message, and nothing changes.

How an agent uses it: see "Proposing edits for a person to check" in
`docs/SCRIPTING.md`. Mark, never cut; the owner previews and accepts or
rejects each candidate in the panel.

Not done here (left for WP32): an author colour, a "Suggested by" filter in
the panel, suggestions for edits other than cuts (gain, moves), and a
round trip between two copies.

Verification: failing-first tests in `tests/test_candidates_session.py`
(session, pure `reason_text`, API and catalogue); full `pytest` and `ruff`.
