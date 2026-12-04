"""Run only existing, root-level pytest modules listed by the CI path filter."""

from __future__ import annotations

import io
import json
import os
import re
import tokenize
from pathlib import Path

import pytest


def parse_shard(spec: str) -> tuple[int, int]:
    """Parse a one-based shard number and its total, e.g. ``2/4``."""
    if not re.fullmatch(r"[1-9][0-9]*/[1-9][0-9]*", spec):
        raise ValueError(f"Expected a shard as N/M, got {spec!r}")
    number_text, total_text = spec.split("/")
    number, total = int(number_text), int(total_text)
    if number > total:
        raise ValueError(f"Shard {number} is outside 1..{total}")
    return number, total


def shard_items[Item](items: list[Item], spec: str) -> tuple[list[Item], list[Item]]:
    """Split one stable pytest collection into balanced, disjoint shard lists."""
    number, total = parse_shard(spec)
    selected, deselected = [], []
    for index, item in enumerate(items):
        (selected if index % total == number - 1 else deselected).append(item)
    return selected, deselected


# -- The macOS subset -------------------------------------------------------------------
# A test file belongs to the macOS subset when its result can depend on the operating
# system: it starts processes, opens sockets, handles signals, takes file locks, uses
# an audio device, branches on the platform, or checks the app bundle. Everything else
# is pure logic that the Linux run (every pull request) checks just as well. The rule
# reads the source, so a new test that touches the operating system joins the subset
# without a list to keep up.
_MAC_SUBSET_PATTERNS = tuple(
    re.compile(pattern)
    for pattern in (
        # processes
        r"subprocess\.(run|Popen|check_output|check_call)|\bPopen\(",
        r"os\.(fork|kill|killpg|setsid|waitpid)\b|multiprocessing\.|ProcessPoolExecutor",
        # sockets and signals
        r"socket\.socket\(|AF_UNIX|UnixTransport",
        r"signal\.(signal|SIG)|SIGTERM|SIGKILL|SIGINT",
        # file locks and terminals
        r"fcntl\.|flock\(|\bpty\.|forkpty",
        # audio devices
        r"import sounddevice|sounddevice\.|PortAudio|FakeDevice\(",
        # the platform
        r"sys\.platform|platform\.(system|machine)|skipif\([^)]*(darwin|win32|linux)",
        # the app bundle
        r"selftest|bundle_dir|resources_dir|_in_bundle|Contents/|build_dmg|codesign|notar",
    )
)


def _without_comments(source: str) -> str:
    """The source with its comments blanked out: a word in a comment selects nothing."""
    lines = source.splitlines(keepends=True)
    try:
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            if token.type == tokenize.COMMENT:
                row, column = token.start
                ending = "\n" if lines[row - 1].endswith("\n") else ""
                lines[row - 1] = lines[row - 1][:column] + ending
    except (tokenize.TokenError, IndentationError):
        return source
    return "".join(lines)


def is_mac_subset_source(source: str) -> bool:
    """Does this test file's source touch the operating system?"""
    code = _without_comments(source)
    return any(pattern.search(code) for pattern in _MAC_SUBSET_PATTERNS)


def subset_items[Item](items: list[Item], name: str) -> tuple[list[Item], list[Item]]:
    """Split a collection by file: ``"mac"`` keeps the operating-system dependent files,
    ``""`` keeps everything. Each item needs a ``path`` (pytest items have one)."""
    if name == "":
        return list(items), []
    if name != "mac":
        raise ValueError(f"Unknown subset {name!r}; expected 'mac' or an empty value")
    verdicts: dict[Path, bool] = {}
    selected, skipped = [], []
    for item in items:
        path = Path(item.path)
        if path not in verdicts:
            verdicts[path] = is_mac_subset_source(path.read_text(errors="ignore"))
        (selected if verdicts[path] else skipped).append(item)
    return selected, skipped


def changed_test_modules(paths: list[str], repo_root: Path) -> list[str]:
    """Validate and sort changed module paths; deleted modules are not runnable."""
    root = repo_root.resolve()
    tests_dir = (root / "tests").resolve()
    selected: set[str] = set()
    for raw_path in paths:
        path = Path(raw_path)
        candidate = (root / path).resolve()
        if (
            path.is_absolute()
            or candidate.parent != tests_dir
            or not candidate.name.startswith("test_")
            or candidate.suffix != ".py"
        ):
            raise ValueError(
                f"Expected a root-level tests/test_*.py path, got {raw_path!r}"
            )
        if candidate.is_file():
            selected.add(candidate.relative_to(root).as_posix())
    return sorted(selected)


def main() -> int:
    raw_paths = os.environ.get("KUULAS_CHANGED_PYTEST_FILES", "[]")
    paths = json.loads(raw_paths)
    if not isinstance(paths, list) or any(not isinstance(path, str) for path in paths):
        raise ValueError("KUULAS_CHANGED_PYTEST_FILES must be a JSON array of paths")
    modules = changed_test_modules(paths, Path(__file__).resolve().parents[1])
    if not modules:
        raise ValueError(
            "No changed test modules exist; route this change through the full suite"
        )
    return int(pytest.main(["-q", *modules, "--junitxml=test-results/pytest.xml"]))


if __name__ == "__main__":
    raise SystemExit(main())
