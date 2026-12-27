# kuulas implementation plan

**Release v26.11.8.1:** Manual sync-point clip alignment with preserved sync partners and standard destination overwrite behavior.

**Release v26.11.7.1:** Background voice-chain variants with undoable source switching; compact cross-project paste excerpts; faster clip deletion, scalar gain and block-level cutting; accessible theme toggle. Includes all earlier changes listed below.

**Release v26.11.6.2:** Faster clip expansion, faster timeline candidate overlays, hardened control discovery, and accessible notice-chip labels. The release includes v26.11.4.4's LLM/MCP controls and all earlier changes listed below.

**Release v26.11.6.1:** Faster timeline candidate overlays, hardened control discovery, and accessible notice-chip labels. The release includes v26.11.4.4's LLM/MCP controls and all earlier changes listed below.

**Release v26.11.1.6:** Record becomes Stop during a take; marker flags drag along the ruler and the Markers tab can set the in point while recording. Also: grouped clip labels move every group member at the leading edge; current track headers have a track-color tint; stale Colab sessions retry once with a fresh session; pressing 0 fits a growing recording. Includes v26.11.1.4's faster-whisper Colab path, grouped Inspector files and inline bus renaming.

**Release v26.11.1.5:** stale Colab sessions reported as “not found” retry once with a fresh session; grouped clip labels move every group member at the leading edge; the current track header has a track-color tint; pressing 0 fits a growing recording. Includes v26.11.1.4's faster-whisper Colab path, grouped Inspector files and inline bus renaming.

**Release v26.11.1.4:** packaged Colab Whisper uses faster-whisper 1.2.1 with CUDA float16 instead of the optimized Photon/Kestrel runtime that rejected T4 GPUs; real T4 verification remains an owner check. The Inspector groups clips by source file and supports inline bus renaming. Also includes v26.11.1.2's shuttle boundary, WebSocket Host/Origin validation, waveform tile performance and What's New dialog fixes.

**Release v26.10.30.6:** post-recording health notices for input overflows and inserted silence; live overview follows a recording's growing end; skip obscured timeline repaints during recording; live waveform draw cost is bounded to the visible window.

**Build v26.10.31.2:** block-levelling review shows measured level, deviation, proposed gain and a live count of checked blocks, tracks and speakers before Apply. Open cut candidates now have overview ticks; transcript Undo/Redo revision switching is covered at session level and explained in English and Finnish help. Recording health notices cover healthy, overflow, dropout and combined takes, and remain visible after a problematic take. CI uses Node 24, changed-path filters and parallel Python, lint and UI jobs. The short-project grain test accounts for one minimum-length final grain. Regenerated the keys reference and embedded design-prototype help from their canonical sources. Real recording-device checks remain for the owner.

**Release v26.10.30.2:** Colab model selection for Whisper large-v3-turbo and Parakeet Ultra (WP87); WP26 high-speed grains and ruler-velocity scrub; partial WP23a high-pass playback plumbing. The earlier v26.10.30.1 tag predates the selector.

**Release v26.10.27.4:** live recording progress on new tracks, consistent waveform display, compact recording setup and per-input three-second LUFS; packaged Orukeet certificate trust fix; visible toolbar add picker, drag-away removal and Undo; ordinary menu right-click behavior.

**Release v26.10.27.2:** GUI Orukeet install/select/reinstall with verified downloads, progress and cancellation; aligned transcription actions; persistent fast-listening button.

**Release v26.10.27.1:** local Orukeet, NHSX import from the start page, a three-second LUFS meter, compact track headers and transcript search, clearer toolbar buttons, and corrected Auto-Silence boundary trims.

This is the build plan for kuulas. It is written for an implementer who has
not seen the conversation that produced it. Everything you need is either here
or in the files this plan points to. `ROADMAP.md` says *what* and *why*; this
file says *how*, in work packages (WP) that can be picked up one at a time.

Read first, in this order:

1. `ROADMAP.md`: the requirements (R1–R34) and what is out of scope.
2. This file: "Ground rules" and "Architecture", then your WP.
3. The source files your WP names. They are short and commented.

---

**Toolbar, scripting and hardening integration, v26.10.26.5:** customizable docked
toolbar (WP86) with reordering, pinning, and Auto-Silence count; headless scripting and
command catalog (WP53); optimizations in filler regex matching and bus membership;
extended unit tests for audio conversions, recorder sources, and file naming.

**Playback/navigation integration, v26.10.26.4:** startup slew and persistent manual
Follow detachment have regressions; the overview has an adaptive scale above its
clips. The Linux recorder self-test race is fixed by acknowledging quit before
shutdown. See [the UI plan](plans/2026-10-26-playback-overview.md) and
[recorder plan](plans/2026-10-26-recorder-quit-ack.md). No project format change.

**Maintenance integration, v26.10.26.3:** request-derived path validation and
exclusive atomic JSON writes are covered by new regressions. See
[the audit](security/2026-10-26-path-audit.md) and
[implementation plan](plans/2026-10-26-path-security.md). No project schema change;
recorded media is never modified. The release also includes Windows UI test
line-ending fixes.

## Ground rules (every WP)

These are not suggestions. A WP is done only when all of them hold.

1. **Red-green TDD.** Write the tests listed in the WP first. Run them and
   watch them fail (`uv run pytest -q tests/test_x.py`). Then implement until
   they pass. Never weaken an existing test to make it pass; if a test is
   wrong, say why in the commit message.
2. **Keyboard first.** Any UI feature includes its key binding and command
   palette entry in the same WP (R10; see Triage).
   **Every command is also in a menu (owner, 2026-10-18: "ALL OPTIONS have to be found from the
   menus", "the menus are a discoverability feature").** A command with a key and a palette entry but no
   menu item is unfinished. A test (`ui/tests/menu-coverage.test.js`) lists the commands that are in no
   menu and must stay empty.
   **Translated from the start (R39).** No user-facing text is written as a
   literal, in Python or in the UI: it is a message key with an English
   source string and a Finnish translation in the same commit (WP33).
3. **Everything green.** `uv run pytest -q` passes in full and
   `uv run ruff check .` reports nothing. For UI work, also
   `npx @biomejs/biome@2.2.4 check ui/` (see WP0).
4. **No skipped tests.** A test that needs ffmpeg or an audio device must not
   silently skip. Hardware tests (audio devices) live in `tests/hardware/`,
   are excluded from the default run by `testpaths`, and are run by hand.
5. **Pure edits.** Every change to the project goes through a function in
   `src/kuulas/ops.py` (pure: `Project -> Project`) or through a `Session`
   command that ends in one `History.commit`. Never mutate a `Project`.
   Dataclasses are frozen; use `dataclasses.replace`.
6. **Frames, not seconds.** All positions in the model are integer frames at
   `Project.rate` (48000). Convert at the edges only (UI display, file I/O,
   speechmix calls that take seconds).
7. **Do not reimplement the pipeline.** Speech detection, ducking, pan laws,
   loudness, mastering and the speech chain come from `speechmix` and `nhsx`
   (`../podcast/packages/`). If something you need is missing there, stop and
   write it down in `ROADMAP.md` under "Open questions"; do not copy code.
8. **Never lose work.** Nothing the user did may exist only in memory: edits
   commit to `History` before the API answers; recordings and imports write
   `.partial` files and rename when complete.
9. **Content identity.** Media is identified by SHA-256 (`MediaStore`), never by
   file name or path.
10. **Docs in the same commit.** Each WP commit updates `CHANGELOG.md` (CalVer
   heading `## [vYY.MM.DD.N] - YYYY-MM-DD`, written for the person shipping
   it), marks the WP done in this file (`Status:` line) and updates the
   matching row in `ROADMAP.md`.
11. **Comments say why**, with the measured number when a constant came from a
    measurement. Match the density of the existing modules.
12. **Commits are local.** Commit on `main` with a message that says what and
    why. Do not push; there is no remote yet.
13. **Fail soft, isolate, report.** A bad file or a bad device costs that
    file or a second of audio, never the session. Decoders run with
    timeouts; plug-in renders run in worker processes; the audio callback
    never raises; every failure is logged and shown with how to fix it.
    Each WP that reads files or talks to devices includes fault-injection
    tests (truncated or garbage files, a device that errors or vanishes, a
    full disk, a crashing plug-in).
14. **Snappy is a requirement.** The UI never waits for heavy work: heavy work
    is a background job, and edits show a provisional result at once. Budgets,
    enforced by tests on the heavy-hour fixture: an edit's round trip under
    50 ms; waveform redraw under 8 ms per frame; no audio underruns while 4
    imports and a transcription run; 60 fps scrolling; the same with a
    CPU-heavy background job running. Each WP states its budget.
15. **Compute once, keyed by content.** Anything derived from a recording
    (waveform overviews, level envelopes, onsets, transcripts, restoration
    renders) is tied to the *media*, not the timeline, so edits never
    invalidate it. In-memory caches share one size budget (default 2 GB,
    LRU, spilling to `caches/`).
16. **Remember in the right scope; a repeated dialog is a bug.** Settings are
    remembered per user, per project, per user-view of a project, or per
    dialog (WP35). The plain key runs an action with the remembered settings;
    ⌥ + the key opens the dialog. Safety states reset on open: group editing
    is on, recording is not armed.
17. **Recorded material is never lost; edits come second.** (Owner, 2026-10-19.)
    A recording cannot be re-recorded, an edit can be redone. So: no code path
    deletes, overwrites or truncates a recorded file (takes, imported media) -
    deleting one is a deliberate, confirmed, separate act, never a side effect
    of undo, restore, cleanup or a failed write. Undo and history restore only
    change the timeline, never the files. A take stays listed (File >
    Recordings) and re-addable even when no clip uses it, and history steps
    that hold takes are not pruned. Losing an edit is the second worst
    outcome: history is kept long.

The project owner's standing rules, which apply to every WP on top of the above:

- **Heavy, strict lint.** Ruff with the rule set in `pyproject.toml` and
  Biome's recommended set plus a11y, correctness and suspicious for `ui/`.
  Do not weaken either config to get green. If a rule does not fit, add a
  per-file ignore with a written reason. A bare `# noqa` or
  `biome-ignore` without a reason is not allowed.
- **CalVer** `vYY.MM.DD.N` for the version and the CHANGELOG headings; bump
  `pyproject.toml`'s version in the same commit.
- **CHANGELOG entries are written for the person shipping the release:** what
  changed for users or operators, not file names.
- **README, ROADMAP.md and git log agree** at the end of every WP: what is
  done, what is left, and anything untested or waiting on the owner.
- **Times carry their timezone.** Any absolute time the UI or a report shows
  is Helsinki time with the zone named (e.g. "19:45 Helsinki"); stored times
  are UTC.
- **Caches and skips are keyed on content**, never on names, paths or
  commit lineage: media by SHA-256, analysis results by the hash of their
  inputs and parameters. A cache that cannot prove its key fails closed:
  recompute, and log what was recomputed.
- **Prior art before building:** for the XL packages (WP16, WP23) and WP26,
  first spend an hour looking for existing libraries (PyPI, GitHub) that do
  the hard part, and write what you found and why you used it or not in the
  WP's commit message.
- **No secrets on command lines or in chat.** A secret goes into a file the
  owner edits (e.g. a `.env` that is gitignored); code reads it from there.
- **CI:** pull requests run the full lint and test suite on macOS and Linux.
  The identical `main` push run is omitted to avoid paying twice for the same
  merge; use the manual full-suite workflow when a main-branch recheck is
  needed. The desktop smoke check is change-scoped and Linux-only. An urgent
  DMG can be built from a selected branch through the manual `dmg` workflow;
  see `docs/CI.md` for the artifact and release paths.
- **GPU work** (bulk transcription, WP9/Colab) may use Google Colab, but never
  send private audio through Google Drive; send it to the VM directly.

Commands:

```
uv sync                       # install (needs ../podcast checked out next to kuulas)
uv sync --extra transcribe    # + faster-whisper
uv run pytest -q              # tests
uv run ruff check .           # lint
uv run kuulas open <dir>      # run the app (after WP3)
```

---

## Architecture

```
 browser UI (ui/, plain JS modules, Canvas 2D)
        │  HTTP JSON (localhost only)
        ▼
 server.py (FastAPI) ── session.py (one open project)
                           ├── history.py   undo tree + crash safety (SQLite)
                           ├── media.py     content-addressed media, FLAC, links
                           ├── engine.py    playback (sounddevice) ─┐
                           ├── recorder.py  recording (WP12)        │
                           ├── jobs.py      background work         │
                           └── ops.py / analysis.py / transcript.py │
                                         │                          │
                                         └── mixer.py ◄─────────────┘
                                             (same mix for playback and export)
```

Decisions already made (do not reopen them in a WP):

| Decision | Choice | Why |
|---|---|---|
| Engine language | Python + numpy | speechmix is Python; one mixer for playback and export |
| Audio I/O | `sounddevice` (PortAudio): CoreAudio on Mac, WASAPI on Windows, ALSA on Linux | standard APIs only; the user asked for nothing fancy |
| UI | Browser page served by the app, plain ES modules, no framework, no build step | runs everywhere; a desktop wrapper comes later (WP15) |
| UI drawing | Canvas 2D for the timeline; DOM for headers, panels, transcript | thousands of clips draw fast on canvas; text UI stays accessible |
| UI lint | Biome, pinned (`@biomejs/biome@2.2.4`), `recommended` + a11y + correctness | strict linting is a user rule |
| Transport state | UI polls `GET /api/transport` every 50 ms while playing, else on demand | simplest thing that works locally |
| Project on disk | a folder `<name>.kuulas/` | see "Project folder" |
| Undo | `History` stores whole states; every edit is one node | see `history.py` docstring |

### Project folder

A package folder `Name.kuulas/`, specified in `docs/FORMAT.md` (layout,
schema, reader rules, lock, backups) and built by WP29:

```
Interview.kuulas/
  manifest.json         format identity; written at create and on upgrade only
  project.sqlite        all state: material, edits, history (WAL)
  lock.json             who has it open (absent when closed)
  media/                MediaStore: <id>.flac, excerpts/, originals/
  caches/               peaks/ onsets/ analysis/ render/ (rebuildable)
  backups/              automatic and pre-migration database copies
  recordings/           WP12
```

### What exists today (2026-10-16, 86 tests passing, 1 failing, 27 lint findings)

| Module | Contents |
|---|---|
| `model.py` | `Media`, `Clip`, `Track`, `Bus`, `SyncGroup`, `Project` (frozen dataclasses, JSON round-trip, unknown keys kept in `extra`; sync per media in flicks, WP30) |
| `package.py` | (WP29) `create`, `open_package`, manifest, lock, migrations, backups, `info` |
| `db.py`, `migrations.py`, `caches.py`, `clock.py`, `cli.py` | (WP29) v1 schema and blobs, UUIDv7 step ids; v0 to v1; cache keys; flicks and `check_rate` (WP30); `kuulas info` |
| `ops.py` | all edits; `OPS` whitelist; `apply(p, name, args)` |
| `history.py` | `History(path, edit=)`: `commit(label, state, coalesce, op=, context=, material=)`, `undo`, `redo`, `goto`, `nodes`, `create_edit`, `checkpoint`, `add_transcript`, `transcript`, `transcripts` (WP29: material apart from edit state) |
| `curves.py` | breakpoint curves in dB |
| `mixer.py` | `mix(project, store, first, count) -> (2, count) float32` |
| `media.py` | `MediaStore`: `import_file(s)`, `read`, `peaks`, `find`, `seen_paths`, `missing`, `relink`, `consolidate`, BWF time reference; metadata as `media` rows, peaks in `caches/` (WP29) |
| `analysis.py` | `silence_ranges`, `auto_silence`, `automix` (speechmix grid + duck masks) |
| `transcript.py` | `timeline_words`, `cut_range` |
| `transcribe.py` | `parse` (JSON), `from_segments`, `local` (faster-whisper) |

The UI, server, engine, session, jobs, export and recorder do not exist yet.

---

## Triage: build order, size, and who should build it

Size: **S** ≈ a day, **M** ≈ 2–4 days, **L** ≈ a week, **XL** > a week.
**Model** says which model builds the WP:

- **Haiku 5.5:** small and mechanical. The spec and the tests leave
  nothing to decide. Run it, check that tests and lint are green, merge.
- **Sonnet 5.5:** most of the work. Medium-sized packages with clear
  specs, including all the UI. Review the diff before merging.
- **Opus 5.5:** the hard ones: real-time audio, hardware, schema changes,
  algorithms with judgement calls (drift, time-stretch), and the anchoring
  model other WPs build on. Review closely, and run the hardware tests by
  hand.

Also have **Opus 5.5 review each phase's exit** (the phase's exit test plus
a read of every diff in that phase) before the next phase starts. A simpler
model's mistake caught at a phase boundary costs a day; caught three
phases later, it costs a rewrite.

### Milestone M1 — first playable build (the owner's first target)

Run `kuulas open`, import files, hear them, edit by keyboard (split, cut on
all tracks, trim, nudge, mute), undo, and export WAV or **MP3**. The steps on
the way, in order: WP33a, WP29, WP30, WP1 (all done), then WP2 (engine) in
parallel with WP34 (import hardening) and WP36 (caches), then WP3, WP33b, WP4,
WP5, WP19a (editing in sync), WP35 (remembered settings), WP11 (export,
in parallel with WP4). Everything else in phase 1 follows
M1. Estimate on 2026-10-16: about 10–12 hours of agent work in sequence,
plus the owner's listening test of WP2 on the Mac.

### Phase 0 — Foundation (nothing works without it)

| Order | WP | Size | Hard part | Model |
|---|---|---|---|---|
| 1 | WP0 baseline, lint, first commit (done) | S | none | Haiku 5.5 |
| 2 | WP24.1 solo rules (done) | S | none | Haiku 5.5 |
| 3 | **★ WP33a i18n in Python: catalogs, messages, speechmix translator (R39)** | S | never raise on error paths; convert existing literals | Haiku 5.5 |
| 4 | **★ WP29 project format v1 (R35, docs/FORMAT.md)** | L | material vs edit state, migrations, lock | **Opus 5.5** |
| 5 | **★ WP30 recording clock in flicks, sync per media (R35)** | M | changes the sync model without changing behaviour | **Opus 5.5** |
| 6 | WP1 session | M | import as one sync group, one commit | Sonnet 5.5 |
| 7 | **WP34 import hardening (fail soft)** | M | timeouts, partial imports, broken-file fixtures | Sonnet 5.5 |
| 8 | **WP36 caches per recording (peak pyramid, envelopes)** | M | edits never invalidate media caches | Sonnet 5.5 |
| 9 | WP2 playback engine | M | glitch-free real-time callback, prefetch | **Opus 5.5** |
| 10 | WP3 HTTP API + CLI | M | none | Sonnet 5.5 |

### Phase 1 — MVP: an editor you can actually use

Exit test: import a 2-mic interview, transcribe it, listen through at 1.5×,
cut by text and by keyboard, Tab through transients, automix with a real-time
plugin on a voice, undo anything, export a mastered file.

| Order | WP | Size | Hard part | Model |
|---|---|---|---|---|
| 11 | **★ WP33b i18n in the UI (R39)** | M | Intl formatting, key names, literal-text check | Sonnet 5.5 |
| 12 | **WP41 people, interviews, who speaks (data model)** | M | person on every word from the first transcript | Sonnet 5.5 |
| 13 | WP4 UI shell + timeline | L | canvas drawing, zoom, hit-testing | Sonnet 5.5 |
| 14 | **★ WP5 keymap + palette (R10)** | M | many bindings, collision test | Sonnet 5.5 |
| 15 | **★ WP19a edit groups: what an edit touches (M1)** | M | target × time-shifting rule, partners by recording time | Sonnet 5.5 |
| 16 | **WP35 remembered settings, quick actions, view memory** | M | scopes; a repeated dialog is a bug | Sonnet 5.5 |
| 17 | **★ WP8 history panel + stateful undo (R29)** | M | ledger restore, context restore, change flash | Sonnet 5.5 |
| 18 | **★ WP22 track tags + ducking (R30)** | S | music-bed curve from nhsx | Sonnet 5.5 |
| 19 | **★ WP26 fast listening + JKL (R33)** | L | streaming time-stretch, JKL state machine | **Opus 5.5** |
| 20 | **★ WP19i tab to transient / word (R26i)** | M | onset detection; word mode waits for WP7 | Sonnet 5.5 |
| 21 | WP6 mouse editing | M | drag state machine | Sonnet 5.5 |
| 22 | WP9 jobs + local transcription | M | parallel faster-whisper | Sonnet 5.5 |
| 23 | WP7 transcript panel | M | selection → word indices | Sonnet 5.5 |
| 24 | **★ WP23a FX layers: real-time tier + analyse-then-live tier (R30)** | L | real-time plugins in the callback, latency compensation, CPU meter | **Opus 5.5** |
| 25 | WP11 export + mastering | M | parallel ordered render | Sonnet 5.5 |

### Phase 2 — The editing loop (what makes it better than Hindenburg)

| Order | WP | Size | Hard part | Model |
|---|---|---|---|---|
| 26 | ✓ WP28 focus mode | M | shipped; focused editable automation-band treatment parked | Sonnet 5.5 |
| 27 | WP43 narration placeholders | M | estimated length, replace with a take | Sonnet 5.5 |
| 28 | WP18 cut candidates | M | recording-clock anchoring (later WPs reuse it) | **Opus 5.5** |
| 29 | WP19f spot | S | parsing | Haiku 5.5 |
| 30 | WP24.2 A/B | M | edit A/B position mapping, level match | Sonnet 5.5 |
| 31 | WP21 several edits (versions) | L | history schema migration, offer_cuts | **Opus 5.5** |
| 32 | WP40 long history stays fast | M | paged panel, incremental backups, thinning valve | Sonnet 5.5 |
| 33 | WP31 changes view + checkpoints | M | recording-range diff | Sonnet 5.5 |
| 34 | WP32 review round trip: suggest mode, hand-off, merge | L | diverged copies become suggestions | **Opus 5.5** |
| 35 | WP20 paste without bloat | M | excerpt media keeping recorded time | Sonnet 5.5 |
| 36 | WP39 portable projects: different paths on every machine | M | resolution order, learned path rewrites | Sonnet 5.5 |
| 37 | WP37 usage extractor | S | recording ranges with audibility | Sonnet 5.5 |
| 38 | WP19c roles, stems, match loudness | M | stems sum test | Sonnet 5.5 |
| 39 | WP19d remappable keys + macros | M | macro = one undo step | Sonnet 5.5 |
| 40 | WP19b connected clips | M | reflow after every edit | Sonnet 5.5 |
| 41 | WP19h regions + batch export, chapters | S | none | Haiku 5.5 |
| 42 | WP19g skimming | S | grain throttling | Sonnet 5.5 |
| 43 | WP19e alternative takes | L | ripple on take length change | Sonnet 5.5 |

### Phase 3 — Pipeline depth

| Order | WP | Size | Hard part | Model |
|---|---|---|---|---|
| 44 | WP14 parallel analysis (done) | S | none | Haiku 5.5 |
| 45 | WP10 voice chain variants | M | variants, chain settings | Sonnet 5.5 |
| 46 | WP25 music report | S | heard-duration rules | Haiku 5.5 |
| 47 | WP13 Hindenburg import | M | `.nhsx` word clock | Sonnet 5.5 |
| 48 | WP23b FX layers: render tier, export waits, freeze on overload | L | background render, overload policy | **Opus 5.5** |

### Phase 4 — Recording and alignment

| Order | WP | Size | Hard part | Model |
|---|---|---|---|---|
| 49 | WP12 recording, foolproof mode, live logging | L | hardware, crash recovery, sleep prevention | **Opus 5.5** |
| 50 | WP17 clip bin | M | Space and in/out rules | Sonnet 5.5 |
| 51 | WP16 align by sound | **XL** | drift and dropout detection | **Opus 5.5** |

### Phase 5 — Late (series features here: owner, 2026-10-16)

| Order | WP | Size | Hard part | Model |
|---|---|---|---|---|
| 52 | WP27 settings + rate change | L | converts every position kind; do it when the model has stopped growing | **Opus 5.5** |
| 53 | WP38 series: reuse across episodes | L | per-project usage files, badges, series view | Sonnet 5.5 |
| 54 | WP42 bits and index-card view (Scrivener-style) | L | outline to timeline, person view | Sonnet 5.5 |
| 55 | WP15 desktop wrapper | M | packaging | Sonnet 5.5 |

**Easiest wins:** WP0, WP24.1, WP22, WP19a, WP19f, WP19h, WP14, WP25.
**Hardest, highest risk:** WP23 (real-time FX), WP16 (align by sound),
WP12 (recording), WP26 (streaming time-stretch), WP27 (rate change), WP21
(schema migration), WP2 (real-time engine). Each goes to Opus 5.5, with a
review. Do a spike first where the plan says "test it" on hardware.

**★ = build first** (owner, 2026-10-16): R35 the project format, R39 i18n, R10
keyboard, R29 trustworthy undo, R30 track tags, ducking and real-time FX,
R33 fast listening, R26i Tab to transient. R35 above all: every later WP
writes data in that format.

**Keyboard first (R10).** WP5 comes straight after the UI shell, before
any other UI work. From then on **every UI WP ships its keys in the same
commit**: a feature without its keyboard binding and palette entry is not
done, and the keymap collision test must pass. The editor must be fully
usable without a mouse at every milestone.

**Why this order:** the MVP proves the core loop before any power feature.
WP18's anchoring comes early because WP19b, WP21 and WP12's live log reuse
it. WP27 comes last because every new position kind added before it is one
more thing it must convert.

---

## Work packages

Dependency order. WPs on the same line can run in parallel.

```
WP0
WP1
WP2  WP9  WP10  WP11  WP13  WP14
WP3
WP4
WP5  WP6  WP7  WP8
WP18 (needs WP1, WP4, WP5)   WP19a–i (needs WP1, WP4, WP5)   WP20 (needs WP1, WP4)   WP21 (needs WP1, WP4, WP8)   WP22 (right after WP4)   WP23 (needs WP2, WP9)   WP24.1 (right after WP0)   WP24.2 (needs WP4, WP21, WP23)   WP25 (needs WP11, WP21, WP22)   WP26 (needs WP2, WP5)   WP27 (needs WP2, WP9, WP21)
WP12 (needs WP1, WP2)  WP16 (needs WP1, WP9)  WP17 (after WP5–WP8)
WP15 (last)
```

---

### WP0 — Baseline: green, linted, committed

Status: done in v26.10.16.1. Tests 87 passing; `ruff check` clean; Biome clean.
The video-audio threshold was lowered from 0.1 to 0.05 because AAC coding
lowers a 0.125 tone to 0.09–0.10 (ffmpeg's own decode agrees); see the commit.

1. Add `.gitignore`: `.venv/`, `__pycache__/`, `.pytest_cache/`, `.ruff_cache/`,
   `*.kuulas/`, `node_modules/`.
2. `tests/test_media.py::test_audio_is_taken_from_video` fails because stereo
   upmix of the lavfi tone peaks at about 0.088. Change the threshold from
   `> 0.1` to `> 0.05`. That is the whole fix; the decoder is correct.
3. Fix all `uv run ruff check .` findings:
   - `PLC0415` (import inside function): move the import to the top of the
     module, **except** `faster_whisper` in `transcribe.local` (optional extra).
     For that one add a `per-file-ignores` entry for `src/kuulas/transcribe.py`
     with a comment saying why. Import `speechmix.binaries` at the top of
     `media.py`.
   - `PLW2901` (loop variable reassigned) in `ops.py`: assign to a new name.
   - `E501`: wrap lines.
   - tests: use `next(...)` instead of `[...][0]`, `itertools.pairwise`, drop
     unused imports, split `assert a and b`.
4. Create `CHANGELOG.md` with `## [v26.10.16.1] - 2026-10-16` describing the
   core (model, edits, history, mixer, media store, analysis, transcript, sync
   groups) in user terms.
5. Write `README.md`: what kuulas is (two sentences), how to run the tests,
   that it needs `../podcast` next to it, and links to `ROADMAP.md` and this file.
6. Add `CLAUDE.md` at the repo root that says: read `docs/PLAN.md` ground rules
   before changing anything.
7. Add `ui/biome.json` (create `ui/` now):
   ```json
   {
     "$schema": "https://biomejs.dev/schemas/2.2.4/schema.json",
     "linter": { "enabled": true, "rules": { "recommended": true,
       "a11y": { "recommended": true }, "correctness": { "recommended": true },
       "suspicious": { "recommended": true } } },
     "formatter": { "enabled": true, "indentStyle": "space", "lineWidth": 100 }
   }
   ```
8. Commit everything as the first commit.

Acceptance: `uv run pytest -q` all green, `uv run ruff check .` clean,
`git log` shows one commit.

---

### WP1 — Session: one open project

Status: done in v26.10.16.7. Needs WP0. Adapted to WP29/WP30: no
`ops.add_media`/`ops.set_transcript` (media rows and transcript revisions live
in the material; `state` already shows imported media), history steps are UUID
strings (`goto(node: str)`), BWF times and sync origins are flicks. Solo/mute
coalescing (WP24.1) is in `Session.edit`. Not built here: `Session.edit_target`
(WP19a).

New file `src/kuulas/session.py`. A `Session` owns everything for one project
folder, and every API call goes through it. It is the only place that
combines `History`, `MediaStore` and `ops`.

```python
class Session:
    def __init__(self, folder: Path, rate: int = 48000): ...
        # opens or creates a Name.kuulas package (docs/FORMAT.md, WP29):
        # manifest, lock, project.sqlite, media/, caches/
    state: Project                      # property -> history.state
    history: History
    store: MediaStore
    lock: threading.RLock               # every public method holds it

    def edit(self, name: str, args: dict, label: str | None = None,
             coalesce: str | None = None) -> Project
        # ops.apply + history.commit; label defaults to name
    def command(self, name: str, args: dict) -> Project
        # edits that need the store: see COMMANDS below
    def undo(self) -> bool; def redo(self) -> bool; def goto(self, node: int) -> None
    def import_media(self, paths: list[str], copy: bool = False,
                     track_per_file: bool = True) -> Project
        # store.import_files (parallel), ops.add_media for new ones,
        # one new track per file with one clip at 0; ONE commit labelled
        # "import N files". Stereo media -> track kind "music", mono -> "speech".
        # Files imported together are IN SYNC BY DEFAULT: their clips are
        # placed by BWF time reference (relative to the earliest; files
        # without one start at 0) and marked as one sync group
        # (ops.mark_in_sync, basis="files", main = first file). A file that
        # does not belong (a Zoom or phone recording) is aligned by hand and
        # added with "mark in sync"; see "Sync workflow" below.
    def transcripts(self) -> dict[str, list[dict]]
        # media id -> words, via state.transcripts revs, cached by rev
    def set_transcript(self, media_id: str, words: list[dict], label: str) -> Project
        # history.add_transcript + ops.set_transcript, one commit
    def timeline_words(self) -> list[dict]
    def subscribe(self, fn: Callable[[Project], None]) -> None
        # called after every state change (engine uses it)
```

`COMMANDS` (dict name -> function in `session.py`, each one commit):

| name | args | does |
|---|---|---|
| `auto_silence` | `{track_ids?: [..]}` | `analysis.auto_silence` (only given speech tracks if set) |
| `automix` | `{depth_db?: float}` | `analysis.automix` |
| `cut_words` | `{indices: [int]}` into `timeline_words()` | `transcript.cut_range` then `ops.ripple_delete` on all tracks; label `cut "<first words>"` |
| `relink` | `{folder: str}` | `store.relink`; no commit (no state change) |
| `consolidate` | `{}` | `store.consolidate`; no commit |

Tests first (`tests/test_session.py`), using small WAVs written with
`soundfile` in `tmp_path`:

- `test_new_session_creates_the_folder_layout`
- `test_edit_commits_one_undo_step`
- `test_session_reopens_at_the_last_edit` (close without `close()`, reopen)
- `test_import_makes_one_track_per_file_in_one_undo_step`
- `test_import_classifies_mono_as_speech_and_stereo_as_music`
- `test_reimporting_the_same_file_adds_no_media`
- `test_files_imported_together_form_one_sync_group`
- `test_bwf_time_references_place_clips_relative_to_the_earliest`
- `test_a_single_imported_file_gets_no_sync_group`
- `test_cut_words_ripples_every_track` (import two files, attach a transcript
  with `set_transcript`, cut word 1, check both tracks lost the same range)
- `test_set_transcript_is_undoable`
- `test_subscribers_see_every_change_including_undo`
- `test_unknown_command_raises_edit_error`

Acceptance: tests green; `Session` used by nothing else yet.

---

### WP2 — Playback engine

Status: done in v26.10.16.8. 237 tests pass (37 new: `tests/test_engine.py`).
Default buffer 1024 frames, as the "Buffer size" rule says (the signature
below said 2048). Output resampling uses soxr (new dependency). Not built
here: following a *default-output switch* while the old device still works
(PortAudio cannot see it; the next play after 30 s idle, or any stream
failure, picks up the new default), the "rebuild damaged media from the
original" action (status lists `damaged`; the rebuild belongs to the media
store, WP34/WP36), freezing a real-time layer when late (WP23a), prefetch
priority over background jobs (no job runner yet; WP9). `scrub` is a seek
while playing and a 60 ms burst when stopped, until WP26.
Hardware test `tests/hardware/test_play.py` not yet run on Mac or Windows. Rebuilding a damaged file is a Session command since v26.10.17.2, but clearing the engine's damaged mark afterwards is open: it needs an `Engine.clear_damaged(media_id)` (a decision about the engine's narrow surface) and a call from the server. Finding on the default-output switch (agy, 2026-10-17): PortAudio and sounddevice have no device-change notification and cache the default device at initialisation, so a switch is only seen after the stream is closed and PortAudio re-initialised. Lowering `IDLE_CLOSE_S` from 30 s to about 5 s would pick up a switch at the next play after idle, at the cost of a slightly slower first play after idle; instant detection needs native listeners (CoreAudio, Windows Core Audio, PulseAudio) and belongs with the desktop wrapper (WP15). No code change yet.

New file `src/kuulas/engine.py`.

```python
class Engine:
    def __init__(self, session: Session, blocksize: int = 2048, device=None): ...
    def play(self, at: int | None = None, until: int | None = None) -> None
    def stop(self) -> None
    def seek(self, frame: int) -> None
    def status(self) -> dict    # {"playing": bool, "position": int, "until": int|None}
    def close(self) -> None
```

Rules:

- One `sounddevice.OutputStream(samplerate=rate, channels=2, dtype="float32",
  blocksize=blocksize, latency="high", callback=...)`, opened on first `play`.
- The callback calls `mixer.mix(self._project, store, pos, frames)` and writes
  `.T` into `outdata`. `self._project` is replaced by the `subscribe` hook
  (a plain attribute assignment is atomic in CPython). The callback **never**
  takes `session.lock`.
- `until`: stop at that frame (play selection). At the end of the project,
  stop and leave the playhead at the end.
- Prefetch: a daemon thread wakes every 250 ms while playing and calls
  `store.read` for every clip intersecting `[pos, pos + 5 s)` so FLAC chunks
  are decoded before the audio thread needs them.
- Keep `mix_block` testable without hardware: put the per-block logic in
  `Engine._render(frames) -> np.ndarray` and test that.
- Missing audio device: `play` raises `EngineError("no output device")`, and
  the API reports it; the app still opens.
- **Display follows the ear.** The position reported to the UI is the frame
  being *heard*: the engine's render position minus the device's output
  latency (`stream.latency`, in frames). The playhead, transcript highlight
  and meters use that position, so they do not run 20–45 ms ahead of the
  sound.
- **Buffer size:** 1024 frames (about 21 ms) by default; 2048 when the CPU
  meter (WP23a) shows sustained load over 60 %.
- **The door to a native engine stays open** (decided 2026-10-16): nothing
  outside `engine.py` may assume playback is done in Python. The engine's
  public surface is `set_project`, `play`, `stop`, `seek`, `scrub`, `status`,
  `levels` (and `record` in WP12), plain data in and out. If the Python
  engine fails WP23a, WP26 or WP12 on glitches or latency, it is replaced by
  a JUCE engine built as a Python extension (the way pedalboard is built),
  behind the same surface. Not Tracktion: its own edit model and undo would
  fight ours.
- **Golden renders:** `tests/golden/` holds small fixture projects (pan,
  fades, crossfades, envelopes, automation, buses, solo/mute) with reference
  output from `mixer.mix`, as 32-bit float WAV plus its SHA-256. Any engine,
  Python or native, must reproduce them within 1e-6. A change to the mixer
  that changes a golden file must say why in its commit.

Tests (`tests/test_engine.py`, no audio device, monkeypatch
`sounddevice.OutputStream` with a fake that records calls):

- `test_render_advances_the_position`
- `test_render_stops_at_until_and_pads_with_silence`
- `test_edit_during_playback_is_heard_in_the_next_block`
- `test_render_never_takes_the_session_lock` (hold the lock in another
  thread; `_render` must return)
- `test_seek_while_playing_moves_the_position`
- `test_reported_position_subtracts_output_latency`
- `test_golden_renders_match` (and a script to regenerate them, which
  refuses to run without `--i-changed-the-mixer`)

**Fault tolerance (ground rule 13):**
- The callback catches everything: a failing block plays silence, is
  counted, and is reported; the stream keeps running.
- **Device changes** (headphones unplugged, default output switched,
  Bluetooth dropping, stream finished or errored): pause, reopen the new
  default device, and tell the user. Never a dead stream with the play
  state still on.
- **Device cannot run at the project rate:** resample on output and say so.
- **Late blocks:** first raise the buffer to 2048, then freeze the
  heaviest real-time layer (WP23a), and show "playback is struggling";
  never stutter silently.
- **Damaged cache chunk** (a decode error inside `MediaStore.read`): that
  stretch plays silence, and the media is marked damaged with an offer to
  rebuild it from the original (hash-checked).
- **Watchdog:** if the callback has not run for 1 s while playing, restart
  the stream.
- **Priority:** the audio thread never waits on a lock that a non-audio
  thread holds for long; prefetch runs above every background job.

Fault-injection tests: a fake stream that raises in the callback, reports
`output_underflow`, finishes unexpectedly, or refuses the rate;
`MediaStore.read` raising for one chunk.

Hardware smoke test `tests/hardware/test_play.py`: plays 1 s of a sine through
the default device; run by hand on Mac and Windows.

---

### WP3 — HTTP API and CLI

Status: done in v26.10.16.11. 360 tests pass (41 new: `tests/test_server.py`).
Where the table below and the code disagreed, the code won: step ids are
strings (UUIDv7), not ints; waveforms are served as the WP36 tiles
`GET /api/peaks/{media}/{level}/{tile}` (ETag, immutable cache, 304), not
`?per=N`; errors are `messages.error_body` (`{"error": {key, params, text}}`),
not a bare message. `POST /api/restore` adds a step (`Session.restore`,
`History.restore`) and answers with `"context": null` until WP8 stores UI
context. `POST /api/import` and `/api/upload` also return `report`, one entry
per file; when no file could be imported the answer is a 500 carrying that
report. `POST /api/transport` also takes `scrub`. Edit round trip measured
at 14 ms median (37 ms worst) on the heavy-hour fixture, through the
TestClient. Not built: `GET /api/jobs`, `POST /api/export` (WP9, WP11). Not
tried in a real browser. Needs WP1, WP2.

New files `src/kuulas/server.py`, `src/kuulas/cli.py`.

`kuulas open <folder>` (creates it if missing): starts uvicorn on
`127.0.0.1:<free port>`, serves `ui/` as static files at `/`, opens the
default browser. Bind to 127.0.0.1 only.

Endpoints (all JSON; errors are `{"error": "<message>"}` with status 400 for
`EditError`, 404 for unknown ids, 500 otherwise):

| Method, path | Body | Returns |
|---|---|---|
| `GET /api/state` | | `{"project": Project.to_dict(), "head": int, "can_undo": bool, "can_redo": bool, "missing": [media ids]}` |
| `POST /api/edit` | `{"op", "args", "label"?, "coalesce"?}` | same as state |
| `POST /api/command` | `{"name", "args"}` | same as state |
| `POST /api/undo`, `/api/redo` | | same as state |
| `POST /api/restore` | `{"node": int}` | same as state, plus `context` (see WP8) |
| `GET /api/history` | | `{"nodes": [...], "head": int}` |
| `POST /api/import` | `{"paths": [str], "copy": bool}` | state |
| `POST /api/upload` | multipart files | state (saved to `<project>/uploads/` then imported with `copy=False`) |
| `GET /api/peaks/{media}?per=N` | | `application/octet-stream`, float32 little-endian, `[min,max]` pairs; header `X-Peak-Frames: <per actually used>` |
| `GET /api/words` | | `{"words": session.timeline_words()}` |
| `POST /api/transcript/{media}` | word JSON in any shape `transcribe.parse` accepts | state |
| `PUT /api/word` | `{"media", "index", "w"}` | state (corrects one word's text: new transcript revision) |
| `GET /api/transport` | | `engine.status()` |
| `WS /api/live` | | **push channel** (replaces polling): playback position (heard frame) at display rate while playing, job progress, state-changed notices with the new head id, device and engine warnings. The UI keeps one connection and reconnects with backoff, showing "reconnecting…" |
| `POST /api/transport` | `{"action": "play"|"stop"|"seek", "at"?, "until"?}` | `engine.status()` |
| `GET /api/jobs` | | WP9 |
| `POST /api/export` | WP11 | |

The server converts nothing: frames stay frames.

Tests (`tests/test_server.py`, FastAPI `TestClient`, engine replaced by a fake):
one test per endpoint for the happy path, plus
`test_edit_error_is_400_with_message`, `test_upload_imports_the_file`,
`test_peaks_are_binary_float_pairs`, `test_server_binds_localhost_only`
(inspect the uvicorn config the CLI builds).

---

### WP4 — UI shell and timeline

Visual target: `docs/ui-sketches.html` (open it in a browser). The sketches
fix layout and behaviour, not final styling.

Status: functional baseline done in v26.10.17.7 (waveform lanes in a worker, headers, inspector, zoom and Z, overview, follow modes, F6 focus, import, live channel). NOT yet verified: Space playing real audio, playhead under live position messages, drag-and-drop and file picker in a browser, light mode. The visual and interaction design was done by Opus on 2026-10-17 and merged in v26.10.17.8: read `docs/design/GUI-DESIGN.md` (spec, visual grammar, component inventory, how to add a signal or a theme) and look at `docs/design/prototype/index.html` before touching `ui/`. Needs WP3.

Files under `ui/`: `index.html`, `style.css`, `app.js` (entry), `api.js`,
`store.js` (client state), `timeline.js` (canvas), `tracks.js` (headers and
mixer strips), `inspector.js`, `format.js` (frames ↔ `h:mm:ss.mmm`).

Layout (one screen, no page scroll):

```
┌ toolbar: transport · time · project name ─────────────────────────────┐
├ track headers ┬ timeline canvas (ruler, lanes, clips, playhead) ──────┤
│ name M S bus  │                                                        │
│ gain pan      │                                                        │
├───────────────┴───────────────────────────┬────────────────────────────┤
│ transcript panel (WP7)                    │ inspector / history (WP8)  │
└───────────────────────────────────────────┴────────────────────────────┘
```

Client state (`store.js`), single object, re-render on change:
`{project, head, canUndo, canRedo, words, selection: Set<clipId>,
focusTrack: trackId, playhead: frame, inPoint, outPoint, zoom (frames per
pixel), scroll (frame at left edge), playing}`. Selection, focus, in/out,
zoom and scroll are **UI state**: they are not edits and are not in history.

Timeline drawing (`timeline.js`), all from state:

- Ruler with time labels that adapt to zoom.
- One lane per track; height 48 px (Mod+Shift+=/- changes it, 24–160).
- **Half waveforms, as Hindenburg draws them** (the default; it saves half
  the height): each column draws `max(|min|, |max|)` from `/api/peaks` as
  a bar rising from the lane's bottom edge. View menu (or Alt+Mod+W) switches
  to classic full waveforms (min/max around the centre line). Draw speech
  with a dB-shaped vertical scale (−48 dBFS at the bottom, 0 at the top) as
  an option, so quiet speech stays visible at small heights. Pure function
  `waveformColumns(peaks, mode, scale, height)`, tested.
- Clips: rectangle, name of media, waveform from `/api/peaks` (request
  `per = zoom` rounded to a power of two of 256; cache per media and `per`).
- Muted clips drawn with 35 % opacity and a hatch; selected clips with a 2 px
  accent outline; crossfade regions as a darker triangle pair.
- Clip gain: a horizontal line inside the clip at its `gain_db`; envelope
  points as 6 px dots joined by lines.
- Track automation (ducking): a thin line in the lower third of the lane.
- Playhead: 1 px vertical line; in/out range shaded.
- Use `devicePixelRatio`; redraw with `requestAnimationFrame` only when state
  changed or while playing.

Track headers: name (double-click to rename), M, S buttons, bus `<select>`,
gain slider (−60..+12 dB) and pan slider (−100..100). Slider drags send
`set_track` with `coalesce: "track-gain-<id>"` so a drag is one undo step.
Buses appear as extra header rows below the tracks with the same controls.

Inspector (selected clip, single selection): gain, pan, fade in/out (ms),
muted, sync group; edits use `set_clip` with coalesce keys.

**Navigation (decided with the owner, 2026-10-16):**

- **Three zooms, kept apart:**
  - time (horizontal): = / - step through snap levels named by time on
    screen: whole edit, 30 min, 10 min, 5 min, 2 min, 1 min, 30 s, 10 s,
    5 s, 2 s, 1 s, 500 ms, 100 ms, samples. The toolbar shows "Close · 2 s".
    Pinch and Mod + wheel zoom continuously and settle on a level when
    released within 8 %;
  - waveform height: Alt + wheel over a lane, or Alt+= / Alt+-, display only,
    with a "×4" label while not 1:1;
  - lane height: Shift+= / Shift+- for all, drag a lane edge for one.
- **Z toggles a close view and a wide view**, each remembered (level and,
  for the wide view, position). = / - adjust whichever view is current.
  Shift+Z fits the selection or in→out, or the whole edit when nothing is
  selected. Alt+Z / Shift+Alt+Z step back and forward through recent views
  (view history, never undo history).
- **Zoom anchor order:** the last edit point if the last action was an edit
  (zoom out after finessing a cut keeps that cut in place on screen), else
  the pointer over the timeline, else the playhead. The anchor does not move
  on screen.
- **Scrolling:** a trackpad scrolls naturally in both directions. A mouse
  wheel scrolls time when all lanes fit, otherwise lanes; Shift + wheel
  always scrolls time.
- **Overview strip** above the timeline: the whole edit with a box for the
  visible part; drag or click to move.
- **Following the playhead:** page or continuous, toggled with one key.
  Scrolling by hand while playing pauses following until the key is
  pressed or the playhead is back in view. The transcript follows the same view.
- **Keyboard focus:** the timeline is home and Esc always returns there;
  F6 / Shift+F6 cycle timeline → transcript → inspector → history; a click
  focuses a panel; the focused panel's header shows an accent edge; focus
  stays where an action happened; Space always plays/stops except inside a
  text field; dialogs and the palette return focus where it was.
  Vocabulary: **keyboard focus** (which panel), **current track** (the ↑/↓
  cursor, previously called "focused track"), **focus mode** (F, WP28).

**Performance (ground rule 14):** waveforms are drawn in a Web Worker on an
`OffscreenCanvas`, from binary peak tiles (WP36) cached by content hash, so the
browser caches them too; the transcript, history and candidate lists are
virtualized; no main-thread task over 16 ms, watched by a long-task monitor
in development; drags show a provisional result at once.

Tests: UI logic that is not drawing goes into pure functions in
`format.js` and `store.js`; test them with `node --test ui/tests/` (Node's
built-in runner, no dependencies). At minimum: frame/time formatting, zoom
math (frame ↔ x), hit testing (x,y → clip id, edge, envelope point).

Acceptance: open a folder with two imported WAVs, see both lanes with
waveforms, play with Space, see the playhead move.

---

### WP5 — Keyboard: the Hindenburg keymap

Status: infrastructure done in v26.10.18.6 (data-driven keymap in `ui/keymap-default.js`, user overrides with collision reports, dispatcher with physical keys and AltGr, cheat sheet, docked palette, in-window menu bar with enabled state and modifier alternates). Editing keys wired in v26.10.18.8 (split, soft delete, cut, mute, solo, group editing, trim, nudge, select all, clip gain); still planned: copy and paste, fade at cursor, lift-cut, close gap on all tracks, Compare, move to track. Shortcut audit table generated 2026-12-20 (`docs/KEYS-AUDIT.md` from `scripts/make_keys_audit.mjs`, kept current by `ui/tests/keys-audit.test.js`); waiting for the owner's marks, then one change set. Decided 2026-12-20: the editing keys that change the project do nothing from the side panel and say why (`ui/keys.js` SIDE_PANELS); the X family is not timeline-only. Free from sync moved from U to Alt+U (owner 2026-12-20). Modifier rule (owner 2026-12-20): Shift = bigger, Alt = finer or alternative, Shift+Alt = all tracks; split all moved from Shift+B to Shift+Alt+B and close gap on all tracks from Alt+Mod+X to Shift+Alt+X (that also ends the Windows Ctrl+Alt = AltGr clash on it). Needs WP4. This is the most important UI WP (R10).

New files `ui/keymap.js` (the table), `ui/commands.js` (one function per
command, each taking the store and returning nothing). `Mod` is Cmd on Mac and
Ctrl elsewhere (`navigator.platform` / `userAgentData`). Keys are matched on
`event.key` plus modifiers. When focus is in a text input, only Esc and
Mod-combinations act.

Every command is also in a command palette (Mod+K): a filterable list of
command names with their keys, so everything is discoverable without a mouse.

Source of the bindings: Hindenburg PRO's own list,
<https://hindenburg.com/academy/shortcuts/shortcuts-hindenburg-2-pro/>.

**Single keys first (owner, 2026-10-16, as in Hindenburg):** every editing
action has a key with no modifier; ⌘ (Mod) is kept for file and app actions
(undo/redo, copy/paste, select all, import, export, save, palette,
settings) and as an alias for the editing keys below. Single keys are off
while a text field has focus (only Esc and Mod combinations act) and in
record mode (only the log keys). Changes to the table below, which the
collision test must accept:

- split **B** (alias Mod+B); cut and close gap **X** (Mod+X); cut this
  track only **Shift+X**; lift-cut (copy, soft delete, gap kept) **Alt+X**; close gap on all tracks **Shift+Alt+X** (was Alt+Mod+X; Shift+Alt = all tracks, owner 2026-12-20)
- mute clips **N** (Alt+Mod+M); fade **G** (Mod+F); clip gain **+ / -** on a
  selection (Shift+Mod+↑/↓), with time zoom on = / - only when nothing is
  selected; group editing **E** (Mod+G)
- mark in sync **Y** (Alt+Mod+S); resync **R** (Alt+Mod+R)
- zoom close/wide **Z**, fit **Shift+Z**, view back/forward **Alt+Z** / **Shift+Alt+Z**
- **Mod+S** saves a version (a checkpoint named by time, "Saved 14.32"; none if
  the step already is one; the message offers Rename; no backup copy: File > Back
  up now and the 10-minute timer make those); **Shift+Mod+S** asks for the
  name first. File > Open earlier version… opens History at the saved versions. Autosave needs no key: every edit is on disk before it shows.

| Keys | Command | Does (API call) |
|---|---|---|
| Space | play/stop | transport play from playhead / stop |
| Shift+Space | play selection | play from in to out (or selected clips' span) |
| Home / End | to start / end | playhead 0 / project length |
| ← / → | back / forward | playhead ∓1 s (Shift: ∓5 s, Alt: ∓10 ms) |
| ↑ / ↓ | focus track | move focus to the track above / below |
| Tab / Shift+Tab | next / previous edit | playhead to next/previous clip edge on any track |
| J / K / L | shuttle and scrub | classic JKL, see WP26: L forward (press again: faster), J backward, K stop; hold K with L/J for slow scrub |
| . | speed toggle | normal ↔ fast playback, pitch preserved (WP26) |
| I / O | in / out | set in/out point at playhead |
| Mod+B | split | split selected clips at playhead; none selected: the focused track's clip under the playhead; with in/out set: split at both |
| Mod+X | cut and close gap | ripple-delete in→out on all tracks; else the selected clips' span on all tracks |
| Shift+Mod+X | cut on this track only | ripple-delete in→out on the focused track only |
| Backspace / Delete | delete, leave gap | delete selected clips (`delete_clips`); in transcript focus: cut words |
| Q / W | trim start / end to playhead | `trim_clip` on selected (or focused-track) clip |
| Mod+Z / Shift+Mod+Z | undo / redo | |
| Mod+A | select all on track | all clips of the focused track |
| Alt+Mod+A | select all | all clips on all tracks |
| Shift+End / Shift+Home | select to end / start, this track | `clips_from` / `clips_until` (focused track) |
| Shift+Alt+End / Shift+Alt+Home | select to end / start, all tracks | `clips_from` / `clips_until` (all) |
| Esc | clear selection and in/out | |
| Mod+← / Mod+→ | nudge | `shift_clips` selection ∓10 ms (Shift: ∓100 ms) |
| Mod+↑ / Mod+↓ | move to track | selected clips to the track above / below (`move_clip` per clip, one commit via a new op `move_clips_to_track`) |
| Shift+Mod+↑ / Shift+Mod+↓ | clip gain | selection ±1 dB, coalesced |
| Shift+Alt+← / Shift+Alt+→ | clip pan | selection pan ∓0.1, coalesced (not in Hindenburg) |
| Alt+Mod+M | mute clips | toggle `muted` on the selection |
| Shift+M / Shift+S | mute / solo track | focused track; solo is exclusive and overrides mute (WP24.1); Shift+Alt+S adds to the solo set |
| Mod+F | fade | selected clips: 500 ms fade in and out (if both already set, clear them) |
| Mod+= / Mod+- | zoom | ×2 / ÷2 around the playhead |
| Mod+H | zoom to selection | |
| Mod+T | import | open file picker (upload) |
| Mod+E | export | open the export dialog (WP11) |
| Shift+Mod+T | transcribe | transcribe the focused track's media (WP9) |
| Mod+L | automix | `command automix` |
| Alt+Mod+P | Auto-Silence | `command auto_silence` on the selected tracks or all speech tracks |
| Alt+Mod+S | mark in sync | `mark_in_sync(selection, main=the selected clip on the topmost track)` |
| Alt+Mod+R | resync | `resync(selection)` |
| Alt+Y or Alt+Mod+1 / Alt+Mod+2 | sync point | set the first / second sync point on the clip under the playhead (focused track); the second clip with a point gets aligned (see "Sync workflow") |
| Shift+Alt+R or Shift+Alt+Mod+R | resync to end, all tracks | select `clips_from(playhead)` then resync |
| Mod+K | command palette | |
| ? | help | the keymap as a table |

New op needed: `ops.move_clips_to_track(p, clip_ids, direction: int)`. It moves
each clip to the track `direction` steps away, keeping start. Tests first, in
`tests/test_ops.py`.

Tests: `ui/tests/keymap.test.js`: every binding resolves to an existing
command; no two bindings collide; Mod resolves to Meta on Mac and Control
elsewhere; text-input focus blocks plain keys.

Acceptance: the user can import, split, cut, trim, nudge, mute, resync and
undo without touching the mouse.

---

### WP6 — Mouse editing

Status: partly done. Core mouse editing and volume-envelope point dragging are built; owner acceptance checks remain in `docs/M1-VERIFY.md`.

All on the canvas, hit-testing in `timeline.js` (pure function, tested):

- Click clip: select (Shift+click adds, Mod+click toggles). Click empty
  space: clear selection, set playhead.
- **Drag rules (owner, 2026-10-18, Hindenburg's way):** a plain drag on a clip body MOVES it; Shift+drag over a clip, or a plain
  drag on empty lane space, marks a range; edges trim; gain line and fade corners as built.
- **Drag a range to edit it (owner, 2026-10-18):** press, move and release in the lanes selects a
  time range: dragging across the waveform area of one lane selects that track's range, dragging
  vertically across lanes selects the range on every lane it touches (a band is drawn over the
  lanes while dragging, Esc cancels). The range is the edit target: **X** ripple-cuts it on all
  tracks (with the collateral preview), **Backspace** soft-deletes it on the selected tracks
  only and keeps the gap, Mod+C copies it, and it is what Play selection, loop (WP50) and
  zoom-to-range (WP52) use. Clip moves then need their own grab zone: the clip's label strip
  (top edge), so that a drag on the waveform means "select". Recommended; to confirm with
  the owner when WP6 is built.
- Drag clip body: move (horizontal) and between tracks (vertical); the whole
  selection moves together. Commit **once on mouse-up** (`shift_clips` and
  `move_clips_to_track`); draw a ghost while dragging.
- Drag clip edge (6 px zone): trim on mouse-up (owner, 2026-10-18). **Default = roll:** the edge moves
  and nothing else on the timeline moves. If the neighbouring clip on the same track touches that
  edge (for example a muted clip right of an active one) the drag moves the cut point between the
  two: the clip being dragged gets longer and the neighbour shorter (its start and source offset
  move together), up to the neighbour's length (never below one frame, never past the source
  material). If there is a gap or nothing next to it, the edge simply trims or extends into the gap.
  **With Shift = ripple:** only that clip changes length and everything after it (all tracks,
  like X) shifts by the same amount, so everything stays in sync. A ghost shows the new edge
  while dragging, Esc cancels, one undo step. Needs `roll_trim` and `ripple_trim` ops.
  **With Cmd (Mac) / Ctrl = trim only this clip** (`roll_trim alone=true`): a shorter clip
  leaves a gap and the touching neighbour is not rolled; a longer one stops at the nearest
  clip on the track, never overwrites. Its media and one frame still bound it. Shift wins
  over it; Alt+Cmd keeps its own meanings. The press does not change the selection.
- Drag the clip gain line vertically: `set_clip gain_db` with coalesce key
  `clip-gain-<id>`, live while dragging.
- Double-click near the gain line or envelope: add a point at that source frame;
  double-click an existing point to remove it. Drag a point to move it in time
  and level while preserving the pointer's grab offset; updates coalesce into
  one undo step (`set_clip_envelope`).
- Drag top corners of a clip: fade in/out.
- Snap to clip edges and playhead within 8 px (hold Mod to disable).

Tests: hit-testing and drag-to-edit translation as pure functions in
`ui/tests/edit.test.js` (given state + pointer events → expected API calls).

---

### WP7 — Transcript panel

Status: open. Needs WP4, WP1.

`ui/transcript.js`. Renders `GET /api/words` as paragraphs: a new paragraph
whenever the track (speaker) changes or a pause is longer than 1.5 s. Each
paragraph starts with the track name, coloured like the track.

- Click a word: playhead to its start. While playing, the current word is
  highlighted and kept in view.
- Words under muted clips are shown struck through and greyed.
- Select words with the mouse or Shift+←/→ (word by word); Backspace/Delete
  sends `command cut_words {indices}`. This is the "edit audio with text"
  feature (R6). The cut always applies to all tracks.
- Enter on a selected single word: edit its text inline; Enter saves
  (`PUT /api/word`), Esc cancels.
- After any state change, refetch words (they are derived; never patch them
  locally).

Tests: paragraph grouping and word-selection-to-indices as pure functions.

---

### WP8 — History panel

Status: first half done in v26.10.18.4 (undo context and session markers) and the History panel in v26.10.18.15 (paged steps, markers, restore, undo-across-marker toast); the change flash and the scroll to it (`ui/undo-flash.js`) done 2026-12-27; bringing the selection back, hover preview, pinned steps and checkpoints (WP31) open. Needs WP4.

`ui/history.js`. Shows `GET /api/history` as a tree: the current branch as a
list, with abandoned branches as indented, dimmed entries under the node
they split from. Each entry shows its label and a relative time in Helsinki
local time (the browser's local time is fine on the user's machines). The
head is highlighted. Nothing is ever deleted.

Undo semantics follow "Who undoes the undoers"
(<https://unsung.aresluna.org/who-undoes-the-undoers/>): undo is a quick,
tactical tool; history is a strategic, append-only record. Keep the two
apart:

- **Mod+Z / Shift+Mod+Z move along the current branch only.** An edit after
  undo starts a new branch and the old one is kept (already true in
  `History`), but it is reachable **only** from this panel, never by Mod+Z.
- **Restoring from the panel is ledger-style.** Clicking an entry and pressing
  "Restore" (or Enter) does **not** rewind: it appends a new step
  "restored to ‹label›" whose state equals that entry's. The current state is
  therefore never stranded, and Mod+Z after a restore undoes the restore.
  New `History.restore(node)` (= `commit(f"restored to {label}", state_of(node))`).
  Keep `goto` for internal use and tests only; the API exposes `POST /api/restore`.
- **Hover preview:** hovering an entry draws that state's clips as ghost
  outlines over the timeline, read-only, so you can see what you would get
  before restoring.

**Session markers** (owner, 2026-10-16): opening and closing a project
writes a marker into the current edit's history ("opened 16.10. 16.40
Helsinki"). When Mod+Z crosses one, the message says so without blocking:
"Undid a step from yesterday: cut at 12:31 · Redo". Markers are visible in
the panel as dividers between sittings.

**Stateful undo.** Each node also stores the UI context at the time of the
edit: `{selection, focus_track, playhead, view: [first, last], in, out}`.
`History.commit(..., context=dict)` saves it in a new `nodes.context` column.
`undo()`, `redo()` and `restore()` return the context of the step being
undone or redone. The UI then restores that selection and focus, scrolls the
timeline so the changed range is visible, and flashes the clips that changed
(diff of clip ids and positions between the two states, computed client-side).
The playhead stays where it is unless the changed range is off-screen.
Undoing never leaves the user wondering what just happened.

Tests: tree layout from a node list as a pure function;
`test_restore_appends_a_step_and_keeps_the_current_state_reachable`,
`test_undo_after_restore_undoes_the_restore`,
`test_mod_z_never_enters_an_abandoned_branch`,
`test_undo_returns_the_context_of_the_undone_step`,
`ui/tests/undo-flash.test.js` (changed-clip diff).

---

### WP9 — Background jobs and transcription

Status: done in v26.10.16.14 (local faster-whisper jobs, cancel, yield to playback/input; Colab transcription left open and reports "not available yet"; no real-model run recorded). Needs WP1.

New file `src/kuulas/jobs.py`: a small job runner on a
`ThreadPoolExecutor(max_workers=media.workers())`.

```python
class Jobs:
    def submit(self, kind: str, title: str, fn: Callable[[Callable[[float], None]], Any],
               on_done: Callable[[Any], None]) -> str   # job id
    def list(self) -> list[dict]   # {id, kind, title, progress 0..1, state, error}
    def cancel(self, job_id: str) -> None   # cooperative: fn checks a flag
```

`GET /api/jobs` lists them; the UI shows a small jobs indicator in the toolbar.

**Jobs never make the UI sluggish (ground rule 14):**
- An **interactive signal** (playing, scrubbing, dragging, or input in the
  last 2 s) drops jobs to one low-priority worker; idle gives them all cores.
- Jobs work in chunks and yield between them, so an interactive request
  never waits behind a long job.
- Jobs compute on a snapshot of the state, never holding the session lock,
  and commit at the end only if the inputs they used are unchanged;
  otherwise they recompute (or, where WP32 applies, become suggestions).
- CPU-heavy Python and every plug-in render run in a process pool
  (true parallelism, and a crashing plug-in fails only its job).
- Disk I/O from jobs is throttled while playing; playback prefetch goes first.
- Every job shows progress with time remaining and can be cancelled.

Transcription command `transcribe` `{media_ids: [...], model?: "small",
language?: "fi"|None, backend: "local"|"colab"}`:

- **local**: one job per media, run in parallel. Each job calls
  `transcribe.local(path, rate, model, language, cpu_threads=max(1,
  cores // jobs))` (add the `cpu_threads` parameter; faster-whisper accepts
  it). The source path is the linked file or the working FLAC.
  `on_done` calls `session.set_transcript(media_id, words, "transcribe <name>")`.
- **colab**: needs a decision from the user, so do not build it in this WP.
  `colab-transcribe` (podcast repo) only accepts Hindenburg sessions. The
  recommended route is to add a plain-audio mode there
  (`--audio <file> --json <out>`) that writes word JSON. kuulas would then run
  `uvx --from "git+https://github.com/ollisulopuisto/podcast#subdirectory=colab-transcribe" colab-transcribe --audio … --json …`
  and import the result with `transcribe.parse`. Write this as an open
  question in `ROADMAP.md`.

Speaker labels: words get `spk = ""`; the UI names speakers by track.

Tests: `test_jobs.py` (progress, error capture, cancel, parallelism with a
fake fn and a barrier), `test_transcribe_job.py` with `transcribe.local`
monkeypatched to return fixed words.

---

### WP10 — speechmix voice chain per track (automixer, R4)

Status: backend done in v26.11.7.1; the Inspector's Processed toggle remains gated on WP4. Needs WP1, WP9.

Command `process_voice` `{track_ids: [...], plugin?: path, plugin_state?: str}`
runs `speechmix.chain.process` on every **media** used by speech clips of those
tracks, as parallel jobs, and stores each result as new media (a *variant*).

- Settings object (duck-typed, read by `chain.process`):
  `SimpleNamespace(high_pass_hz=chain.HIGH_PASS_HZ,
  peak_threshold_db=chain.PEAK_THRESHOLD_DB,
  leveler_threshold_db=chain.LEVELER_THRESHOLD_DB, declick=True,
  declick_sensitivity=0.5, rider=True)`. These constants live in
  `speechmix.chain`; do not copy their values.
- `speaking=` mask: from `analysis.speech_lanes` for that track (the rider
  needs it; see automixer `processor.py` comments).
- Call with `gain_db=0.0, speech=True, target_lufs=None`.
- Output length equals input length (`chain.process` guarantees it), so a
  variant can replace its source in a clip without moving anything.
- Model: add `Media.variant_of: str | None` and `Media.variant: str` (e.g.
  `"voice chain"`). New op `use_variant(p, clip_ids, media_id)` swaps
  `Clip.media` between a source and its variant, one commit. The inspector
  shows a "Processed" toggle.
- Variants are written by `MediaStore` as 24-bit FLAC working files
  (`store.add_array(audio, name, variant_of)`, a new method; test it).

Tests: with a synthetic voice file, `process_voice` creates one variant per
media and swaps clips; undo restores the original media; the variant has
the same frame count.

---

### WP11 — Export

**Formats (owner, 2026-10-18):** the default stays **WAV**. Export is through ffmpeg, so more formats
can be offered: today WAV, FLAC and MP3; to add: AIFF, AAC/M4A, Opus, Ogg Vorbis, with the list built
from what the installed ffmpeg actually offers (`ffmpeg -encoders`), and hardware encoders used where
there is one (on macOS the AudioToolbox AAC encoder `aac_at`; audio encoding is cheap, so this is a
convenience, not a speed need; hardware acceleration matters for video, which is out of scope).

Status: done in v26.10.16.14 (WAV/FLAC/MP3, selection, stems, mastering, versioned names; 49 export tests, mastering tests need a writable `NUMBA_CACHE_DIR`). The options dialog (WP74) chooses the whole mix, the in/out range or tracks, format, bitrate and loudness. Since 2026-12-13 the Mac app names a mix in the native save dialog (`Bridge.choose_export_file`, request field `file`, checked by `export.saved_file`): that file is written with the format's extension and may replace an earlier export, never a project file. Needs WP1.

Command `export` `{path, format: "wav"|"flac"|"mp3", bit_depth: 16|24,
mp3_kbps: 64..320 (default 128 mono master, 192 stereo), range?: [start, end],
master_lufs?: float}`.

- **MP3:** render as for WAV (float), then encode with ffmpeg's `libmp3lame`
  (CBR at `mp3_kbps`, channels follow the master: mono or stereo, WP27), from
  a temporary float WAV, never re-rendered. ID3 title from the edit name.
  Test: the MP3 decodes, its length is within one MP3 frame of the WAV, and
  its integrated loudness is within 0.5 LU of the WAV's.

- Render with `mixer.mix` in 30 s blocks, **in parallel** (thread pool;
  numpy releases the GIL in the heavy parts), written in order to a
  `.partial` file, renamed when complete. Progress through a job (WP9).
- `master_lufs` set: render to a float32 memmap first, then run
  `speechmix.programme.master(audio, rate, target)` and write the result.
  Report `MasterResult` (gain, measured LUFS, limiter cost, reached) in the job
  result. Over 3 hours, refuse with a clear error (memory).
- The exported file gets a BWF `bext` with TimeReference 0 and the project name.
- **Versioned names, no overwrites:** the name template is remembered per
  project (default `{edit} v{n}.{ext}`, e.g. `Jakso 42 v3.mp3`). `n` counts
  up per edit only when the result would differ: if the edit state and
  settings hash equal the last export's, nothing is rendered and the message
  says "Unchanged since v3 · Show file". Optional setting: also keep
  `{edit} latest.{ext}` current for a fixed upload path.
- **Each export is a checkpoint** ("v3 exported, MP3 128 kbps"), so versions
  can be compared (WP31) and restored.
- **Provenance in the file:** version, edit, project and step id go into ID3
  tags (MP3) or the BWF description (WAV).
- **Quick export (ground rule 16):** Mod+E exports at once with the last
  settings and shows "Exported MP3 · 128 kbps · mono → … · Undo · Change…";
  Alt+Mod+E opens the dialog. Presets ("Podcast MP3", "Archive WAV") are
  commands of their own.

**Three exports, one engine (owner, 2026-10-16).** Each has the quick
behaviour above, its own remembered settings, and works on the whole edit
or on a selection:

| Export | Key | What |
|---|---|---|
| **Mix** | Mod+E | the programme as heard, the whole edit |
| **Selection** | Shift+Mod+E | in→out, or the span of the selected clips: "send this bit for an opinion". Named `{edit} {from}–{to} v{n}`, with a 30 ms fade at each end so it doesn't click. MP3 by default |
| **Tracks** | Alt+Shift+Mod+E | **one file per track**, whole edit or selection, for mixing elsewhere (Logic, Pro Tools, Reaper) |

**Track export, for "edit in kuulas, mix in Logic":**
- Every file starts at the same moment and has the same length (silence where
  a track has no audio), so they line up when dropped into any DAW at 0.
  Each carries a BWF time reference of the programme start too, for DAWs
  that place files by timestamp.
- Mono tracks stay mono; stereo stays stereo. 24-bit WAV at the project rate
  by default.
- The edit is applied: cuts, crossfades, clip gain, fades, muted pieces as
  silence.
- **Processing, chosen per export (remembered):**
  - **dry** (the default for "mix elsewhere"): no track or bus effects (for the automixer, `for_automixer`, the track gain is applied: v26.10.20.14),
    no track automation, no ducking, no master;
  - **as heard**: each track through its own layers, gain and automation,
    without buses or master;
  - rendered restoration (dxRevive, voice chain) is included or not by its
    own switch, because it belongs to the source rather than to the mix.
- Optional: buses as their own files; a text file listing the tracks,
  roles, start time and settings, so the mix session can be rebuilt.
- Named `{edit} – {track}.wav` in a folder `{edit} tracks v{n}/`.
- Role stems (WP19c) are the same engine, grouping tracks by role.
- Later, by owner decision: AAF/OpenTimelineIO export with the clips still
  separate (the `pyaaf2` and OpenTimelineIO libraries exist), so the
  edit can be continued in another editor rather than just mixed.

Tests: a selection export equals that range of the mix with the edge fades;
track files are sample-aligned, equal length, and sum (dry, mono to centre)
to the dry mix; dry excludes ducking and effects; as-heard matches each
track's contribution to the mix.

Tests: export of a known project equals `mixer.mix` over the whole length
(bit-exact for float WAV); parallel and serial renders are identical;
`master_lufs=-16` measures -16 ± 0.5 LU with pyloudnorm; a crash
(exception mid-render) leaves no file at `path`.

---

### WP12 — Basic multitrack recording (R22, Mac first)

Status: open. **WP12a part A done 2026-10-19 (not yet run on a real input device; this Mac has none):** `kuulas_recorder`, the standalone recorder (supervisor + worker processes, progressive WAVs, `<take>.take.json` + journal, JSON-lines protocol, fault tests with a fake device); see `docs/RECORDER.md`, whose "For the editor" section is part B's brief. **Part B built 2026-10-19 (not yet run with a real microphone, nor in a built app):** `record_session.py`/`record_take.py`, `/api/record/*`, levels and events on the live channel, Transport > Record… (`ui/record-view.js`), stopping as a preference (two steps by default, one click, 2 s hold; owner 2026-10-19; `ui/stop-mode.js`), takes linked from `recordings/` as clips in one undo step, crashed takes offered on open, no playback while recording, the recorder in the app bundle and `--selftest`; see RECORDER.md "How the editor uses it". Still open in WP12a: a level meter before Record (the recorder only meters while recording), the take log (marks). **WP12b (multi-track) built 2026-10-19 (fake device only; not run with a real multichannel interface)**: several channels of one device, each to its own mono file and its own track (new or existing), one undo step, pre-roll and meters per channel, a failed channel keeps the others (RECORDER.md "Several channels"); the recorder also exits by itself when idle for 60 s and an editor replaces an idle older recorder. WP12c (pre-roll) built, see below. **Next big push (owner, 2026-10-19): "bring recording forward; first single-track, then multi".**
Split into **WP12a single track** (one input device, one channel, one take at a time, end to end, with the whole
safety architecture below, so everything that makes it foolproof is in from the first version) and **WP12b multi**
(several channels of one device, each to its own track and its own file in sync, armed per track, then several takes
and punch-in). WP12a is a complete usable feature: choose the input, arm a track (or make a new one), a big
modal record view, record, stop with a 2 s hold, and the take appears as a clip where it was recorded.
**Owner decisions 2026-10-19 for WP12a:** (1) **no listening while recording in the first version**
(recording while hearing the existing mix comes later, with latency compensation); monitoring is the interface's
own direct monitoring; (2) the recorded files live **inside the `.kuulas` folder** (`recordings/`), so a project is
one self-contained thing (Dropbox syncs them: documented); (3) **the recorder is a separate process from the very
first version**; (4) the microphone permission is fine (the .dmg app already carries the usage text; a development
run from a terminal needs the terminal to be allowed).
**Stop rule (owner, 2026-10-19, replaces the 2-second hold as the default):** "I find it's too easy to stop
recording." Stopping is a **two-step stop** by default: the first Space or click does not stop, it asks "Stop
recording? Press again" (recording continues, a countdown of about 4 seconds), and a second press within the window
stops; if the window runs out nothing happened. A user preference "Stopping a recording" has three values: two
steps (default), one click, and hold 2 s (the state machine in `ui/hold-stop.js`). Esc, closing the window and
clicking elsewhere never stop a take.
**WP12c (proposed): speculative recording / pre-roll** (owner idea 2026-10-19: "like video cameras: you are
actually rolling into a one-minute buffer, and when you press record you start from that; you can never start
recording too late"). While armed, the recorder listens and keeps the last N seconds (**default 60 seconds, owner 2026-10-19**; a setting,
0 = off) in a ring buffer in memory; when Record is pressed the buffered audio is written first and the take starts
that many seconds earlier on the recording clock; the clip is placed so the pre-roll ends where Record was pressed
(clamped at the start of the timeline, the pre-roll trimmed, and what is under it is overwritten as for any import,
undoable). Costs: a small memory buffer (a minute of 48 kHz 24-bit mono is about 8 MB per channel); the input device
is open while armed, so an unmistakable "Armed: listening, not recording" indicator is needed (privacy: nothing is
written to disk until Record, and the buffer is discarded on disarm, quit or crash); a short pre-roll audio of
chatter before Record is in the take, which is the point. The recorder's worker already owns a ring buffer, so it
fits the architecture; the protocol gets `arm`/`disarm`. **Built 2026-10-19 (fake device only; not run with a real
microphone, nor in a built app):** `arm {preroll_s, channels, device}` makes the worker listen into an in-memory buffer
and write nothing; an ordinary `start` then writes the buffer first (`preroll_frames` in the sidecar); the recorder
lets go by itself 120 s after the last `arm` (the editor re-arms every 20 s while its record view is open); the
clip is placed so the pre-roll ends at Record and is trimmed at the timeline start; preference
Off/10/30/60/120 s (default 60, `record.preroll`, Transport menu). See `docs/RECORDER.md`, "Pre-roll".
**WP12d (proposed): voiceover take notes (owner, 2026-10-19).** "For recording voiceover, the outtakes are really good:
you do several takes and then you mark them. When we get to markup on recordings while still recording, keep voiceover in
mind: not only per-take notes, maybe notes inside words in those takes." Design direction: while recording, a key or button
drops a mark on the take's clock (the recorder's `mark` and its sidecar already keep a list); marks can be typed notes
or quick flags (good, outtake, redo, pickup); after the take, per-take notes and a star or reject; once the take has a
transcript (WP79 background job) notes can be anchored to words (a word's time range, so they survive trimming and
moving, like transcript text does), shown in the transcript and on the clip, searchable ("show all outtakes"); a take
list for a spot ties in with the take folder (WP19e) and "Versions of this part" (WP80). Nothing of this is built;
the recorder's journal already keeps marks, so the data side starts there.
**WP12a parts, in order:** (A) `kuulas_recorder`, the standalone recorder program: protocol, progressive WAV
files, journal, supervisor, tests with a fake audio source, `docs/RECORDER.md` (Opus: the architecture-critical
part); (B) the editor side: device list, a client, "record a take onto a track", importing the finished or
interrupted take as a clip in place, and the record view with the 2 s hold to stop (Sonnet, after A); small pure
pieces by the cheap agents meanwhile (disk-time estimate, take names, the hold-to-stop state machine).
Prior art searched 2026-10-19: little that fits. The pattern is the usual one (callback copies into a queue, a writer
thread drains to disk; for example [pastream](https://pastream.readthedocs.io/en/v0.1.2/_modules/pastream.html) on
top of sounddevice and soundfile); no open source recorder was found that treats "never lose recorded audio" as
this plan does (no length or index only at the end, fsync every few seconds, a separate recorder process), so this is
built, not adopted. Needs WP1, WP2.

**Architecture (owner, 2026-10-18: "foolproof, as uncrashable as possible; a stuck UI must not
crash it"): the recorder is its own process, never part of the editor.** Python's lock stalls the
audio thread when other threads work (measured 20 to 58 ms in playback), and a gap in a take can
never be repaired. So:
- `kuulas-recorder`: a small standalone program that only opens the input device, writes files, and
  answers a few commands on a local socket (start, stop, mark a take, status, levels). It imports
  nothing from the editor.
- Files: raw PCM in 1 to 2 second blocks, flushed with fsync every few seconds (a power cut loses
  seconds at most); a header is written at the end, or repaired on the next start; takes readable while
  they grow (as below). Each file carries the recording clock (flicks) so it lines up later.
- A supervisor restarts a dead recorder into a new numbered file and logs the gap; the editor is only a
  viewer (levels, time, buttons): quitting or crashing it does not stop the recording, and reopening it
  reconnects to the running state.
- Before and during: free disk space with a remaining-time estimate and a warning; a lost or changed
  device is an event (a marker in the take, a notice), not a crash.
- **Takes are recorded as raw PCM in WAV files, never as FLAC or any compressed format** (owner,
  2026-10-18). Compressing afterwards is only ever an opt-in action (never automatic, never deleting the
  WAV without the user asking).
- **The rule that decides every design choice here (owner, 2026-10-18: "I hate it when hardware recorders
  lose the whole recording if they die midstream"): audio already recorded is never lost.** Nothing is
  written in a way that needs a clean stop to make the file readable: no length or index only at the end,
  no one big file that must be finalised, no buffer held in memory for more than a few seconds. A file
  from a killed recorder, a crashed machine or a pulled cable opens with everything up to the last flush.
- Tests: kill the editor mid-take, kill the recorder (restart and a gap logged), fill the disk,
  simulate a device unplug, a power-cut truncated file is repaired. If Python still stalls under
  measurement, the recorder core can be rewritten in Rust or C without changing the protocol.

Standard APIs only: `sounddevice.InputStream` (CoreAudio on Mac, WASAPI on
Windows). No exclusive modes, no ASIO, no loopback, no aggregate-device
creation. If a user wants several interfaces, they make an Aggregate Device in
macOS Audio MIDI Setup themselves; kuulas sees it as one device.

New file `src/kuulas/recorder.py`.

```python
def devices() -> list[dict]      # inputs only: {index, name, channels, default_rate}
class Recorder:
    def __init__(self, session: Session, device: int | None, channels: list[int],
                 names: list[str]): ...
    def start(self, at: int) -> None     # timeline frame where the take starts
    def stop(self) -> Project            # imports the take, one commit
    def levels(self) -> list[float]      # peak dBFS per armed channel since last call
```

- **Monitoring is the audio interface's job.** kuulas does not route input to
  output in software in v1 (Python latency would be audible). The record
  view says so: "Monitor through your interface's direct monitoring." Software
  monitoring with effects waits for a native engine (see WP2).
- Sample rate: the project rate (48000). If the device cannot open at that
  rate, refuse with a message naming the device's rate; do not resample live.
- The audio callback only copies the block into a `queue.Queue`. A writer
  thread writes each armed channel to its own file
  `recordings/<take>-<name>.wav.partial` as **raw 24-bit little-endian PCM**,
  plus a sidecar `<take>.json` (`rate, channels, names, start, created`)
  written before the first block.
- `stop()`: the writer finishes; each raw file is wrapped as a WAV (soundfile
  writes the header around the same samples), the `.partial` is removed, and
  the WAVs are imported with `copy=False` (linked: they already live in the
  project) and placed as clips at `start` on new tracks (or the armed tracks),
  all marked in one sync group (`mark_in_sync`, main = first channel).
- Crash recovery: `Session.__init__` looks for `*.wav.partial` + sidecar and
  finishes them the same way, as one commit labelled `recover recording`.
- Overruns (`status.input_overflow`) are counted and shown; never silently dropped.
- UI: a record panel (device, channel checkboxes with names, level meters, Record/Stop).
  Keys: Shift+R arm the focused track, Mod+Space record. Both bindings match Hindenburg.

**Foolproof recording mode (modal).** It must be near impossible to stop a
recording by accident:

- Recording is a **mode**. Mod+Space enters a full-window recording view;
  the timeline, panels and every edit key are disabled. Shown: big elapsed
  time, a level meter and clip light per channel, the channel names,
  remaining disk time, and a "Recording" banner.
- **Nothing stops it except the deliberate stop gesture**: press and hold
  the Stop button, or hold Shift+Mod+Enter, for 2 seconds, with a visible
  fill bar. Releasing early cancels. Space, Esc, Enter and every other key
  do nothing (Space is the classic accidental stop).
- **Logging while recording** is the one thing you can edit. The recording
  view has a log panel, a list of markers on the take, and keys that only
  touch that list:

  | Keys | Does |
  |---|---|
  | M | drop a marker *now minus the reaction offset* (default 3 s, settable; you press after you hear the good bit). The name field opens; type and press Enter, or keep listening (Enter not needed) |
  | D | start / end a cut candidate (WP18) on the take |
  | ↑ / ↓ | select a marker in the log |
  | Enter | rename the selected marker inline (Esc cancels) |
  | ← / → | move the selected marker ∓1 s (Shift: ∓5 s), never past "now" |
  | Backspace | delete the selected marker (Mod+Z undoes, inside the log only) |

  **Not in this WP (v2, parked in ROADMAP.md):** scrubbing and playing the
  take back *while it keeps recording*, to place a late-logged marker by ear.
  It is feasible (the raw `.partial` files can be read as they grow, through
  a second output stream), but it needs its own design for monitoring so the
  user never confuses playback with the live input.

  While a name field has focus it receives the keys, and the stop gesture
  still works (it needs a hold). Markers are anchored to the take's
  recording clock, so after stop they land on the take's clips as `note` /
  `cut` markers (WP18) and follow every later edit. The log is written to
  the take sidecar (`<take>.json`) **on every change**, fsynced, so a crash
  keeps the log as well as the audio. Endpoint: `PUT /api/record/log`
  (whole list, versioned to reject stale writes).
- **The backend owns the recording, not the page.** Closing or reloading the
  tab, a UI crash or a lost connection never stops it. Reopening the page
  shows the recording view again. `POST /api/record/stop` requires
  `{"held_ms": >= 2000}` so that a stray call from other UI code cannot stop
  it. The page sets `beforeunload` to warn.
- **The machine must not sleep**: on Mac run `caffeinate -i -w <pid>` (a
  standard system tool) for the duration; on Windows call
  `SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)` via `ctypes`.
- **Trouble never ends the take silently.** On low disk (under 30 min left)
  or after an input overflow, show a loud warning but keep recording. If the
  device disappears, close the current files cleanly, show a full-screen
  error, try to reopen the same device every second, and continue as a new
  take in the same sync group when it returns.
- Quitting the app (Ctrl+C, window close) while recording finishes the take
  first (signal handler), then exits.

Tests (no hardware; fake `InputStream` feeding known blocks):
`test_stop_without_a_held_gesture_is_refused`,
`test_closing_the_session_ui_does_not_stop_the_recorder`,
`test_marker_dropped_during_recording_lands_on_the_take`,
`test_marker_reaction_offset_places_it_earlier`,
`test_renamed_and_moved_markers_survive_a_crash_mid_take`,
`test_marker_cannot_move_past_now`,
`test_log_markers_follow_edits_after_stop`,
`test_device_loss_closes_files_and_resumes_as_a_new_take_in_the_same_group`,
`ui/tests/record-mode.test.js` (every key except M and the hold gesture is
ignored; releasing the hold early cancels),
`test_take_writes_one_file_per_channel_with_the_right_samples`,
`test_stop_places_clips_at_the_start_frame_in_sync`,
`test_partial_take_is_recovered_on_reopen`,
`test_overflow_is_counted`, `test_wrong_rate_is_refused_with_the_device_rate`.
Hardware test `tests/hardware/test_record.py` for Mac, then Windows.

---

**Sub-packages named 2026-10-19 (owner requests):**
- **WP12d** voiceover take notes (marks and notes while recording, per-take notes, notes anchored to words).
- **WP12e** (**the default restore built 2026-12-24:** `RecordSession.takes`/`restore_take`, `POST /api/record/restore`, the Material tab's "Put the take back", takes with no recording in the project listed; seen in Chromium, not on a Mac. The other restore places are not built: Copy and Place cover the clipboard and the playhead) Recordings list: every take of the project is listed (File menu), used or not, and can be put back at any time; Restore: to a new track at its original position (default, never replaces anything), to the playhead, to the original position, or to the clipboard. Needs the take's timeline position and track in its `.take.json` (`take_position.py`, built), the list model (`take_list.py`, built) and the placement plan (`take_restore.py`, built). Ground rule 17.
- **WP12f** Self-describing take file names (`take_filename.py` built: `YYYY-MM-DD HH-MM-SS <project> - <track> - <take>`, only for new takes, never renaming existing files) and live waveforms while recording (the drawing on the timeline lanes built 2026-10-23, `ui/live-take.js` + `drawLiveTake` in `ui/timeline.js`: peaks from the recorder's level events, not seen on screen).

### WP13 — Hindenburg session import

Status: done in v26.10.16.14 as import only (`import_nhsx`; original XML kept under `extra["nhsx"]`; Hindenburg export not built, so the round trip is open). Needs WP1.

Command `import_nhsx` `{path}` using `nhsx.read` (`../podcast/packages/nhsx/src/nhsx/read.py`)
and `nhsx.pipeline.tracks`. Map Hindenburg regions to clips (start, offset,
length in frames), region gain to `gain_db`, region fades to fades, and
track names. Words stored in the session become transcripts. Read
`packages/nhsx/README.md` and the app `CLAUDE.md` files about the `.nhsx`
word clock before starting. Test against the fixtures under `podcast/packages/nhsx/tests`.

---

### WP13b — Adobe Audition session import

Status: built 2026-12-25 (`sesx.py`, `import_session.py`); **not tried on a session of the owner's own or on a Mac**.

Command `import_sesx` `{path}`, and `import_session`, which picks the reader by the file's ending; the menu, the
start page and `kuulas import-session` use the latter. Adobe documents nothing of the format. The rules in `sesx.py`
were read from 281 sessions in public repositories (251 different ones, written by Audition 5 to 25; the test
files are made up, none of those sessions is in this repo). How sure each rule is:

| Rule | Evidence |
|---|---|
| A volume point's value is the fader's place: 0.65 is 0 dB, 1 is +15 dB, `44.67 * log10(v / 0.65)` below | 106 of 106 clips that carry both a point and the gain it gives |
| Volume points are on the recording's clock | the points of trimmed and split clips fit their place in the file, never the clip's or the timeline's |
| A stretched clip counts its place in the file in stretched samples | 9 clips that end where their file does: file length x ratio, to the sample |
| Linked clips overlap by exactly their two fades | 168 of 168 |
| The mute's first parameter is another track's solo, not a mute | 59 of 59 |
| `relativePath` is from the session's folder | 71 of 72 files |
| Overlapping clips without a link: only the top one is heard | Audition's "Play overlapping clips" is off by default and in every session seen; **not checked by ear** |
| A track's own volume line is on the timeline | no session seen has one; an assumption |

Left behind, and said so: effects and EQ, time stretch and pitch (the clip plays at its own speed from the same
words), pan moves (the clip keeps the first place), damaged clips. Left behind silently: the curve of a fade (its
length stays), sends and buses, the master track. The session's XML is not kept, as no export back is planned.

---

### WP14 — Parallel analysis

Status: done in v26.10.16.3 (speech lanes, one track per core; auto_silence and
automix as jobs wait for WP9). Needs WP0.

`analysis.speech_lanes`: compute `track_levels` for all speech tracks in a
thread pool (`media.workers()`). Tests: the result equals the serial result
exactly. Also run `auto_silence` and `automix` as jobs (WP9) once WP9 lands.

---

### WP15 — Desktop wrapper

Status: **owner 2026-10-19: done for Mac** (installed and tested from the dmg; Windows and signing stay open). First cut done in v26.10.18.4 (`desktop.py`, `kuulas`/`kuulas open --window`, recents, native dialogs, CI workflow); not yet seen by a person. **Moved up by the owner (2026-10-18): the wrapper is part of the first version (M1)**, right after WP5, so the keymap can assume a native window (Cmd+T, Cmd+W, F6, Cmd+L free). Packaging and signing stay a later decision.
**Owner decisions 2026-10-18:** first-version (M1) scope is the wrapper plus the
clipboard (WP46); Compare (WP45) comes later. Technology: `pywebview` (the owner
has used it in other apps and dislikes Electron). Platforms: the owner can test on
Mac and Windows; CI builds all three (Mac, Windows, Linux) on GitHub Actions
(tests plus the wrapper build); if time is critical, start with Mac only. A
workflow file is committed locally; the owner pushes it (agents never push).
Known pywebview limits to design around: Linux needs system web-view packages
(GTK WebKit2 or Qt); Windows needs the WebView2 runtime; macOS WKWebView is
Safari's engine (Safari quirks: pinch comes as gesture events); native menus are
basic; no built-in updater; file drops give paths only through pywebview's own
API (use it to link media in place); signing and notarising the Mac app is a
separate chore.

Wrap the app with `pywebview` (standard OS web views: WKWebView on Mac,
WebView2 on Windows). `kuulas` without arguments opens a window with a
recent-projects list. Packaging (PyInstaller, signing) is a separate,
later decision; record it in `ROADMAP.md`.

---

### Sync workflow (read before WP5, WP12, WP16)

This is the user's model, and the UI must make it the obvious path:

1. **In sync by default.** Files that arrive together (one import, one
   recording take) are one sync group from the start (WP1, WP12).
2. **Align by eye, then sync.** For a file that is not in the group, the user
   slides it into place on the timeline (mouse drag, or Mod+←/→ nudges at
   10 ms / 100 ms, Alt+←/→ playhead steps of 10 ms for checking), selects it
   with one or more clips that are already right, and presses Alt+Mod+S
   ("mark in sync"). Done. It is now in the group, and every subclip it is
   later split into stays in it.
   **Sync points** make step 2 exact without sliding by eye. Typical case:
   one Zoom recording plus one local recording of the same talk; both
   contain the same sounds (the host's voice, a clap, a laugh). Put the
   playhead on a sharp sound in clip A and press Alt+Y ("sync point");
   put it on the same sound in clip B and press Alt+Y again. kuulas
   moves B so the two points coincide on the timeline and marks A and B in
   sync. A **second** pair of points near the end (Alt+Mod+2 in both) also
   measures clock drift: if the two offsets differ, B is replaced by a
   resampled variant (ratio from the two point distances; WP10 variant
   mechanism, ffmpeg `aresample`) so it stays in sync for the whole length.
   New op `ops.align_points(p, clip_a, point_a, clip_b, point_b)` (points in
   source frames) plus Session command `align_two_points` for the drift
   case. Tests first: one pair moves B exactly; two pairs with a 0.01 %
   rate difference produce a variant whose residual is under 1 ms at both
   points. Pending points are UI state and shown as flags on the clips.
3. **Edit freely, resync when needed.** Alt+Mod+R resyncs the selection;
   Shift+Alt+R resyncs everything from the playhead on, on all tracks
   (the fix for an accidental one-track cut).

The UI shows group membership on each clip (a small coloured tag in the clip
header, one colour per group) and shows clips that are out of sync with their
group, e.g. a red tag with the offset in ms. "Out of sync" is computed client-side by
comparing `start - offset - sync_origin` with the main clip's piece (the same
reference rule as `ops.resync`; port it as a pure function and test it
against the Python results on the same fixtures).

WP16 below is an *assistant* for step 2, for when eyes and hands are slow
(different lengths, drift, dropouts). It is not required for the workflow.

---

### WP16 — Align recordings by sound (remote, phone and Zoom recordings, R23)

Status: open. Needs WP1, WP9. Optional helper for step 2 of the sync
workflow; build it after WP5–WP8.

The problem: a remote interview arrives as files that share no clock. There
is a Zoom or phone recording of everyone, plus each person's local recording,
and the files have different lengths and start times. Today people line them
up by eye and ear. Timestamps (sync groups, BWF) cannot help because there are
none in common, so this WP aligns by *sound*.

Command `align` `{reference_clip, clip_ids}`: the reference is the recording
that hears everyone (the Zoom/phone mix). For each other clip:

1. **Offset.** Measure the lag with `speechmix.chain.lag_samples` (envelope
   cross-correlation in 1 ms bins; robust to codecs and level) between the
   reference and the clip, in windows of 60 s every 5 minutes along the
   overlap. Search the whole overlap for the first window. After that, search
   ±2 s around the previous lag.
2. **Drift.** Fit lag against time (least squares on the windows whose
   correlation peak is clear, i.e. peak / second peak ≥ 1.5). A slope above
   1 ms per 10 minutes is drift: the two clocks run at different rates.
   Correct it by making a resampled *variant* of the clip's media (WP10's
   variant mechanism; ffmpeg `aresample` with the exact ratio
   `1 + slope`), so the original is untouched and the fix can be undone.
3. **Jumps.** Zoom and phone recordings drop audio and skip. A window whose
   lag differs from the fit by more than 20 ms marks a jump. Split the clip at
   the quietest point between the last good window and the jumping one
   (lowest `analysis.track_levels` value in that stretch), and align each
   piece on its own.
4. Place the clips, then `mark_in_sync` all of them with the reference as
   main, so later edits can be resynced by timestamp (R16).
5. Report per clip: offset, drift in ms per hour, pieces made, and windows
   that could not be matched. Never move a clip on a weak match: leave it and
   say so.

Run as a job (WP9), with each clip in parallel.

Tests (synthetic, `tests/test_align.py`): a local track that is the reference
delayed by 2.345 s aligns within 1 ms; a track resampled by 1.0001 (6 ms
drift per minute) is detected and corrected so that residual lag is under 2 ms
at both ends; a track with 1.2 s of audio removed in the middle is split there
and both pieces align; files of very different lengths (reference 60 min,
local 20 min starting at minute 15) align; pure noise against the reference
is reported unmatched and not moved.

UI: select the clips, Alt+Mod+G ("align by sound"), and the main clip is the
one on the topmost track. The result report appears in the jobs panel.

---

### WP17 — Clip bin (Hindenburg's clipboard)

Status: open. Needs WP4. Only after WP5–WP8.

A side list of saved clips and imported files to drag onto the timeline. Two
binding rules, from real complaints about Hindenburg:

- **Space never plays the bin.** Space is the timeline's transport, whatever
  has focus. Previewing a bin item needs its own explicit control (a play
  button on the item, or Alt+Space when the bin has focus). Previews play
  **at the level they will have in the mix**: loudness-matched to the
  programme (`speechmix.programme` measurement), never at raw file level.
  Someone listening on headphones must not be startled by a jump in level.
- **Dropping never trims to in/out.** Dragging or pasting a clip onto the
  timeline places it whole at the drop point. The in/out points affect only
  commands that name a range (Mod+X, Shift+Space, export range). They are
  shown clearly, and Esc clears them.

Tests: a keymap test that Space maps to the transport in every focus context;
a drop-handling test where in/out is set and the dropped clip keeps its full
length.

---

### WP18 — Cut candidates: mark on the first listen, decide on the second

Status: backend done in v26.10.18.16 and the panel with keys and a jump preview in v26.10.18.17; an engine skip list for a gapless preview, the overview ticks, breath detection and tuning on real recordings open. Needs WP1, WP4, WP5. High value: this is the user's core
editing loop.

The workflow: listen once and mark possible deletions without stopping. On
the second listen, delete some of them. Every remaining marker must still
point at the right audio, however much has been cut or moved since.

**Anchoring rule:** a marker stores *where it is in the recording*, never
where it is on the timeline. Its timeline position is derived from the clips
every time, exactly like transcript words (`transcript.timeline_words`).

Model (`model.py`), in `Project.markers: tuple[Marker, ...]`:

```python
@dataclass(frozen=True)
class Marker:
    id: str
    kind: str            # "cut" (candidate deletion) | "note" | "timeline"
    anchor: str          # "group" | "media" | "timeline"
    ref: str | None      # sync group id, media id, or None for timeline
    start: int           # group or media anchor: flicks on that recording clock
    end: int             # timeline anchor: project frames (docs/FORMAT.md)
    state: str = "open"  # "open" | "rejected"  ("applied" is derived)
    text: str = ""
```

- Creating a candidate over a clip that is in a sync group anchors to the
  group's recording clock (`Clip.recorded`), so it covers every track of the
  group. Otherwise it anchors to the clip's media. `kind="timeline"` markers
  (an ad break at 15:00) anchor to the timeline and only move by explicit
  edits. `ripple_delete` shifts them like track automation.
- `markers.place(p, marker) -> list[(start, end)]`: timeline spans, found by
  mapping the anchored range through every clip that plays it (main pieces
  for a group, any clip of the media for media anchors). Empty list means
  "applied" (all its audio has been cut). A partly cut marker returns its
  remaining spans.

Ops: `add_marker`, `set_marker` (state, text), `delete_marker`,
`apply_cut_marker(p, marker_id)`, which ripple-deletes each placed span on all
tracks (last span first so earlier spans stay valid) with the usual crossfades.

Keys (add to WP5):

| Keys | Does |
|---|---|
| D | while playing: first press starts a candidate at the playhead, second press ends it. Playback never stops |
| Alt+D | candidate from in to out, or over the selected words in the transcript |
| Alt+Down / Alt+Up | next / previous open candidate; playhead to 2 s before it (no bracket keys since 19.10.2026: they need AltGr on a Finnish keyboard; Alt+Tab is taken by Windows) |
| Shift+Space on a candidate | **preview the cut**: play 2 s before, skip the candidate, play 2 s after |
| Enter | apply the candidate (`apply_cut_marker`) |
| Backspace | reject it (kept, dimmed, state `rejected`) |
| Mod+Shift+D | show only open / all candidates |

UI: candidates are drawn as translucent bands across the lanes of their
group, with a list panel (time, duration, transcript text under it, state).
The overview also shows a tick for each open candidate span. The transcript
highlights candidate words. The engine needs a `skip=(a, b)`
option on `play` for the preview (test it in WP2's style).

Tests first (`tests/test_markers.py`):
- `test_marker_follows_its_audio_after_an_earlier_cut`
- `test_marker_follows_a_moved_clip`
- `test_partly_cut_marker_shrinks`
- `test_fully_cut_marker_reads_as_applied_and_undo_restores_it`
- `test_group_marker_covers_every_track_of_the_group`
- `test_applying_one_candidate_leaves_the_others_on_their_audio`
- `test_applying_a_split_candidate_cuts_every_span`
- `test_timeline_marker_shifts_with_ripple_but_not_with_clip_moves`
- `test_markers_round_trip_through_json_and_history`

---

### WP19 — Borrowed from other editors

Status: open. 19h markers, regions, chapter export and regions as files done in v26.10.18.20 (the formatter and file-name helpers earlier). 19a partners and edit targets (`edit_scope.py`) done in v26.10.17.6; 19a engine done in v26.10.19.5 (`Session.edit_target` wired into cut_range, ripple_delete, ripple_trim, nudge/move, cut_words; R51 `Clip.free`, `sync_state.py`, `drift_list`, `sync_cause`, `resync`/`resync_from` skipping free clips; `tests/test_edit_groups.py`), 19a UI done in v26.10.19.6 (Mod+G chip, dashed partners, free icon and drift badge, U, Alt+Cmd-drag prompt, drift list in the Markers tab with ] [, Resync all / Free all; `ui/sync-state.js`, `ui/sync-commands.js`); NOT yet seen on screen. 19i onset detection (backend) done in v26.10.17.4; 19h chapter-list formatter (`chapters.py`) done in v26.10.17.5; 19f typed-time parser (now `ui/spot.js`) done in v26.10.17.9. Each part is its own small WP (19a–19i), commit each separately.
Needs WP1, WP4, WP5. Every key below goes into `ui/keymap.js`, and the
keymap collision test (WP5) must still pass.

Not borrowed, by decision: spectral display and spot healing (Audition),
Remix (Audition), session view, warping and MIDI (Live), grid mode (Pro Tools).

#### 19a — Edit groups (Pro Tools edit groups, Reaper ripple scope)

Prevents the accidental one-track cut instead of only repairing it.

**The rule (decided with the owner, 2026-10-16; storyboard on the roadmap
page and in `docs/ui-sketches.html`): an edit that shifts time keeps the sync
group together; any other edit touches exactly what you selected.**

- Every edit has a **target** and a **kind**:
  - The target is either a **range** (in→out, selected words, a cut
    candidate) on some tracks, or a set of **clips**.
  - Time-shifting kinds: cut and close gap, ripple delete, insert, move or
    nudge, ripple trim. Everything else (gain, pan, mute, fades, FX, delete
    leaving a gap, trim without ripple) does not shift time.
- **Time-shifting edits expand their target** to the sync group:
  - a range expands to every track of the group;
  - a clip set expands to each clip's **partners**: the group's clips on
    other tracks that play the same stretch of recording (by
    `Clip.recorded`, WP30).
- **Other edits use the target exactly as selected.** A range applies to
  the selected tracks (default the focused one; Shift+↑/↓ adds tracks).
- Tracks outside any group: a time-shifting range edit applies to all
  tracks, as before.
- **Seeing the scope:** a range is highlighted on exactly the tracks the
  next time-shifting edit will touch. A selected clip's partners get a
  dashed outline, so the user sees what a move will take along before
  pressing the key.
- **Close gap on all tracks** (Alt+Mod+X): with in→out on a silent gap
  (left by Backspace or by a resync), ripple-delete that stretch on every
  track of the group. This is how one-track work is brought back into sync
  (storyboard scene 6).
- **Free from sync, on purpose** (owner, 2026-10-16): **U** toggles a clip
  (and the pieces later split from it) free from its group. A free clip is no
  one's partner, shows a grey unlinked icon and its offset ("+300 ms ·
  free"), and never gets a drift badge. U again re-links it: a drift badge
  appears if it is off, and resync puts it back.
- **Alt-drag** moves a clip alone. Afterwards a message asks "Keep this clip
  free from sync? · Free it · No"; nothing changes unless answered.
- **Three states, never guessed:** in sync (nothing shown), **free** (declared
  by the user, grey), **drift** (a time-shifting edit moved it relative to its
  group and nobody has said it is deliberate: red badge with the offset, and
  on hover the cause read from history, e.g. "since: cut on Anna at 12:31,
  group editing off"; actions Resync (R) and Free it (U)). A drift list in the
  markers panel steps through undecided drifts (] / [), with "Resync all"
  and "Free all".
- **Never overeager:** nothing ever resyncs automatically; "resync from the
  playhead" skips free clips and says so ("Resynced 14 clips · skipped 2
  free").
- **The anchor** (owner, 2026-10-19): a sync group's reference is `SyncGroup.main`, shown by an "anchor" tag on
  its clips; `ops.set_sync_anchor` (Shift+Y) re-expresses the members' origins so nothing moves. Y (mark in
  sync) makes the first selected clip the anchor. R / "Sync selected clips to the anchor" moves the selected
  non-anchor, non-free clips in **time only** (a clip's track is not part of sync) and always names the result.
  A clip dragged to another track keeps `Clip.home`; Shift+U (`ops.send_home`) puts it back, same time.
  Partners no longer exclude clips on the same track (only the clip itself).
- Mod+G (or E, WP5) toggles group editing for the session. When it is off, the toolbar
  shows a persistent warning chip "Group editing off", because that state
  is how the accident happens.
- Shift+Mod+X stays the explicit one-track cut.
- `Session.edit_target(kind, target) -> target` applies the rule, so every
  command gets the same answer. `ripple_delete`, Q/W, nudges, moves and
  `cut_words` use it.

Tests (one per storyboard scene, plus edges): a range cut expands to the
group and not to an ungrouped music track; with grouping off only the
focused track is cut and shows drift; gain on two chosen clips touches
exactly those; nudging one clip moves its partners; Backspace leaves a gap
and shifts nothing; resync then close gap on all tracks equals the
group-wide cut; partners are found by recording time, not by timeline
overlap; the toggle is UI state, not history.

#### 19b — Connected clips (Final Cut Pro)

A music bed or sound effect attached to a moment in the speech moves with it
through ripple cuts.

- `Clip.attach: tuple[str, str, int] | None` = (`"group"`|`"media"`, ref,
  recording frame), the same anchoring as markers (WP18). The attached clip's
  start is the anchor's derived timeline position.
- After every edit, `Session` re-derives attached clips' starts
  (`ops.reflow_attached`, pure, part of the same commit). If the anchor's
  audio has been cut away, the clip keeps its last position and shows a
  broken-link badge.
- Alt+Mod+C attaches the selected clips to the speech under their start
  (the topmost speech track). Shift+Alt+Mod+C detaches them.
- Drawn as a thin line from the clip's start down to its anchor lane.

Tests: a ripple cut before the anchor moves the attached clip by the same
amount; a cut after it leaves the clip alone; a cut through the anchor breaks
the link and leaves the clip in place; undo restores everything.

#### 19c — Roles, stems and Match Loudness (FCP roles, Audition)

- `Track.role: str`, defaulting to `"dialogue"` for speech and `"music"` for
  music, plus `"effects"` or any custom name. The toolbar has role chips that
  mute or solo every track of a role.
- Export option `stems: true` writes one file per role (that role's tracks
  only, through their buses, without master gain or mastering) next to the
  mix, rendered in parallel.
- Command `match_loudness {clip_ids | track_ids, target_lufs}`: measure each
  clip's integrated loudness with speechmix's meter (mono as mono,
  consistent with the pan law) and set `gain_db` so each reaches the target.
  One commit. Clips under -70 LUFS (silence) are skipped and reported.

Tests: stems sum to the mix (within float error) when no master gain is
set; match_loudness brings three clips at -30/-20/-12 LUFS to -20 ± 0.3.

**As built, the `mastered` role (owner, 2026-12-09).** `ops.TRACK_KINDS` has a third kind,
`mastered`, for finished audio (a clip show's clips). It is not a branch of the speech or music
code: everything that works on `kind == "speech"` or `"music"` skips it by construction. The
one tool that looks at it is Match loudness: target = the speech default (`loudness.ROLE_TARGETS`),
and `loudness.is_balanced` leaves a clip alone whose heard level (own + gain) is within
`BALANCED_WITHIN_LU` (1 LU) of it; the report gets `balanced`. The UI's Match loudness still
sends its explicit -16, which wins over the role default, so from the UI mastered clips meet the
other matched clips at that level. The music report does not include the role. Stems are named
`<name> MASTERED`. Open: the automixer (podcast repo) must learn that word (ROADMAP, open
questions). Tests: `test_match_loudness.py` (raise, lower, balanced, hand gain, speech
unchanged), `test_export_all_tracks.py`, `test_music_report.py`, `test_series_settings.py`,
`test_ducking.py` (kind validation), `ui/tests/track-kind.test.js`, `loudness-commands.test.js`.

#### 19d — Actions, remappable keys, macros (Reaper)

- Every command in `ui/commands.js` has a stable id (`"edit.split"`,
  `"transport.play"`, ...). The keymap maps keys to ids.
- User bindings in `~/.config/kuulas/keys.json` (served by
  `GET/PUT /api/settings/keys`) override defaults. A Keys panel lists every
  command with its binding, lets you press a new combination, and shows
  conflicts before saving.
- Macros: a named list of command ids (with fixed args) saved in the same
  file, runnable from the palette and bindable to a key. All edits a macro
  makes are **one undo step**, done with a shared `coalesce` key, which
  needs `History.commit` to accept a macro run id.

Tests: user binding overrides the default; conflict detection; a three-step
macro undoes in one step.

#### 19e — Alternative takes (Pro Tools playlists, FCP auditions)

- Alt+Mod+T on two or more selected clips stacks them into one **take set**
  at the first clip's position: `Clip.takes: tuple[Take, ...]`, `Clip.take:
  int` (active). `Take = (media, offset, length, gain_db)`.
- **Switch takes with Alt+Mod+ArrowDown / Alt+Mod+ArrowUp (next / previous take) — NOT the bracket keys (owner 2026-10-19: "[ and ] are horrible keys" on the Finnish keymap); the take folder model (lanes) is approved by the owner ("ottokansio on fine").** (Original sketch: Alt+] / Alt+[ switches to the next / previous take.) If the new take is
  longer or shorter, everything after it on the clip's edit group ripples by
  the difference, so later material stays in sync. One commit per switch.
- The clip shows "2/3" in its header.

Tests: switching takes changes the heard audio; a longer take ripples later
clips of the group; switching back restores positions exactly.

**No ripple, ever (owner 2026-10-19, replaces the "ripples by the difference" sketch above):** the slot of a take set
is fixed (the marked in/out range, or the range that was recorded over). A take shorter than the slot leaves silence
after it; a take can never be longer than its slot (loop takes stop at the out point). Case 2: a one-minute clip with
30 seconds recorded over it: exactly those 30 seconds are replaced (the old 30 seconds become the first take of that
slot), and nothing after it moves.
**Owner's idea 2026-10-19 (extends 19e to recording): takes instead of overwriting. The take folder (several clips and gaps per take over one range, lanes as in Logic) is approved by the owner.** "Like Logic, Pro Tools and
Ableton: mark an in and an out, record it many times, and when it loops it starts a new alt take; browse between the
alt takes; good for narration. Why not use the same for recording over something on a track: I view it as a kind
of undo history; the timeline shows the selected take, and through a contextual menu you can go back to the version
that was there before." Design notes (argued both ways in the session): FOR: recording over never destroys
anything, which fits "audio already recorded is never lost"; the same mechanism serves loop-recording a narration
line; one visible thing on the timeline, no layers; the old audio is browsable without undoing everything after it.
AGAINST / costs: the take-set model must hold several clips and gaps per take over one time range (a take folder of
lanes, as in Logic, not only one media + offset as sketched above), because a recording can cross clip borders;
edits (cut, ripple, split, sync groups, the transcript, which must follow the ACTIVE take) must understand take
sets; (a take shorter than its slot leaves silence, nothing ripples: see "No ripple, ever"); the UI needs a take badge, a contextual menu and keys; Compare (WP45, parked) is the natural audition tool.
**Owner's second thought, same day: do not make people walk a sequential undo history to get an earlier take back; go
straight to the clip and manipulate the state there, and do not let a contextual history menu grow without end after
many re-records.** Consequences for the design: (a) clips are windows on media, and overwriting only shrinks or
splits the clips under the new one (their source offsets are kept), so the replaced audio never leaves the project:
dragging the edge of the neighbouring clip outward uncovers the original again (to be verified: that an outward
trim overwrites the clip it runs into instead of being blocked); (b) a take that is covered COMPLETELY by a later
recording has no clip left to extend, so it needs another way back: a **"Versions of this part"** view for a
selected range that reads the existing complete history non-sequentially (distinct audio contents that were ever in
that range on that track, de-duplicated by recording, newest first, a short list with a waveform thumbnail each and
"More…"), where choosing one is an ordinary new edit step ("put this version here"), never an undo, so nothing after
it is rolled back; (c) the take folder of 19e stays the deliberate tool for loop-recorded narration, and recording
over existing audio does not have to create one. Open for the owner: whether (b) is enough or covered takes should
be kept as hidden underlay in the clip.
Staging: (1) WP12a records onto empty space or over existing audio with the ordinary overwrite (one undo step);
(2) WP19e take folders with loop recording over an in/out range (each pass a take, played in turn); (3) recording
over existing audio keeps the overwritten material as the first take of the slot and the new recording becomes the
active take; (4) later, comping (pick segments across takes).

#### 19f — Spot (Pro Tools spot mode)

`=` opens a time field in the toolbar. Typing `h:mm:ss.mmm` (or `+/-` and an
offset in ms) and pressing Enter moves the selected clips' start there,
keeping their spacing (`shift_clips`), or moves the playhead when nothing is
selected.

Tests: parsing of `1:02:03.500`, `+120`, `-0.5s`; moving a selection keeps
spacing.

#### 19g — Skimming (Final Cut Pro)

`S` toggles skimming. When on, moving the pointer over the timeline plays
short grains of audio (80 ms) at the pointer position without moving the
playhead. The engine gets `scrub(at)`: render 80 ms with `mixer.mix` and play
it immediately, at most 30 grains a second, and the newest grain replaces any
queued one. Skimming is off while playing.

Tests: grain throttling and replacement (engine `_render` style, fake stream).

#### 19h — Markers, regions and batch export (Reaper region render matrix)

- WP18's `kind="timeline"` markers, plus `kind="region"` (a named range).
  M adds a marker at the playhead; Shift+M is taken (track mute), so a
  region is in→out plus Alt+M.
- Command `export_regions {format, ...}`: one file per region, named by
  its text, rendered in parallel (WP11 machinery).
- Export a chapter list as text (`hh:mm:ss Title` per line) and JSON. That
  is a file, not a publishing integration.

Tests: one file per region with the right length; chapter list times match
the markers after a ripple cut.

#### 19i — Tab to transient, and to word (Pro Tools Tab to Transient)

Tab moves the playhead to the next **edit point**; `'` (apostrophe) cycles
what an edit point is, shown in the toolbar:

1. clip edges on any track (default, as in WP5),
2. **transients** on the focused track,
3. **word starts** in the transcript (focused track's words).

Shift+Tab goes backwards in every mode. Transients are where cuts land
cleanly before a consonant or a breath.

Transient detection (`src/kuulas/onsets.py`), per media, computed once at
import (a job) and cached as `caches/onsets/<key>.npy`, int64 flicks from the media's start (docs/FORMAT.md; the earlier "source frames" wording is superseded):

- 1 ms envelope bins (abs max per bin, as `speechmix.chain.lag_samples`
  builds its envelope; reuse that construction, do not invent another).
- An onset is a bin whose level is at least 12 dB above the mean of the
  preceding 20 ms and above the media's noise floor plus
  `speechmix.grid.FLOOR_MARGIN_DB` (`grid.noise_floor` on the 20 ms
  envelope). Keep at most one onset per 50 ms (the strongest).
- Refine each onset to the sample: the first sample in its bin whose
  magnitude exceeds half the bin's peak.
- Mapped to the timeline through the clips, exactly like words.

Tests: clicks at known samples in noise are found within 1 ms; a steady tone
yields one onset at its start; onsets under a muted or trimmed-away part are
not offered; cached onsets are reused on reopen.

---

#### 19i, Tab scopes and cursor steps (owner, 2026-10-18; built v26.10.18.64)

Superseded design: the three "levels". As built: Left/Right move the cursor 4 screen pixels at the
current zoom (Hindenburg's fine nudge; Shift 1 s, Alt 10 ms). Tab and Shift+Tab step to the next and
previous stop of the current **scope**, and Alt+Tab (Shift+T off the Mac) cycles the scope:
1. **word:** word starts of the focused track's transcript (default with a transcript),
2. **edge:** clip borders (`edit_points` mode "edges"),
3. **sound:** audio transients ("transients"); breaths, lip smacks and syllables join this scope with WP56.
The scope is remembered and shown in the status bar's Tab hint ("next word"). Tab works whenever the timeline is the
keyboard context, including after a click on a track header; word stops are re-read for the current head.

### WP20 — Copy clips between projects without bloat

Status: paste's compact excerpt path done in v26.11.7.1; the project picker and used-only consolidate remain open. Needs WP1, WP4. Also the mechanism under the clip bin (WP17).

Hindenburg copies the **whole source file** into the target session when a
clip comes from another session's clipboard. A two-second soundbite from an
hour-long interview costs the full hour. kuulas copies the least that keeps
the clip playable.

Clipboard format (`application/x-kuulas-clips+json`, also written to the
system clipboard as text so it works across windows):

```json
{"rate": 48000, "source_project": "<folder>",
 "clips": [Clip.to_dict ...],
 "media": [{"sha256", "name", "channels", "frames", "linked_path"?,
            "working_file"?, "ranges": [[first, last], ...]}],
 "transcripts": {"<media id>": [words inside the ranges only]}}
```

Paste (`Session.paste(clipboard, at)`), per media, in this order:

1. **Already here.** The target store has that SHA-256: reuse it, copy nothing.
2. **Linkable.** `linked_path` exists and still hashes the same: link it in
   place (`import_file(copy=False)`), copying nothing.
3. **Otherwise copy an excerpt**: only the union of the clips' ranges plus
   `HANDLE_SEC = 2.0` on each side, read from the source project's working
   file, written as 24-bit FLAC (lossless if the source subtype allows). New
   fields on `Media`: `excerpt_of: str | None` (the original's SHA-256) and
   `excerpt_start_flicks` (where the excerpt begins in the original).
   Clip offsets are shifted by the excerpt start in frames. The excerpt
   inherits its original's sync origin plus `excerpt_start_flicks`
   (docs/FORMAT.md, "Sync per media"), so sync groups and markers still line
   up. Transcript words are sliced to the excerpt and shifted by the same
   flicks.
4. If the original later turns up in this project (same SHA-256), an op
   `expand_excerpt` can swap clips back to the full media with exact
   offsets.

**Pick what to import from another project** (owner, 2026-10-16; Hindenburg
imports a whole clipboard): "Import from project…" (Mod+Shift+I) opens
another project read-only in a picker, without opening it as the current
project. It lists that project's clip bin, its bits (WP42), its named
regions and markers, and its edits, from which an in→out range can be taken.
Each item shows name, length, the transcript text it contains, the speaker
(WP41) and its series usage (WP38). Items are picked with checkboxes,
filtered by transcript search or speaker, and previewed with their own play
button or Alt+Space (plain Space never plays a list, R24). Only the picked
items come in, through the paste rules above, so a picked 20 s bit never
brings its hour-long source. The picker remembers its last filters (ground rule 16).

Tests: picking 2 of 10 bin items imports exactly those 2; the imported
media is excerpts with handles (or reused by hash) and never the whole
source; the source project is not modified and not locked for writing.

Consolidate gains `used_only: bool`. It writes excerpts (with handles) of
just the ranges the timeline uses, for archiving. It defaults to off and
says how much space it will save before running.

Tests first (`tests/test_paste.py`):
- `test_pasting_into_a_project_that_has_the_media_copies_nothing`
- `test_pasting_linked_media_links_it_in_place`
- `test_pasting_converted_media_copies_only_the_range_plus_handles`
  (assert the new FLAC is under 10 % of the source size for a 2 s clip from
  a 60 s file)
- `test_excerpt_keeps_recorded_time_so_resync_still_works`
- `test_excerpt_transcript_words_line_up`
- `test_expand_excerpt_restores_the_full_media_exactly`
- `test_used_only_consolidate_keeps_every_clip_playable`

---

### WP21 — Several edits of the same material (versions)

Status: open. Needs WP1, WP4, WP8. Should land before WP18 is used in
anger, because cut decisions are shared between edits (below).

The use case: from one recording, a 1 × 60 min edit (*pistejulkaisu*) **and**
a 4 × 20 min mini-series (*minisarja*). These are five edits sharing
everything that is about the material and nothing that is about the cut.

| Shared by all edits of a project | Separate per edit |
|---|---|
| media store, linked files, FLAC working files | tracks, clips, buses, master |
| transcripts and their corrections | undo history (own tree per edit) |
| onsets, peaks, analysis caches | markers' accept/reject state |
| sync groups (they describe the recordings) | export settings |

Storage: one `project.sqlite`. `nodes` gets an `edit TEXT NOT NULL` column
and `meta` keeps one head per edit (`head:<edit id>`). A new table
`edits(id, name, created, archived)`. `History(path, edit_id)` opens one edit's
tree; nothing else in `History` changes. Migration: existing nodes become
edit `"main"`.

Session API:

```python
session.edits() -> list[dict]            # id, name, length, archived
session.switch(edit_id) -> Project       # engine and UI follow
session.new_edit(name, from_edit, range=None) -> str
    # copy of from_edit's current state; with range=(a, b), everything
    # outside [a, b) is ripple-deleted on all tracks, so the new edit IS
    # that part. One commit "created from <edit> <a>–<b>" in the new tree.
session.rename_edit(edit_id, name); session.archive_edit(edit_id)
    # archive hides; nothing is ever deleted
```

Making the mini-series: in the 60 min edit, set in/out around each part
and run "New edit from range" (Alt+Mod+N). Four times gives four edits,
each still pointing at the same media with the same sync groups.

**Cut decisions travel between edits.** Cut candidates (WP18) are anchored
to the recording, so a cut accepted in one edit can be recognised in
another: command `offer_cuts {from_edit}` lists every cut that is *applied*
in `from_edit` and whose audio is still present in this edit. In the
second-listen UI ([ / ] to step, Shift+Space to preview, Enter to apply,
Backspace to skip) each can be taken or left. Nothing is applied
automatically; the edits are different programmes.

Transcript corrections are shared at once: correcting a word in any edit
corrects it everywhere, because transcripts belong to the media.

UI: an edit switcher strip above the timeline (name, length), with
Mod+Shift+[ / Mod+Shift+] for previous / next edit and Alt+Mod+N for a new
edit from in→out (or a duplicate when no range). The history panel
shows the current edit's tree. Export has "all edits" (parallel, one file
each, named by edit).

Tests first (`tests/test_edits.py`):
- `test_new_edit_from_range_contains_only_that_range`
- `test_edits_have_separate_undo_trees`
- `test_edits_share_media_and_transcripts` (one import, two edits, no copy)
- `test_correcting_a_word_shows_in_every_edit`
- `test_offer_cuts_lists_cuts_applied_elsewhere_whose_audio_is_here`
- `test_offer_cuts_skips_cuts_whose_audio_is_not_in_this_edit`
- `test_archived_edit_is_hidden_but_restorable`
- `test_existing_single_edit_project_migrates_to_main`
- `test_crash_mid_edit_reopens_every_edit_at_its_own_head`

---

### WP22 — Track tags and ducking (what speechmix needs from the editor)

Status: backend done in v26.10.17.4 (track kinds, speakers, `duck_music` command); the UI for tagging tracks waits for WP4. Needs WP1, WP4.

The editor only has to say **what each track is**. Everything else speechmix
decides. `Track.kind` gets two values, chosen in the track header with a
one-key toggle (Alt+Mod+K cycles them on the focused track):

| Tag | Meaning | Used by |
|---|---|---|
| `speech` | one person's microphone | per-mic ducking and Auto-Silence (`analysis`), "who is talking", music ducking |
| `music` | music beds, stingers, effects | ducked under speech |

`Track.speaker: str = ""` (default: the track's name) for the case where one
person's microphone is split across tracks: tracks with the same speaker are
one lane in the speech grid (`speechmix.timeline.Track.speaker` works the
same way). Stereo `speech` sources are averaged to mono for analysis, which
`analysis.track_levels` already does.

**`speech-mix` was removed on 2026-10-19.** It was meant for several people in one
downmixed file (a Zoom or phone recording). The owner decided that automatic separation of
a downmixed multi-person file is outside kuulas's scope, so the kind has no job left. Saved
projects and history snapshots that hold it load as `speech` (`Track.from_dict`); setting it
through `set_track` is `error.edit.bad_track_kind`. The Alt+Mod+K cycle is speech, music.

Import guesses the tag (mono: `speech`, stereo: `music`) and the user corrects
it. This is the only setup speechmix needs.

**Voice condition (R38), once speechmix has presets:** a sub-choice of the
speech tags, never a separate property. A track is `music`, or `speech`
with a condition `auto` | `clean` | `room` | `remote` | `phone`
(default `auto`); music tracks have no condition. In the track header it
reads as one choice: "Speech · remote". Alt+Mod+K cycles the kind; Alt+Mod+J
cycles the condition and does nothing on a music track. `auto` shows speechmix's suggestion
("suggested: remote, 3.4 kHz bandwidth") and needs one key to confirm. The
name goes to speechmix (WP10/WP23); kuulas holds no preset values itself.
Until the presets exist in speechmix, leave this field out.

**Ducking, both kinds, as editable automation (never baked in):**

- **Mics under each other:** `analysis.automix` (done) writes
  `speechmix.envelopes.duck_envelopes` as track automation on `speech` tracks.
- **Music under speech:** new `analysis.duck_music(p, store)` builds "anyone
  is talking" intervals from the `speech` lanes (the same rule
  as `nhsx.activity.speech_intervals`: pauses under `GAP_CLOSE_S` bridged,
  blips under `MIN_RUN_S` dropped) and, for each `music` clip, calls
  `nhsx.musicbed.curve(start, end, speech, cold_open=...)`. That is the bed
  shape measured from hand-made fades (rise, plateau, drop before the first
  word, cold-open level). Write the result as track automation on the music
  track. `cold_open=True` when the clip starts before the first speech in
  the programme.
- Mod+L (automix) runs both; each is also its own command.

Tests first: `test_saved_speech_mix_kind_loads_as_speech`,
`test_tracks_with_the_same_speaker_are_one_lane`,
`test_music_automation_follows_nhsx_musicbed_curve` (compare to
`nhsx.musicbed.curve` directly on the same intervals),
`test_cold_open_bed_sits_under_the_first_words`.

---

### WP23 — FX layers: real-time where possible, rendered where not

Status: **partial in v26.10.30.1.** The first stateful high-pass layer is saved with the track and applied only during plain forward 1× playback through the engine API. It has no editor UI, does not affect export, and is not allocation-free or verified for real-time safety; callback profiling and listening remain acceptance gates. **Split in two** (owner wants R30 built first):
**WP23a** (MVP, ★): the layer model, tier 1 (real-time) and tier 2 (analyse
once, apply live), bypass, latency compensation, the CPU meter.
**WP23b** (phase 3): tier 3 (render), export waits for renders, and the
freeze-on-overload rule. The tests below are split the same way. Needs WP2, WP9. Extends WP10, which becomes tier 3 below.

Non-destructive effect **layers** on a clip, a track, a bus or the master,
shown as a stack in the inspector, each with bypass (B), reorder
(Alt+↑/↓), and a status chip. speechmix is an offline pipeline: some stages
need the whole file before they can decide anything (loudness measurement,
the rider's speech mask, lookahead limiting with a budget, de-bleed
estimation). So a layer is one of three tiers, and the UI shows which:

1. **Real-time.** pedalboard's own effects (high-pass, EQ, compressor,
   de-esser via `speechmix.chain` building blocks where they are causal,
   limiter) and VST3/AU plugins through `pedalboard.load_plugin` (as
   `speechmix.chain.load_plugin` does, e.g. dxRevive). Processed per block in
   the engine callback with state kept between blocks (`reset=False`), one
   instance per layer. Plugin latency: read the plugin's reported latency
   and compensate (delay every other path in the same bus by it); verify it
   once per plugin with `speechmix.chain.lag_samples`, because some plugins
   report it wrongly (see the comment in `chain.lag_samples`).
   Plugin windows open through `speechmix.editor` (child process) exactly as
   automixer does.
2. **Analyse once, apply live.** speechmix decisions that need the whole file
   but produce a gain curve: rider, mic ducking, music ducking, normalising
   gain, Auto-Silence. The analysis runs as a job when inputs change; the
   result is applied in real time as automation (already the model for
   ducking). Editable, and instant to play.
3. **Render.** Stages whose output is samples and that need the whole file
   (the full `chain.process` with de-bleed and budgeted limiting). The job
   renders a cached variant (WP10). While rendering, playback uses the
   tier-1 approximation if one exists (status "preview"), otherwise bypasses
   the layer (status "rendering"). When the render is ready, playback and
   export use it (status "ready").

**Full-stack playback (owner, 2026-10-18: later, not in the first version):**
listening to the whole mixed package inside kuulas, with the effects and
loudness normalisation applied, i.e. what export would produce. Built on tier 3:
the programme chain (`chain.process` and mastering) renders in chunks just
ahead of the playhead on spare cores, cached by content hash; playback uses the
rendered chunks where ready (status "mix preview") and the plain real-time mix
elsewhere. Phase 3, with WP23b.

A stretch at a time was built 2026-12-25 without tier 3: Preview the mix (Shift+E: with a modifier, owner, so that a slip starts nothing heavy) runs a range of the edit
through the automixer (WP68's range run) into `caches/mix-preview/` and plays the file at its place, as
`render_listen` plays the last whole mix (`src/kuulas/mix_preview.py`). It is old only when something heard in
the stretch changed (`heard_key`: the clips cut to the stretch and 5 s around it), plays only inside its stretch,
and leaves no undo step. The continuous version would need the automixer to work in chunks with the loudness
known beforehand.

**Where heavy restoration goes (owner, 2026-10-16):** dxRevive and the
speechmix voice chain probably cannot run in real time, so they are **never**
in the playback path:

- **Source-level layers** (restoration: dxRevive, de-noise, de-reverb, the
  voice chain) process each *media file* once, offline, in the background.
  The result is cached by content hash (media + plug-in + parameters +
  plug-in state + algorithm version). Every clip and every edit reuses it, so
  cutting, moving and trimming never re-render; only changed settings do.
  This is speechmix's own rule: what comes before the chain is baked in.
  - The render starts at the playhead and works outward, in chunks with
    overlap handles (reuse speechmix's parallel-piece machinery in
    `chain.apply_plugin`).
  - Playback uses processed audio where it is ready and the original
    elsewhere, with an "unprocessed" stripe on those stretches. Export
    waits for all of it.
- **Mix layers** (track, bus, master) are real-time only. A plug-in is
  allowed there only if a speed test on first use (10 s rendered at 4× real
  time or faster on one core) shows it can keep up.
- **Level audition** (Alt+Mod+L on a source layer): render a short window
  around the playhead (10 s, or in→out) at several values of the plug-in's
  own parameter (default 25 / 50 / 75 / 100), in parallel, through
  **speechmix's audition function** (requested from the podcast repo on
  2026-10-16; do not build it here). The window loops; **1–4** switch
  between renders instantly at the same position, **0** is the original,
  and switching is loudness-matched (speechmix meter). Changing settings in
  the plug-in's own window (speechmix.editor) re-renders the window in the
  background and swaps it in when ready. **Enter** keeps the setting, and the
  full source render starts. **Measured by the podcast repo (2026-10-18, dxRevive, one speaker, two 10 s
  windows):** the Mix parameter is a gain-preserving crossfade with dry weight
  a(m) = (1 − m)^2.37 (25 % = 0.50/0.50, 50 % = 0.20/0.80, 75 % = 0.04/0.96),
  not a plain blend. So the slider is `out(m) = a(m)·raw + (1 − a(m))·render(100 %)`:
  one render, instant, about −28 dB from the plug-in's own output (its own
  run-to-run noise is −25 to −38 dB, so separate renders per setting are less
  consistent than one render). Needs about 8 s of preroll before the window
  (about 2.6 s per 10 s render on one worker). Open: wet render delay of 0 to −3
  samples against the input; align the wet render to the raw per window.
  Needs `speechmix.mix_blend(raw, render100, m, wet_shift=None)` from the
  podcast repo (proposed there; do not build it here). The model (Studio or
  Studio 2) is in the plug-in state blob; Studio is 13 dB noisier.
- **Render in → out** (Shift+Mod+B, Logic's bounce in place): render the
  selected clips, or in→out on the selected tracks, through all their layers
  into new media (FLAC, content-addressed), with 2 s handles. The clips are
  replaced in one undoable step. The original media and layer settings are
  kept on the clip, so "un-render" restores them. Options: in place (the
  default), or to a new track with the original muted below. **Freeze
  track** is the same for a whole track.

**Playback and export stay identical:** export waits until every tier-3 layer
is ready (it shows what it is waiting for), and tier-1 layers run the same
code in export as in playback (block size independent: test it).

Budget: the engine measures callback time and shows CPU load. If a block
takes more than 70 % of its duration, freeze the most expensive real-time
layer (render it in the background as tier 3) and say so. Never let it
glitch silently.

Model: `Layer(id, kind, tier, params: dict, bypass: bool, state: str | None)`
in `Clip.layers`, `Track.layers`, `Bus.layers`, `Project.master_layers`.
Ops: `add_layer`, `set_layer` (coalesced for knob drags), `move_layer`,
`delete_layer`.

Tests first: `test_realtime_layer_output_is_block_size_independent`,
`test_plugin_latency_is_compensated_across_a_bus`,
`test_export_waits_for_rendering_layers`,
`test_bypass_is_bit_exact_passthrough`,
`test_overloaded_engine_freezes_the_heaviest_layer_and_reports_it`
(fake clock), `test_layer_params_drag_is_one_undo_step`.

---

### WP24 — Solo rules and A/B comparison

Status: level matching for A/B (`ab_match.py`) done in v26.10.18.1; 24.1 done in v26.10.16.2 (mixer rule and `ops.solo`; the coalesce
key is in `Session.edit` since v26.10.16.7, and the keys for WP5). 24.2 open. Part 1 needs only WP0, so do it right after WP0. Part 2 needs
WP4, WP21 and WP23.

#### 24.1 Solo (change to the existing mixer)

Workflow: mute everything, then solo one track at a time to listen.

- **Solo overrides mute.** A soloed track is heard even if it is muted.
  Today `mixer.mix` skips `track.mute` first; change the rule to
  `audible = track.solo if any_solo else not track.mute`.
- **Solo is exclusive by default.** New op `ops.solo(p, track_id,
  exclusive=True)`: soloing a track unsolos all others. Shift+S (and a plain
  click on S) is exclusive. Shift+Alt+S (and Mod+click on S) adds the track to
  the solo set or removes it. Soloing an already solo-only track again clears
  solo.
- A soloed track's bus is heard even if no track on another bus is soloed;
  a muted bus stays silent (mute on a bus is a deliberate send cut).
- Solo and mute changes are edits (they change what export renders), but
  they coalesce per track (`coalesce="solo"`) so clicking through tracks is
  not 20 undo steps.

Tests (red first against today's mixer):
`test_solo_overrides_mute`, `test_solo_is_exclusive_by_default`,
`test_additive_solo_keeps_the_others`, `test_resoloing_the_only_solo_clears_it`,
`test_muted_bus_stays_silent_under_solo`.

#### 24.2 A/B

One key, ` (backtick), toggles between A and B; the toolbar shows which is
playing. A comparison is set up from the palette or with these keys:

| Compare | Set up | Toggle does |
|---|---|---|
| **Two tracks** (two mics, processed vs. raw copy) | select two tracks, Alt+Mod+B | exclusive solo flips between them, playback continues |
| **Two edits** (WP21: 60 min vs. 20 min version) | Alt+Mod+B in the edit switcher with two edits selected | switches the open edit and puts the playhead on **the same audio** in the other edit (map timeline → recording clock → other edit's timeline, as markers do), then keeps playing. If that audio was cut in the other edit, it lands at the nearest kept point and says so |
| **Two takes** (WP19e) | on a take set | switches the active take in place (preview only, not an edit, until Enter) |
| **Layer settings** (WP23) | in a layer's inspector, "A/B" | each layer keeps an A and a B parameter snapshot; toggling swaps them live |

Fair comparison, following the no-level-surprises rule: **level-matched A/B
is on by default.** Measure each side's loudness over the
compared range (speechmix meter, mono-aware) and apply the difference as a
temporary gain on the louder side during the comparison only. Show the
offset ("B −2.3 dB matched"). Alt+` toggles matching off, to hear the real
difference.

A/B toggling is not an edit and never enters history, except when the user
commits a choice (Enter in take or layer A/B).

Tests: track A/B flips audibility without stopping the engine; edit A/B
lands on the same recording frame; level matching equalises two clips 6 dB
apart to within 0.3 LU; toggling writes nothing to history.

---

### WP25 — Music report (royalty reporting)

Status: partly done (v26.10.18.1: music tags editable and undoable via `set_music_info`; v26.10.16.15, v26.10.17.1, v26.10.17.2): report builder,
CSV (UTF-8 with byte-order mark, semicolons, formula guard) and HTML, tags
read at import, speech activity from the speech lanes, English and Finnish,
times in whole seconds rounded up, `Session.music_report` and
`GET /api/music-report`. The tags are edited in the report's preview, where a missing
one is flagged (2026-12-24), not in the inspector. **Open:** "all edits"
and "export alongside the audio". Needs WP1, WP11, WP22 (music tags), WP21 (per edit), WP37
(the usage extractor: the report is its music-role view of an export).

Hindenburg's Music Report, done properly: for each edit, a list of every
piece of music the programme actually plays, for Teosto/Gramex-style
reporting.

- **Metadata at import:** read the file's tags with `ffprobe -show_entries
  format_tags` (title, artist, album, composer, lyricist, publisher, ISRC,
  label, copyright, year) into the media metadata. Editable in the
  inspector ("Music info"), stored per media and shared by all edits.
- **What counts:** clips on `music` tracks (WP22), excluding muted clips,
  muted tracks and stretches where the track's automation is below
  −60 dB (silenced, so not heard). Consecutive pieces of the same media
  with gaps under 2 s merge into one use.
- **Report rows:** order, title, artist, composer, publisher, ISRC, file
  name, programme in-time, out-time, duration used (hh:mm:ss), and whether
  it plays under speech (from WP22's speech intervals: "background" vs.
  "featured", which collecting societies often ask for).
- **Formats:** CSV (UTF-8, semicolon-separated so Finnish Excel opens it
  correctly) and a printable HTML table. One report per edit, or all edits
  at once (WP21). Export alongside the audio as an option.
- Missing title or artist is flagged in the report and in the UI before
  export, not discovered later.

Open question for the user (write it in ROADMAP.md): do Teosto or Gramex
want a specific file layout? If so, add it as a third format.

Tests first: `test_report_lists_each_music_use_with_programme_times`,
`test_muted_and_silenced_music_is_not_reported`,
`test_pieces_of_one_track_merge_across_short_gaps`,
`test_music_under_speech_is_marked_background`,
`test_missing_metadata_is_flagged`,
`test_csv_is_semicolon_separated_utf8`.

---

### WP26 — Fast listening and scrubbing

Status: **implementation merged in v26.10.30.1; owner listening check remains.** The JKL ladder and key state, hold-K scrub, pitch-kept fast listening, grains above 2× and ruler-velocity scrubbing are built. Engine tests and headless UI checks pass. Speech intelligibility, clicks and drag feel have not been verified by ear on a Mac. Needs WP2, WP5.

**Sped-up listening (pitch preserved).** `.` toggles between normal speed
and *fast*. Fast defaults to 1.5× and can be set from 1.1× to 3× (Shift+. and
Alt+. step it up and down by 0.1). The toolbar shows the speed in a
coloured chip whenever it is not 1×, so nobody edits at 1.5× by mistake.

- Time-stretch with pitch kept, for speech: use pedalboard's
  `time_stretch` (Rubber Band) on overlapping chunks rendered **ahead** of
  the playhead in a worker thread: mix 2 s at 1× with `mixer.mix`, stretch,
  crossfade 50 ms into the previous chunk, queue it for the callback. The
  callback only reads the queue. Starting playback has up to 150 ms latency
  at non-1× speeds, and that is accepted.
- The playhead, transcript highlight and markers advance in *programme*
  time (they move faster), so everything stays in step.
- Editing keys work while playing fast; the D candidate key (WP18) uses the
  programme position.

**JKL shuttle and scrub (tape-style, pitch follows speed).**

| Keys | Does |
|---|---|
| L | play forward; each further L: 1.5×, 2×, 3×, 5× |
| J | play backward at 1×; each further J: −1.5×, −2×, −3×, −5× |
| K | stop |
| hold K + hold L / J | slow scrub forward / backward at 0.25× |
| hold K + tap L / J | step 10 ms forward / backward and play that 10 ms |

Scrubbing up to 2× is tape-style variable-rate resampling of the mix
(pitch moves with speed). That is how you find a cut point by ear, so do not
pitch-correct it. Above 2× it plays 60 ms grains with a skip between them,
so fast shuttle stays intelligible. Mouse scrub: dragging on the ruler
scrubs at the drag velocity, tape-style, with the same 2× switch to grains.
Skimming (WP19g) uses the same grain renderer.

**Making scrubbing feel immediate without a native engine** (allowed tactics,
in order of value; measure each before keeping it):
1. a background thread keeps about ±10 s of the finished stereo mix around
   the playhead in memory, so scrub grains resample from RAM and never run
   the mixer per grain (invalidate the cache on any edit);
2. a separate small-buffer output stream (256–512 frames) used only while
   scrubbing;
3. the playhead and waveform move with the pointer at once, and the audio
   follows;
4. extrapolate pointer or JKL velocity a few ms ahead when picking the grain;
5. cheap linear resampling while moving fast, proper resampling as it slows.

Engine API: `play(at, rate=1.0, preserve_pitch=True, until=None, skip=None)`
and `scrub(rate)` (continuous, negative = backward).

Tests first: `test_fast_playback_keeps_pitch` (a 440 Hz tone at 1.5× still
peaks at 440 ± 4 Hz); `test_fast_playback_advances_programme_time_by_rate`;
`test_chunk_joins_have_no_discontinuity` (no sample jump above the
signal's own maximum step at chunk boundaries);
`test_reverse_scrub_plays_the_mix_reversed`;
`test_scrub_above_2x_uses_grains`; keymap test for the JKL state machine
(L L L → 2×; K held + L held → 0.25×; release K → stop).

---

### WP27 — Project settings, changeable at any time

Status: open. Needs WP1, WP2, WP9, WP21.

A settings panel (Mod+,) for the open project. Every setting can be changed
later, and every change is an undoable edit like any other.

| Setting | Default | Notes |
|---|---|---|
| name | folder name | |
| sample rate | 48000 | 44100, 48000, 88200, 96000; see below |
| master | stereo | stereo or **mono** (for mono podcast delivery: the master sums L+R at −3 dB per side, so a centred mono voice keeps its loudness) |
| loudness target | −16 LUFS | used by export mastering (WP11) and match loudness (WP19c) |
| export defaults | WAV 24-bit | format, bit depth, stems on/off |
| fast speed | 1.5× | WP26 |
| marker reaction offset | 3 s | WP12 |

**Changing the sample rate later** (e.g. 44.1 → 48 kHz) is the hard one:

- The model counts frames at `Project.rate`, so the change is a pure op
  `ops.change_rate(p, new_rate)` that converts **every** position: clip
  starts and ends (convert the *edges*, not lengths, so adjacent clips stay
  adjacent), offsets, fades and crossfades (kept even), envelopes,
  automation, markers, sync origins and `Media.frames`/`time_ref`. Rounding
  goes to the nearest frame; source positions use the media's own ratio.
- Transcripts, onsets, BWF start times, sync origins and marker anchors are
  in flicks (docs/FORMAT.md), so they do **not** change; only edit state
  converts. That is why the format uses flicks.
- `MediaStore` keeps working files **per rate** (`m<id>.<rate>.flac`). A media
  that is linked PCM at the old rate becomes a resampled working file at the
  new rate (job, parallel, ffmpeg `aresample=resampler=soxr` when available).
  Old-rate files are kept, so undoing the rate change is instant and exact
  (history stores the old state, which still points at the old files).
- The engine reopens its output stream at the new rate.
- The UI shows progress while files convert. Playback waits for them, so it
  never plays the wrong rate.
- Recording (WP12) uses the project rate, so the settings panel says so.

Tests first: `test_rate_change_keeps_adjacent_clips_adjacent`,
`test_rate_change_moves_every_position_kind` (one fixture with clips,
fades, envelopes, automation, markers and sync origins, all converted within
one frame), `test_words_line_up_after_rate_change` (within 1 ms),
`test_undo_of_rate_change_is_exact_and_uses_the_old_files`,
`test_linked_pcm_gets_a_resampled_working_file`,
`test_mono_master_keeps_a_centred_voice_at_the_same_loudness`.

---

### WP28 — Focus mode: one track at a time

Status: core WP28 is done and wired (v26.10.20.37). Current behavior and keys
are documented in [Focus Mode](design/FOCUS-MODE.md), section 8. The focused
editable automation-band treatment below remains a parked follow-up; focus
history and following the active speaker are parked v2 ideas. Sonnet 5.5.
Decided by Opus from `docs/OPUS-BRIEF.md`.

Focus changes what you **see**; solo changes what you **hear**. They are
separate, with Alt+Shift+F combining them.

First version:

- **Shift+F** focuses the current speaker; **Alt+Shift+F** also solos that
  speaker. Plain F remains Fit selection. **Esc** leaves focus after clearing
  the current selection and marks. Up/Down moves focus by speaker.
- **Speaker focus is the default unit.** Focusing a track focuses every track
  with the same speaker (WP22), so one person's split tracks expand together.
- **Auto-shrink:** the focused speaker's lanes grow; the others share about
  40% of available height, between 16 and 64 px each, keeping waveforms and
  clip edges readable. The 120 ms resize respects reduced motion and does not
  move lanes during playback or a drag. A setting turns resizing off.
- **Solo is optional.** Alt+Shift+F also solos the focused speaker; leaving
  focus restores the previous solo set.
- **The transcript follows focus:** other speakers' words are dimmed, or
  hidden with Alt+F.
- **Parked follow-up:** draw the focused track's automation (ducking, gain) as
  an editable band under its waveform at a readable height.
- "Focus on a clip" is not a new feature: Mod+H (zoom to selection) with focus
  on already gives it.

v2 (parked in ROADMAP.md): a focus history stack (back to the previous
focus), and focus that follows whoever is talking during playback.

Focus, the remembered solo set and the lane heights are UI state: never in
history and never in the project file.

Tests (`ui/tests/focus-mode.test.js` and related UI tests): lane layout given
focus (heights sum to the viewport; reduced lane heights stay readable, focused
lanes share the rest), speaker focus expands every track of the speaker,
Alt+Shift+F then Esc restores the previous solo set, ↑/↓ in focus moves focus.

---

### WP29 — Project format v1: package, material, versions, backups

Status: done in v26.10.16.5. Needs WP0. **Opus 5.5.** Build it **before WP1**, so the
Session is written against the final layout. Spec: `docs/FORMAT.md`
(everything in it is in scope except WP30's clock change).

- `src/kuulas/package.py`: create and open `Name.kuulas`, write the manifest
  atomically, enforce the reader rules, take and refresh the lock (read-only
  open when another live host holds it), run migrations with a pre-migration
  backup, take automatic backups on a timer with the retention rule.
- `History` moves to the v1 schema: `blobs` (content-addressed states),
  `edits`, `nodes` with `edit`, `op`, `context`, `material_from/to`. States
  are stored once per hash.
- **Material** moves out of edit state: `media` rows, `media_paths`,
  `transcript_revs`, `material_revs` with a versioned root, and undo of a
  material step with the conflict rule from FORMAT.md.
  `Project.transcripts` is removed from the edit model.
- `MediaStore` keeps its files but writes metadata as `media` rows (the row
  is the "import finished" marker) and caches under `caches/`, keyed as
  FORMAT.md says.
- Every model dataclass gets `extra: dict`, and unknown keys round-trip.
- Migration v0 to v1 for folders made by today's code (FORMAT.md, last
  section), with a fixture.
- Log the database size on open; `kuulas info <folder>` prints manifest,
  sizes, media states (linked, working, missing) and backup count.

Tests first:
`test_new_package_has_manifest_lock_db_media_caches`,
`test_manifest_is_written_atomically` (crash simulated between temp and
rename leaves the old manifest), `test_newer_min_reader_refuses_with_version`,
`test_newer_version_opens_and_keeps_unknown_keys` (unknown keys in a state,
a media row and a table survive a save), `test_live_lock_from_another_host_opens_read_only`,
`test_stale_lock_is_taken_over`, `test_identical_states_are_stored_once`,
`test_step_ids_are_uuid7_and_record_author_and_machine`,
`test_material_undo_refuses_after_a_later_material_change`,
`test_transcript_correction_is_seen_by_every_edit`,
`test_backup_retention_keeps_12_recent_and_one_per_day`,
`test_backup_never_writes_the_live_file`,
`test_migration_v0_to_v1_keeps_every_state_media_and_transcript`,
`test_caches_can_be_deleted_and_are_rebuilt`,
`test_measured_state_size` (the FORMAT.md fixture stays under 30 KB
compressed per step; fails loudly if the model bloats).

---

### WP30 — Recording clock in flicks; sync per media

Status: done in v26.10.16.6. Needs WP29. **Opus 5.5.** Before WP1, after WP29.

- `src/kuulas/clock.py`: `FLICKS = 705_600_000`, exact conversions
  `frames_to_flicks(frames, rate)` and `flicks_to_frames(flicks, rate)`
  (round half to even, documented), and a check that a rate divides FLICKS
  (all supported rates do; refuse others at import with a clear message).
- `Media.time_ref` becomes `time_ref_flicks`. Transcript words, onsets and
  marker anchors are stored in flicks from the media's start;
  `transcribe.parse` and `from_segments` produce flicks; `transcript.timeline_words`
  converts at read time.
- Sync groups move to material, per media: `{main, members: {media:
  origin_flicks}}`. `Clip.sync` and `Clip.sync_origin` are removed.
  `ops.mark_in_sync` and `ops.resync` keep their behaviour and every existing
  sync test (they must pass unchanged, apart from the setup that creates
  groups), now reading membership from material.
- Migration: existing clip sync fields become per-media members
  (FORMAT.md, migration step 4). If two clips of one media had different
  origins, keep the main clip's piece's value and log a warning.

Tests first: all of `tests/test_sync.py` unchanged in behaviour;
`test_flicks_are_exact_for_every_supported_rate` (round trip frames to
flicks to frames is identity for 8k to 192k); `test_rate_change_leaves_words_untouched`;
`test_bwf_time_reference_is_stored_in_flicks`;
`test_excerpt_inherits_its_originals_sync_origin`.

---

### WP31 — Changes view and checkpoints

Status: the diff (`changes.py`, audible ranges per recording) done in v26.10.17.9; the panel, checkpoints, gain/mute/take changes open. Needs WP8, WP18 (recording-clock anchoring), WP21. Sonnet 5.5.

Compare any two points: two history steps, a checkpoint, or two edits.

- **Checkpoints:** **Mod+S** saves a named version (named by time, renameable),
  **Shift+Mod+S** asks for the name first (WP5); exports add one too (WP11). Checkpoints are ledger entries
  (`checkpoints` table, docs/FORMAT.md) shown pinned in the history panel.
- **Diff:** for each sync group (or media), the recording ranges present in A
  and not in B (removed), in B and not in A (added or restored), and
  ranges whose gain, mute, ducking, FX or take differ. Pure function
  `changes.diff(state_a, state_b, material) -> list[Change]`, each with
  recording anchors and both sides' timeline positions.
- **UI:** "Compare with…" (Alt+Mod+D) picks the other point. The timeline
  shows removed audio as red gaps, added audio highlighted and level changes
  marked; the transcript strikes removed words. **]** / **[** step through
  changes; **Shift+Space** plays each with 2 s before and after (the
  WP18 preview); **`** flips A/B at that spot (WP24.2).

Tests first: `test_diff_of_a_ripple_cut_is_one_removed_range`,
`test_diff_survives_unrelated_later_edits`, `test_restored_range_shows_as_added`,
`test_gain_and_take_changes_are_reported`, `test_diff_between_two_edits_uses_recording_ranges`.

---

### WP32 — Review round trip: send, suggest, receive, decide

Status: open. Needs WP29 (UUID steps, checkpoints, copies), WP31. **Opus 5.5**
(merging diverged copies). Spec: docs/FORMAT.md, "Review round trips".

- **Settings:** your name (author on every step), and initials and colour
  shown on suggestions.
- **Send for review** (Mod+Shift+E): pick the person, a note, and media
  (used ranges plus handles by default; or none to relink by hash; or
  everything). It writes a `sent` checkpoint and the hand-off copy.
- **Suggest mode** (Mod+Shift+S toggles; a "Suggesting as Ville" banner while
  on): edits of the conditional kinds become suggestions instead of changes.
  Other edits are refused in suggest mode, with a message saying they can be
  made unconditionally after leaving suggest mode.
  Suggestions draw as dashed overlays in the author's colour, and the
  transcript shows suggested cuts struck through in that colour.
- **Receive** (open the returned copy, or "Import changes from…"):
  - If A's head is still the `sent` checkpoint, the history simply
    continues.
  - If A has edited since, B's unconditional changes become suggestions too,
    via the WP31 diff, and B's steps are kept as a branch.
- **Review panel:** "Done by Ville (12)" and "Suggested by Ville (7)". Every
  item can be previewed (Shift+Space), flipped A/B (`) and accepted
  (Enter) or rejected (Backspace). Done items can be reverted, which is the
  same as rejecting. Each item shows B's note. A summary line reads
  "7 of 19 left".

Tests first:
`test_suggest_mode_records_cuts_as_suggestions_not_changes`,
`test_accepting_a_suggestion_is_an_undoable_step_by_the_reviewer`,
`test_suggestion_still_applies_after_unrelated_edits`,
`test_unchanged_sender_continues_history_with_reviewers_steps`,
`test_diverged_sender_gets_reviewers_changes_as_suggestions`,
`test_step_ids_never_collide_across_copies`,
`test_handoff_with_used_ranges_copies_only_excerpts`,
`test_handoff_without_media_relinks_by_hash`.

---

### WP33 — Internationalisation foundation (i18n)

Status: WP33a done in v26.10.16.4 (Python: catalogs, `messages.t`, error shape,
speechmix translator, literals converted); WP33b done in v26.10.16.12
(`ui/i18n.js`, `GET /api/locales/<lang>`, AppleLanguages, UI scans; the
language setting's screen waits for WP27). **Split in two**, so no
WP writes untranslated text:
- **WP33a** (Python: catalogs, `messages.t`, API error shape, speechmix
  translator, converting today's literal messages in `ops`, `media`,
  `transcribe` and `analysis`). Needs WP0. Haiku 5.5. **Before WP29.**
- **WP33b** (UI: `ui/i18n.js`, `Intl` formatting, key names, the language
  setting, the UI literal-text check). Needs WP3 and WP33a. Sonnet 5.5.
  **Before WP4.**

English is the source language; Finnish is complete from day one.

Left over from WP33a, done in WP33b: on macOS a Terminal session usually
has `LANG=en_US.UTF-8` even when the system language is Finnish, so
`messages.default_language()` should read the system's language list (`defaults read -g
AppleLanguages`) before `LANG`. And the `ast` check covers raised exceptions
only; returned user-facing text is checked by review.

- **One catalog for both sides:** `src/kuulas/locales/en.json` and `fi.json`.
  Keys look like `edit.split.label` and `error.media.missing`, and values
  use `{name}` placeholders. Plurals are objects of
  CLDR categories, e.g. `{"one": "{count} clip", "other": "{count} clips"}`.
  Python reads the files directly; the UI loads `GET /api/locales/<lang>`.
- **Python:** `kuulas.messages.t(key, **values)`, modelled on
  `speechmix.messages`. It never raises: an unknown key or a missing value
  falls back to English, then to the key itself, because messages are made on
  error paths. API errors return `{"error": {"key", "params", "text"}}`, with
  `text` in the session's language.
- **speechmix's messages too:** kuulas registers its translator with
  `speechmix.set_translator`, and kuulas's `fi.json` carries the Finnish of
  speechmix's keys (`speechmix.messages.FALLBACK`), so pipeline errors
  appear in Finnish. A test fails when speechmix adds a key that kuulas has
  not translated. Long term those Finnish strings belong in speechmix itself
  (autoraffkat's `i18n.py` has them too); note it for the podcast repo.
- **UI:** `ui/i18n.js` with `t(key, values)`, plural rules from
  `Intl.PluralRules`, and number, date and time formatting through `Intl`,
  following the UI language:
  - decimal comma in Finnish: "−2,5 dB", "12:34,567";
  - absolute times in Helsinki time with the zone named (the owner's rule):
    "19.45 (Helsinki)" in Finnish, "7:45 pm Helsinki" in English;
  - key names per platform and language: ⌘ on a Mac, Ctrl elsewhere;
    "Välilyönti" / "Space".
- **Language setting:** defaults to the OS or browser language, falls back
  to English, and is changeable in settings (WP27) without a reload.
- **Not translated:** recorded content. A transcript's language is a
  property of the media (Whisper's language), not of the UI.
- **Checks** (tests, so lint-strength):
  - `en` and `fi` have the same keys and the same placeholders in each value;
  - every `t("…")` key used in `src/` and `ui/` exists in `en.json`;
  - no UI module assigns a string literal containing letters to
    `textContent`, `innerHTML`, `title`, `aria-label` or `placeholder`, and
    no Python module raises or returns a user-facing message without `t()`
    (scan with `ast`).

Tests first: `test_catalogs_have_identical_keys_and_placeholders`,
`test_unknown_key_falls_back_to_english_then_key`,
`test_missing_value_never_raises`, `test_speechmix_messages_are_translated`,
`test_every_used_key_exists`, `test_no_literal_ui_text` (node),
`test_finnish_decimal_comma_and_helsinki_time` (node).

---

### WP34 — Import hardening

Status: done in v26.10.16.9. Decoder timeouts (probe 20 s, decode stall 120 s)
are not measured yet; the 4 GB RF64 path is checked with a sparse file only. Needs WP1. Sonnet 5.5. In M1.

Ground rule 13 for everything that brings audio in (`MediaStore`,
`Session.import_media`):
- Probe before decoding (soundfile or ffprobe) with a timeout; decode with a
  timeout; kill a hung decoder.
- Import what decodes: a truncated or damaged file comes in as far as it
  goes, marked partial ("41:03 of 58:00") with a warning.
- One bad file never fails a batch; the report names each failure and why.
- Free-space check before decoding (estimate from duration and channels);
  a full disk mid-import removes the partial file and says how much space is
  needed.
- More than two channels: downmix to stereo with a warning (choosing
  channels is a later option). 32-bit float, VBR MP3 and other formats
  without exact seeking are decoded fully to FLAC. A video without audio, an
  empty file, or a silent file is refused or flagged with a clear message.
  BWF time references outside a sane range (more than 24 h) are ignored
  with a warning. RF64 WAVs over 4 GB work.
- A source on a drive that disappears mid-import: the partial file is
  removed and the error names the drive.
Fault-injection fixtures in `tests/fixtures/broken/`: truncated WAV, garbage
header, zero-length, MP3 with junk in the middle, video without audio,
6-channel WAV, nonsense BWF time.

---

### WP35 — Remembered settings, quick actions, view memory

Status: **owner 2026-10-19: counts as done for M1; the remaining parts (panel sizes together with per-dialog last values) are one task in M2.** First version done in v26.10.18.24 (view memory per project, user-preference helper, Recent commands, reset command); panel sizes (no resizable panels yet) and per-dialog last values open.

- **Where things are remembered** (ground rule 16): user settings
  (`platformdirs` user config dir: `~/Library/Application Support/kuulas`,
  `%APPDATA%\kuulas`, `~/.config/kuulas`), project settings (WP27), a
  user's view of a project keyed by the manifest `id` in the user config dir
  (close and wide zoom, lane heights, panel sizes, scroll, current track,
  follow mode, last open edit; never in the project folder), per-dialog last
  values (export, import, transcribe, send for review, render, audition, new
  edit from range, consolidate), and per-media choices (transcript language,
  voice condition, chosen plug-in level) in the project.
- **Quick actions:** the plain key runs with the remembered settings;
  Alt + the key, "…" on a button, or "Change…" in the result message opens
  the dialog. The first time (nothing remembered) the dialog opens. Hovering a
  command shows its current defaults ("Mod+E · MP3 128 kbps, mono").
  Presets are commands, bindable to keys.
- **Safety resets on open:** group editing on (with a message if it had been
  off), recording not armed.
- **Helpful messages:** every action reports what it did with Undo and,
  where relevant, Change…; errors say how to fix; first-run hints appear
  once per feature; the palette lists recent commands first and shows keys.
- **Guessed defaults** with no history: mono master for all-mono speech; the
  MP3 bitrate from the master's channels; transcript language detected.

Tests: settings round-trip per scope; a view restored on reopen; quick
action runs without a dialog when settings exist; the safety resets; a
dialog shown twice in a row with identical answers fails a UI test.

---

### WP36 — Caches per recording

Status: done in v26.10.16.10, except the scrub mix cache (needs WP26, WP31)
(the decoded-chunk cache moved under the budget in v26.10.17.2).
Envelope composition is exact on a 60-frame grid; after a cut at another
frame one hop can be off at a hard edge (95th-percentile error under 0.5 dB,
silence edges within one 20 ms hop). A vanished linked file is noticed at the
next `missing()` check, not on read: the background check must call it. Needs WP1. Sonnet 5.5. Before WP4.

Ground rule 15, concretely:
- **Peak pyramid** at import: min/max per 256, 1024, 4096, 16384 and 65536
  frames, in `caches/peaks/`, keyed by media sha256 and algorithm version.
  Served as binary tiles (`GET /api/peaks/{media}/{level}/{tile}`) with an
  `ETag` of the key and long cache headers, so the browser keeps them.
- **Level envelopes per media** (20 ms hops, as speechmix measures):
  `analysis.track_levels` composes the timeline from cached per-media
  envelopes instead of re-reading audio after each edit. The result equals
  today's (test), and an edit no longer triggers any audio read.
- **Memoized derived views:** timeline words, candidate positions and sync
  partners, keyed by (edit-state hash, transcript revisions).
- **Decoded states:** History keeps the last 64 decoded states in memory,
  so undo and redo never decompress.
- **Scrub mix cache** (WP26) invalidates only the changed ranges of an edit
  (WP31's diff).
- **One memory budget** for all caches (default 2 GB, settable), LRU,
  spilling to `caches/`; hit rates logged.

Tests: an edit causes zero media reads in analysis; the pyramid tile at
each level equals a direct min/max; cache eviction respects the budget;
undo of the last 64 steps does no decompression.

---

### WP37 — Usage extractor (shared by music report, series, changes view)

Status: done in v26.10.16.14. Needs WP30. Sonnet 5.5.

`src/kuulas/usage.py`: from one project state (and material), list every
used stretch of every recording: `Use(media_sha256, from_flicks, to_flicks,
timeline_from, timeline_to, track, role, audible)`, where `audible` is false
under a muted clip or track, or where the track's automation is below
−60 dB. Excerpts (WP20) map back to their original's sha256 and recording
clock. Adjacent uses with gaps under 2 s merge (a parameter).

Consumers: the music report (WP25: the music-role view of an export), the
series usage files (WP38), and the changes view's diff (WP31: the
difference of two states' uses).

Tests: uses of a cut-up clip map to the right recording ranges; muted and
ducked stretches are inaudible; excerpts map to the original; merging across
short gaps; the result is identical for the same state (stable ordering).

Implementation: `src/kuulas/usage.py` exposes `extract(project,
merge_gap=2*FLICKS) -> tuple[Use, ...]`. Automation is split at integer-frame
crossings of −60 dB; the threshold itself remains audible. Excerpt chains map
to their root media hash and sum their recording-clock origins. Ranges merge
only when source and timeline gaps are both below the limit and the track,
role and audibility match. Invalid media references and excerpt cycles raise
translated `UsageError`s.

---

### WP38 — Series: material reused across episodes

Status: open. Needs WP37, WP21, WP20, WP39. Sonnet 5.5.

A **series** is a folder that projects belong to (owner, 2026-10-16):

```
Series name/
  series.json                  name, id, member project ids and paths
  usage/<project id>.json      what that project uses, written only by it
```

- **Files live anywhere** (owner's choice). The series points to recordings
  and does not own them. Recordings are matched by sha256.
- The manifest gets `series: {id, path}`. "Join series…" and "Leave series"
  are commands.
- Each project writes its **own** usage file atomically on every save and on
  close: per edit, the WP37 uses of its current state, and per export the
  uses of that export. One file per project, never a shared database, so two
  machines and a sync folder cannot corrupt each other.
- **Published only when marked** (owner: "surely this is the final export"
  never is): an export becomes *published* when the user marks it so
  (command "Mark as published…", and unmark). Until then its uses count as
  draft.
- **Badges, never dialogs:** a clip whose recording range is used by another
  project shows "also in Ep 3 (published v2)"; hover lists where. Bringing
  material in (paste, bin, import) shows the same note inline.
- **Series view:** each recording as a bar with the stretches used per
  episode coloured (published or draft) and unused material visible; click
  to open that episode at that spot. Transcript search across the series
  with usage marks.
- **Season music report:** WP25 across all episodes of the series.
- Music reuse ("this track is also in Ep 2") uses the same badges.

Tests: usage files are written atomically and only by their own project; a
closed project's uses are visible to an open one; published vs draft; an
excerpt counts as a use of its original; two machines writing their own
files never conflict.

---

### WP39 — Portable projects: different paths on every machine

Status: done in v26.10.16.14 (resolver, media folders, learned rewrites, single-file relink; docs/FORMAT.md updated; schema v3; not tried across two real machines). Needs WP29. Sonnet 5.5. Before WP32 and WP38.

User A works on a project, hands it to user B, whose paths differ; it must
still work (owner, 2026-10-16).

- Each linked media row stores, besides the absolute path, the path
  **relative to the project package** and **relative to the series folder**
  (if any) (docs/FORMAT.md, "Portability").
- **Resolving a missing file** tries, in order: relative to the project;
  relative to the series folder; the user's **media folders** (a per-user
  setting, e.g. `~/Dropbox/Kapina`), searched by sha256 with a size
  prefilter; then remembered paths. A file counts only if its content
  hash matches.
- **Relink once, everything follows:** when the user points to one missing
  file, kuulas learns the path rewrite (e.g. `/Volumes/Raid/Kapina` →
  `~/Dropbox/Kapina`), applies it to all other missing files, verifies each
  by hash, and remembers the rewrite per user.
- On open, the resolution runs in the background; clips that are still
  missing are drawn offline, and one message offers "Find missing files…".

Tests: a project copied to another root with a different absolute path
opens with all media found relatively; media folders are searched by hash;
one relink fixes the rest through the learned rewrite; a same-named file
with different content is never used.

---

### WP40 — Long history stays fast

Status: first step done in v26.10.17.4 (paged history, scale tests); the History panel waits for WP4. Needs WP29, WP8. Sonnet 5.5.

Owner, 2026-10-16: disk space is not a worry; performance is. Keep every
step forever, and make history length irrelevant to speed:
- Budgets, tested on a generated 5,000-step history: open under 1 s; undo
  and redo constant time; a history-panel page (paged SQL, windowed tree
  layout) under 50 ms; an edit's cost independent of history length.
- **Incremental backups:** since states are immutable and content-addressed,
  a backup appends only new rows to the backup database; it runs as a
  low-priority job, never while playing or editing; a full snapshot on close.
- **Thinning is a safety valve only:** it runs only if one of the budgets
  above is measured to fail. It then follows FORMAT.md's restic-style rule:
  every step for the last 14 days of working time, then one per hour of work,
  then one per working day. It never thins versions, exports, review copies,
  session markers, branch tips or material steps, and it always backs up
  first.

---

### WP41 — People, interviews, who speaks (data model)

Status: done in v26.10.16.13. Usage marks on passages wait for WP37/WP38. Delete commands for people and interviews: v26.10.17.2. Needs WP30. Sonnet 5.5. **Before WP7 and WP9**, so transcripts
are linked to people from the first one (owner, 2026-10-16).

Build docs/FORMAT.md "People, interviews and bits" for people, interviews,
`media.person`, the speaker-label map and `person` on stored words (bits are
WP42). Session commands: create and edit people and interviews; assign a
file's person; map speaker labels to people; import offers "this is one
interview" for files imported together (defaults from WP1's sync group).
Series storage: one JSON file per item, atomic writes, conflict copies
detected. Queries: `passages(person)` returns every transcript passage by a
person across the project or series, with recording ranges, ready for the
WP38 usage marks. All material steps are undoable. Messages in en and fi.

Tests: a mic file's words carry its person; a mix's labels map to people,
and remapping changes no stored word text; one interview links three files
from different recorders; series items survive two writers editing different
items; a conflicted item is reported; passages by person span projects in a
series.

---

### WP42 — Bits and the index-card view

Status: open. Needs WP41, WP38, WP20, WP4, WP7. Sonnet 5.5. Phase 3.

Scrivener-style planning across a series (owner, 2026-10-16):
- **Bits** (docs/FORMAT.md) are made from a transcript selection ("Make
  bit", key K in the transcript), from a cut candidate, or by hand. Each has a
  title, summary, people, tags, status and colour.
- **Card view:** one column per episode (edit) plus an "unplaced" column.
  Drag a card into an episode to add it to that episode's outline; the order
  of cards is the outline. Keyboard: arrows move between cards, Mod+arrows
  move a card, Enter opens it, Space plays it.
- **Assemble:** builds or updates the episode's timeline from its outline,
  as clips with 2 s handles, using WP20's paste machinery. Cards already
  placed are not duplicated, and the result is one undoable step.
- **Person view:** everything a person said across the series
  (`passages(person)`), with usage marks (WP38). Select and press K to make a
  bit, or drag it to an episode column.
- Cards show their usage ("used in Ep 3, published v2").

Tests: a bit covers every mic of its interview; assembling twice adds
nothing new; card moves are undoable; the person view lists passages across
projects with correct usage marks.

---

### WP43 — Narration placeholders

Status: first version done in v26.10.18.22 (placeholders in the edit state, ops, replace with a take, script export, export warning, T key and prompt); the "to record" row in the transcript and an in-app recorder open. Needs WP4, WP5, WP7. Sonnet 5.5. Phase 2. The data model
part (a placeholder clip kind) can land with WP41 or earlier.

Script text for narration that has not been recorded yet (owner, 2026-10-16):
- **Model:** a clip with `kind="placeholder"`, no media, and `text`,
  `narrator` (a person, WP41), `wpm` (speaking rate) and `length`. The
  length is estimated from the text at the narrator's rate (default about
  2.3 words per second, to measure on the owner's own narration) until the
  user drags it. Placeholders live on a narration track and obey the
  edit-target rule; the mixer plays them as silence.
- **Keys:** T inserts a placeholder at the playhead and opens its text;
  Alt+T previews it with the system's speech voice (macOS `say`, Windows
  SAPI via the standard OS API), never exported.
- **Transcript:** placeholder text appears inline, in italics, marked "to
  record", so the episode reads as a script.
- **Recording it:**
  - "Export narration script": placeholders in order, with the line
    before and after for context;
  - in record mode (WP12) the next placeholder's text shows on screen, and
    the take replaces it;
  - importing with a placeholder selected replaces it.

  Replacing adjusts the timeline to the real length, as one undoable
  time-shifting edit.
- **Cards:** narration cards in WP42's outline.
- **Export guard:** unrecorded placeholders are reported before export
  ("3 narration placeholders not recorded · Export anyway · Show them").

Tests: estimated length from text and rate; a placeholder plays silence;
replacing with a take ripples the later material by the difference, on the
group's tracks; the script export lists placeholders in order with context;
the export guard counts unrecorded placeholders.

---

### WP44 — Auto-Silence as merged gate ranges

Status: the original merged-gate implementation shipped in v26.10.18.5–.7.
Its per-track storage policy was superseded by the owner update below on
2026-10-24; `Track.gate` remains only for older projects and legacy edits.

**Owner update 2026-10-24:** Auto-Silence ranges now belong to the clips they
were measured on, in source frames, so moving a different clip into the same
timeline area does not mute it. Ranges remain implicit until the user changes
one; M and edge dragging materialize only that portion as an ordinary clip.
In v26.10.24.3 both audible openings and closed stretches are portion targets;
materialized clips leave their parent group and stay exempt from later
Auto-Silence runs. Double-click remains reserved for envelope and other
specialized actions, with no clip-body mute binding.
Legacy `Track.gate` remains readable. Transcript follow unlocks on manual
scroll during playback and stays unlocked until Follow is pressed. The Follow
button stands in the transcript's heading row at all times, pressed while it
follows (owner 2026-12-17). Clip borders
use a neutral token independent of waveform color.

**Problem.** `analysis.auto_silence` calls `ops.mute_ranges` for every closed
stretch, and each call splits the clip. A 1-hour 4-mic conversation gives
thousands of pieces (an estimate: 5,000 to 10,000; measured 69 ms to pack a state
at 8,000 pieces, over the 50 ms edit budget, and about 119 KB per history step).

**Original rule (historical).** The measurement stayed fine (hop by hop, every mic against the others,
bleed included). The result is **merged**:
1. In `silence_ranges`, after combining "no talk" with the ducked (bleed) mask,
   close every open stretch shorter than `MIN_OPEN_S` (start with 0.4 s) and drop
   every closed stretch shorter than `MIN_CLOSED_S` (start with 0.3 s). Constants
   live next to `OPEN_BEFORE_S`; tune them on the fixtures and write the values
   and the reason in the module.
2. **Store the result as a gate, not as clip pieces:** a new field
   `Track.gate: tuple[tuple[int, int], ...]` (frames, sorted, non-overlapping,
   merged), part of the edit state, so history keeps it. Clips are never split by
   Auto-Silence. `ops.set_gate(p, track_id, ranges)` replaces a track's gate (one
   undo step); `ops.add_gate_range` and `ops.remove_gate_range` merge or split
   correctly (removing a range from the middle of a gate range gives two).
3. The mixer applies the gate with a derived 30 ms ramp at each edge (computed in
   the mixer, not stored), in `_track` and `track_stem`, so playback and export
   agree. `usage.extract`, `music_report`, `transcript.timeline_words`,
   `analysis.track_levels` and the onset/edge points treat gated frames as
   inaudible, as they do for muted clips today.
4. Running Auto-Silence again replaces the track's gate (no pile-up).
5. Old projects: no gate means an empty gate. Old projects that contain
   Auto-Silence clip pieces keep working unchanged. FORMAT.md gets the field
   and a version bump (`min_reader` unchanged: an old reader keeps the field in
   `extra` and ignores the gate, which is audible, so decide with the owner
   whether `min_reader` must go up; flag it, do not guess).
6. UI: gated ranges are drawn as dim bands over the lane (not hatched clips),
   a lane toggle shows or hides them, and clicking a band offers "Open this
   stretch" (`remove_gate_range`).

**Tests, first.** Fragment count on a synthetic 1-hour four-voice conversation
stays under a fixed budget (decide it from the fixtures; the point is orders of
magnitude fewer than one per bleed toggle); packing the state with the gate stays
under 50 ms; export equals the old clip-piece export within the ramp (compare
against `mute_ranges` output on a short fixture); undo restores the previous gate;
re-running does not pile up; a clip edit across a gated range keeps the gate in
time (a ripple delete shifts or trims gate ranges like automation points); the
gate survives save and load; the mixer applies the ramp exactly once.

---

### WP45 — Compare: non-destructive previews and A/B by listening

Status: open, design in progress (owner request 2026-10-17: "various
non-destructive previews and A/B tests; I pretty often want options; I need a
way to quickly compare them by listening"). Needs WP2, WP5; builds on WP24.2
(A/B of tracks and edits), WP18 (candidate preview), WP19e (takes), WP21
(versions), WP10 (voice presets), WP23 (FX layers). Opus for the engine part,
Sonnet for the UI.

One concept, not several: a **comparison** is a scope (a range, a track, the
whole edit) plus two to four **variants**, each a provisional layer on top of
the project, never committed while comparing. Variants: with or without a cut, a
value against its default (see the double-click toggle), two tracks, two takes,
two edits, a history step before and after, a voice preset or an FX layer on or
off, a loudness-matched pair.

- **Engine.** A variant is rendered as an alternative source for the compared
  range; switching keeps the playhead position and crossfades 10 to 30 ms, so a
  flip is click-free. Real-time variants render on the fly; offline-only ones
  (dxRevive, the voice chain) are rendered first and show progress per slot.
- **Level match on by default**, using the `ab_match` gains (O3): a louder
  variant always sounds better, so the trim is applied and shown; switchable off.
- **Blind mode**: slots shuffled and unlabelled until the choice is made.
- **Decision**: "Keep this one" commits that variant as one undoable step and
  discards the rest; Esc discards the comparison and leaves the project
  untouched.
- **Loop**: the compared range by default, plus 2 s each side.
- **Tests, first:** switching preserves the playhead position; no commit happens
  while comparing (the history head does not move); keep commits exactly one
  step; Esc leaves the project byte-identical; the level trim equals
  `match_gains`; blind shuffling is stable within a comparison and hidden labels
  are revealed only after the choice.
- **UI design** is in `docs/design/GUI-DESIGN.md` once the designer has added
  the Compare screen.

---

### WP46 — Clipboard with history

Status: first version done in v26.10.18.11 (entries, history file, paste planning, copy/cut/paste commands and keys, Clipboard tab, sync-group aware insert); a play-preview of an entry, lift-cut and clipboard sharing between windows open (owner request 2026-10-18: "we need an EXTENSIVE clipboard, with
history"). Needs WP1, WP4, WP5. Replaces and extends WP20 (paste without bloat).
Sonnet for the logic, Opus review of the data model.

Cut (X) copies to the clipboard and removes with ripple; Delete (Backspace) is a
soft cut that leaves the gap and never touches the clipboard; Copy (Mod+C) copies
only. Every copy or cut makes a **clipboard entry**: a snapshot of the selected
clips or range across tracks, kept as references (media hash, offset, length,
gain, pan, fades, envelope, the clips' relative layout), never as audio, so it
costs nothing. Entries are kept in a history list (a "Clipboard" panel tab) with
a preview (play it), a name (automatic, editable), pin, delete, and "paste again".
Paste has four forms: insert at the playhead (ripple), overwrite, paste on the
same tracks, paste on the current track. Entries survive restarts, are stored
per user and can be pasted into another open project (media are then linked, see
the selective import from another project). The data model, the 'what is copied
from a sync group' rule (WP19a) and the limits (how many entries, how long) are
decided in the design pass.

---

### WP47 — Panel arrangement

Status: workspaces part 1 built 2026-12-11 (three workspaces with their own layouts, the top bar
switch, Mod+7/8/9, View > Workspace, View > Show transcript, the dragged panel edges); part 2
built 2026-12-11 (each workspace its own toolbar, `WORKSPACE_TOOLBARS` in `ui/toolbar-model.js`,
stored as `toolbar.layout.<workspace>`); dragging a panel tab into another slot open (owner, 2026-10-18: later).

**Workspaces (owner, 2026-12-11).** The owner's work has three phases, and the layout presets are
these, named by the owner: **Materiaalit** (record or import, place and sync clips, trim the
starts and ends so every track has its pieces), **Editointi** (cut and mute inside the clips,
reading the transcript) and **Äänet** (levels, automix, loudness, export). English: Material,
Edit, Sound. Rules:

- Mod+7, 8 and 9 go to one; Mod+D goes round them (`view.next_workspace`, owner 2026-12-26; it was
  Select none, which Escape does).
- A workspace changes what is shown and how big, never what a key or a command does: every
  command works in every workspace.
- Each workspace remembers its own layout per user (`ui/workspace-model.js`, the
  `workspaceLayouts` preference): the side panel shown or hidden, its tab and width, the
  transcript shown or hidden and its height. Defaults: Materiaalit shows the Material tab and a
  small transcript; Editointi the Inspector and a tall transcript; Äänet the Inspector and no
  transcript. What was remembered before workspaces becomes Editointi's start.
- The workspace a project was left in is part of its view memory (WP35, outside the project and
  its history, so switching makes no undo step): the project opens there again. The owner first
  said the project file may remember it; the view memory gives the same on one Mac without
  changing the project's bytes. Carrying it to another Mac would need a project field outside the
  history (not built).
- Switched by hand only (the switch under Play and Record, Mod+7 / Mod+8 / Mod+9, View > Workspace, the
  palette), never automatically.
- Part 2: each workspace has its own toolbar layout, chosen by the user (the owner, 2026-12-11:
  "an essential part"). Buttons still never move unless the user moves them: switching shows
  that workspace's own arrangement, and adding, removing, moving or resetting changes only the
  current workspace's. Defaults, Undo and Redo first in each: Materiaalit Import, Record,
  Transcribe all, Resync range, Split; Editointi Split, Mute, Auto-Silence, Transcribe all,
  Resync range; Äänet Duck the microphones, Duck music, Match loudness, Automix export, Export.
  The arrangement saved before workspaces becomes Editointi's.
- Where the switch is (owner, 2026-12-11, wireframe A of three): three rows under Play and
  Record, full names. In the Mac app the menu is in the Mac's own bar, so the top bar then held
  only the logo; it is gone there and the timeline takes its height. The connection chip and the
  waveform gain chip moved to the status bar. In a browser the top bar stays for the menu.

The original WP47 text: After the density work. Three slots (right
sidebar, bottom dock, optional left sidebar); drag a panel tab into another slot;
layout presets (Editing, Transcript first, Mixing); remembered with the other
settings (WP35). No floating windows in the browser; the desktop wrapper (WP15) may
add them later.

---

### WP48 — Contextual help (from v1) and onboarding (later)

Status: contextual help done in v26.10.18.9 (help panel, F1, six topics, drift tests, on the command registry); more topics, tooltips from label plus hint, Show me revealing hidden controls and onboarding open (owner, 2026-10-18: "we need contextual help from v1 onwards, and an
onboarding process later"). Contextual help is part of the first version; onboarding
comes after. Needs WP4, WP5 (the command registry).

**Contextual help, v1.** Help that knows where you are: the focused panel, the
selected clip or track, the current mode. (1) A help key (`F1` or `?`, remappable)
opens a help panel for the focused thing; (2) every control and command has a
one-line hint (the registry's `hintKey`) and a longer help text, both translated
(English and Finnish) and kept as data files, not in code; (3) the menu and the
status line show hints and shortcuts (WP5); (4) empty states say what to do next
(already in the design); (5) a searchable help index reachable from the Help menu and
the palette; (6) help text can link to the matching setting or command and run it;
(7) the same registry feeds the cheat sheet, so help never drifts from the keys.

**Onboarding, later.** A first-run welcome with a sample project, a short guided tour
that does real edits and can be skipped or replayed, progressive tips tied to the
user's first use of each feature (shown once), and a checklist of the core loop
(import, listen, cut, undo, export). Design and content come after v1.

---

## Rules that come from real Hindenburg complaints (apply everywhere)

1. **Space is always the timeline transport.** No other panel takes Space.
2. **In/out is used only by range commands.** Drag, drop, paste and import
   ignore it.
3. **No level surprises.** Anything that previews audio outside the mix plays
   loudness-matched, never louder than the programme.
4. **Copying a clip never copies more audio than it uses** (WP20).
5. **Lining up files that share no clock is the app's job** (WP16), not the
   editor's eyes and hands.

---

## Things an implementer is likely to get wrong

- Using seconds in the model. Frames only.
- Committing on every mouse-move. Use `coalesce` for drags that should undo as
  one step, or commit once on mouse-up.
- Taking `session.lock` or doing file I/O in the audio callback.
- Writing directly to the final file name. Write `.partial`, then rename.
- "Fixing" a failing test by changing what it checks.
- Copying a speechmix constant's value instead of importing the name.
- Skipping a test when a tool (ffmpeg) is missing. Let it fail; ffmpeg is a
  requirement (`brew install ffmpeg`, `winget install ffmpeg`).
- Treating file names as identity. Use the SHA-256 media id.
- Adding a crossfade to a plain split. Crossfades are only for ripple joins of
  non-adjacent audio (`ops._crossfade`).

### WP49 — Loudness monitoring with a target per track

Status: backend done in v26.10.18.31 (`Track.target_lufs`, role defaults, `loudness_curve`, `/api/loudness-curve`); UI open, and the UI still sends an explicit -16 to Match loudness (`DEFAULT_LOUDNESS_LUFS` in `ui/loudness-commands.js`, `matchLoudness` in `ui/app.js`: change it to use the track target). Needs WP22 (roles), WP4 (editor UI),
the density work.

Owner: "in the best possible version, the tracks would know what their target
LUFS level is, and they would display that as well. So you could eyeball the
levels." And: since speechmix mixes offline and automatically, live VU meters
are not very useful, but some visual monitoring still is.

So this is **monitoring from analysis, not live metering**: nothing new runs in
the audio callback.

- **Data:** short-term loudness (3 s windows, 1 s hop) per track and for the
  whole mix, computed by the analysis step (like `analysis.track_levels`),
  cached by content, recomputed in the background after an edit or a change
  of the mix. Plus the programme's integrated LUFS and true peak.
- **Target:** `Track.target_lufs` (float or None) in edit state, set in the
  inspector; role defaults: speech −19, music −23 (under speech), narration −19.
  Format addition: `min_reader` rule as for any new optional field. The same
  number is what "match loudness" aims at.
- **UI:** a thin loudness curve on each track lane against a line at the target;
  stretches beyond ±3 LU of the target are tinted (inside ±2 quiet). Active
  clips under the cursor are highlighted. The playhead reads the same curve
  (a number beside the cursor), and the transport bar shows the programme's
  integrated LUFS and true peak. Colours and animation from the visual grammar.
- **Tests first:** windowed loudness of a known signal, cache key follows the
  content, target round trips through save and undo, role defaults, tick and
  tint maths (pure JS).

---

### WP50 — Loop playback

Status: done in v26.10.18.40 (engine, play request `loop` field, toggle on Mod+U since Mod+L is Automix, ruler shading, remembered per project); open: the candidate preview and A/B audition do not use it yet. Not heard on a real device. Engine part first (Sonnet 5.5, small), UI after
the density work. Needs the engine skip list (done) and WP4.

Owner: "we need loop playback option". Nothing loops today: `Engine.play(at, until, ...)`
plays once.

- **Engine:** `Engine.play(..., loop=(start, end))` wraps from `end` back to `start`
  without a gap: the same 15 ms equal-power crossfade as a skip, no click, no
  allocation in the callback (the wrap is a skip entry whose target is earlier; check
  that the playplan handles a backward skip). The loop respects the skip list and
  soft cuts, so a loop over a cut plays what the edit would sound like. Changing the
  loop range or ending the loop while playing takes effect at the next wrap, never
  mid-block. `Engine.status()` reports `loop` so the UI can draw it.
- **Which range loops:** the in/out marks if both are set, else the selection, else the
  selected clip, else nothing (the toggle is unavailable, shown greyed in the menu).
- **UI:** a loop toggle in the transport (a button and the Transport menu), default key
  Mod+L (customisable; L alone stays shuttle forward), the loop range shaded on the
  ruler while on, and the choice remembered per project with the view memory (WP35).
- **Reuse:** the candidate preview (Shift+Space) and the A/B audition (WP23) loop their
  compared range plus 2 s each side with this same mechanism.
- **Tests first:** wrap lands on the sample after `end` maps to `start`; crossfade
  length 15 ms; loop over a skip plays the skipped version; ending the loop at the
  next wrap; backward skip in `playplan`; status reports the loop; no I/O in the
  callback (reuse the existing engine tests' fake output).

---

### WP51 — Status tracking (ready for review, reviewed, needs fixes)

Status: open (owner request 2026-10-18; later in the plan, after the review round trip's design
is settled). Related to the "episode ready" metadata discussion.

Owner: "this file is ready for review, this file has been reviewed, this file needs fixes,
whatever. Probably kind of free form because people will have different workflows, but let's
be opinionated and offer some defaults."

- **What has a status:** each edit (version, WP21) of a project: a single current status plus a
  short history (status, time in UTC, who, optional note). Not per clip; not per media file.
- **Default list (opinionated, ordered):** Draft · Ready for review · In review · Needs fixes ·
  Reviewed · Approved · Published. Free form: the list is per user in settings (rename, add,
  remove, reorder, colour); a status is stored by its label so a project opened elsewhere
  still shows it, and an unknown label is shown as a plain chip. Each status may be marked
  "done" (done statuses do not nag in the launcher).
- **Where it shows:** a chip in the toolbar next to the project name (click to change, a small
  menu with the list and a note field); in the launcher's recent list (chip and filter by
  status); in the versions list (WP21) and the History panel; in the exported hand-off
  summary; a palette command "Set status…" and keys unbound by default.
- **Changing it is metadata, not an edit:** it never makes an undo step and never changes the
  audio, but it is recorded in the status history and survives save/reopen.
- **Ties to the review round trip (WP32):** "Send for review" sets Ready for review (or the
  list's equivalent) and a received copy with changes sets Needs fixes; both only suggest the
  change with one click to accept, never silently.
- **Storage:** `status` and `status_history` in edit state (or the project manifest if it is
  per project; decide with WP21 and write the choice in docs/FORMAT.md); optional keys, so no
  `min_reader` raise.
- **Tests first:** default list and ordering; set status adds a history entry with UTC time;
  changing status is not an undo step; unknown label round trips; launcher filter by status;
  settings rename keeps old projects readable.

---

### WP52 — Display scale, zoom by dragging, and a remote control for testing

Status: open (owner requests 2026-10-18, from using the app on a real session). Three small parts.

- **Track role editable and no "stereo means music" guess (in progress, Sonnet):** the inspector gets
  a role select; the import stops marking stereo files as music. (A stereo speech file drew as a
  small linear music waveform.)
- **Waveform display scale:** the lane height shows the track's true level by default. Add View ▸
  Waveform scale: *True level* (today), *Each track normalised* (the lane's loudest peak, or the
  99th percentile so one click does not squash it, fills the lane, computed from the peak data
  already cached) and *All tracks to the loudest*. The mode is remembered per project with the
  view memory (WP35). A track normalised this way shows a small "×N" or "+N dB" label so the
  display is never mistaken for true level. Pure JS for the scale factor (tested alone).
- **Zoom to a dragged range:** a drag on the ruler zooms to that range on release (a band shows
  while dragging; a plain click still moves the playhead). Esc cancels. Also reachable as
  "Zoom to range" in the palette. (F fits the selection already; the overview box drags the view.)
- **Remote control for testing and debugging:** `kuulas ctl <project> <command> [json args]` sends
  an editor command to the already running window, and the window updates live. The server already
  has the command API; add a discovery file in the project folder (port and a per-run token in a
  user-only file, never printed), a CLI that reads it and posts the command, and make the UI
  refresh when the head moves from outside (the history head id changes: reload state).
  Localhost only. Useful for debugging, scripted demos and agents; low priority, so last.
- **Tests first:** the scale factors (peak and percentile, silent track, clipping), ruler drag
  range maths (reversed drag, tiny drag ignored), discovery file permissions and token check,
  a command from the CLI changes the open session and bumps the head.

---

### WP53 — Scriptability and machine access (late; owner, 2026-10-18)

Status: steps 1 and 2 built 2026-10-26: `GET /api/commands` (`src/kuulas/command_catalog.py`), the catalogue of every edit and session command, with a test that fails when one is missing; `docs/SCRIPTING.md` and the tested example `scripts/examples/remove_fillers.py` (`tests/test_example_remove_fillers.py`). The rest (`kuulas ctl`, `kuulas run`, an MCP server) is open, late in the roadmap. The owner does not need it to control the GUI: an agent changes the session, and the person opens it and adjusts. Owner: kuulas must be fully legible to programs (an MCP server
or some later tool), and scriptable like Reaper: for example a script that removes all "um"s from
the transcript, with **no LLM involved**, just a set of commands run in order. No scripting
language yet; the requirement is that the app makes it possible to build one later.

Rules that keep it possible (apply to all work from now on):
- **Every GUI action is a command with a name and JSON arguments** in the session's command table
  (`OPS` and the session commands), reachable over HTTP; the UI holds no editing logic of its own
  beyond building the arguments. A new feature that only works by clicking is a bug.
- **A catalogue:** `GET /api/commands` lists every command: name, argument schema (names, types,
  defaults), what it returns, whether it edits the project (one undo step) or reads, and a one-line
  summary from the catalogs. A test fails when a command exists without an entry. OpenAPI for the
  HTTP routes stays generated by FastAPI.
- **Headless use:** a script can open a project folder with `Session(folder)` and call the same
  commands without a server or a window; `docs/SCRIPTING.md` explains it, including the project
  lock (read-only when a window has it open) and that every command is undoable.
- **A tested example as the spec:** `scripts/examples/remove_fillers.py` opens a project, finds the
  filler words in the transcript (the words list, `transcript_find`) and removes them with the
  word-delete command; its test runs it on a fixture project.
- **Later:** `kuulas ctl` (WP52) drives a window that is already open; a `kuulas run <script>`; an MCP
  server wrapping the same catalogue (list commands, call a command, read the transcript and the
  project), read-only by default.

---

### WP54 — Selection that serves double duty (owner, 2026-10-18)

Status: open; first version in the first build (Sonnet). Owner: "select this range on all channels; select
the clips that have been touched; select all clips from here forward ... many of these are keyboard
only in Hindenburg, but someone could easily click ... Cmd-click one clip on each track, then press a key
to select everything following those clips. So we need a selection that serves double duty."

The model: three views of "the thing I am about to edit" that convert into each other, so every
command can use whichever the user made:
- **Clips** (a set of clip ids), **range** (the in/out marks, plus `rangeTracks`: which lanes), and
  **words** (transcript selection). For edit commands the target is: the range if marks are set, else
  the span of the selected clips, as today (`selectionSpan`); this stays.
- **Conversions (commands, Edit > Select and the palette):**
  - `select.range_all_tracks`: the in/out range applies to every track (`rangeTracks` = all);
  - `select.clips_in_range`: select every clip the range touches on its tracks;
  - `select.range_from_clips`: set the in/out marks to the span of the selected clips;
  - `select.forward`: from the playhead (or the range end), select every clip that ends after it, on the
    selected tracks or on all tracks when none is selected;
  - `select.forward_from_clips`: for each track holding a selected clip, add every later clip on that track;
    with Shift: on all tracks, from the earliest selected clip's start;
  - `select.invert`, and `select.none` (Esc when nothing else uses it).
- **Mouse:** **Mod+click** toggles a clip in or out of the selection (Shift+click keeps adding a range of
  clips, as today); a drag in the lanes marks a range (done).
- **Always visible:** the status bar readout shows the selection in its own terms: "3 clips · 4:12-9:50 ·
  5:38" (clips count, span, length) beside In/Out/Length; the lanes shade selected clips and the range.
- **Keys:** proposed, remappable: select.forward Alt+Mod+ArrowRight? (check collisions) ... decided by the
  job against the keymap collision test; all commands unbound-by-default are acceptable if no key is free.
- **Tests first:** each conversion as a pure function over the project (several tracks, overlap at the edges,
  muted clips, an empty result), the Mod+click toggle, readout text.

---

### WP55 — A packaged app people can install (owner, 2026-10-18: M2, M3 at the latest, "to get more eyes on the app")

Status: open; in milestone M2. Needs: speechmix and nhsx published as real packages (owner decided: not a
private git dependency), the `PODCAST_READ_TOKEN` CI secret until then, the app icons (done).

- **First step, no signing:** a CI job builds a macOS `.app` (and a zipped `.dmg`) on every version tag:
  Python, the web UI, ffmpeg and the audio libraries bundled (PyInstaller or py2app; pick by trying both
  on the desktop wrapper, WP15), the dock icon and name "kuulas" instead of "Python", attached to a
  GitHub release. For the owner and a few testers; right-click Open on first launch.
- **Then:** Windows (`.exe` or MSI via the same tool) and Linux (AppImage), built by the same workflow, so
  the three-platform CI finally has something to ship.
- **Signing and notarising** (Apple developer account; certificates as GitHub secrets, never in the
  repo) before wider testers: no "cannot be opened" warning. Auto-update later (Sparkle-style), not now.
- **The `.kuulas` file type (owner, 2026-10-18):** register it so double-clicking opens the app. A project is a
  folder, so on macOS it is declared as a *package* document type in the app's Info.plist (a UTI
  conforming to `com.apple.package`, `LSTypeIsPackage`, the app icon as the document icon), which makes
  Finder show the folder as one file. Windows and Linux cannot make a folder double-clickable the same
  way: the installer registers the extension for a project *file* form (a small `.kuulas` launcher file
  pointing at the folder, or a zip form: decide with WP29/WP20 hand-off copies) and "Open project…" always
  works. Also register the app as the opener for `.nhsx`? No: only an Import command, never a default handler.
- **Beta channel notes:** a visible version number and build date in Help > About, a "Copy diagnostics"
  button (version, OS, audio device, last errors) so testers' reports are useful, crash logs written to
  the per-user folder, and the `--debug` playback numbers included in the diagnostics.
- **Tests:** the bundle starts, opens a fixture project and exports one second of audio in CI on each
  platform; the bundle contains no absolute path to the build machine.

---

---

### WP56 — Cut like a tape editor: mouth noises, breaths, syllable-aware edges (late; owner, 2026-10-18)

Status: **uhms from the audio built 2026-12-23** (`filled_pauses.py`, `filled_pause_worker.py`); the rest
open, late. The owner approved a machine-learning model for uhms on 2026-12-23, as an exception to the
rule below: a word is needed to find a filler by rule, and transcription engines leave most uhms out.
Prior art and what was measured are in the module's docstring. Next level of the "jump to transient" idea (WP19i): the editor looks at the waveform
the way an experienced tape cutter does.

What the owner wants, as rules the tool can apply or suggest (never silently):
- **Remove small noises:** lip smacks, clicks, throat sounds and other short non-speech events, found
  from the audio, offered as cut candidates (WP18) with a reason ("lip smack").
- **Fillers** (um, er): from the transcript words and the audio, offered as candidates.
- **Keep breaths.** Silence around a breath is trimmed, the breath is kept: speech, silence, breath: drop
  the silence before the breath; breath, then a pause: keep the breath, drop the pause. A breath is never
  cut out by a gap-closing edit unless the owner asks.
- **Cut at syllable edges.** When a cut removes more than a few syllables, its start and end are moved
  (suggested, shown, one key to accept) to word or syllable boundaries from the transcript, and to a
  nearby zero crossing or low-energy point so there is no click.

Build order: (1) event detection in the audio (silence, breath, click/smack by short-time energy,
spectral flatness and duration; tested on real recordings the owner marks), (2) the rules above as pure
planning functions over words plus events, producing candidate cuts, (3) UI: candidates with reasons,
Tab between them, accept, reject. Prior art to search first, as always: breath and mouth-noise removal
in iZotope RX, Descript, Hindenburg, Auphonic, Adobe Podcast, open-source VAD and breath detectors.
No machine-learning model unless a rule-based detector measurably fails on real material (uhms: see Status).
Needs: WP18 (cut candidates), WP19i (transient stops), real marked recordings from the owner.

---

### WP57 — The waveform shows gain, and shows clipping (owner, 2026-10-18)

Status: built in v26.10.18.66 (not seen by eye; bus gain and master not included, the inspector's gain field is not tinted). Two requests:
1. **Waveform size reflects the channel gain setting.** The drawn waveform is scaled by clip gain, the
   clip's envelope and the track gain (`ui/gain-scale.js`), so turning a track up makes its waveform taller. Pan and mute do not change the size.
2. **Clipping is marked visually, in red.** Where the level after clip gain, envelope and track gain would
   pass full scale (0 dBFS; the limit to be a setting, default -0.1 dBFS), that stretch of the waveform is
   drawn red. Computed from the cached peak pyramid (WP36), so it costs nothing at draw time. A tooltip or
   a status line says how far over ("+2.1 dB over"). Bus gain and master are shown the same way later.
Needs WP36 (peak caches) and WP4.

---

### WP58 — Selects: a second edit in the same project (owner, 2026-10-18; last on the feature list)

Status: open, last. The clean way to make selects: one project holds the interview tape plus a second edit
called "Selects" that shares the same recordings. While listening the owner marks bits (from the transcript
with one key, or a range), each with a note and a colour; a list view orders them; a bit is pulled into
the story edit and remembers where it came from. Builds on WP21 (several edits in one project), WP17 (the
clip bin) and WP42 (bits as index cards). Until then the pinned clipboard entries are the stopgap.

---

### WP59 — Hardening: fuzzing and a security review (owner, 2026-10-18)

**Design reference: `docs/SECURITY.md`** (goals, threat model, practices, what is built and the ordered open list). Hand that file to the reviewing agent.

Status: open, after the first edits are done (not during the episode work). The owner suggested asking the
strongest model (Fable) to fuzz the inputs and do basic hardening. Scope:
- **Untrusted files:** WAV/FLAC/MP3 decoding and ffmpeg arguments, `.nhsx` import, a damaged `.kuulas`
  folder (corrupt SQLite, manifest, `locks/`, `resume.json`, view-memory and clipboard history files),
  imported keymap files. Property-based tests (Hypothesis) and a corpus of mutated files; the rule is
  "an error message, never a crash or a hang, never a changed project".
- **The local web server:** it binds to 127.0.0.1 but any web page in the owner's browser can send
  requests to it. Check Host/Origin handling (DNS rebinding, cross-site POSTs to `/api/command`, `/api/edit`,
  export and upload routes), path traversal in every route that takes a path or a file name, and the
  desktop bridge methods.
- **Command arguments:** random types and values into every op in `OPS` (the JSON arguments of
  `/api/command`), and into the UI's pure planners.
- **Exports:** file names, destination folders, overwriting, partial files on failure.
Output: a report, failing tests turned into regression tests, small fixes; bigger findings into this plan.

### WP60 — Smooth speaker changes: automatic crossfades (owner, 2026-10-18)

Status: open, proposal. When the speaker changes, either the switch is hard and exactly timed, or the next
speaker fades in under the previous one and the previous fades out under the next. Smart rules from the
transcript's speaker turns (`speaker_turns`, `talk_share`) and the gaps between words (`gap_kinds`):
a gap longer than about 0.5 s gets no overlap (just short fades at the cut); a short gap gets an
equal-power crossfade around the gap's middle that never starts inside a word; real overlap (talk-over)
keeps both at full level. Offered as candidates the owner accepts one by one or all at once ("semiautomatic"),
written as clip fades and gate ramps (WP44), so it stays editable. The automixer (speechmix) may do part of this at export; decide
with the podcast repo where each belongs.

---

### WP61 — Quick Look and Finder support for `.kuulas` projects on the Mac (owner, 2026-10-18)

Status: open, after WP55 (the packaged app). Needs the app bundle, because Quick Look previews and
thumbnails come from extensions inside an installed app that also declares the `.kuulas` document type
(the package UTI, planned in WP55). Scope: a Quick Look preview extension (space bar on a project in Finder
shows the project name, length, tracks with their names and kinds, markers, the "left off" position, the
last edit time and, from `resume.json` and the manifest, no audio), a thumbnail (the kuulas icon with the
project's duration), and a Spotlight metadata importer so projects are findable by name and speaker. All
read-only on the project folder (no lock taken), and cheap: only the manifest, `resume.json` and the track
list, never the media. Windows and Linux have no equivalent now.

---

### WP62 — Terminology pass (owner, 2026-10-18)

Status: open; the glossary draft is `docs/GLOSSARY.md`. The owner noticed near-synonyms for the editing
verbs (mute, delete, soft delete, remove). One word per meaning across menus, hints, toasts, help and docs,
in both languages, Hindenburg's Finnish words used where the owner knows them. Steps are in the glossary.

---

### Rule: one clip per moment per track (owner, 2026-10-18)

There are no layers on a track: each moment on a track holds at most one clip. Moving or nudging a clip over
others overwrites what is under it (the others are trimmed, split around it or removed when covered; the
audio under a trimmed edge stays put and the whole move is one undo step). Old projects that already hold
overlaps are left alone. **Alternative takes** (WP19e: several takes of one narration) are a different,
modal thing: a take stack at one place with one take active, never overlapping clips.

---

### WP63 — Aligning by eye: a real ghost while moving and smart guide lines (owner, 2026-10-18)

Status: part 1 (the ghost waveform) built in v26.10.18.70, not seen by eye. Part 2 built 2026-12-15
(`ui/move-guides.js`, drawn by `ui/timeline.js`), not seen by the owner: speech edges on speech tracks
(Auto-Silence and the gate, WP44) snap and draw fading guide lines, and the ruler shows the pause before the
moved speech, "= 0,42 s" on both sides when it sits exactly between. Differences from the text below: Alt
(not Cmd) turns snapping off, as for every move since WP6, because Cmd adds the automation targets; and the
equal-gaps badge measures the moved speech against the speech before and after it, not any two edges.
Trimming is not covered yet. Two parts, both for moving a clip (and later trimming):
1. **The ghost shows the clip's waveform,** not only its outline: while dragging, the moved clip's real
   waveform is drawn (semi-transparent) in its new place, from the cached peak tiles (WP36), so the owner can
   line up waveforms.
2. **Guide lines and snapping, Photoshop-style.** The owner often eyeballs the change from speaker A to
   speaker B by looking at where A's waveform dies down and B's starts. While a clip is dragged:
   - Each track offers its **activity edges**: where speech starts and ends (from the gate ranges (WP44) or
     `silence_runs` over the loudness series; for the moved clip, its own edges at the new position).
   - A **vertical guide line** through every other track appears **only when an edge of the moved clip is
     close to an edge elsewhere** (within about 40 px; it fades in as the distance shrinks, so nothing
     clutters the screen while far away), and gets stronger when the edges are within the snap distance.
     Only the nearest edge per moved edge, and at most two lines at once (owner 2026-12-17: with
     Auto-Silence every pause is an edge, and a dozen lines was too much).
   - **Snapping** within 8 px (`ui/snap.js`, T44, is the pure logic) to those edges, clip borders, the
     playhead and the in/out marks; hold Cmd to disable snapping (as the spec says).
   - A **measurement badge** when the moved clip's start sits exactly between two edges (equal gaps), and the
     gap length ("0,42 s") between the edge of speaker A and the start of speaker B, so the owner can judge
     the pause between speakers.
   - Everything is display only; nothing is stored in the project.
Needs: WP6 (drag), WP36 (peak tiles), WP44 (gate ranges) or `silence_runs`, `snap.js`.

---

### WP64 — Naming a saved version (owner, 2026-10-19; later, not now)

Status: open, parked by the owner ("do this but not now"). Today Shift+Mod+S ("Save a named version") names the
checkpoint itself, "Saved HH.MM", and the History panel cannot rename it. Build:
1. Shift+Mod+S opens a small in-window name field, pre-filled with "Saved HH.MM"; Enter saves, Esc cancels, so
   the quick path is two keys. No browser dialog (they can freeze the window).
2. Rename in the History panel: double-click a named version to change its name later (a `rename_checkpoint`
   server command; the name is stored with the checkpoint).
3. Named versions stand out in the History list (a marker and bold name) so they can be found.

---

### WP65 — The clipboard per project, with sharing and browsing (owner, 2026-10-19)

Status: open, design agreed in outline (owner: "persistent without pinning; per session by default; sharing
between sessions is an excellent idea, we just gotta rethink the UI"). Today (WP46) the clipboard is one
per-user file for every project, capped at 50 unpinned entries.
1. **Persistent without pinning.** Every copy or cut stays until the owner deletes it; no silent dropping. Pinning
   goes away (or becomes "keep on top"). A "Clear old entries" command and a size note instead of a hidden cap.
2. **Per project by default.** Each project's entries live in a `clipboard.json` in its own folder (written
   atomically by the lock holder, like `resume.json`; not project state, no undo step, travels with Dropbox).
   Opening a project shows its own clipboard.
3. **Sharing, two directions** (the Clipboard tab gets three views: *This project*, *Shared*, *Other projects*):
   - **From the originating side:** an entry has a "Share" toggle (a star or the context menu): only the entries
     marked shared are copied into the per-user shared list that every project's *Shared* view shows.
   - **From the receiving side ("spelunking"):** *Other projects* lists the recent projects; opening one shows ITS
     clipboard, all entries, read-only (the file is read without taking the project's lock), with the same
     preview and "Paste here" as the local tab. Pasting links the recordings by hash as today.
4. **Migration:** the existing per-user history becomes the *Shared* list on first run, or is moved into the project
   named in each entry's `source_project` when that project is opened (owner to decide).
Needs: WP46 (the clipboard store), the recent-projects list (WP15), WP31 for the view tabs' styling.

---

### WP66 — Series templates: tracks, buses and standing clips (owner, 2026-10-19)

Status: open, requested. Owner: "series template, e.g. save tracks (number of, names, buses) and selected
clips (e.g. I want three jingles in each Vikasietotila episode every time)". Related to WP38 (series).
A **template** is a small file, `<name>.kuulastemplate` (JSON), kept in the series folder when the project
belongs to a series (WP38) and otherwise in a per-user templates folder (so it works before WP38 exists):
- **Tracks:** how many, in order, with names, kind (speech, music), speaker, mono, target LUFS,
  gain, pan, and the bus each one sits on; **buses:** names, gains, nesting, mute; master settings.
- **Standing clips:** chosen by selecting them in a project ("Save as template…" offers: all tracks and buses,
  and the selected clips). Each is stored as a reference to its recording (content hash plus a path that is
  relative to the series folder or absolute, relinkable like any media), its source range, gain, fades, the
  track it sits on, and an **anchor**: from the start of the programme, from the end (an outro), or at a
  marker name. The three jingles of the owner's example would be anchored.
- **Using it:** "New project from template…" (also at import: the imported recordings go onto the template's
  speech tracks in order) and "Apply template to this project" (adds missing tracks and the standing clips; never
  deletes or overwrites anything; shows what it will add before it does).
- **Updating:** "Update template from this project" replaces the stored tracks and clips after a preview.
- Markers and regions named in the template come along (chapter markers of a fixed structure).
Needs WP29 (project format), WP39 (portable projects: media paths), WP13/WP34 (import placement), WP21 for
several edits. Tests: round trip of a template; applying it twice adds nothing twice; a missing jingle file is
reported, not fatal; anchors from the end follow the programme's length.

---

### WP67 — Label colours for clips, regions and markers (owner question, 2026-10-19)

Status: open, proposed. The design grammar already reserves "a label colour the user gave a clip (never set
automatically)" (`ui/grammar.js`), but there is no colour field in the model yet: only tracks have colours,
assigned automatically. One small palette (8 colours plus none) used by clips, regions and markers (and later the
selects of WP58, where each bit gets a colour): stored as an optional `label` field (omitted when none, so old
projects keep their bytes), set from the right-click menu, the inspector and a command with number keys, shown as
a coloured strip on the clip's label row, a tinted region band in the ruler and a coloured marker flag, and
searchable/filterable later ("show only red"). Never changes the sound or the waveform colour.

---

### WP68 — Mixing with the automixer from inside kuulas (owner, 2026-10-19)

Status: step 1 built (v26.10.19.1, untested against the real automixer); step 2 open. Owner: "I'd love a more integrated experience there without exporting wav files".
Two steps:
1. **Quick win: "Mix with automixer…"** (File menu and palette). It writes the stems and `tracks.json` to a
   temporary folder (the same code as Export all tracks), runs the automixer on them as a background job with
   progress and Cancel in the notice area (WP9 jobs), and puts the result beside the project (`<edit> automixer
   <stamp>.wav`), then offers "Show in Finder". The automixer is found through a setting (a command line,
   default `automixer` on the PATH, else the podcast repo's `run.sh automixer`); a missing tool gives one clear
   message. Options in the dialog: target LUFS, ad spot. The temporary stems are deleted afterwards.
2. **Integrated: no WAVs.** The automixer's pipeline (speechmix) takes tracks with start times; kuulas builds that
   input straight from the project (clips, offsets, gains, mutes, gates, roles, buses) and calls the library
   in-process or in a worker process, reading the recordings where they are. The edit is never written out as
   audio first. Needs the automixer's mixing entry point to be importable (today it is an app, `apps/automixer`,
   not a package: coordinate with the podcast repo, as for `mix_blend`).
3. **The finished file** (owner, 2026-12-24: post-production belongs in the automixer). MP3, M4A or FLAC beside
   the WAV, with the chapters in it, checked by the automixer. Kuulas side built 2026-12-24 against the agreed
   contract (docs/PODCAST-MAGIC.md, "The finished file"); the podcast side is merged and pinned, and the two were
   run together on made-up audio. The plain "Export mix" goes through the same library since 2026-12-25
   (`export._deliver`): chapters in MP3, M4A and FLAC, and the same checks. Open: a real episode on a Mac and in a
   podcast app.
Tests: the temporary-folder run with a fake automixer command; cancellation; a missing tool; the cleanup.


---

### WP69 — Words in the clips on the timeline (owner, 2026-10-19)

Status: built in v26.10.19.4, not yet seen on screen. Accepted by the owner ("kyllä"). Hindenburg writes the transcript inside the clip, along its top,
so you see which word is where in the waveform while you edit. Kuulas shows the transcript in the bottom panel
and only the first words in a clip's label.

**Rule.** When the timeline is zoomed in far enough that a word is wide enough to read, each speech clip draws
its words in a thin text row along the clip's bottom edge (owner 2026-12-14; it was just under the label strip, over the peaks), each word at its own start time and cut off at its own
end (so two words never overlap; a word too narrow for its text is shortened with an ellipsis, and when even an
ellipsis does not fit, skipped). At wider zoom levels nothing is drawn (the threshold is the average word width,
about 28 px; tune on a real session). The text is muted, the word under the play cursor is brighter, and words
selected in the transcript are drawn selected, so the transcript selection (v26.10.19.3 marks it as in/out)
reads on the waveform. Only the visible words of the visible clips are looked up (binary search on the sorted
`state.words`); no work when zoomed out. Words come from the transcript the editor already loads, matched to the
clip by track and source time, so a trimmed or moved clip shows only the words inside it. Muted clips draw them
dimmer. A View menu item "Words in clips" (checked by default) and a palette command switch it off (every command
is in a menu).

**Parts.** A pure module `ui/clip-words.js` (which words fall in a clip, which are wide enough to draw, fitting a
word into its width with a text-measure callback, the ellipsis rule) with node tests; then the drawing in
`ui/timeline.js` next to the existing label drawing; the View item and command; en and fi strings; a Help line.
Tests first. No backend change.
**Open:** whether to also show the speaker change as a small mark in the row; whether the row replaces the "first
words" in the label at close zoom.

---

### WP70 — Session statistics (owner, 2026-10-19)

Status: built in v26.10.19.6, durations reworked in v26.10.19.7 (session, per-track span/content/muted/audible, clip lengths; the old "audible speech" row is gone), not yet seen on screen (no undo count: the history does not record undo; mutes are not in "time cut out"). Owner: "we need per session (file) stats: runtime, number of edits/clips etc." A session is one
project folder. Pure pieces already exist (`speech_stats.py`, `talk_share.py`, `clip_gaps.py`, `silence_runs.py`,
`usage.py`); nothing shows them yet.

**What it shows** (one dictionary, built by `src/kuulas/project_stats.py`, read-only, cheap enough to compute on
open and on demand; never changes the project):
- **Runtime:** length of the edit (end of the last audible clip), audible speech time (union of unmuted speech
  clips), total length of the recordings imported, and the time cut out (sum of what cut and delete operations
  removed, read from the history).
- **Counts:** tracks (speech, music), buses, clips (total, per track), recordings used and unused, markers,
  regions, gaps between clips, groups, muted clips.
- **Talk:** per speaker talk time and share, turns, words, longest stretch, overlap time (`talk_share`,
  `speech_stats`); only when a transcript exists.
- **Work:** number of history steps, steps by kind (split, cut, move, trim, gain, mute, ...), saved versions,
  undo count if the history records it, first and last edit time, and **active editing time** (the sum of the gaps
  between steps shorter than 10 minutes, so a night away does not count), time since the last export.
- **Size:** project folder size, recordings size (linked in place), caches.

**Where:** Project (or File) menu "Statistics…" opens a dialog with these in groups, plus "Copy as text" and "Save
as JSON"; the palette command; `kuulas stats <project> [--json]` on the command line (same numbers, no window);
GET `/api/stats`. A small Statistics line in the Help topic. Every command in a menu. All words in en and fi.
**Tests first:** a project built from fixtures with known counts; the history-based numbers with a fake clock; a
project without a transcript (no talk section, no error); an empty project (zeros, no division by zero).
**Open:** whether the numbers are also kept in the project as a snapshot per saved version (to chart progress
over an episode series later); whether "time cut out" should count mutes.

---

### WP72 — Kuulas.app and the .kuulas file type on macOS (owner, 2026-10-19; next target)

Status: step 1 built in v26.10.19.8 (`src/kuulas/macapp.py`, `scripts/make_app.py`, `docs/desktop.md`); not yet tried in Finder. The owner's next target. A `.kuulas` project is a folder. To make Finder show it as one file and
open it by double-click, a macOS app must declare the type in its Info.plist (a UTI that conforms to
`com.apple.package`, like `.logicx` or `.band`), and the app must receive the "open document" event. Not
possible with the command line or `uvx` alone.

**Step 1 (this WP): a light launcher app, built locally, no PyInstaller, no signing.**
- `scripts/make_app.sh` (or a Python script) builds `Kuulas.app` with `osacompile`: an AppleScript applet whose
  `on open` handler gets the dropped/double-clicked projects and runs
  `uvx --from "<repo>[desktop]" --with-editable "<repo>[desktop]" kuulas open <project> --window` (the command
  from the README; the repo path is written into the app when it is built, with a clear message if the repo moved).
  Opened without a document it runs `kuulas desktop` (the launcher with recent projects). One window per project;
  if that project is already open in a running kuulas, bring that window forward instead of opening a second
  (the lock files already tell which projects are open).
- Info.plist edited by the script: bundle id `fi.sulopuisto.kuulas` (check the name against anything already used
  in the repo), `CFBundleDocumentTypes` for the extension `kuulas` with role Editor, an exported UTI
  `fi.sulopuisto.kuulas.project` conforming to `com.apple.package` and `public.composite-content`, the app icon
  from `src/kuulas/assets/icons/` (`scripts/make_icons.py` makes them; add the `.icns`), a document icon, and
  `LSMultipleInstancesProhibited` as needed.
- Registration: the script runs `lsregister -f` on the built app so Finder knows the type, and documents how to
  undo it (`lsregister -u`). Result to check by hand: a `Name.kuulas` folder shows as a file with the kuulas icon,
  double-click opens it, "Open with…" lists Kuulas, a project dragged onto the app (or the Dock icon) opens.
- Where the app goes: built into `~/Applications/Kuulas.app` by default (a flag chooses another folder); never
  into `/Applications` (no sudo). Rebuilding replaces it.
- Dropbox: a Dropbox-synced `.kuulas` folder works the same; note it in `docs/desktop.md`.
- Tests: the pure parts (the Info.plist content, the command line the applet runs with correct quoting of paths
  with spaces and quotes, which project paths are accepted: a folder ending in `.kuulas` with a manifest) as a
  Python module with tests; the build script checked with a dry-run flag that prints the plan; a macOS-only test
  (skipped elsewhere) that builds the app into a temp folder and validates the plist with `plutil -lint` and that
  `osacompile` produced a bundle. Do not launch the app or open windows in tests.

**Step 2 (later):** a real bundle with py2app or PyInstaller, signing and notarisation (needs an Apple developer
account, only if the app goes to other people); requires `speechmix` as a package (ROADMAP).
**Windows and Linux (later):** a folder cannot carry a file association; the option is a small marker file
inside the project (`Name.kuulas.json`) that opens its folder. Not in this WP.
**Open:** whether double-clicking a project that is locked by another computer (Dropbox) should say so before
opening; whether the Dock icon menu should list recent projects.

---

### WP73 — Tester build: an unsigned .dmg for macOS (owner, 2026-10-19)

Status: built in v26.10.19.9 (Briefcase 0.4.6 carried it; app 556 MB, dmg 165 MB; `--selftest` passes on the built app and the app inside the dmg); not opened in Finder yet. ffmpeg bundled (GPLv3 static build, not checksum-pinned yet). Owner decisions 2026-10-19: **unsigned** `.dmg` first; **Mac only** (no Windows testers). The goal is
that a tester downloads one file, drags Kuulas to Applications, opens it (the first time with right-click, Open,
because it is unsigned), and double-clicks `.kuulas` projects. No Python, `uv`, repo or podcast checkout needed.
Prior art searched 2026-10-19: [Briefcase](https://briefcase.beeware.org) (BeeWare) builds the macOS `.app` and
a `.dmg`, supports document types including package types (`macOS.UTTypeConformsTo` containing
`com.apple.package`), and can later sign and notarise; PyInstaller and py2app are the other options. Choose by
trying: Briefcase first; fall back to PyInstaller (a `BUNDLE` with a custom `info_plist`) if Briefcase cannot carry
a pywebview app with a FastAPI thread.

**Parts, in order** (each its own commit):
1. **Dependencies without the podcast checkout.** `speechmix` and `nhsx` are path dependencies on
   `../podcast/packages/`. Build their wheels from that checkout (`uv build`, never editing the podcast repo) into
   a build folder and install them into the bundle as normal dependencies; a script does it (`scripts/build_wheels.sh`).
   Note the weight: numpy, scipy, numba, pedalboard make the bundle large (expect several hundred MB); report the
   size. **ffmpeg:** kuulas needs it to decode some formats; bundle a static build, or check which formats the
   bundled libraries (soundfile/libsndfile) already read and say which need ffmpeg; keep licence notes in `docs/`.
2. **The app bundle.** Entry point opens the desktop window (`kuulas desktop`), the UI files (`ui/`) packaged as
   package data and found at run time (today `UI_DIR` is the repo's `ui/` folder, which does not exist inside an
   installed package: make the lookup work from the bundle and from the repo), the app icon, bundle id
   `fi.sulopuisto.kuulas`, the version from `pyproject.toml` (CalVer; a build label like the one in the status bar).
3. **The file type.** Info.plist declares the document type with the exported UTI conforming to
   `com.apple.package` (reuse the definitions from WP72's `macapp` module once it is on main). **Open events:** a
   double-clicked project reaches the app as an Apple event, not as `argv`; pywebview runs the Cocoa loop, so
   handle `application:openFiles:` (PyObjC, already available with pywebview on macOS) or the Apple event, and open
   the project in a window; opened while the app is already running, open another window or reuse as WP72 does;
   opened at launch, open that project. This is the part to prove early.
4. **The .dmg.** A window with the app and a link to Applications (`create-dmg` or Briefcase's own `package`),
   named `Kuulas <version>.dmg`; a script `scripts/build_dmg.sh` that does steps 1 to 4 from a clean checkout and
   prints the file and its size. Unsigned: document the right-click Open step for testers in `docs/TESTERS.md`
   (what to do, how to report a problem with the build label, where the logs are), and a macOS quarantine note
   (`xattr -dr com.apple.quarantine`).
5. **Smoke test.** A scripted check that launches the built app with a tiny project and a `--selftest` flag
   (starts the server, answers `/api/state`, exits) and reports; run by the build script. Do not need a screen.

**Later:** signing and notarisation if an Apple Developer account is bought; Windows; auto-update.
**Open:** the bundle size; whether the first-run needs the user's ffmpeg; where logs go; crash reports.

---

### WP74 — Menu reorganisation (owner, 2026-10-19; notes are coming menu by menu)

Status: implemented on branch worktree-agent-ae4ff3ceb88126de3 (menus, keys, New/Open project, the "(options)…" export
dialog, Finnish terminology and docs/GLOSSARY.md); not yet merged, and not seen on screen. Notes were collected with the Menu
Sketchbook (https://claude.ai/artifact/TBU8UJkMqe21XHbwUXw58v): the menus had 215 items in 11 menus (Edit 54, Track 35,
File 33, Go 24, View 22). Rules: every command stays in a menu (menu-coverage test), keys do not
change unless he says so, en and fi strings.

**File menu, first notes (2026-10-19):**
- Too many export items. Principle: show the default action, and put everything else behind an "(options)…"
  item that opens a modal asking for format and the rest. So "Export mix" and "Export mix (options)…", and the
  same for "Export all tracks". Idea: a key for the default export and the same key with a modifier for the
  options version.
- Wanted File menu shape (his sketch, top level, no submenus for formats): Save; Save named version; then
  Mix session (the automixer); Export mix; Export stems / tracks; Export transcripts; then Statistics.
- Open question he asked: what is the difference between "mix session" (Mix with the automixer…) and "Export
  mix"? Answer: Export mix renders the edit as it sounds in kuulas (clip and track gain, gates, automation) into
  one file; the automixer runs its own chain on the dry stems (levelling, de-bleed, ducking, mastering to a
  target loudness). Names to consider: "Export mix (as heard)" and "Auto-mix with the automixer".
- Still to place: Import, subtitles, chapters, regions, narration script, the Export mix format submenu.

**All other menus, notes (2026-10-19, from the Menu Sketchbook):**
- **File:** two export-mix items, "Export mix (automixer)" and "Export mix (no automixer)", plus the shape above.
- **Edit:** the second part is a long list with no submenus: group it (the clipboard commands, the cut and
  delete variants, split and merge, group, select).
- **Track:** "Automix" (`app.automix`, Cmd+L) is confusing next to File's automixer. It is the old "write the mic
  ducking into each speech track's automation" command and has no hint text. Rename it ("Duck the microphones
  (automation)") and give it a hint, or move it under an Auto submenu with Auto-Silence. Also: make the Finnish
  terms consistent (Bus, Group, and the other terminology; see `docs/GLOSSARY.md`).
- **Markers:** a key for "Clear in and out points" (`mark.clear`, none today).
- **Transport:** rename "Play from a few seconds before the playhead" to "Jump back and play"; fast playback
  (4 items) in its own submenu.
- **Go:** "Previous/Next stop" appear twice (`nav.*` and `transcript.*`; they differ only by context):
  show each once. "Track above/below" are "Select the track above / below".
- **Cut candidates:** make sure Next/Previous candidate keys work on a Finnish keyboard (done 19.10.2026: the
  bracket keys are no longer bound; Alt+Down and Alt+Up step candidates).
- **View:** too busy; submenus (for example Zoom and fit, Mouse and trackpad, Buses).
- **Transcript, Narration, Help:** no notes.
- **Re-sync asks first (owner, 2026-10-19):** "sync is an operation that could ask for confirmation: you can
  unsync clips freely, but moving one or more clips with the press of a button is not good. It should ask, and even say what it is
  going to do first." Rule: Free / unsync stays instant (nothing moves). Anything that MOVES clips to restore sync (R re-sync,
  re-sync all, send home, sync to the anchor) first shows what it will do ("Move 3 clips: Olli 2 by +1.24 s, Kari by -0.31 s,
  to line up with the anchor") with Confirm and Cancel (Enter confirms, Esc cancels), then is one undo step. Applies to the
  commands built in WP19a/R51 (the other kuulas session owns that code: message it, do not rewrite it here).
- **Sync (owner, 2026-10-19): "sync or restore sync is almost a spiritual brother to undo".** Menu consequence to
  apply in the next menu pass: the sync commands that put things back (Re-sync / restore sync, Free from sync, Send home)
  sit at the top of Edit next to Undo and Redo, in one group, instead of only inside Track > Sync; the rarer ones (anchor,
  drift list) stay under Track > Sync. Keys stay (R, U, Shift+U; drift is F7 / Shift+F7: N is kept free).
- **File (later notes):** "Export transcripts" is its own submenu in File (subtitles, transcript text, chapters,
  regions, narration script live there); Import stays in File; and File needs **New** (a new empty project: ask
  for a name and a folder, create the `.kuulas` folder, open it in a window).

---

### WP75 — Help search: find the right command by typing (owner, 2026-10-19; "very important")

Status: implemented on branch worktree-agent-ace3144436f83df50 (command-search.js + command-synonyms.js, Help menu field, panel for the native menu via Help > Search commands…, key Mod+/, palette shares the matching); not yet seen in the desktop window; owner to try. Owner: "we need a text field in the Help menu that you can type into to find the right command".
Like the Help menu's search field on macOS: the first item of the Help menu is a text field; typing lists the
matching commands, and choosing one runs it or shows where it lives. The command palette (Cmd+K) already
searches commands; this is the same search where a person looks for help: in the menu.

**Behaviour**
- The Help menu opens with the cursor already in a field "Search commands and help…". Typing filters live
  (accents and case ignored, several words all must match, Finnish and English names both found in either UI
  language, because people remember the English name from other programs).
- Results, at most about 12, best first: the command's name, **where it is in the menus** (for example
  "File > Export transcripts > SRT subtitles"), its key (or "no key"), and one line of its hint. Then matching
  help topics (title and body) below the commands.
- Up/Down move through results, **Enter runs the command** (greyed ones show why: no project open), **Alt+Enter or
  a "Show in menu" button opens that menu and highlights the item** so the person learns where it is, Esc closes.
  Clicking a help topic opens it in the Help panel.
- It searches every command the app knows, including the ones that are only in the palette (the per-format
  exports); those show "Command palette only".
- It also finds by what the command does, not only its name: search the hint text and a small list of synonyms
  (for example "remove", "erase" find Delete; "volume" finds Gain; "mic", "microphone"; "save as", "export",
  "render", "bounce"). Keep the synonym list in one data file with tests.
- Works in the in-window menu bar and, in the desktop window, the same search is available as the Help menu's
  first item (native menus cannot hold a text field: then the item "Search commands…" (Cmd+Shift+/ or the key the
  Help command already has) opens the same search in a small panel over the window). Say what you chose.
- Pure matching and ranking in a module (`ui/command-search.js`) with node tests; strings in en and fi; the
  palette uses the same module so the two never disagree; a Help topic line. Every command in a menu stays true.

**Tests first:** ranking (exact name beats hint match), several words, accents, the menu path of nested items,
synonyms, commands without a key, greyed commands with a reason, an empty query shows nothing (or the recent
commands). No DOM in the matching tests.

---

### WP76 — The timestamp: copy, edit, jump, and typed offsets (owner, 2026-10-19)

Status: implemented on branch worktree-agent-a796ec65e2300604f (ui/clock.js, time-jump.js, copy-text.js, desktop bridge copy_text; Spot wired); not yet seen in a browser or the desktop window; owner to try. Owner: "double click on timestamp to edit it and jump to that point; single click to copy
timestamp to system clipboard? kb shortcuts for moving forwards and backwards a certain time like in FCP, e.g.
+100 = forwards 100 seconds, and yes I know + is taken as a key but the functionality".
- **The clock** (the big play-cursor time in the transport corner, `0:08,938`, and the Alku / Loppu / Pituus
  readouts): single click copies the shown time to the system clipboard (a short "Copied" notice; the same text
  as shown, with the dot or comma as the language uses); double click turns it into an edit field (all selected),
  Enter jumps to that time and Esc cancels. Reuse the editable-readout pattern already used for gain and pan
  (`ui/value-edit.js`, `editableReadout` in `ui/tracks.js`) and `parseTime` (`ui/time-parse.js`).
- **Typed offsets, FCP style:** in that edit field, and in the Spot command (Cmd+J: jump to a typed time; see
  `ui/spot.js`), a number with a leading `+` or `-` is relative to the play cursor: `+100` jumps 100
  seconds forward, `-30` 30 seconds back, `+1:30` 90 seconds forward (`parseOffset` already parses the sign).
  The unit is seconds (a unit suffix `f` for frames or `ms` can be allowed if cheap). Clamp at 0 and at the end.
  Typing `+` or `-` into the clock/Spot field must not trigger the zoom keys (`=` and `-` are zoom keys): while a
  text field has focus keys type.
- Same for the in and out readouts (Alku / Loppu): typed time sets the mark; a relative value moves the mark.
- Strings in en and fi, a Help line, the menu/palette entry for "Copy the time" if a command is added (every
  command in a menu), tests first for the parsing and the clamping (pure functions), no DOM in those tests.
**Open:** whether the click-to-copy should be a separate small copy button instead of a single click (a single
click also seems natural to start a drag of the readout nowhere, so it is safe here).

---

### WP77 — Better word times with a forced aligner (proposed, parked; owner 2026-10-19)

Status: update 2026-10-19 (later): the owner has asked the podcast agent to put the correction into the podcast
transcribe module as a post-step after Whisper, so transcripts that arrive through the `.nhsx` import (Colab or
transcribe app) will carry corrected times without any kuulas change; what is left for kuulas is (a) checking the
result on a real session when the commit lands, (b) a way to tell corrected from raw transcripts (`timing` marker),
and (c) kuulas's own local transcription (faster-whisper, `src/kuulas/transcribe.py`), which would still produce raw
times. The rest of this section stays as the plan for (b) and (c). Earlier status: parked until the owner decides and podcast PR #59 is merged. The podcast session's answer
(2026-10-19, `docs/KUULAS-TIMECODES.md` in the podcast repo): there is **no fix to integrate yet**, only a
measurement and an experimental script. Measured on one speaker, one episode, 15 hand-marked word starts:
Whisper's word start is early in 14 of 15 (median 87 ms, after a pause 263 ms); about 1 % of words (8 of 707) are
1.0 to 2.5 s early (the word's interval swallows the pause and the end of the previous word, so deleting such a
word by text would also cut the previous word). A forced aligner (torchaudio MMS_FA, CTC, 20 ms frames, in
`scripts/ab/ctc_align.py` on branch `feat/ctc-word-align`) gives a median absolute error of 28 ms (12 of 15 within
50 ms). No constant offset fixes it; drift over a long recording, word ends and other speakers are NOT measured.
Format today: Whisper JSON in seconds from the audio file's start; the script writes a CSV
`word,whisper_start,whisper_end,ctc_start,ctc_end` (empty = not aligned, never zero; use `ctc_end` from the same row
as `ctc_start`; ends are unverified). It needs torch 2.8.0 and about 1.2 GB of weights: kuulas must not import it.

**If the owner says yes, the kuulas side** (same pattern as the automixer integration, WP68): a background job
"Refine word times…" that (1) writes a Whisper-shaped JSON from the words kuulas stores for a recording
(`segments[].words[]` with `word`, `start`, `end` in seconds from the media's start), (2) runs the aligner command
set in settings in the podcast checkout (`uv run --package speechmix --with torch==2.8.0 --with torchaudio==2.8.0
python scripts/ab/ctc_align.py <json> <audio> --csv <out>`), with progress and Cancel, (3) merges the CSV into the
stored words (a word keeps its Whisper time when `ctc_*` is empty), validates start < end and word order, converts
to flicks, and (4) marks the media `timing: "ctc-v1"` (new optional field, written only when set, documented in
`docs/FORMAT.md`) so a corrected transcript can be told from an old one. One undo step. Tests with a fake aligner
script. **Open:** where the aligner ultimately lives (podcast transcribe post-step, a `speechmix` module, the Colab
copy), whether to refine automatically after transcription, measuring word ends, a second speaker.

---

### WP78 — Transcribe on Colab straight from kuulas, no .nhsx (owner, 2026-10-19)

Status: kuulas side built and merged in v26.10.19.18, against a fake tool only; no real
Colab run has been made, and the podcast side (a plain-audio mode in `colab-transcribe`) is still requested from the
podcast session. Owner: the goal is that kuulas calls
`colab-transcribe` directly, with nhsx not involved at all. This is the "colab backend" the WP9 text left as an open
question (`/api/transcribe` with `backend: "colab"` answers `error.transcribe.colab_unavailable` today).

**The contract kuulas asks of colab-transcribe** (a plain-audio mode; proposed, not yet agreed with the podcast
session):
`colab-transcribe --audio <file> [--audio <file> ...] --json <folder> [--model turbo] [--language fi] [--progress]`
- one output file per audio, `<folder>/<audio stem>.words.json`:
  `{"version": 1, "timing": "whisper" | "ctc-v1", "language": "fi", "words": [{"w": "text", "s": 12.34, "e": 12.80}]}`,
  seconds from the audio file's start (kuulas converts to flicks), words in time order; `timing` says whether the
  podcast-side correction of the word starts has run (WP77), so kuulas can store the marker;
- `--progress` prints `PROGRESS <0-100> <message>` lines, exit 0 on success, non-zero with the reason on stderr;
- SIGTERM cancels (and stops or releases the Colab session as the tool already does);
- no Auto-Silence, no `.nhsx`, no Hindenburg session folder.
**kuulas side:** `backend: "colab"` runs the tool as a background job like the automixer (WP68): the command and
folder are settings (default `uvx --from "git+https://github.com/ollisulopuisto/podcast#subdirectory=colab-transcribe"
colab-transcribe` or the checkout's `uv run colab-transcribe`), the media files are passed in place (linked files
as they are; a working FLAC when the source is not a plain audio file), progress and Cancel in the notice area, the
JSON files are read with a new strict parser (not `transcribe.parse`, which is tolerant) and stored with
`session.set_transcript(media_id, words, ...)` and the `timing` marker (new optional field on the media, written only
when set, in `docs/FORMAT.md`). A missing tool, a failed run and a malformed result each give one clear message.
**Privacy:** the audio leaves the computer (Google Colab, and Drive unless the tool's `--no-drive` path is used):
the first use shows a notice saying so and the remembered choice is a setting; kuulas never uploads without the user
starting the job. Tests with a fake `colab-transcribe` script (success, failure, cancel, malformed JSON, missing
tool, per-file progress). **Podcast session's answer (2026-10-19, `docs/KUULAS-COLAB.md` on podcast branch `feat/transcribe-align`, PR #60,
not merged): the contract above is accepted with changes; nothing is built on their side yet.** Changes: the JSON
words are guaranteed in time order with start < end (overlaps are fixed on their side), `e` is approximate, `timing`
is `whisper` or `ctc-vN` (kuulas accepts any N), and an optional `"rejected": n` counts the words the aligner could not
place; SIGTERM is not handled by the tool today (SIGINT is, and stops the Colab session), so kuulas cancels with
SIGINT first, then SIGTERM, then SIGKILL, and they will make SIGTERM the same path; the plain-audio mode never uses
Drive (kuulas no longer passes `--no-drive` by default); several `--audio` files share one Colab VM; first-run cost and
time per hour of audio are not measured. The word-start aligner (torch 2.8.0, about 1.2 GB) runs either on the Mac
after the download (their option A, their recommendation) or on the VM (B, unknown); the command setting will then
carry `--with torch==2.8.0 --with torchaudio==2.8.0`. Until the mode is on podcast `main`, the command can name the
branch (`...podcast@feat/transcribe-align#subdirectory=colab-transcribe`). **Needs the owner:** start with the
plain-audio mode alone, and option A or B for the aligner.
**Open:** model and language choices in the UI (the Transcribe command today uses the
local defaults), several recordings in one Colab session, and what to do with speaker labels.

---

### WP79 — Transcription as a detached background job (owner, 2026-10-19)

Status: proposed; **owner decided 2026-10-19: a finished transcript is added to the project automatically, with a notice** (one undo step). Owner: "can't we move transcription into a background process that does not need kuulas to be
open?" Today (WP9, WP78) a transcribe job is a thread inside the kuulas process: closing the app or the project
loses it, and a Colab run is lost with it. Same answer as for the recorder (WP12): a separate process that does
the work and keeps going when the editor is gone; the editor only submits, watches and ingests.

**Design**
- **A job file in the project:** `<project>.kuulas/jobs/<id>.json` (media ids and the audio paths as resolved,
  backend `local` or `colab`, model, language, extra args, the host that owns it, created time) written before
  anything starts, and a `<id>.status.json` the worker updates (state, percent, message, the last log lines, the
  worker's pid, finished time). Results go next to it as `<id>.<media>.words.json` in the Colab contract's shape
  (`{"version":1,"timing":...,"language":...,"words":[...]}`), never into the project database by the worker: the
  worker never opens the project's history or takes its lock.
- **The worker** is a small program (`kuulas-worker transcribe <job file>`, or an mode of `kuulas-recorder`'s
  pattern: its own package that imports nothing from the editor) started detached in its own session
  (`spawn_supervisor` style), so it survives the app quitting. It runs the chosen engine (faster-whisper locally, or
  `colab-transcribe` through the same runner as WP78), keeps the machine awake while it works, handles SIGTERM as
  cancel (stopping the Colab session), and exits when done. It survives the app but not a logout or reboot: a job
  file whose worker is gone and whose state is not finished is shown as "interrupted" and can be restarted (a local
  run starts over; the Colab run too).
- **The editor** watches `jobs/` (the existing live channel): shows running jobs (also after reopening the app:
  the project's jobs list), Cancel, and **ingests a finished result** when the project is open, or at the next open:
  one undo step per media, with the `timing` marker, and the existing "changed meanwhile" guard checked at ingest
  time (a conflict keeps the result file and says so; nothing is lost). Open: automatic add with a notice, or a notice
  with one click to add (the recording takes in WP12 use "never import silently"; the owner decides for transcripts).
- **Several computers (Dropbox):** the job file names its host; other computers show the job but do not run or
  cancel it and do not ingest while the owner host's worker is running; results synced in a project folder can be
  ingested on any computer that opens the project writable.
- **Prerequisites:** none beyond WP78's runner; reuses the process-spawning, supervision and "keep awake" code of
  `kuulas_recorder`. Also needed: the bundle (WP73) carries the worker like the recorder.
**Tests:** the worker with a fake engine (success, failure, SIGTERM cancel, killed worker leaves an "interrupted" job),
ingest with a transcript changed meanwhile, a job finished while the project was closed, two hosts, the status file
never half-written (atomic replace).

---

### WP80 — Versions of this part (owner, 2026-10-19: "this is a good idea")

Status: proposed, the principle approved by the owner: **choosing an older version of a part is an ordinary new edit
step ("put this version here"), never an undo; nothing made after it is rolled back.** Not only for recording: any
range on any track.
- Select a range (or a clip), command "Versions of this part…" (Edit or the context menu): a small panel lists the
  distinct audio contents that were ever in that range on that track, newest first, built from the existing complete
  history (no new data kept): each row a waveform thumbnail, the recording or file it came from, when it was there,
  how long, and a play button; short list with "More…"; duplicates (the same media and offsets) merged; the current
  one marked.
- "Put this version here" writes that content into the range as one history step with a clear label (undoable like
  any edit), using the ordinary overwrite rule (clips under it are shortened or split; nothing ripples; no layers).
- Needs: a pure function over history states that, for a track and a frame range, returns the distinct contents
  (media id + source offsets of the clips covering the range) with the first and last step they appear in (cheap on
  the stored states; WP31 changes view and its recording-range diff are the nearest existing code), thumbnails from
  the peak pyramids (WP36). Tests first on fixture histories (a re-recorded part three times, a covered take, a range
  crossing two clips, the same content restored twice).
- Related: the take folder of WP19e (deliberate loop-recorded takes) stays separate; recording over audio (WP12)
  needs nothing from this to work and gets it for free.

### WP82 — Search for cut passages, and the clipboard's loudness (owner, 2026-10-19)

Status: pure-logic parts built (`word_search.py`: find words/phrases in a media's transcript and say whether each hit is `in`, `cut` or `partly` in the edit; `ui/history-filter.js`: the filter of the History list); the panels are open.

**Search for cut passages.** Search the transcript for words; for each hit say whether it is in the current edit (a clip covers it) or cut; a cut hit has one click to bring it back (restore options as WP12e: new track at its original position by default, the playhead, the clipboard) and, from History, the step that removed it. The Clipboard panel gets the same search over the words of its saved pieces, and the History list a text filter. One search field and one word index serve all three.

**Clipboard preview level.** Previewing a clipboard entry must never be much louder than the project. Material pasted from elsewhere (a YouTube clip at about -14 LUFS) is far louder than a quietly recorded session. Rule (owner 2026-10-19): the preview plays at about the level of the project's own tracks, or quieter, never louder: measure the project's reference level (the average loudness of its speech tracks, from the existing loudness analysis; peak as a second guard) and the entry's, apply only attenuation (never a boost) so the entry does not exceed the reference, and keep a safety limiter on the preview so peaks cannot jump out. Applies to the preview only; the pasted audio itself is not changed. A setting can switch it off.

### WP83 — What an edit touches: sync, groups and the track scope (owner, 2026-10-19)

Status: **built 2026-10-19 in v26.10.19.28** (sync no longer expands anything; `edit_scope.range_tracks`, `ui/range-scope.js`, E toggles the scope, header selection, dimming, the status chip, Mod+G Group; edge-drag overwrite; not yet seen on screen). Original status: decided 2026-10-19, not built (the clip-drag fix "a vertical drag moves only the grabbed clip" is built and is a stop-gap). Owner: "sync is not the same as group. Sync does nothing except help you return an unsynced clip to its original location."

**Three separate ideas, never mixed:**
1. **Sync** is knowledge only: a clip knows where it belongs relative to others (Resync R, Free, the drift list and badges). Dragging a clip never moves its sync partners. `edit_scope.expand_clips` must stop expanding by sync partners; it expands only by explicit groups.
2. **Group** (Ryhmitä leikkeet, Cmd+G; `edit.group` / `edit.ungroup`) is the only thing that makes clips move, trim, delete or mute together.
3. **Track scope** decides which tracks a RANGE operation (cut X, copy Cmd+C, lift-cut Alt+X, close gap Alt+Mod+X, delete range, mute range) acts on. The old "group editing" toggle (E) is retired in favour of this.

**The range is a rectangle:** time (the in/out marks or a mouse-painted range) times a set of tracks.
- **Keyboard:** I and O set the time; the track set is ALL tracks by default (owner: "very strongly default to all tracks, especially on the keyboard"; the Hindenburg mistake is editing one track by accident).
- **Mouse:** dragging a range inside one lane makes the rectangle for that lane only (dragging across several lanes: those lanes); the time part also sets in/out.
- **Track selection overrides the default:** clicking a track header selects it, Cmd+click adds another, Esc clears the track selection. While any track is selected, range operations act only on those tracks, from the keyboard as well. Nothing selected means all tracks.
- A **modal switch** "Range operations: all tracks / selected tracks only" in the Edit menu and shown in the status bar, for people who work one channel at a time with I/O; default all tracks, and it resets to all on project open (safety states reset on open, WP35).
- Every range operation uses the same rectangle (consistency: delete, copy, cut, mute, lift-cut).

**Showing what is affected (owner: dim the others rather than highlight the active one):** tracks the next range operation will NOT touch are dimmed strongly (lane, header and waveform); the affected tracks keep full brightness; a status-bar chip says exactly what the next operation touches ("range 1:34-2:10 on all 4 tracks" or "on Olli, Kari"). In all uses the active track keeps its brightness and the others dim, instead of a highlight on the current track.

**Edge drag overwrites by default (owner, 2026-10-19):** dragging a clip's edge over its neighbours behaves like moving a clip: what it covers is trimmed or removed (no layers), also across several clips, limited only by the clip's own media (the source runs out). A neighbour whose edge is covered is trimmed; one covered whole is removed. Undo restores in one step; the drag shows a preview of what will be trimmed or removed. With Alt held the edge stops at the neighbour as before. (Today it stops at the first neighbour; a short muted piece between two clips blocks the drag.)

### WP85 — Learn silence from hand-made mutes, with podcast-magic (owner approved the direction, 2026-10-19)

Update 2026-10-20: the spike on the owner's episode showed the simple 'learn a threshold from the hand mutes' idea does not help for four mics that hear each other (the learned level follows the bleed). Built instead (v26.10.20.1): Auto-Silence options with preview and a bleed-compensated method (`bleed_relative.py`: per-pair leak offsets learned from the hand-muted start), and `scripts/spikes/wp85_sweep.py` to measure which setting fits the owner's hand mutes. Owner still to run the sweep on the real episode.

Status: step 1 (manifest fields `muted_frames`, `gate_frames` in tracks.json) built 2026-10-19; the rest depends on the podcast repo. Contract agreed with the podcast session (docs/PODCAST-MAGIC.md and its reply): kuulas and speechmix/nhsx are path dependencies, so the learning code (podcast `packages/silencelearn`, one stdlib-only file) can be used in process; no command-line contract is needed for it.
1. **Manifest (kuulas, now):** `tracks.json` v1 gets two OPTIONAL per-track fields, additive (the automixer reads `version`, so no v2): `muted_frames` = hand-made clip mutes and `gate_frames` = Auto-Silence gate ranges; integer frames on the stem's own clock (0 = the stem's first sample = timeline frame `start_frame`), end exclusive, sorted and merged; kept apart because learning must use only the hand-made mutes.
2. **speechmix (podcast repo):** a per-track threshold override in the speech grid (one change serves Auto-Silence and the automixer).
3. **silencelearn (podcast repo):** a words-free mode; kuulas can supply per-media words (seconds on the media clock) when it calls it in process.
4. **kuulas:** command 'Learn silence from the muted parts' (Track > Auto): learn per-track thresholds from the muted stretches in the first minutes (the window ends at the last hand-made mute) and store them per track for Auto-Silence and the automixer call. Needs measuring on a real episode first.
5. **automixer (podcast repo):** reads `muted_frames` and the learned thresholds.


### WP86 — A docked toolbar for discovery (owner, 2026-10-26; design in `docs/design/TOOLBAR.md`)

Status: **built 2026-10-26**, not yet tried in a real build. Steps 1 to 6 (layout model, per-user prefs, buttons as data, the vertical rail, the View > Toolbar switches, and Add to / Remove from toolbar by right-click on a menu row or a rail button). Drag to reorder is built too (pointer drag with a drop line, Alt+Up/Down). The Auto-Silence count badge, an icon of its own for each default button, the always-visible transcript find field, a fixed search button at the top of the rail (opens the command search) and the use hint (ten hand mutes, once, text only, counter local) are built too. WP86 is done; left over: a real try on screen, and a hint for more habits if the owner wants them. The owner approved the lists in the design note, and added the rule that matters most: **buttons never move unless the user moves them.**

A rail on the left edge of the window, left of the tracks, with ten buttons to start (undo, redo, import, transcribe, Auto-Silence, split, quick mute, resync the range, automix, export), an optional command search field, per-user icon or icon-and-text, and user pinning. Buttons run commands from the registry the menus use.

Tests first (pure, in `ui/tests/`):
1. The toolbar layout model: the default order, pin (to the end or at a drop position), unpin, reorder, reset. A layout never changes by itself: no function takes use counts, state or hints as input to the order.
2. A disabled command gives a greyed button in the same place; a state badge changes its content only.
3. Every default button names a command that exists in the registry, and is in a menu (the menu-coverage rule).
4. Per-user remembering of the layout and of icon or text mode (round trip, bad data falls back to the default).

Build: the rail and its CSS (tokens, no literal text, English source and Finnish translation in the same commit, R39); the View menu switch and "Reset toolbar"; "Add to toolbar" on menu rows and Remove on the button's right-click menu; the Auto-Silence count badge; tooltips with the key, through `data-tip`. The transcript's search field and the local use hints are separate commits in this WP.

Budget: the rail renders with no layout thrash on a state change; an edit's round trip is unchanged (rule 14).

### WP90 — Updates: Sparkle in the Mac app (owner, 2026-12-17)

Status: **built 2026-12-17**; not yet run on a Mac. Needs the `SPARKLE_ED_PRIVATE_KEY` secret
before it updates anything (docs/desktop.md "Updates"). Owner: "Does this app have auto update
already?" (no; WP73 had left it for later), then "Let's do Sparkle."

- **In the app.** `scripts/fetch_sparkle.sh` fetches Sparkle 2.6.4 (pinned checksum);
  `scripts/build_dmg.sh` copies `Sparkle.framework` into `Contents/Library/Frameworks`
  without its XPC services (a Developer ID app outside the App Sandbox needs none) and
  signs it there itself, inside out, before Briefcase signs the app around it. Not in
  `Contents/Frameworks`: Briefcase signs the files of one folder in parallel there, and
  Sparkle's binary raced its Autoupdate (first dmg run, 50129477398). `scripts/stage_bundle.py`
  writes `SUFeedURL`, `SUPublicEDKey` and `SUEnableAutomaticChecks` into Info.plist when
  it has a public key: `SPARKLE_PUBLIC_KEY`, which `scripts/sparkle_env.sh` derives in the
  workflow from the `SPARKLE_ED_PRIVATE_KEY` secret (owner 2026-12-18: Headphoner got
  updates without a hand-made key file), else `packaging/sparkle/public-key.txt`; without
  either nothing of Sparkle is there.
- **At run time.** `src/kuulas/updater.py` starts `SPUStandardUpdaterController` on the
  main thread when the window starts: Sparkle checks once a day, shows the notes, downloads
  the .dmg, checks the EdDSA signature, replaces the app and restarts it. Help > Check for
  Updates… (`app.check_updates`, no key) asks at once; in a browser or a build without the
  key the page says why. `--selftest` loads the framework inside the built app, so a
  dropped or unloadable framework stops the build.
- **At release.** The draft-release job signs the notarised .dmg with `sign_update` and the
  `SPARKLE_ED_PRIVATE_KEY` secret and uploads `sparkle.json` (`scripts/sparkle_item.py`)
  with it. Publishing the release runs `.github/workflows/appcast.yml`:
  `scripts/make_appcast.py` writes `appcast.xml` (published releases with a record, newest
  ten builds, notes as simple HTML) to the `appcast` branch. Drafts never reach testers.
  Sparkle compares the build number (CFBundleVersion, the commit time).
- Tests: `tests/test_updater.py`, `tests/test_make_appcast.py`, Sparkle tests in
  `tests/test_stage_bundle.py`, `SparkleWorkflowTests` in
  `scripts/tests/test_draft_release_workflow.py`, the command in
  `ui/tests/app-commands.test.js`.
- 2026-12-22, after the owner's first look at a real update (26.12.21.1 was offered
  26.12.21.2): the window was in English and showed the build paragraph, and Check for
  Updates… could not be reached before a project was open. Now `CFBundleLocalizations`
  and `updater.match_language` set the language, the release text is the changelog alone,
  and `native_menu.add_app_item` puts the item in the Kuulas menu. pywebview's English
  Edit and View are found by their actions (docs/desktop.md "The native menu bar").
  Checked with the real AppKit by the packaged selftest (`mac_menus`).
- Not done: the tag-push `dmg` job (not the draft route) signs nothing; delta updates;
  a beta channel. The first update can only reach a Kuulas that already has Sparkle: the
  release that adds it is installed by hand.

### WP89 — Mic leak in the transcript: one word, not three (owner, 2026-12-17)

Status: **built 2026-12-17** against synthetic words; not measured on a real episode.
Owner: "mic leak = same transcript on several channels at almost same timestamp. ui problem,
what do we do about it?" (screenshot: "tunne." on Tuija, Tuukka and Antto at 4:16,438 /
4:16,463 / 4:16,478), then "kyllä rakenna".

The transcript already leaves out words in closed Auto-Silence or gate stretches; these
show because the leak keeps the track open. The fix is in the view, not the audio:

- `src/kuulas/word_echo.py` (pure): two words on different tracks are copies when their
  texts match (case and punctuation aside) and their starts are within 80 ms, or within
  250 ms when the word before or after them on both tracks is a copy too. A group of
  copies keeps the word on the track with the most words within 3 s (the speaker has the
  sentence, the leak only its louder words); the earliest on a tie. The kept word lists
  the others' tracks in `echoes`.
- `Session.heard_words` folds, so `GET /api/words`, `cut_words` indices and the MCP tools
  count the same list.
- The panel shows a small "+2" after the word, its tooltip names the tracks
  (`echoMark`, `ui.transcript.echo_title`).
- Built 2026-12-20: View > Show Mic Leak (`view.show_mic_leak`, off by default,
  remembered per user). `fold(keep_leaks=True)` keeps the copies in place, each with
  `leak_of` (the speaker's track); `GET /api/words?leaks=1` and `cut_words {leaks: true}`
  count positions in that longer list, and the UI sends the flag with both (`api.js`
  `setWordLeaks`). The panel dims a copy and names the speaker (`leakMark`). The subtitle
  and text exports read `heard_words`, so they always fold.
- Not done: using the track levels instead of the word density to pick the speaker, and a
  "close the leaks" command that gates those stretches (it changes audio: its own step,
  owner to decide).
- Tests: `tests/test_word_echo.py`, `test_words_fold_mic_leak_under_the_speaker`,
  `test_words_with_leaks_keep_the_copies_and_cut_words_counts_the_same` and
  `test_exports_fold_mic_leak_like_the_panel` in `tests/test_server.py`, `echoMark` and
  `leakMark` in `ui/tests/transcript-model.test.js`, the menu item in
  `ui/tests/menu-model.test.js`, the request in `ui/tests/api.test.js`.

### WP91 — A calm Editointi (owner, 2026-12-22; design in `docs/design/CALM-EDIT.md`)

Status: parts A and B built 2026-12-22, tried in Chrome, not yet seen on a Mac.

- **A. Two groups of buttons, fewer defaults.** `ui/always-bar.js` draws Search, Undo, Redo, Import and
  Export above the workspace switch in every workspace (`ALWAYS_BUTTONS` in `ui/toolbar-model.js`); they
  are in no layout, and one stored in a layout before is dropped. The rail under the switch holds the
  workspace's own buttons, at most four at first. Editointi starts with the side panel closed; the status
  bar's Side panel button is always there. `ui/layout-defaults.js` runs once per user: whoever has any
  setting remembered gets the old defaults written down as their own (`CLASSIC_TOOLBARS`, the panel open),
  so only a new user meets the new ones. View > Toolbar > Reset toolbar gives the new buttons.
- **B. The selection's own commands beside it.** `ui/selection-bar.js` (what and where:
  `ui/selection-bar-model.js`): a small bar next to a range or clips on the timeline, in Editointi only. The
  transcript had its own over chosen words already. `view.selection_bar` switches it; on for a new user, off
  for the others.
- Tests: `ui/tests/layout-defaults.test.js`, `selection-bar-model.test.js`, `toolbar-model.test.js`, `toolbar-view.test.js`,
  `workspace-model.test.js`.
- **The tips card (owner, 2026-12-22):** ten essentials from import to export on the first page, then a page per step of
  the work, which follows the workspace once the essentials are done. Its content alone is `ui/core-loop-rows.js` (and `ui.coreloop.*` in the locales).
- **C. Fewer marks on the clips (owner, 2026-12-23), for everyone.** `ui/clip-marks.js`: at rest one state is said
  once; names, tags, locks and gain lines show on the clip pointed at or selected. Default-on switches lose the
  accent. Built 2026-12-23, tried in Chrome. Tests: `ui/tests/clip-marks.test.js`.
- **D. The control column and the track headers (owner, 2026-12-23), for everyone.** The column has its own surface and
  soft buttons; the name is a filled tag in the speaker's hue; the hue bars, the bus spine and the cards at rest are gone and
  the gutter is 44 px. Built 2026-12-23, tried in Chrome in light and dark.
- **Open:** watch a new user import, cut and export one episode without help, and correct the lists.

### WP88 — Fast transcript first, exact word starts later (owner, 2026-12-16)

Status: **built 2026-12-16**, against a fake tool only; not yet run on a real Colab. Fixed 2026-12-21: an align job waits until the fast job it follows is taken in (`after` in `Session._ingest`); before, when both were done before a poll, the align job could come first in the list and be dropped as a conflict (a flaky Mac CI test showed it). Owner: show the transcript as
soon as possible and correct the word timing afterwards. The podcast side is `colab-transcribe --align-only`
(podcast PR #342, `docs/KUULAS-COLAB.md` "Fast transcript first, exact starts later"); the pin is e9f1e21.

- **Two jobs.** With the word-start correction on (the Colab setting, default), a Colab job transcribes without the
  aligner and keeps the Colab session (`--keep-session`). Its words are added at once with Whisper's own times and a
  notice saying they are provisional. The worker then queues an align job (`backend: "colab-align"`, `after: <fast
  job>`), keeps a copy of each fast result (`<job>.<media>.fast.json`) and runs `--align-only` in the same process,
  so the audio comes from the session's upload cache. With the correction off there is one run, as before.
- **Carrying corrections over** (`src/kuulas/word_timing.py`): the stored words carry no index, so the current words
  are lined up with the fast words by text (`difflib`, autojunk off). A matched word takes the aligned time of its fast
  word (the aligned file's `i`); a corrected range is mapped linearly from its old span onto the aligned span of the
  words it replaced; deleted words stay deleted; the result is in time order. One undo step, timing marker `ctc-v1`.
  If less than half of the fast words are still there, the transcript is another one: it stays and a notice says so.
- **Failure keeps the fast words.** A failed or cancelled align job leaves the transcript as it is, with a notice.
- **UI:** while the align job runs, the transcript dock's row says "Correcting the word times…" with its progress and
  Cancel; the job toast says the same. No new command: the state is passive and ends by itself.
- Tests: `tests/test_word_timing.py`, the WP88 sections of `tests/test_transcribe_worker.py`,
  `tests/test_background_transcribe.py`, `tests/test_colab_transcribe.py` and `ui/tests/transcript-offer.test.js`.
- **Open:** a real two-step run on Colab (time of the align step with the GPU aligner, podcast PR #341).

### WP87 — Choose the Colab transcription model

Status: **built 2026-10-30** (v26.10.30.1; Colab Whisper engine updated in v26.11.1.3). Colab settings offer Whisper
large-v3-turbo (`whisper`), Parakeet Ultra (`parakeet-ultra`), and a custom
backend model ID. Existing `turbo` settings migrate to `whisper`; local
Orukeet is unchanged. The packaged Colab command pins shared podcast
revision `8fc54ff6dfde7d2cce71eff6b1dc93196eba56de`, which implements both
built-in IDs and runs Whisper with faster-whisper 1.2.1. Kuulas accepts the
timing labels returned by either engine.
English/Finnish labels and help are included. Unit, UI, and static checks pass;
a live Colab run and packaged installation remain owner/release checks.

