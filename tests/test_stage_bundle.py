"""The Briefcase project laid out for the tester build (WP73): the generated config, the
document type and the files staged. No Briefcase run."""

from __future__ import annotations

import re
import sys
import tomllib
from pathlib import Path

import pytest

scripts_dir = Path(__file__).parent.parent / "scripts"
if str(scripts_dir) not in sys.path:
    sys.path.insert(0, str(scripts_dir))

import stage_bundle  # noqa: E402

from kuulas import macapp, messages, updater  # noqa: E402

REPO = Path(__file__).parent.parent


def wheels(tmp_path: Path) -> Path:
    folder = tmp_path / "wheels"
    folder.mkdir()
    for name in ("speechmix-1-py3-none-any.whl", "nhsx-1-py3-none-any.whl",
                 "silencelearn-1-py3-none-any.whl", "wordalign-1-py3-none-any.whl",
                 "automixer-1-py3-none-any.whl",
                 "proxy_tools-0.1.0-py3-none-any.whl"):
        (folder / name).write_text("", encoding="utf-8")
    return folder


def stage(tmp_path: Path) -> Path:
    return stage_bundle.stage(REPO, tmp_path / "stage", wheels(tmp_path),
                              tmp_path / "locked", "v1+abc")


def test_local_dependencies_are_replaced_by_wheel_paths(tmp_path):
    got = stage_bundle.bundle_requires(
        ["speechmix", "nhsx", "numpy>=2.4.2", "fastapi>=0.118.0"],
        sorted(wheels(tmp_path).glob("*.whl")))
    names = [stage_bundle.requirement_name(r) for r in got]
    assert "speechmix" not in got
    assert got[:2] == ["numpy>=2.4.2", "fastapi>=0.118.0"]
    assert "pywebview>=5" in got
    assert sum(r.endswith("speechmix-1-py3-none-any.whl") for r in got) == 1
    assert sum(r.endswith("nhsx-1-py3-none-any.whl") for r in got) == 1
    assert names.count("numpy") == 1


def test_requirement_names():
    assert stage_bundle.requirement_name("python-multipart>=0.0.20") == "python-multipart"
    assert stage_bundle.requirement_name("Foo_Bar[extra]>=1") == "foo-bar"
    assert stage_bundle.requirement_name("nhsx") == "nhsx"


def test_the_build_number_is_the_commit_time_and_reaches_cfbundleversion(tmp_path):
    assert stage_bundle.build_number("202612092050") == "202612092050"
    for bad in ("1", "20261209.2050", "2026120920501"):
        with pytest.raises(SystemExit):
            stage_bundle.build_number(bad)
    text = stage_bundle.render_config("26.12.5.1", ["numpy"], [tmp_path],
                                      build="202612092050")
    assert tomllib.loads(text)["tool"]["briefcase"]["build"] == "202612092050"


def config(tmp_path):
    text = stage_bundle.render_config("26.10.19.6", ["numpy"], [tmp_path])
    return tomllib.loads(text)["tool"]["briefcase"]


def test_the_config_is_valid_toml_with_the_bundle_identity(tmp_path):
    briefcase = config(tmp_path)
    app = briefcase["app"]["kuulas"]
    assert briefcase["bundle"] == "fi.sulopuisto"
    assert briefcase["version"] == "26.10.19.6"
    assert briefcase["license"] == "GPL-3.0+"
    assert briefcase["license-files"] == ["LICENSE"]
    assert app["formal_name"] == "Kuulas"
    # the recorder (WP12a) is its own package: the app starts it as its own process
    assert app["sources"] == ["src/kuulas", "src/kuulas_recorder", "src/ui"]
    assert app["requires"] == ["numpy"]


def test_the_document_type_is_a_package_that_the_app_owns(tmp_path):
    doc = config(tmp_path)["app"]["kuulas"]["document_type"]["kuulas"]
    assert doc["extension"] == "kuulas"
    assert doc["macOS"]["CFBundleTypeRole"] == "Editor"
    # "Owner" is what makes Briefcase write an *exported* type declaration.
    assert doc["macOS"]["LSHandlerRank"] == "Owner"
    assert doc["macOS"]["LSItemContentTypes"] == ["fi.sulopuisto.kuulas.project"]
    assert "com.apple.package" in doc["macOS"]["UTTypeConformsTo"]


def test_identifiers_equal_the_wp72_launcher_apps(tmp_path):
    # Two apps declare the same type; if they disagreed, Finder would use one at random.
    assert f"{stage_bundle.BUNDLE}.{stage_bundle.APP_NAME}" == macapp.BUNDLE_ID
    assert stage_bundle.UTI == macapp.UTI
    assert stage_bundle.EXTENSION == macapp.EXTENSION
    exported = macapp.plist_keys()["UTExportedTypeDeclarations"][0]
    assert tuple(exported["UTTypeConformsTo"]) == stage_bundle.UTI_CONFORMS_TO


def test_minimum_macos_supports_whisper_onnxruntime_wheels(tmp_path):
    assert config(tmp_path)["app"]["kuulas"]["macOS"]["min_os_version"] == "13.0"


def test_the_microphone_reason_is_declared(tmp_path):
    # Briefcase 0.4.6 adds the hardened-runtime microphone entitlement only from
    # the cross-platform permission; a bare macOS.info usage string leaves it out
    # and CoreAudio records silence in a Developer ID build.
    app = config(tmp_path)["app"]["kuulas"]
    assert app["permission"]["microphone"]
    assert "NSMicrophoneUsageDescription" not in app["macOS"].get("info", {})
    assert app["macOS"]["info"]["NSHighResolutionCapable"] is True
    # Developer ID apps are not sandboxed: the Hardened Runtime key is audio-input.
    assert app["macOS"]["entitlement"]["com.apple.security.device.audio-input"] is True


def test_the_build_script_checks_the_microphone_entitlement_of_the_packaged_app():
    script = (REPO / "scripts" / "build_dmg.sh").read_text(encoding="utf-8")
    assert "com.apple.security.device.audio-input" in script
    # Signing, and so the entitlements, happens at package time, not at build.
    assert script.index("briefcase package") < script.index(
        "com.apple.security.device.audio-input")


def test_stage_lays_out_a_self_contained_project(tmp_path):
    out = stage(tmp_path)
    assert (out / "src/kuulas/__main__.py").is_file()
    assert (out / "src/kuulas/build_label.txt").read_text().strip() == "v1+abc"
    assert (out / "src/ui/index.html").is_file()
    assert (out / "src/kuulas_recorder/__main__.py").is_file()
    assert (out / "src/kuulas_recorder/client.py").is_file()
    assert (out / "icons/kuulas.icns").is_file()
    assert (out / "LICENSE").is_file()
    assert not (out / "src/ui/tests").exists()
    assert not (out / "src/ui/biome.json").exists()
    assert not list(out.rglob("__pycache__"))
    parsed = tomllib.loads((out / "pyproject.toml").read_text())
    version = tomllib.loads((REPO / "pyproject.toml").read_text())["project"]["version"]
    assert parsed["tool"]["briefcase"]["version"] == version


def test_the_dev_copy_editor_never_reaches_the_app(tmp_path):
    # Owner 2026-12-15: the in-place text editor is a debug tool for source checkouts
    # only and "must never go to production".
    out = stage(tmp_path)
    assert not (out / "src" / "kuulas" / "copy_edit.py").exists()
    assert not (out / "src" / "ui" / "copy-edit.js").exists()
    assert (REPO / "src" / "kuulas" / "copy_edit.py").is_file()
    assert (REPO / "ui" / "copy-edit.js").is_file()


def test_every_podcast_path_dependency_is_shipped_as_a_wheel():
    """A podcast package added to pyproject (a ``../podcast`` path source) must also be
    built by build_wheels.sh, swapped for its wheel by stage_bundle and imported by the
    in-app selftest, or the .dmg starts without it (silencelearn, 2026-10-21)."""
    from kuulas import selftest  # noqa: PLC0415

    project = tomllib.loads((REPO / "pyproject.toml").read_text(encoding="utf-8"))
    sources = project["tool"]["uv"]["sources"]
    podcast = sorted(name for name, spec in sources.items()
                     if str(spec.get("path", "")).startswith("../podcast/"))
    assert "silencelearn" in podcast
    built = (REPO / "scripts" / "build_wheels.sh").read_text(encoding="utf-8")
    loop = next(line for line in built.splitlines() if line.startswith("for pkg in "))
    for name in podcast:
        assert name in stage_bundle.LOCAL, name
        assert f" {name}" in loop, name
        assert name in selftest.LIBRARIES, name


def test_the_bundled_app_includes_the_local_transcription_extra():
    project = tomllib.loads((REPO / "pyproject.toml").read_text(encoding="utf-8"))
    extras = project["project"]["optional-dependencies"]["transcribe"]
    _, bundled_deps = stage_bundle.project_version(REPO)
    for requirement in extras:
        assert requirement in bundled_deps


def test_the_automixer_app_is_built_staged_and_selftested():
    """The automixer is no dependency of Kuulas (the editor never imports it) but the
    bundle ships it: build_wheels.sh builds it from ``apps/``, its wheel joins the
    requirements by path, and the selftest runs its ``--help`` from the bundle."""
    from kuulas import selftest  # noqa: PLC0415

    assert stage_bundle.APPS == ("automixer",)
    built = (REPO / "scripts" / "build_wheels.sh").read_text(encoding="utf-8")
    loop = next(line for line in built.splitlines() if line.startswith("for app in "))
    for name in stage_bundle.APPS:
        assert f" {name}" in loop, name
        assert name in selftest.CHECKS, name
    assert '"$src/apps/$app"' in built


def test_the_automixer_wheel_is_a_requirement_by_path(tmp_path):
    got = stage_bundle.bundle_requires(["numpy"], sorted(wheels(tmp_path).glob("*.whl")))
    assert sum(r.endswith("automixer-1-py3-none-any.whl") for r in got) == 1


def test_stage_refuses_a_wheels_folder_without_a_podcast_wheel(tmp_path):
    folder = wheels(tmp_path)
    (folder / "automixer-1-py3-none-any.whl").unlink()
    with pytest.raises(SystemExit, match="automixer"):
        stage_bundle.stage(REPO, tmp_path / "stage", folder, tmp_path / "locked", "v1")


def test_the_bundle_licence_names_the_gpl_parts():
    text = stage_bundle.LICENSE_TEXT
    assert "pedalboard" in text
    assert "GPL" in text
    assert "automixer" in text


AUTOMIXER_PYPROJECT = '''[project]
name = "automixer"
dependencies = [
    "speechmix",
    # Apple Silicon only: the TUI and the in-memory mixer use mlx.
    "mlx>=0.30.6; sys_platform == 'darwin'",
    "numpy>=2.4.2",
    "textual>=8.0.0",
]

[tool.uv.sources]
speechmix = { workspace = true }
'''


def test_the_bundled_automixer_drops_mlx_and_textual():
    """mlx publishes no wheel for the bundle's macOS 12 target (the 2026-10-21 local
    build failed on it) and only the TUI and the in-memory route use mlx and textual;
    Kuulas runs the folder route. The trim edits a copy, never the podcast checkout."""
    import trim_deps  # noqa: PLC0415

    text = trim_deps.trim(AUTOMIXER_PYPROJECT, trim_deps.UNUSED)
    deps = tomllib.loads(text)["project"]["dependencies"]
    assert deps == ["speechmix", "numpy>=2.4.2"]
    assert "uv" not in tomllib.loads(text).get("tool", {})  # no workspace outside it
    built = (REPO / "scripts" / "build_wheels.sh").read_text(encoding="utf-8")
    assert "trim_deps.py" in built


def test_trim_is_a_no_op_once_the_podcast_makes_them_extras(capsys):
    import trim_deps  # noqa: PLC0415

    text = '[project]\nname = "x"\ndependencies = [\n    "numpy",\n]\n'
    assert tomllib.loads(trim_deps.trim(text, ("mlx",)))["project"]["dependencies"] == [
        "numpy"]
    assert "mlx" in capsys.readouterr().err  # said, so the trim can be retired


def test_the_licence_notice_ships_inside_the_app(tmp_path):
    """Briefcase uses ``LICENSE`` as metadata only: the 2026-10-21 build had it nowhere in
    Kuulas.app or the .dmg. A copy in the package lands in Resources/app/kuulas."""
    out = stage(tmp_path)
    notice = (out / "src/kuulas/LICENSE.txt").read_text(encoding="utf-8")
    assert notice == stage_bundle.LICENSE_TEXT


def requirements(out: Path) -> dict[str, str]:
    """``{name: its lines}`` of the locked requirements in a stage folder."""
    text = (out / stage_bundle.LOCKED_REQUIREMENTS).read_text(encoding="utf-8")
    text = "\n".join(ln for ln in text.splitlines() if not ln.startswith("#"))
    entries = [e for e in text.replace("\\\n", " ").splitlines() if e.strip()]
    return {stage_bundle.requirement_name(e): e for e in entries}


def test_the_stage_takes_every_package_from_the_lock_with_checksums(tmp_path):
    """The bundle must run the versions the tests ran on, not today's PyPI (a FastAPI
    and an OpenTelemetry that do not fit each other shipped a broken app, 2026-12-04),
    and what is signed must be the file that was locked."""
    out = stage(tmp_path)
    got = requirements(out)
    assert {"fastapi", "opentelemetry-api", "starlette", "torch", "ctranslate2",
            "pywebview", "watchdog"} <= set(got)
    for name in (*stage_bundle.LOCAL, "proxy-tools", "pytest", "ruff"):
        assert name not in got, name  # own wheels, and tools for developing only
    for name, entry in got.items():
        assert "==" in entry, name
        assert "--hash=sha256:" in entry, name
    app = tomllib.loads((out / "pyproject.toml").read_text(encoding="utf-8"))
    args = app["tool"]["briefcase"]["app"]["kuulas"]["requirement_installer_args"]
    assert args == ["--no-index", f"--find-links={tmp_path / 'wheels'}",
                    f"--find-links={tmp_path / 'locked'}"]


def test_nothing_that_builds_the_app_is_whatever_pypi_has_today():
    """It runs where the certificate signs."""
    wheels_script = (REPO / "scripts" / "build_wheels.sh").read_text(encoding="utf-8")
    dmg = (REPO / "scripts" / "build_dmg.sh").read_text(encoding="utf-8")
    code = "\n".join(line for text in (wheels_script, dmg) for line in text.splitlines()
                     if not line.lstrip().startswith("#"))
    assert "uvx " not in code.replace("uv uvx;", "")
    assert code.count("uv build ") == 1
    assert "--require-hashes --out-dir" in code
    assert "pip download" in code
    assert "--require-hashes --no-deps" in code
    platform = f"macosx_{stage_bundle.MIN_MACOS.replace('.', '_')}_arm64"
    assert f"--platform {platform}" in code
    assert "uv run --frozen --script" in code
    assert (REPO / "scripts" / "build_tools.py.lock").is_file()
    pins = (REPO / "scripts" / "build-constraints.txt").read_text(encoding="utf-8")
    names = {ln.split("==")[0] for ln in pins.splitlines() if re.match(r"[a-z]", ln)}
    assert {"hatchling", "setuptools"} <= names
    lock = (REPO / "uv.lock").read_text(encoding="utf-8")
    sdist = wheels_script.split('sdist_sha256="')[1].split('"')[0]
    assert f'proxy_tools-0.1.0.tar.gz", hash = "sha256:{sdist}"' in lock


# -- Sparkle (WP90) --------------------------------------------------------------------

KEY = "pGtPIgrJbz7d6dXyl4Wl6P2VS0mdXrQHxIX6Hj5Lw7c="


def test_with_the_public_key_the_app_knows_the_feed_and_checks_by_itself(tmp_path):
    text = stage_bundle.render_config("26.12.17.3", ["numpy"], [tmp_path],
                                      sparkle_key=KEY)
    info = tomllib.loads(text)["tool"]["briefcase"]["app"]["kuulas"]["macOS"]["info"]
    assert info["SUFeedURL"] == updater.FEED_URL
    assert info["SUPublicEDKey"] == KEY
    # Testers are not asked on the second launch whether to check: they asked for it.
    assert info["SUEnableAutomaticChecks"] is True
    assert info["NSHighResolutionCapable"] is True


def test_the_app_declares_its_languages_so_sparkle_speaks_finnish(tmp_path):
    """macOS shows a framework's windows in a language the app itself declares; without
    the list Sparkle's window was in English (owner 2026-12-21)."""
    info = config(tmp_path)["app"]["kuulas"]["macOS"]["info"]
    assert info["CFBundleLocalizations"] == list(messages.LANGUAGES)


def test_without_the_public_key_nothing_of_sparkle_is_in_info_plist(tmp_path):
    info = config(tmp_path)["app"]["kuulas"]["macOS"]["info"]
    assert not [k for k in info if k.startswith("SU")]


def test_the_key_comes_from_the_committed_file(tmp_path):
    src = tmp_path / "src"
    (src / "packaging" / "sparkle").mkdir(parents=True)
    assert stage_bundle.sparkle_public_key(src) is None
    (src / "packaging" / "sparkle" / "public-key.txt").write_text(f"# comment\n{KEY}\n")
    assert stage_bundle.sparkle_public_key(src) == KEY
    (src / "packaging" / "sparkle" / "public-key.txt").write_text("not a key\n")
    with pytest.raises(SystemExit):
        stage_bundle.sparkle_public_key(src)


def test_the_build_puts_sparkle_in_the_app_before_it_is_signed():
    script = (REPO / "scripts" / "build_dmg.sh").read_text()
    assert "fetch_sparkle.sh" in script
    assert script.index("Contents/Library/Frameworks/Sparkle.framework") < script.index(
        "briefcase build macOS app")
    # Briefcase signs everything in Contents/Frameworks and Resources, files of one folder
    # in parallel: Sparkle's own binary and Autoupdate raced ("cannot find code object on
    # disk ... Autoupdate.cstemp", dmg run 50129477398). So Sparkle lives where Briefcase
    # does not look, and is signed here, inside out, before the app around it.
    assert "/Contents/Frameworks/Sparkle" not in script
    order = [script.index(part) for part in (
        'sign_nested "$sparkle/Versions/B/Autoupdate"',
        'sign_nested "$sparkle/Versions/B/Updater.app"',
        'sign_nested "$sparkle"')]
    assert order == sorted(order)
    assert "--options runtime --timestamp" in script
    # A Developer ID app outside the App Sandbox needs no XPC services; Briefcase signs
    # frameworks, apps and binaries but not .xpc bundles, so they go.
    assert "XPCServices" in script
