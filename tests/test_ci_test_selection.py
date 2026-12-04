import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from run_changed_pytests import (
    changed_test_modules,
    is_mac_subset_source,
    parse_shard,
    shard_items,
    subset_items,
)


def test_changed_test_modules_returns_existing_root_modules_once_in_order(
    tmp_path: Path,
):
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests/test_zeta.py").write_text("", encoding="utf-8")
    (tmp_path / "tests/test_alpha.py").write_text("", encoding="utf-8")

    assert changed_test_modules(
        ["tests/test_zeta.py", "tests/test_alpha.py", "tests/test_zeta.py"], tmp_path
    ) == ["tests/test_alpha.py", "tests/test_zeta.py"]


@pytest.mark.parametrize(
    "path",
    [
        "tests/conftest.py",
        "tests/helpers.py",
        "tests/nested/test_feature.py",
        "../outside.py",
    ],
)
def test_changed_test_modules_rejects_paths_outside_the_root_test_module_pattern(
    tmp_path: Path, path: str
):
    (tmp_path / "tests").mkdir()

    with pytest.raises(ValueError, match="root-level tests/test_\\*\\.py"):
        changed_test_modules([path], tmp_path)


def test_changed_test_modules_ignores_modules_deleted_by_the_pull_request(tmp_path: Path):
    (tmp_path / "tests").mkdir()

    assert changed_test_modules(["tests/test_removed.py"], tmp_path) == []


@pytest.mark.parametrize("spec", ["0/2", "1/0", "3/2", "1", "one/two"])
def test_parse_shard_rejects_invalid_indices(spec: str):
    with pytest.raises(ValueError, match=r"shard|Shard"):
        parse_shard(spec)


def test_shard_items_partitions_the_full_collection_without_duplicates_or_gaps():
    items = [f"test_{i}" for i in range(11)]
    shards = [shard_items(items, f"{number}/3") for number in range(1, 4)]
    selected = [item for shard, _ in shards for item in shard]

    assert sorted(selected) == sorted(items)
    assert len(selected) == len(set(selected))
    for shard, skipped in shards:
        assert set(shard).isdisjoint(skipped)
        assert sorted([*shard, *skipped]) == sorted(items)
    assert max(len(shard) for shard, _ in shards) - min(
        len(shard) for shard, _ in shards
    ) <= 1


# -- the macOS subset: only the test files whose result can depend on the operating
# system. The full suite runs on Linux for every pull request; macOS runs the subset on
# pull requests and everything nightly, by hand and before a dmg build.


@pytest.mark.parametrize(
    "source",
    [
        "import subprocess\n\ndef test_x():\n    subprocess.run(['true'], check=True)\n",
        "def test_x():\n    sock = socket.socket(socket.AF_UNIX)\n",
        "def test_x():\n    os.kill(pid, signal.SIGTERM)\n",
        "def test_x():\n    fcntl.flock(fd, fcntl.LOCK_EX)\n",
        "import sounddevice\n\ndef test_x():\n    pass\n",
        "@pytest.mark.skipif(sys.platform == 'win32')\ndef test_x():\n    pass\n",
        "def test_x():\n    assert selftest.run() == 0\n",
    ],
)
def test_the_mac_subset_selects_os_dependent_sources(source: str):
    assert is_mac_subset_source(source)


@pytest.mark.parametrize(
    "source",
    [
        "def test_x():\n    assert 1 + 1 == 2\n",
        "def test_x(tmp_path):\n    session = Session(tmp_path)\n    session.lock\n",
        "# subprocess is mentioned in a comment only\ndef test_x():\n    pass\n",
    ],
)
def test_the_mac_subset_leaves_out_pure_logic(source: str):
    assert not is_mac_subset_source(source)


class _Item:
    def __init__(self, path: Path):
        self.path = path


def test_subset_items_partitions_by_the_file_of_each_item(tmp_path: Path):
    (tmp_path / "test_os.py").write_text("import subprocess\nsubprocess.run(['x'])\n")
    (tmp_path / "test_pure.py").write_text("def test_x():\n    assert True\n")
    items = [
        _Item(tmp_path / "test_os.py"),
        _Item(tmp_path / "test_pure.py"),
        _Item(tmp_path / "test_os.py"),
    ]
    selected, skipped = subset_items(items, "mac")
    assert [item.path.name for item in selected] == ["test_os.py", "test_os.py"]
    assert [item.path.name for item in skipped] == ["test_pure.py"]
    assert subset_items(items, "") == (items, [])
    with pytest.raises(ValueError, match="subset"):
        subset_items(items, "windows")


def test_the_real_mac_subset_is_a_minority_with_the_os_dependent_files():
    tests = Path(__file__).resolve().parent
    files = sorted(tests.glob("test_*.py"))
    chosen = {
        f.name for f in files if is_mac_subset_source(f.read_text(errors="ignore"))
    }
    # A guard against the rule rotting into "everything" or "nothing".
    assert 0.05 < len(chosen) / len(files) < 0.5
    for must in (
        "test_recorder_supervisor.py",
        "test_bundle.py",
        "test_worker_manager.py",
    ):
        assert must in chosen, must
    for must_not in ("test_clock.py", "test_ops.py", "test_history.py"):
        assert must_not not in chosen, must_not
