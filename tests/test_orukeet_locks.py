"""Orukeet is code from the network that runs as the user. uv installs it from a lock file
beside each script: every package has a version and a checksum, and uv refuses others."""

import re
import tomllib
from pathlib import Path

import pytest

from kuulas import live_engine, local_models

SCRIPTS = [local_models.INSTALLER, live_engine.WORKER]


def lock_of(script: Path) -> dict:
    return tomllib.loads(script.with_name(script.name + ".lock").read_text("utf-8"))


@pytest.mark.parametrize("command", [
    local_models.install_command(), live_engine.worker_command()])
def test_uv_runs_only_what_the_lock_file_names(command):
    script = Path(command[command.index("--script") + 1])
    assert command[:3] == ["uv", "run", "--frozen"]  # never resolved again
    assert "--with" not in command  # nothing beside the lock
    assert script in SCRIPTS


@pytest.mark.parametrize("script", SCRIPTS, ids=lambda p: p.name)
def test_every_locked_file_has_a_checksum(script):
    packages = lock_of(script)["package"]
    files = [f for p in packages for f in (*p.get("wheels", []), p.get("sdist")) if f]
    assert files
    assert all(re.fullmatch(r"sha256:[0-9a-f]{64}", f["hash"]) for f in files)
    (orukeet,) = [p for p in packages if p["name"] == "orukeet"]
    assert orukeet["source"] == {"url": local_models.ORUKEET_WHEEL}


@pytest.mark.parametrize("script", SCRIPTS, ids=lambda p: p.name)
def test_the_lock_file_belongs_to_the_script_as_it_is(script):
    """uv does not compare them with --frozen, so a changed script needs a new lock:
    ``uv lock --script <script>``."""
    block = re.search(r"^# /// script\n(.*?)^# ///$", script.read_text("utf-8"),
                      re.MULTILINE | re.DOTALL).group(1)
    meta = tomllib.loads("".join(line[2:] or "\n" for line in block.splitlines(True)))
    asked = {re.sub(r"\s", "", d) for d in meta["dependencies"]}
    locked = {r["name"] + (f"@{r['url']}" if "url" in r else r.get("specifier", ""))
              for r in lock_of(script)["manifest"]["requirements"]}
    assert asked == locked
