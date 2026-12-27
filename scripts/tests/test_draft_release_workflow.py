"""Focused workflow guards. Run with Python + PyYAML, no macOS or side effects."""

import fnmatch
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]


def require(condition):
    if not condition:
        raise AssertionError("Workflow invariant failed")


class DraftReleaseTests(unittest.TestCase):
    def setUp(self):
        self.jobs = yaml.safe_load((ROOT / ".github/workflows/dmg.yml").read_text())[
            "jobs"
        ]
        self.draft = self.jobs["draft-release"]

    def test_generated_release_tags_do_not_start_another_build(self):
        workflow = yaml.safe_load((ROOT / ".github/workflows/dmg.yml").read_text())
        # PyYAML's YAML 1.1 loader treats the GitHub Actions key `on` as True.
        triggers = workflow.get("on", workflow.get(True))
        patterns = triggers["push"]["tags"]

        def matches(tag):
            selected = False
            for pattern in patterns:
                negative = pattern.startswith("!")
                if fnmatch.fnmatchcase(tag, pattern[1:] if negative else pattern):
                    selected = not negative
            return selected

        require(matches("v26.11.25.2"))
        require(matches("v26.11.25.2-rc.1"))
        require(not matches("v26.11.25.2-test.45667833406.1"))
        require(not matches("v26.11.25.1-test.45591603824.1"))
        require(not matches("main"))
        require("workflow_dispatch" in triggers)
        require("draft_release" in triggers["workflow_dispatch"]["inputs"])

    def test_exclusive_selection_and_arm64_runner(self):
        require("!(github.event_name" in self.jobs["dmg"]["if"])
        require("inputs.draft_release" in self.draft["if"])
        require(self.draft["runs-on"] == "macos-15")

    def test_no_storage_writes(self):
        for step in self.draft["steps"]:
            require("actions/cache" not in step.get("uses", ""))
            require("upload-artifact" not in step.get("uses", ""))
        uv = next(s for s in self.draft["steps"] if "setup-uv" in s.get("uses", ""))
        require(uv["with"]["enable-cache"] is False)
        require(uv["with"]["save-cache"] is False)
        require(
            self.draft["steps"][1]["with"]["ref"] == "${{ steps.source.outputs.sha }}"
        )

    def test_notarization_required_and_draft_target(self):
        runs = "\n".join(s.get("run", "") for s in self.draft["steps"])
        require('test -n "$APPLE_ID"' in runs)
        require('test -n "$APPLE_APP_PASSWORD"' in runs)
        require("--password" not in runs)
        require("--keychain-profile kuulas-ci-notary" in runs)
        require("shasum -a 256 -c SHA256.txt" in runs)
        require("stapler validate" in runs)
        require("--draft --prerelease" in runs)
        require('--target "$BUILD_SHA"' in runs)
        require("release_notes.py kuulas/CHANGELOG.md" in runs)

    def build_jobs(self):
        """The jobs that build a dmg (they have steps); the test job only calls one."""
        return [job for job in self.jobs.values() if "steps" in job]

    def test_both_routes_keep_secrets_out_of_argv_and_checksums_portable(self):
        for job in self.build_jobs():
            runs = "\n".join(s.get("run", "") for s in job["steps"])
            require('--password "$APPLE_APP_PASSWORD"' not in runs)
            require('-p "$KEYCHAIN_PASSWORD"' not in runs)
            require('-P "$P12_PASSWORD"' not in runs)
            require("macos_ci_credentials.py import-certificate" in runs)
            require("macos_ci_credentials.py store-notary-credentials" in runs)
            require("shasum -a 256 -c SHA256.txt" in runs)

    def test_checksum_filename_matches_sanitized_release_asset(self):
        for job in self.build_jobs():
            step = next(s for s in job["steps"] if s.get("name") == "What was built")
            with tempfile.TemporaryDirectory() as directory:
                dist = pathlib.Path(directory) / "dist"
                dist.mkdir()
                (dist / "Kuulas 26.11.8.1.dmg").write_bytes(b"dummy disk image")
                # Execute the owned workflow step only against a dummy image.
                subprocess.run(  # noqa: S603
                    ["/bin/bash", "-euc", step["run"]],
                    env={"PATH": "/usr/bin:/bin", "RUNNER_TEMP": directory},
                    check=True, capture_output=True,
                )
                require("  Kuulas.26.11.8.1.dmg" in (dist / "SHA256.txt").read_text())
                require((dist / "Kuulas.26.11.8.1.dmg").is_file())

    def test_shell_syntax(self):
        for step in self.draft["steps"]:
            if "run" in step:
                # Execute the owned workflow step only against a dummy image.
                subprocess.run(
                    ["/bin/bash", "-n"], input=step["run"], text=True, check=True
                )


# A reference to the secret, not a secret.
KEY_SECRET = (
    "${{ secrets.SPARKLE_ED_PRIVATE_KEY || secrets.SPARKLE_PRIVATE_KEY }}")  # noqa: S105


class SparkleWorkflowTests(unittest.TestCase):
    """WP90: the release build signs the update; publishing a release writes the feed."""

    def test_the_release_build_signs_the_dmg_and_ships_the_record(self):
        jobs = yaml.safe_load((ROOT / ".github/workflows/dmg.yml").read_text())["jobs"]
        steps = jobs["draft-release"]["steps"]
        names = [s.get("name") for s in steps]
        sign = steps[names.index("Sign the update for Sparkle")]
        # After the dmg has its final name and before the release is made.
        signing = names.index("Sign the update for Sparkle")
        require(names.index("What was built") < signing)
        require(signing < names.index("Publish draft Release directly"))
        # The name Headphoner, Solmu and Postilaatikko use; the first name still works.
        require(sign["env"]["SPARKLE_ED_PRIVATE_KEY"] == KEY_SECRET)
        # The key reaches sign_update as a private file, never as an argument.
        require("--ed-key-file" in sign["run"])
        # Twice: the emptiness test and the private file.
        require(sign["run"].count("$SPARKLE_ED_PRIVATE_KEY") == 2)
        require("sparkle_item.py" in sign["run"])
        publish = steps[names.index("Publish draft Release directly")]["run"]
        require("sparkle.json" in publish)
        subprocess.run(["/bin/bash", "-n"], input=sign["run"], text=True, check=True)

    def test_both_builds_embed_the_public_half_of_the_secret_key(self):
        jobs = yaml.safe_load((ROOT / ".github/workflows/dmg.yml").read_text())["jobs"]
        for name in ("dmg", "draft-release"):
            step = next(s for s in jobs[name]["steps"]
                        if s.get("name") == "Build the .dmg")
            require(step["env"]["SPARKLE_ED_PRIVATE_KEY"] == KEY_SECRET)
            run = step["run"]
            sourced = run.index("source scripts/sparkle_env.sh")
            require(sourced < run.index("build_dmg.sh"))
        env = (ROOT / "scripts/sparkle_env.sh").read_text()
        # The private key goes no further than the line that derives the public one.
        require("unset SPARKLE_ED_PRIVATE_KEY" in env)
        require("sparkle_public_key.py" in env)

    def test_the_feed_is_written_on_release_events_to_its_own_branch(self):
        workflow = yaml.safe_load((ROOT / ".github/workflows/appcast.yml").read_text())
        triggers = workflow.get("on", workflow.get(True))
        types = set(triggers["release"]["types"])
        require({"published", "deleted", "edited"} <= types)
        require("workflow_dispatch" in triggers)
        runs = "\n".join(s.get("run", "") for s in workflow["jobs"]["appcast"]["steps"])
        require("make_appcast.py" in runs)
        require("HEAD:appcast" in runs)
        # The token stays in the checkout's git config, never on a command line.
        require("x-access-token" not in runs)
        require(workflow["permissions"] == {"contents": "write", "pages": "write"})
        # Pages builds nothing for a push made with the workflow's own token; and the run
        # is done only when the address the app reads gives the new feed.
        require("pages/builds" in runs)
        require("src/kuulas/updater.py" in runs and "cmp -s" in runs)

    def test_no_app_is_built_with_a_dead_feed_address(self):
        jobs = yaml.safe_load((ROOT / ".github/workflows/dmg.yml").read_text())["jobs"]
        steps = next(j["steps"] for j in jobs.values()
                     if str(j.get("name", "")).startswith("build direct draft"))
        names = [s.get("name") for s in steps]
        require(names.index("The update feed answers") < names.index("Build the .dmg"))
        for path, name in (("scripts/stage_bundle.py", "SPARKLE_FEED"),
                           ("src/kuulas/updater.py", "FEED_URL")):
            text = (ROOT / path).read_text()
            require(f'\n{name} = "https://ollisulopuisto.github.io/' in text)


class MacTestsWorkflowTests(unittest.TestCase):
    """The macOS Python tests live in one reusable workflow with several callers."""

    def load(self, name):
        text = (ROOT / ".github/workflows" / name).read_text()
        workflow = yaml.safe_load(text)
        # PyYAML's YAML 1.1 loader treats the GitHub Actions key `on` as True.
        workflow["triggers"] = workflow.get("on", workflow.get(True))
        return workflow

    def test_it_runs_nightly_by_hand_and_when_called(self):
        triggers = self.load("mac-tests.yml")["triggers"]
        require("workflow_call" in triggers)
        require("workflow_dispatch" in triggers)
        require(triggers["schedule"][0]["cron"].split()[2:] == ["*", "*", "*"])

    def test_the_shard_total_comes_from_the_matrix_not_a_second_number(self):
        job = self.load("mac-tests.yml")["jobs"]["tests"]
        runs = " ".join(step.get("run", "") for step in job["steps"])
        require("--kuulas-shard=${{ matrix.shard }}/${{ strategy.job-total }}" in runs)
        require("--kuulas-subset=" in runs)

    def test_the_podcast_drift_tests_are_left_out_when_a_revision_is_pinned(self):
        # tests/test_colab_protocol.py compares kuulas with the podcast repository's
        # main branch (it reads origin/main there). Against a pinned older revision it
        # fails for no reason that concerns the build: a pinning caller must not run it.
        job = self.load("mac-tests.yml")["jobs"]["tests"]
        runs = " ".join(step.get("run", "") for step in job["steps"])
        require("inputs.podcast_ref != ''" in runs)
        require("--ignore=tests/test_colab_protocol.py" in runs)

    def test_reports_are_uploaded_only_when_the_caller_allows_it(self):
        job = self.load("mac-tests.yml")["jobs"]["tests"]
        upload = [s for s in job["steps"] if "upload-artifact" in s.get("uses", "")]
        require(len(upload) == 1)
        require("inputs.upload_reports" in upload[0]["if"])

    def test_pull_requests_run_the_os_dependent_subset_on_one_runner(self):
        job = self.load("ci.yml")["jobs"]["python-tests-mac"]
        require(job["uses"] == "./.github/workflows/mac-tests.yml")
        require("github.event_name == 'pull_request' && 'mac'" in job["with"]["subset"])
        require("&& '[1]'" in job["with"]["shards"])

    def test_the_other_events_run_everything_on_two_shards(self):
        job = self.load("ci.yml")["jobs"]["python-tests-mac"]
        require("|| ''" in job["with"]["subset"])
        require("|| '[1, 2]'" in job["with"]["shards"])


class DmgNeedsTheMacTestsTests(unittest.TestCase):
    """A dmg is only built once the whole macOS suite passed on the packaged podcast."""

    def setUp(self):
        self.text = (ROOT / ".github/workflows/dmg.yml").read_text()
        self.jobs = yaml.safe_load(self.text)["jobs"]

    def test_both_build_paths_wait_for_the_tests(self):
        for job_id in ("dmg", "draft-release"):
            with self.subTest(job=job_id):
                needs = self.jobs[job_id].get("needs", [])
                needs = [needs] if isinstance(needs, str) else needs
                require("mac-tests" in needs)

    def test_the_tests_run_everything_without_writing_actions_storage(self):
        job = self.jobs["mac-tests"]
        require(job["uses"] == "./.github/workflows/mac-tests.yml")
        require(job["with"].get("subset", "") == "")
        require(job["with"]["shards"] == "[1, 2]")
        # The direct draft release writes nothing to Actions storage: no report artifact.
        require(job["with"]["upload_reports"] is False)

    def test_the_tests_use_the_podcast_revision_that_gets_packaged(self):
        pinned = set(re.findall(r"ref: ([0-9a-f]{40})\n\s+path: podcast", self.text))
        require(len(pinned) == 1)
        tested = self.jobs["mac-tests"]["with"]["podcast_ref"]
        require({tested} == pinned)


class CiPinsThePodcastTests(unittest.TestCase):
    """Pull request CI tests the packaged podcast revision, not its moving head."""

    def test_every_podcast_checkout_and_the_mac_tests_use_the_dmg_pin(self):
        dmg = (ROOT / ".github/workflows/dmg.yml").read_text()
        pin = re.findall(r"ref: ([0-9a-f]{40})\n\s+path: podcast", dmg)[0]
        ci = (ROOT / ".github/workflows/ci.yml").read_text()
        checkouts = re.findall(
            r"repository: ollisulopuisto/podcast\n\s+(ref: [^\n]+\n\s+)?path: podcast", ci
        )
        require(len(checkouts) == 3)
        require(all(c.strip() == f"ref: {pin}" for c in checkouts))
        job = yaml.safe_load(ci)["jobs"]["python-tests-mac"]
        require(job["with"]["podcast_ref"] == pin)


class MainRunsTheTestsTests(unittest.TestCase):
    """What was merged is tested as it is on main: a pull request was tested against the
    main of its time. Linux only; macOS runs the whole suite nightly."""

    def setUp(self):
        self.workflow = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text())
        self.triggers = self.workflow.get("on", self.workflow.get(True))
        self.jobs = self.workflow["jobs"]

    def test_a_push_to_main_starts_it(self):
        require(self.triggers["push"] == {"branches": ["main"]})

    def test_a_push_runs_every_suite(self):
        steps = {step.get("id"): step for step in self.jobs["changes"]["steps"]}
        require(steps["filter"]["if"] == "github.event_name == 'pull_request'")
        require(steps["manual"]["if"] == "github.event_name != 'pull_request'")

    def test_a_push_takes_no_mac_runner(self):
        require("github.event_name != 'push'" in self.jobs["python-tests-mac"]["if"])
        guards = self.jobs["release-workflow-guards"]["strategy"]["matrix"]["os"]
        require("github.event_name == 'push' && '[\"ubuntu-latest\"]'" in guards)

    def test_only_a_newer_push_to_the_same_pull_request_cancels_a_run(self):
        require(self.workflow["concurrency"]["cancel-in-progress"]
                == "${{ github.event_name == 'pull_request' }}")


class PullRequestsTestWhatTheyTouchTests(unittest.TestCase):
    """Python tests also read the page, the viewer and two documents. A pull request
    that changes only those ran no Python test before 2026-12-24."""

    def setUp(self):
        ci = ROOT / ".github/workflows/ci.yml"
        self.jobs = yaml.safe_load(ci.read_text())["jobs"]

    def test_files_that_python_tests_read_start_the_linux_suite(self):
        steps = {step.get("id"): step for step in self.jobs["changes"]["steps"]}
        filters = yaml.safe_load(steps["filter"]["with"]["filters"])
        reads = filters["python_reads"]
        require({"ui/**", "viewer/**", "CHANGELOG.md", "docs/SCRIPTING.md"} <= set(reads))
        require("python_reads == 'true'" in self.jobs["python-tests"]["if"])
        require("python_reads" not in self.jobs["python-tests-mac"]["if"])
        for step in self.jobs["python-tests"]["steps"]:
            condition = step.get("if", "")
            if "uv run pytest" in step.get("run", "") and "'Windows' &&" not in condition:
                require("outputs.python" not in condition)

    def test_the_real_documents_are_checked_on_every_pull_request(self):
        guards = self.jobs["release-workflow-guards"]
        require("if" not in guards)
        require(any("scripts/check_docs.py" in step.get("run", "")
                    for step in guards["steps"]))


class CiShardTests(unittest.TestCase):
    """The Linux Python test shards must cover the whole suite and stay consistent."""

    def test_the_ubuntu_shards_run_all_of_their_shards_and_none_twice(self):
        text = (ROOT / ".github/workflows/ci.yml").read_text()
        job = yaml.safe_load(text)["jobs"]["python-tests"]
        matrix = job["strategy"]["matrix"]["shard"]
        in_name = re.search(r"shard \$\{\{ matrix\.shard \}\}/(\d+)", job["name"])
        in_runs = {
            int(total)
            for step in job["steps"]
            for total in re.findall(
                r"--kuulas-shard=\$\{\{ matrix\.shard \}\}/(\d+)", step.get("run", "")
            )
        }
        require(matrix == list(range(1, len(matrix) + 1)))
        require(int(in_name.group(1)) == len(matrix))
        require(in_runs == {len(matrix)})


class AptInstallTests(unittest.TestCase):
    """A mirror that stops answering must not hold a job (2026-12-24: 15 minutes)."""

    def _run(self, apt_get: str) -> tuple[subprocess.CompletedProcess, list[str]]:
        with tempfile.TemporaryDirectory() as folder:
            here = pathlib.Path(folder)
            log = here / "log"
            if shutil.which("timeout") is None:
                # macOS has none (the script runs on Linux only). This one takes the same
                # arguments (-k 10 <seconds> <command>) and does cut the command off.
                shim = here / "timeout"
                shim.write_text("#!/bin/bash\nshift 2\n"
                                "exec perl -e 'alarm shift; exec @ARGV' \"$@\"\n")
                shim.chmod(0o755)
            for name, body in (
                ("sudo", 'exec "$@"'),
                ("dpkg", f'echo "dpkg $*" >> "{log}"'),
                ("apt-get", f'echo "apt-get $*" >> "{log}"\n{apt_get.format(log=log)}'),
            ):
                (here / name).write_text(f"#!/bin/bash\n{body}\n")
                (here / name).chmod(0o755)
            env = {**os.environ, "PATH": f"{folder}:{os.environ['PATH']}",
                   "CI_APT_LIMIT": "1"}
            done = subprocess.run(  # noqa: S603
                ["/bin/bash", str(ROOT / "scripts/ci_apt.sh"), "ffmpeg"],
                env=env, capture_output=True, text=True, timeout=60, check=False)
            return done, log.read_text().splitlines()

    def test_every_workflow_installs_through_the_time_limited_script(self):
        for path in (ROOT / ".github/workflows").glob("*.yml"):
            require("apt-get" not in path.read_text())

    def test_an_install_that_hangs_is_cut_off_and_tried_again(self):
        done, log = self._run('[ "$(grep -c apt-get "{log}")" -gt 1 ] || exec sleep 30')
        require(done.returncode == 0)
        require(log == ["apt-get update", "dpkg --configure -a",
                        "apt-get update", "apt-get install -y ffmpeg"])

    def test_it_gives_up_after_three_tries(self):
        done, log = self._run("exit 100")
        require(done.returncode == 1)
        require(log.count("apt-get update") == 3)


class PinnedActionsTest(unittest.TestCase):
    """An action by a movable tag is whatever its owner, or a thief, points the tag at."""

    def test_every_action_is_an_exact_commit_with_its_version_beside_it(self):
        files = sorted((ROOT / ".github" / "workflows").glob("*.yml"))
        require(files)
        loose = [
            f"{path.name}: {line.strip()}"
            for path in files
            for line in path.read_text(encoding="utf-8").splitlines()
            if re.match(r"\s*(- )?uses:", line) and "uses: ./" not in line
            and not re.search(r"@[0-9a-f]{40} # v\d+\.\d+\.\d+$", line)
        ]
        require(not loose)

    def test_only_the_jobs_that_make_a_release_may_write(self):
        workflow = yaml.safe_load(
            (ROOT / ".github" / "workflows" / "dmg.yml").read_text(encoding="utf-8"))
        require(workflow["permissions"] == {"contents": "read"})
        writers = {name for name, job in workflow["jobs"].items() if "permissions" in job}
        require(writers == {"dmg", "draft-release"})
        # ... and what the build runs there gets no token.
        for name in writers:
            checkouts = [step for step in workflow["jobs"][name]["steps"]
                         if step.get("uses", "").startswith("actions/checkout@")]
            require(len(checkouts) == 2)
            require(all(step["with"].get("persist-credentials") is False
                        for step in checkouts))



class PythonUpdatesTest(unittest.TestCase):
    """Dependabot cannot read the podcast checkout beside this one, so its uv entry failed
    every week and offered nothing. The report does that job."""

    def test_dependabot_is_not_asked_for_what_it_cannot_do(self):
        config = yaml.safe_load(
            (ROOT / ".github" / "dependabot.yml").read_text(encoding="utf-8"))
        asked = {entry["package-ecosystem"] for entry in config["updates"]}
        require(asked == {"github-actions"})
        require('path = "../podcast/' in (ROOT / "pyproject.toml").read_text("utf-8"))

    def test_the_report_waits_a_week_and_may_write_only_the_issue(self):
        workflow = yaml.safe_load((ROOT / ".github" / "workflows" / "python-updates.yml")
                                  .read_text(encoding="utf-8"))
        require(workflow["permissions"] == {})
        (job,) = workflow["jobs"].values()
        require(job["permissions"] == {"contents": "read", "issues": "write"})
        steps = {step.get("name"): step for step in job["steps"]}
        look = steps["Look for updates"]
        require('uv lock --upgrade --exclude-newer "7 days" --dry-run' in look["run"])
        require("pipefail" in look["run"])  # a failed look is not "no updates"
        # Resolving can run a package's own build code: the token is not there.
        require("env" not in look and "env" not in job and "env" not in workflow)
        require(steps["Keep one issue up to date"]["env"]["GH_TOKEN"])
        for step in job["steps"]:
            if "checkout@" in step.get("uses", ""):
                require(step["with"]["persist-credentials"] is False)


if __name__ == "__main__":
    unittest.main()
