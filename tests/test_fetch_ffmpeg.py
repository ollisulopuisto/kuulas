# ruff: noqa: E501
"""scripts/fetch_ffmpeg.sh ships only the ffmpeg whose checksum is in the repository. It
keeps a cache copy of the binaries and falls back to it when the download host is down (it
returned 521 for hours on 2026-10-21 and failed the dmg build). curl is replaced by a shim
on PATH; no network."""

import hashlib
import os
import shutil
import subprocess
import zipfile
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "fetch_ffmpeg.sh"
FAKE_TOOL = "#!/bin/sh\necho \"{name} version fake-{tag}\"\n"
TOOLS = ("ffmpeg", "ffprobe")
FALLBACK = "ffmpeg-arm64-macos.zip"


def write_tool(folder: Path, name: str, tag: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    path.write_text(FAKE_TOOL.format(name=name, tag=tag))
    path.chmod(0o755)


def make_zip(path: Path, names, tag: str) -> None:
    with zipfile.ZipFile(path, "w") as z:
        for name in names:
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o755 << 16
            z.writestr(info, FAKE_TOOL.format(name=name, tag=tag))


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def run(tmp_path, *, cache=None, host="pinned", fallback=None, extra_env=None):
    """Run the script beside a checksum list for the fakes: tools tagged "pinned", and a
    fallback zip tagged "fallback". ``host`` and ``fallback`` say what the two addresses
    serve (None: the address fails like a 521)."""
    served = tmp_path / "served"
    served.mkdir()
    make_zip(served / "right.zip", TOOLS, "fallback")
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    script = shutil.copy(SCRIPT, scripts)
    (scripts / "ffmpeg.sha256").write_text("".join(
        [f"{sha(FAKE_TOOL.format(name=n, tag='pinned').encode())}  {n}\n" for n in TOOLS]
        + [f"{sha((served / 'right.zip').read_bytes())}  {FALLBACK}\n"]))
    if host:
        for name in TOOLS:
            make_zip(served / f"{name}.zip", [name], host)
    if fallback:
        make_zip(served / FALLBACK, TOOLS, fallback)
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    curl = bin_dir / "curl"
    curl.write_text(
        "#!/bin/sh\n"
        "while [ $# -gt 0 ]; do case \"$1\" in -o) out=\"$2\"; shift;; http*) url=\"$1\";; esac; shift; done\n"
        f"cp \"{served}/$(basename \"$url\")\" \"$out\" 2>/dev/null && exit 0\n"
        "echo 'curl: (56) The requested URL returned error: 521' >&2; exit 56\n")
    curl.chmod(0o755)
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"}
    for key in ("KUULAS_FFMPEG_DIR", "KUULAS_FFMPEG_CACHE", "KUULAS_FFMPEG_FALLBACK_URL"):
        env.pop(key, None)
    if cache is not None:
        env["KUULAS_FFMPEG_CACHE"] = str(cache)
    env.update(extra_env or {})
    dest = tmp_path / "dest"
    return subprocess.run(  # noqa: S603
        ["bash", str(script), str(dest)],  # noqa: S607
        env=env, capture_output=True, text=True, check=False), dest


def test_a_fresh_download_fills_the_cache_and_marks_it(tmp_path):
    cache = tmp_path / "cache"
    result, dest = run(tmp_path, cache=cache)
    assert result.returncode == 0, result.stderr
    assert (dest / "ffmpeg").exists()
    assert (cache / "ffmpeg").exists()
    assert (cache / "ffprobe").exists()
    assert (cache / ".fresh").exists()


def test_a_download_with_another_checksum_stops_the_build(tmp_path):
    cache = tmp_path / "cache"
    result, dest = run(tmp_path, cache=cache, host="changed", fallback="fallback")
    assert result.returncode != 0
    assert "checksum" in result.stderr
    assert "fake-changed" not in result.stdout  # it was never run
    assert not (dest / "ffmpeg").exists()
    assert not (cache / "ffmpeg").exists()


def test_when_the_host_is_down_the_cached_copy_is_used(tmp_path):
    cache = tmp_path / "cache"
    for name in TOOLS:
        write_tool(cache, name, "pinned")
    result, dest = run(tmp_path, cache=cache, host=None)
    assert result.returncode == 0, result.stderr
    assert "pinned" in (dest / "ffmpeg").read_text()
    assert "cache" in (result.stdout + result.stderr).lower()
    assert not (cache / ".fresh").exists()


def test_a_cached_copy_with_another_checksum_is_not_used(tmp_path):
    cache = tmp_path / "cache"
    write_tool(cache, "ffmpeg", "pinned")
    write_tool(cache, "ffprobe", "changed")
    result, dest = run(tmp_path, cache=cache, host=None, fallback="fallback")
    assert result.returncode == 0, result.stderr
    assert "fake-fallback" in (dest / "ffmpeg").read_text()
    assert "fake-fallback" in (dest / "ffprobe").read_text()


def test_a_down_host_with_no_cache_still_fails(tmp_path):
    result, _dest = run(tmp_path, cache=tmp_path / "empty-cache", host=None)
    assert result.returncode != 0


def test_without_a_cache_folder_it_behaves_as_before(tmp_path):
    result, dest = run(tmp_path)
    assert result.returncode == 0, result.stderr
    assert (dest / "ffprobe").exists()


@pytest.mark.parametrize("host", ["pinned", None])
def test_a_given_ffmpeg_dir_skips_everything(tmp_path, host):
    given = tmp_path / "given"
    for name in TOOLS:
        write_tool(given, name, "given")
    result, dest = run(tmp_path, host=host, extra_env={"KUULAS_FFMPEG_DIR": str(given)})
    assert result.returncode == 0, result.stderr
    assert "given" in (dest / "ffmpeg").read_text()


def test_with_no_cache_the_release_asset_is_the_last_resort(tmp_path):
    result, dest = run(tmp_path, host=None, fallback="fallback")
    assert result.returncode == 0, result.stderr
    assert "fake-fallback" in (dest / "ffmpeg").read_text()
    assert "fake-fallback" in (dest / "ffprobe").read_text()
    assert "fallback" in (result.stdout + result.stderr).lower()


def test_a_release_asset_with_another_checksum_stops_the_build(tmp_path):
    result, dest = run(tmp_path, host=None, fallback="changed")
    assert result.returncode != 0
    assert "checksum" in result.stderr
    assert not (dest / "ffmpeg").exists()


def test_the_real_list_names_a_fixed_version_and_all_three_files():
    names = [line.split() for line in
             (SCRIPT.parent / "ffmpeg.sha256").read_text().splitlines()]
    assert [name for _sum, name in names] == [*TOOLS, FALLBACK]
    assert all(len(digest) == 64 for digest, _name in names)
    assert "/latest/" not in SCRIPT.read_text()
