#!/usr/bin/env python3
"""Lay out the Briefcase project for the tester build (WP73).

    stage_bundle.py --src <checkout> --out <stage> --wheels <folder> --label <label>

``--src`` is a clean checkout (``build_dmg.sh`` makes it with ``git archive``). The stage
folder it fills is a self-contained Briefcase project: the package, the recorder
(``kuulas_recorder``, WP12a: the app starts it as its own process through
``bundle.recorder_args``) and the UI files as source folders (Briefcase copies each into
``Resources/app``, which is where ``kuulas.paths.find_ui_dir`` looks), the icons, the
wheels, and a generated
``pyproject.toml``. The document type and its UTI live here, in :func:`render_config`:
the single place that says what Finder shows for a ``.kuulas`` folder.

(WP72's launcher app has its own plist definitions in its ``macapp`` module. Until that
is on main this file has its own copy of the identifiers; keep the two equal.)
"""

from __future__ import annotations

import argparse
import base64
import binascii
import json
import os
import re
import shutil
import subprocess
import tomllib
from pathlib import Path

BUNDLE = "fi.sulopuisto"
APP_NAME = "kuulas"
FORMAL_NAME = "Kuulas"
#: Exported by the app; conforms to ``com.apple.package`` (a folder shown as a file).
UTI = "fi.sulopuisto.kuulas.project"
UTI_CONFORMS_TO = ("com.apple.package", "public.composite-content")
EXTENSION = "kuulas"
MIN_MACOS = "13.0"
#: The languages of ``kuulas.messages`` (a test checks). macOS shows a framework's windows
#: (Sparkle's) and its own menu items only in a language the app declares.
LANGUAGES = ("en", "fi")
#: Sparkle's feed (WP90); the same as ``kuulas.updater.FEED_URL`` (a test checks). This
#: script runs on the build machine's own Python, without kuulas installed.
SPARKLE_FEED = "https://ollisulopuisto.github.io/kuulas/appcast.xml"
#: The EdDSA public key of the release builds, one base64 line (``generate_keys`` prints
#: it). Absent: the app is built without updates. docs/desktop.md "Updates" says how.
SPARKLE_KEY_FILE = Path("packaging/sparkle/public-key.txt")

#: Dependencies of the root project that the bundle gets as local wheels instead.
LOCAL = ("speechmix", "nhsx", "silencelearn", "wordalign")
#: Podcast apps the bundle ships as wheels although Kuulas does not depend on them: the
#: automixer runs as its own process (``automix.bundled_command``). Every wheel in the
#: wheels folder joins the requirements, so building it is what ships it.
APPS = ("automixer",)

#: In the stage folder: what ``pip download --require-hashes`` fetches.
LOCKED_REQUIREMENTS = "requirements-locked.txt"
#: What only a bundled app needs, so it is not in ``uv.lock``, with checksums.
EXTRA_REQUIREMENTS = Path("packaging/dmg/extra-requirements.txt")

#: Inside ``ui/``: development files that do not belong in the app. copy-edit.js is the
#: dev-only copy editor (owner 2026-12-15: "must never go to production").
UI_SKIP = ("tests", "biome.json", "node_modules", "package.json", "package-lock.json",
           "copy-edit.js")

#: Inside ``src/kuulas``: the copy editor's server half, for the same reason.
PACKAGE_SKIP = ("__pycache__", "*.pyc", "copy_edit.py")

LICENSE_TEXT = """\
Kuulas. Copyright (c) 2026 Olli Sulopuisto. Free software: you can redistribute it and/or
modify it under the terms of the GNU General Public License as published by the Free
Software Foundation, either version 3 of the License, or (at your option) any later
version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY;
without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
See the GNU General Public License (the LICENSE file of the Kuulas repository, and
https://www.gnu.org/licenses/gpl-3.0.html).

Bundled third-party software keeps its own licences; each package's licence file is in
Contents/Resources/app_packages/<package>.dist-info.

pedalboard (https://github.com/spotify/pedalboard) is licensed GPL version 3. Kuulas
loads it in its own process (through speechmix) and the bundled automixer (podcast
repository, apps/automixer) runs on it. Its licence text is in its dist-info folder and
its source is at the address above. The source of Kuulas and of the podcast packages
(speechmix, nhsx, silencelearn, automixer) is public:
https://github.com/ollisulopuisto/kuulas and https://github.com/ollisulopuisto/podcast.

uv and uvx (Contents/Resources/bin) run isolated tool environments. Their MIT and
Apache-2.0 license texts and exact version are in Contents/Resources/licenses/uv.
Source: https://github.com/astral-sh/uv.

TinyASR (Contents/Resources/tinyasr: the recogniser in kuulas-tinyasr and its model
hu-fi-et.tzf) is licensed Apache-2.0; the text is in LICENSE there. The speech detector
silero_vad.onnx is MIT (https://github.com/snakers4/silero-vad), LICENSE-SILERO.
Source: https://github.com/dkaraush/tinyasr.

ffmpeg and ffprobe (Contents/Resources/bin) are static builds from
https://ffmpeg.martin-riedl.de, licensed GPL version 3 (built with --enable-gpl
--enable-version3). They run as separate programs; their source is available from
https://ffmpeg.org and from the site above.
"""


def toml_list(items: list[str]) -> str:
    return "[" + ", ".join(json.dumps(i) for i in items) + "]"


def requirement_name(spec: str) -> str:
    """``"numpy>=2.4.2"`` -> ``"numpy"``."""
    for i, ch in enumerate(spec):
        if ch in "<>=!~;[ ":
            return spec[:i].strip().lower().replace("_", "-")
    return spec.strip().lower().replace("_", "-")


def bundle_requires(project_deps: list[str], wheels: list[Path]) -> list[str]:
    """The root project's dependencies, with the podcast packages (``LOCAL``) replaced
    by the paths of their wheels (by path, not by name: a name could be answered by an
    unrelated PyPI package), plus pywebview and the wheel-less ``proxy_tools``."""
    out = [d for d in project_deps if requirement_name(d) not in LOCAL]
    out.append("pywebview>=5")
    out.extend(str(w) for w in sorted(wheels))
    return out


def write_requirements(src: Path, target: Path) -> Path:
    """Every package the bundle gets from PyPI, as ``uv.lock`` has it, with checksums.

    ``build_dmg.sh`` downloads exactly these (``pip download --require-hashes``) and
    Briefcase installs from that folder alone. So the app has the versions the tests ran
    on (a FastAPI made after the last green build did not fit the OpenTelemetry it pulls
    in, 2026-12-04), and a swapped file on PyPI stops the build instead of being signed.
    What only the bundled apps need is in ``EXTRA_REQUIREMENTS``."""
    command = ["uv", "export", "--frozen", "--no-dev", "--no-header", "--no-annotate",
               "--extra", "desktop", "--extra", "transcribe",
               # The podcast packages and proxy_tools come as wheels (build_wheels.sh).
               "--no-emit-local", "--no-emit-package", "proxy-tools"]
    exported = subprocess.run(  # noqa: S603 - fixed argv; uv is on PATH (build_dmg.sh)
        command, cwd=src, check=True, capture_output=True, text=True).stdout
    extra = (src / EXTRA_REQUIREMENTS).read_text(encoding="utf-8")
    target.write_text(exported.rstrip() + "\n" + extra, encoding="utf-8")
    return target.resolve()


def sparkle_info(key: str | None) -> str:
    """The Info.plist lines that turn Sparkle on; none without a key, since Sparkle 2
    refuses every update it cannot check against one."""
    if key is None:
        return ""
    return (f'SUFeedURL = "{SPARKLE_FEED}"\n'
            f'SUPublicEDKey = "{key}"\n'
            # Testers asked for updates: no "check automatically?" question at launch.
            "SUEnableAutomaticChecks = true\n")


def sparkle_public_key(src: Path) -> str | None:
    """The public key: ``SPARKLE_PUBLIC_KEY`` (the release builds derive it from the
    private key in the repository secret, scripts/sparkle_public_key.py), else the
    committed file, else None. Anything but a 32-byte base64 key stops the build: a
    wrong key would refuse every update."""
    path = src / SPARKLE_KEY_FILE
    env = os.environ.get("SPARKLE_PUBLIC_KEY", "").strip()
    if env:
        keys = [env]
    elif path.is_file():
        lines = [ln.strip() for ln in path.read_text(encoding="utf-8").splitlines()]
        keys = [ln for ln in lines if ln and not ln.startswith("#")]
    else:
        return None
    if not keys:
        return None
    try:
        raw = base64.b64decode(keys[0], validate=True)
    except (binascii.Error, ValueError):
        raw = b""
    if len(keys) != 1 or len(raw) != 32:
        raise SystemExit(f"{path}: expected one base64 Ed25519 public key (32 bytes)")
    return keys[0]


def render_config(version: str, requires: list[str], find_links: list[Path],
                  build: str = "1", sparkle_key: str | None = None) -> str:
    """The Briefcase ``pyproject.toml`` of the stage folder.

    ``build`` becomes CFBundleVersion, the number in brackets in Finder's and the
    About window's "Version 26.12.5.1 (...)". The version moves only in a release
    commit, so two different builds can share it; the build number tells them apart
    (build_dmg.sh passes the commit's UTC time, see ``build_number``)."""
    conforms = toml_list(list(UTI_CONFORMS_TO))
    # Nothing from PyPI here: the folders hold every package, checked when downloaded.
    installer_args = ["--no-index", *(f"--find-links={folder}" for folder in find_links)]
    return f'''\
[build-system]
requires = ["briefcase"]

[tool.briefcase]
project_name = "{FORMAL_NAME}"
bundle = "{BUNDLE}"
version = "{version}"
build = "{build}"
license = "GPL-3.0+"
license-files = ["LICENSE"]
author = "Olli Sulopuisto"
author_email = "olli.sulopuisto@gmail.com"
url = "https://sulopuis.to"

[tool.briefcase.app.{APP_NAME}]
formal_name = "{FORMAL_NAME}"
description = "Multitrack spoken-word editor"
icon = "icons/kuulas"
sources = ["src/kuulas", "src/kuulas_recorder", "src/ui"]
requires = {toml_list(requires)}
test_requires = []
# Briefcase installs wheels only; proxy_tools (a pywebview dependency) publishes none.
requirement_installer_args = {toml_list(installer_args)}

[tool.briefcase.app.{APP_NAME}.macOS]
universal_build = false
# Whisper VAD uses onnxruntime; its Python 3.13 macOS wheels require macOS 13.
# Briefcase installs the wheels for the minimum version it is told.
min_os_version = "{MIN_MACOS}"

# permission.microphone makes Briefcase write the usage string. Its entitlement,
# com.apple.security.device.microphone, is the App Sandbox key; a non-sandboxed
# Developer ID app needs the Hardened Runtime key audio-input, or CoreAudio
# records silence.
[tool.briefcase.app.{APP_NAME}.permission]
microphone = "Kuulas records narration and takes from your microphone."

[tool.briefcase.app.{APP_NAME}.macOS.entitlement]
"com.apple.security.device.audio-input" = true

[tool.briefcase.app.{APP_NAME}.macOS.info]
NSHighResolutionCapable = true
CFBundleLocalizations = {toml_list(list(LANGUAGES))}
{sparkle_info(sparkle_key)}
# A project is a folder; the exported type conforms to com.apple.package so Finder shows
# it as one file and a double-click sends the app an open-files event (desktop.py).
[tool.briefcase.app.{APP_NAME}.document_type.{APP_NAME}]
extension = "{EXTENSION}"
description = "Kuulas project"
icon = "icons/kuulas"
url = "https://sulopuis.to"
macOS.CFBundleTypeRole = "Editor"
macOS.LSHandlerRank = "Owner"
macOS.LSItemContentTypes = ["{UTI}"]
macOS.UTTypeConformsTo = {conforms}
'''


def project_version(src: Path) -> tuple[str, list[str]]:
    data = tomllib.loads((src / "pyproject.toml").read_text(encoding="utf-8"))
    project = data["project"]
    # The tester bundle ships the local transcription engines, not just the editor.
    # Optional desktop extras remain development-only; the transcribe extra is required
    # by the default Whisper action in the packaged app.
    dependencies = list(project["dependencies"])
    dependencies.extend(project.get("optional-dependencies", {}).get("transcribe", []))
    return str(project["version"]), dependencies


def missing_wheels(wheel_files: list[Path]) -> list[str]:
    """The podcast packages (``LOCAL``) and apps (``APPS``) with no wheel in the folder.
    Without one the build would ask PyPI for the name (an unrelated package, or none)
    or ship no automixer at all."""
    have = {w.name.split("-", 1)[0].lower().replace("_", "-") for w in wheel_files}
    return [name for name in (*LOCAL, *APPS) if name not in have]


def build_number(commit_time_utc: str) -> str:
    """CFBundleVersion from a commit's UTC time ``YYYYMMDDHHMM``: one integer, as
    Briefcase's ``build`` wants, readable as a date, and it grows with every commit on
    main, so a newer build never shows the same "(...)" as an older one."""
    if not re.fullmatch(r"20\d{10}", commit_time_utc):
        raise SystemExit(f"bad build number {commit_time_utc!r} (want YYYYMMDDHHMM)")
    return commit_time_utc


def stage(src: Path, out: Path, wheels: Path, locked: Path, label: str,
          build: str = "1") -> Path:
    version, deps = project_version(src)
    wheel_files = sorted(wheels.resolve().glob("*.whl"))
    missing = missing_wheels(wheel_files)
    if missing:
        problem = (f"no wheel in {wheels} for: {', '.join(missing)} "
                   "(scripts/build_wheels.sh builds them)")
        raise SystemExit(problem)
    if out.exists():
        shutil.rmtree(out)
    package = out / "src" / "kuulas"
    shutil.copytree(src / "src" / "kuulas", package,
                    ignore=shutil.ignore_patterns(*PACKAGE_SKIP))
    (package / "build_label.txt").write_text(label + "\n", encoding="utf-8")
    # What's New reads the shipped changelog from beside the package.
    shutil.copy(src / "CHANGELOG.md", package / "CHANGELOG.md")
    shutil.copytree(src / "src" / "kuulas_recorder", out / "src" / "kuulas_recorder",
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    shutil.copytree(src / "ui", out / "src" / "ui",
                    ignore=shutil.ignore_patterns(*UI_SKIP))
    (out / "icons").mkdir()
    shutil.copy(src / "src" / "kuulas" / "assets" / "icons" / "kuulas.icns",
                out / "icons" / "kuulas.icns")
    (out / "LICENSE").write_text(LICENSE_TEXT, encoding="utf-8")
    # Briefcase reads LICENSE as metadata and copies it nowhere; this copy is the notice
    # (GPL parts, where their sources are) inside the app: Resources/app/kuulas.
    (package / "LICENSE.txt").write_text(LICENSE_TEXT, encoding="utf-8")
    write_requirements(src, out / LOCKED_REQUIREMENTS)
    (out / "pyproject.toml").write_text(
        render_config(version, bundle_requires(deps, wheel_files),
                      [wheels.resolve(), locked.resolve()], build,
                      sparkle_public_key(src)),
        encoding="utf-8")
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--src", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--wheels", type=Path, required=True)
    parser.add_argument("--locked", type=Path, required=True,
                        help="where build_dmg.sh puts the packages from PyPI")
    parser.add_argument("--label", required=True)
    parser.add_argument("--build-time", required=True,
                        help="the commit's UTC time, YYYYMMDDHHMM")
    args = parser.parse_args()
    print(stage(args.src, args.out, args.wheels, args.locked, args.label,
                build_number(args.build_time)))


if __name__ == "__main__":
    main()
