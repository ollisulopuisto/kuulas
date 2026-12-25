"""What the build takes out of the app before signing, and what it must leave alone."""

import importlib.util
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "slim_bundle", REPO / "scripts" / "slim_bundle.py")
slim_bundle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(slim_bundle)

GOES = (
    "torch/include/ATen/ATen.h", "torch/share/cmake/Torch/TorchConfig.cmake",
    "torch/bin/protoc", "torch/bin/protoc-3.13.0.0", "PyObjCTest/test_a.py",
    "onnxruntime/capi/libonnxruntime.1.23.2.dylib", "scipy/stats/tests/data/a.npz",
    "numba/tests/support.py", "torch/__init__.pyi",
)
STAYS = (
    "torch/__init__.py", "torch/bin/torch_shm_manager", "torch/testing/_comparison.py",
    "numpy/testing/__init__.py", "jinja2/tests.py", "torch/lib/libtorch_cpu.dylib",
    "onnxruntime/capi/onnxruntime_pybind11_state.so", "numpy-2.dist-info/LICENSE.txt",
)


@pytest.fixture
def app(tmp_path):
    made = tmp_path / "Kuulas.app"
    for name in GOES + STAYS:
        path = made / slim_bundle.PACKAGES / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x" * 10)
    versions = made / "Contents/Frameworks/Python.framework/Versions"
    for name in ("test/test_os.py", "os.py"):
        path = versions / "3.13/lib/python3.13" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x" * 10)
    (versions / "Current").symlink_to("3.13")
    return made


def test_only_what_no_running_code_reads_goes(app):
    freed = slim_bundle.remove(slim_bundle.unused(app))
    packages = app / slim_bundle.PACKAGES
    assert [n for n in GOES if (packages / n).exists()] == []
    assert [n for n in STAYS if not (packages / n).exists()] == []
    python = app / slim_bundle.PYTHON / "python3.13"
    assert not (python / "test").exists()
    assert (python / "os.py").exists()
    assert freed == 10 * (len(GOES) + 1)


def test_our_own_code_is_not_touched(app):
    ours = app / "Contents/Resources/app/kuulas/tests/a.py"
    ours.parent.mkdir(parents=True)
    ours.write_text("")
    slim_bundle.remove(slim_bundle.unused(app))
    assert ours.exists()


def test_a_folder_that_is_not_the_app_is_refused(tmp_path):
    with pytest.raises(SystemExit):
        slim_bundle.unused(tmp_path)


def test_a_renamed_library_stops_the_build(app):
    (app / slim_bundle.PACKAGES / slim_bundle.STRIP[0]).unlink()
    with pytest.raises(SystemExit, match="libtorch_cpu"):
        slim_bundle.strip(app)


def test_the_build_slims_before_it_signs():
    script = (REPO / "scripts" / "build_dmg.sh").read_text(encoding="utf-8")
    assert (script.index("briefcase create macOS app")
            < script.index("scripts/slim_bundle.py")
            < script.index("briefcase build macOS app"))


def test_the_dmg_uses_the_compression_every_supported_mac_can_open():
    # LZMA images open from macOS 10.15; the app itself needs a newer one.
    stage = (REPO / "scripts" / "stage_bundle.py").read_text(encoding="utf-8")
    assert 'MIN_MACOS = "13' in stage
    assert '"ULMO"' in (REPO / "packaging/dmg/restyle.py").read_text(encoding="utf-8")
