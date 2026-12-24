# CI and urgent builds

## Normal pull requests

Pull requests run jobs selected by the files they touch. Python changes run
the full pytest suite on macOS first - the macOS shards are the merge gate -
and the Linux shards follow once the macOS ones finish, so their results may
land after a merge; a failed macOS shard does not hide the Linux result. Ruff
runs on Linux in parallel as before. UI, locale, generated-key and prototype changes run the full Node suite
and Biome on Linux. Workflow changes run both groups. The workflow uses Node 24
for UI tests and Node 24-compatible GitHub Actions; the changed-path filter runs
on `dorny/paths-filter@v4`. Documentation-only changes skip these code checks.

Python tests also read `ui/`, `viewer/`, `CHANGELOG.md` and `docs/SCRIPTING.md` (measured
2026-12-24 by recording every file the suite opens). A change to only those runs the Python
suite on Linux, with no macOS job. A new test that reads another place outside `src/` and
`tests/` needs its path in `python_reads` in `ci.yml`. `scripts/check_docs.py` runs on the
real documents on every pull request, documentation-only ones too.

Linux jobs install their apt packages with `scripts/ci_apt.sh`: 4 minutes at most for each
step and three tries. A mirror that stopped answering held a job for 15 minutes on 2026-12-24
before any test had run.

A manual `workflow_dispatch` runs every group.

Every push to `main` runs the whole Python suite, the UI suite and the lint again, on
Linux only. From 2026-10-29 to 2026-12-23 a merge ran no tests, to save an identical
second run. It is not identical: a pull request is tested against the `main` of its time,
and a red `main` then showed only in the weekly run (2026-12-21). macOS runners are
scarce, so a push takes none; the nightly run covers macOS.

The Linux desktop smoke check runs only when the desktop wrapper, its tests,
or Python dependency configuration changes. Run it manually from Actions when
you need to recheck that boundary without changing those files. The complete
CI workflow also has a manual `workflow_dispatch` trigger for a full two-OS
recheck.

The DMG workflow checks out Podcast’s `packages` and `apps` with Git sparse
checkout. This excludes case-colliding agent-note directories that make a full
checkout appear dirty on macOS, while preserving the package sources and root
project metadata.

## Hotfix build without waiting for full CI

The `dmg` workflow is deliberately independent of CI. In Actions, select
**dmg → Run workflow** and choose the hotfix branch. It builds the app and runs
the packaging self-test, then uploads a downloadable artifact for 30 days. A
`v*` tag triggers the same build and publishes the DMG and checksum to a GitHub
Release. This path allows an urgent fix to be packaged while the full test
matrix is still running; review the change and the DMG self-test result before
tagging a release.

The manual DMG build does not run the full Python/UI suites, and an artifact
from a branch is not a GitHub Release. Keep those checks and release steps
explicit when urgency requires bypassing the usual PR gate.

## Rebuild a committed release locally

On an Apple-silicon Mac with full Xcode selected, `uv`, `git`, and network
access, use the release wrapper from a Kuulas checkout:

```sh
scripts/build_release_dmg.sh --ref v26.10.30.2 --out ~/Desktop/kuulas-dmg
```

The wrapper builds the exact Kuulas tag and the Podcast commit pinned by the DMG
workflow of that same ref (read from its `.github/workflows/dmg.yml`, so it never goes
stale). It fetches `origin/main`
if that Podcast commit is missing from the local object database, then creates
temporary detached worktrees and removes them when the build finishes. The
source checkouts are left untouched. Use `--podcast-repo PATH` if the sibling
`../podcast` checkout is elsewhere, or `--podcast-commit SHA` to reproduce a
different workflow pin. `scripts/build_release_dmg.sh --help` lists all options.

The lower-level `scripts/build_dmg.sh` remains available for CI and for callers
that already manage a clean Kuulas checkout and `PODCAST_SRC` themselves.
