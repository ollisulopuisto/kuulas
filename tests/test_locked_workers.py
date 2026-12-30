"""The helper programs are code from the network that runs as the user. uv installs each
from a lock file beside its script: every package has a version and a checksum, and uv
refuses others."""

import re
import tomllib
from pathlib import Path

import pytest

from kuulas import (
    colab_transcribe,
    filled_pauses,
    live_engine,
    local_models,
    local_whisper,
)

COMMANDS = {
    local_models.INSTALLER: local_models.install_command(),
    live_engine.WORKER: live_engine.worker_command(),
    filled_pauses.WORKER: filled_pauses.worker_command("install"),
    colab_transcribe.TOOL: colab_transcribe.public_command(),
    local_whisper.MLX_WORKER: local_whisper.mlx_command("audio"),
}
SCRIPTS = pytest.mark.parametrize("script", COMMANDS, ids=lambda p: p.name)
#: Our own repository, fetched by its commit: the commit is the checksum.
OWN = "https://github.com/ollisulopuisto/podcast?"


def lock_of(script: Path) -> dict:
    return tomllib.loads(script.with_name(script.name + ".lock").read_text("utf-8"))


def header_of(script: Path) -> dict:
    block = re.search(r"^# /// script\n(.*?)^# ///$", script.read_text("utf-8"),
                      re.MULTILINE | re.DOTALL).group(1)
    return tomllib.loads("".join(line[2:] or "\n" for line in block.splitlines(True)))


@SCRIPTS
def test_uv_runs_only_what_the_lock_file_names(script):
    # --frozen: never resolved again. No --with: nothing beside the lock.
    assert COMMANDS[script][:5] == ["uv", "run", "--frozen", "--script", str(script)]
    assert "--with" not in COMMANDS[script]


@SCRIPTS
def test_every_locked_package_has_a_checksum(script):
    packages = lock_of(script)["package"]
    assert packages
    for package in packages:
        files = [f for f in (*package.get("wheels", []), package.get("sdist")) if f]
        git = package["source"].get("git", "")
        if git:
            assert git.startswith(OWN)
            assert re.search(r"#[0-9a-f]{40}$", git)
        else:
            assert files, package["name"]
            # Building one from source would fetch build tools the lock does not name.
            assert package.get("wheels"), package["name"]
        assert all(re.fullmatch(r"sha256:[0-9a-f]{64}", f["hash"]) for f in files)


@SCRIPTS
def test_the_lock_file_belongs_to_the_script_as_it_is(script):
    """uv does not compare them with --frozen, so a changed script needs a new lock:
    ``uv lock --script <script>``."""
    asked = {re.sub(r"\s", "", d) for d in header_of(script)["dependencies"]}
    locked = set()
    for r in lock_of(script)["manifest"]["requirements"]:
        if "git" in r:
            base, query = r["git"].split("?")
            part = dict(q.split("=") for q in query.split("&"))
            address = f"@git+{base}@{part['rev']}#subdirectory={part['subdirectory']}"
        else:
            address = f"@{r['url']}" if "url" in r else r.get("specifier", "")
        locked.add(r["name"] + address)
    assert asked == locked


def test_the_locked_sources_are_the_ones_the_code_names():
    assert header_of(colab_transcribe.TOOL)["dependencies"] == [
        f"colab-transcribe @ {colab_transcribe._REMOTE_SOURCE}"]
    for script in (local_models.INSTALLER, live_engine.WORKER):
        assert (f"orukeet @ {local_models.ORUKEET_WHEEL}"
                in header_of(script)["dependencies"])
