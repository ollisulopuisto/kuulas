"""Take out of a built Kuulas.app what it never uses, before the app is signed.

    slim_bundle.py <Kuulas.app>

The Python packages come as their authors ship them to developers: C++ headers, compilers,
type stubs and their own test suites (measured 2026-12-24: 21 of 240 MB in the compressed
dmg, about 200 MB on disk). Run by build_dmg.sh between `briefcase create` and `briefcase
build`: a file removed after signing would break the signature. What the app needs
afterwards is proved by `Kuulas.app --selftest`, which the build runs twice.

Nothing here is a guess by name alone: every rule is a folder no running code reads.
`torch/bin/torch_shm_manager` stays (torch looks for it when it is imported), and so does
everything called `testing`, which torch, numpy and numba import themselves.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

PACKAGES = "Contents/Resources/app_packages"
PYTHON = "Contents/Frameworks/Python.framework/Versions/Current/lib"

#: Folders and files of the packages, as glob patterns from ``app_packages``.
UNUSED = (
    "torch/include",        # C++ headers, for building extensions
    "torch/share",          # CMake files, for the same
    "torch/bin/protoc*",    # the protobuf compiler, twice
    "PyObjCTest",           # PyObjC's own tests, a package of their own
    # A second copy of the runtime for C programs. Python uses the one inside
    # onnxruntime_pybind11_state.so (it does not link to this).
    "onnxruntime/capi/libonnxruntime.*.dylib",
)
#: Folders that hold a package's own tests, wherever they are.
TEST_FOLDERS = frozenset({"test", "tests"})

#: Libraries whose table of private function names is worth taking out: only a debugger
#: reads it (72 of 214 MB in the first one). Exported names stay.
STRIP = (
    "torch/lib/libtorch_cpu.dylib",
    "torch/lib/libtorch_python.dylib",
    "llvmlite/binding/libllvmlite.dylib",
    "onnxruntime/capi/onnxruntime_pybind11_state.so",
)


def unused(app: Path) -> list[Path]:
    """What to remove, outermost folders only."""
    packages = app / PACKAGES
    if not packages.is_dir():
        raise SystemExit(f"no {PACKAGES} in {app}: not a built Kuulas.app")
    found = {p for pattern in UNUSED for p in packages.glob(pattern)}
    found |= {p for p in packages.rglob("*.pyi") if p.is_file()}
    found |= {p for p in packages.rglob("*")
              if p.name in TEST_FOLDERS and p.is_dir() and not p.is_symlink()}
    found |= set((app / PYTHON).glob("python3.*/test"))
    return sorted(p for p in found if not any(parent in found for parent in p.parents))


def size(path: Path) -> int:
    files = path.rglob("*") if path.is_dir() else [path]
    return sum(f.lstat().st_size for f in files if f.is_file() and not f.is_symlink())


def remove(paths: list[Path]) -> int:
    """Remove them; the bytes freed."""
    freed = 0
    for path in paths:
        freed += size(path)
        if path.is_dir() and not path.is_symlink():
            shutil.rmtree(path)
        else:
            path.unlink()
    return freed


def strip(app: Path) -> int:
    """Take the private names out of ``STRIP``; the bytes freed. A library that is not
    there stops the build: its name changed, and this list has to follow."""
    freed = 0
    for name in STRIP:
        path = app / PACKAGES / name
        if not path.is_file():
            raise SystemExit(f"slim_bundle.STRIP names {name}, which is not in the app")
        before = path.stat().st_size
        subprocess.run(["/usr/bin/strip", "-S", "-x", str(path)], check=True)  # noqa: S603
        freed += before - path.stat().st_size
    return freed


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    app = Path(sys.argv[1])
    gone = unused(app)
    print(f"removed {len(gone)} unused files and folders: {remove(gone) / 1e6:.0f} MB")
    print(f"stripped {len(STRIP)} libraries: {strip(app) / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
