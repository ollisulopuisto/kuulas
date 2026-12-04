"""Focused workflow guards. Run with Python + PyYAML, no macOS or side effects."""

import fnmatch
import pathlib
import re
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
        require("Current version has no changelog heading" in runs)

    def test_both_routes_keep_secrets_out_of_argv_and_checksums_portable(self):
        for job in self.jobs.values():
            runs = "\n".join(s.get("run", "") for s in job["steps"])
            require('--password "$APPLE_APP_PASSWORD"' not in runs)
            require('-p "$KEYCHAIN_PASSWORD"' not in runs)
            require('-P "$P12_PASSWORD"' not in runs)
            require("macos_ci_credentials.py import-certificate" in runs)
            require("macos_ci_credentials.py store-notary-credentials" in runs)
            require("shasum -a 256 -c SHA256.txt" in runs)

    def test_checksum_filename_matches_sanitized_release_asset(self):
        for job in self.jobs.values():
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


class CiShardTests(unittest.TestCase):
    """The Python test shards must cover the whole suite and stay consistent."""

    def setUp(self):
        text = (ROOT / ".github/workflows/ci.yml").read_text()
        self.jobs = yaml.safe_load(text)["jobs"]
        self.text = text

    def shard_counts(self, job_id):
        job = self.jobs[job_id]
        matrix = job["strategy"]["matrix"]["shard"]
        in_name = re.search(r"shard \$\{\{ matrix\.shard \}\}/(\d+)", job["name"])
        in_runs = {
            int(total)
            for step in job["steps"]
            for total in re.findall(
                r"--kuulas-shard=\$\{\{ matrix\.shard \}\}/(\d+)", step.get("run", "")
            )
        }
        return matrix, int(in_name.group(1)), in_runs

    def test_every_shard_job_runs_all_of_its_shards_and_none_twice(self):
        for job_id in ("python-tests-mac", "python-tests"):
            with self.subTest(job=job_id):
                matrix, in_name, in_runs = self.shard_counts(job_id)
                # One missing or extra shard silently drops or repeats part of the suite.
                self.assertEqual(matrix, list(range(1, len(matrix) + 1)))
                self.assertEqual(in_name, len(matrix))
                self.assertEqual(in_runs, {len(matrix)})

    def test_the_macos_gate_runs_three_shards(self):
        # macOS is the merge gate and the slow leg (about 7 minutes in two shards);
        # standard runners are free in this public repository.
        matrix, _, _ = self.shard_counts("python-tests-mac")
        self.assertEqual(matrix, [1, 2, 3])


if __name__ == "__main__":
    unittest.main()
