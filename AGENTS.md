# kuulas: instructions for any coding agent

kuulas is a local multitrack spoken-word editor (Python 3.13 engine, browser UI
in `ui/`). It imports `speechmix` and `nhsx` from the podcast repo at
`../podcast`; never copy that code.

Start here:

1. `docs/handoffs/2026-10-16-next-tasks.md`: what to work on next and how.
2. `docs/PLAN.md`: the ground rules at the top (binding) and the work
   package you are doing. `ROADMAP.md` says what kuulas must do.
3. `docs/FORMAT.md` for anything stored in a project.

Non-negotiable, in short:

- Red-green TDD: write the work package's tests first, see them fail, then
  implement. Never weaken a test or a lint rule.
- Before committing: `uv run pytest -q`, `uv run ruff check .`; for UI
  `node --test ui/tests/` and `npx --yes @biomejs/biome@2.2.4 check ui/`.
- Every user-facing string is a key in `src/kuulas/locales/en.json` and
  `fi.json` (natural Finnish). To change one where it shows, run from a checkout
  with `KUULAS_COPY_EDIT=1` and press F8 (`docs/COPY-EDIT.md`; dev only, never
  in the app).
- One task, one git worktree and branch. Work lands as a pull request;
  the owner reviews and merges, agents never push to main. Do not
  bump the version or edit `CHANGELOG.md`, `ROADMAP.md` or PLAN status lines
  unless you are the integrator.
- This repo is on GitHub (`ollisulopuisto/kuulas`) and uses pull requests,
  like the owner's other repos (for example vikasietotila's `GEMINI.md`).

## Coordinator channel (agents that take tasks from the coordinator)

Each such agent has a pair of files in
`/Users/dst/Documents/koodi/kuulas/.agents/`, named after it: `agy.md` and
`agy-reply.md` for agy, `opencode.md` and `opencode-reply.md` for opencode.
Tasks, rules and review verdicts arrive in `<name>.md`; you answer only in
`<name>-reply.md` (append-only). Each file has exactly one writer, and you
use only your own pair. The folder is not in git, so use the absolute path from
any worktree. The protocol is at the top of your `<name>.md`: re-read it before
every task, claim a task before starting, and report when it is ready for
review.

## Repo facts (verified 2026-11-17)

Checks (mirroring `.github/workflows/ci.yml`):

- Python 3.13: `uv sync`, then `uv run pytest -q` and `uv run ruff check .`
- UI: `node --test ui/tests/*.test.js` and `npx --yes @biomejs/biome@2.2.4 check ui/` (Node 24)
- Audio tests need ffmpeg plus PortAudio/libsndfile. Ubuntu: `sudo apt-get install -y ffmpeg libportaudio2 libsndfile1`; macOS: `brew install ffmpeg`.
- The engine imports `speechmix` and `nhsx` as path dependencies from a sibling checkout of `ollisulopuisto/podcast` at `../podcast`; without it `uv sync` and the tests fail.

CI quirks:

- CI is change-scoped (dorny/paths-filter in `.github/workflows/ci.yml`); documentation-only PRs skip the Python/UI suites; a PR that touches only `ui/`, `viewer/`, `CHANGELOG.md` or `docs/SCRIPTING.md` runs the Python suite on Linux, because tests read them. Every push to main runs the full Linux and UI suites; so do workflow_dispatch and the weekly schedule.
- macOS is the merge gate and starts immediately. On a pull request it runs one shard with only the test files that touch the operating system (`--kuulas-subset=mac`, rule in `scripts/run_changed_pytests.py`); the whole suite runs on Linux, in shards staggered behind the Mac result. The whole suite also runs on macOS (two shards, `.github/workflows/mac-tests.yml`) nightly, by hand, in the weekly run and before every dmg build (`dmg.yml`: the build jobs `needs: mac-tests`). macOS runners are scarce and shared across the account, so do not add macOS jobs or shards to the pull request path: measure the queue first. Windows is off: it is red on main and was disabled by the owner on 2026-10-26 (comment in ci.yml).

A test that fails sometimes is a bug, in the test or in kuulas. There is no list of known
flaky tests, and "passes alone" or "passes on a rerun" is not an answer:

- Find what differs between the run that failed and the one that passed. The two Colab
  cancel tests were listed as "flaky under load" for two months; they failed every time in
  a run started with `&` (it ignores SIGINT) and never otherwise.
- Wait for the event, not for a time. A limit is there for a real fault only: 30 s.
- A time budget is CPU time (`tests/budget.py`), so other work on the machine does not
  count. "X does not wait for Y": hold Y up with an event and check that X gets through.
- A browser test goes through `ui/tests/browser-page.js`.
- After changing a test, break the code it guards and see it fail.
- If the cause is not in your diff and you cannot fix it there, open an issue with the
  output. Do not rerun until it is green.

Merge gate: a PR merges only when the required CI checks are green on the current head and the owner has said so for that PR (owner's standing rule). Devin review is no longer part of the gate: the owner has no access to it, so do not wait for it or cite it.

Loop guard: if the same check fails twice with the same error, stop. Report the command, the error and what you tried instead of retrying a third time or patching blind.
