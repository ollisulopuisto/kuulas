#!/bin/bash
# Build a tester .dmg of Kuulas for macOS (WP73), from the committed code.
#
#   scripts/build_dmg.sh [--app-only] [--out <folder>]  (default: ./dist)
#
# What it does, in order:
#   1. exports HEAD with `git archive` into a work folder (an uncommitted change is not
#      in the build; the script says so),
#   2. builds the wheels of speechmix, nhsx, silencelearn and the automixer app from the
#      podcast repo's origin/main
#      (build_wheels.sh) and fetches static ffmpeg and ffprobe (fetch_ffmpeg.sh),
#      and builds TinyASR's helper program and fetches its model (build_tinyasr.sh, needs Rust),
#   3. stages a Briefcase project (stage_bundle.py), downloads the packages of uv.lock by
#      checksum, creates Kuulas.app from them, takes out what it never uses
#      (slim_bundle.py) and builds it,
#   4. runs `Kuulas.app --selftest` (headless: libraries, ffmpeg, UI files, a project,
#      the server, the loudness meter, the recorder, and the transcription worker started
#      as the editor starts it, which must run a no-op job to "completed", and the bundled
#      automixer answering `--help`) and stops if
#      it fails,
#   5. unless --app-only was given, packages "Kuulas <version>-<commit>.dmg" (Developer ID signed
#      when APPLE_SIGNING_IDENTITY is set, otherwise ad-hoc signed), mounts it and runs
#      --selftest again on the app inside, and prints the file, its size and its checksum.
#
# Needs: macOS on Apple silicon, uv, git, Rust, network (Briefcase template and wheels, ffmpeg).
# Everything it writes is under <repo>/build/dmg and the --out folder; the Briefcase
# cache is kept in build/dmg too (BRIEFCASE_HOME), not in ~/Library/Caches. Nothing is
# registered with Launch Services and nothing needs sudo. The selftest runs with a
# throw-away HOME so the build leaves no logs or caches in yours.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
out="$here/dist"
app_only=false
usage() {
  echo "usage: build_dmg.sh [--app-only] [--out <folder>]"
  echo "  --app-only  build and self-test Kuulas.app without packaging a DMG"
}
while [ $# -gt 0 ]; do
  case "$1" in
    --out) out="$(mkdir -p "$2" && cd "$2" && pwd)"; shift 2 ;;
    --app-only) app_only=true; shift ;;
    --help|-h) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
done

if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
  echo "build_dmg.sh builds the Apple-silicon app and runs on an Apple-silicon Mac." >&2
  exit 1
fi

work="$here/build/dmg"
rm -rf "$work"
mkdir -p "$work/src" "$work/briefcase-home" "$out"

if [ -n "$(git -C "$here" status --porcelain)" ]; then
  echo "note: uncommitted changes are NOT in this build (it builds HEAD)."
fi
git -C "$here" archive HEAD | tar -x -C "$work/src"
version="$(python3 -c 'import sys,tomllib;print(tomllib.load(open(sys.argv[1],"rb"))["project"]["version"])' "$work/src/pyproject.toml")"
commit="$(git -C "$here" rev-parse --short HEAD)"
label="v$version+$commit"
# The version moves only in a release commit, so builds between releases share it.
# The commit's UTC time is the build number (CFBundleVersion, "Version x (build)" in
# Finder and About) and the commit is in the .dmg name: no two builds look alike.
build_time="$(TZ=UTC git -C "$here" log -1 --format=%cd --date=format-local:%Y%m%d%H%M HEAD)"
echo "== building Kuulas $label (build $build_time)"

echo "== wheels"
"$here/scripts/build_wheels.sh" "$work/wheels"
echo "== ffmpeg"
"$here/scripts/fetch_ffmpeg.sh" "$work/ffmpeg"
echo "== tinyasr"
"$here/scripts/build_tinyasr.sh" "$work/tinyasr"
echo "== sparkle"
"$here/scripts/fetch_sparkle.sh" "$work/sparkle"

echo "== stage"
python3 "$here/scripts/stage_bundle.py" --src "$work/src" --out "$work/stage" \
  --wheels "$work/wheels" --locked "$work/locked" --label "$label" --build-time "$build_time"

# Briefcase fetches its template and the Python support package from GitHub; a local
# HTTP proxy in the environment may refuse that. It also keeps its cache under
# BRIEFCASE_HOME, which must exist.
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy
export BRIEFCASE_HOME="$work/briefcase-home"
# Both with locked versions and checksums (build_tools.py): they run where the app is signed.
tools() { (cd "$work/stage" && uv run --frozen --script "$here/scripts/build_tools.py" "$@"); }
briefcase() { tools briefcase "$@" --no-input; }

echo "== packages"
# For the oldest macOS the app supports (stage_bundle.MIN_MACOS), as Briefcase asks.
tools pip download --quiet --disable-pip-version-check --require-hashes --no-deps \
  --only-binary=:all: --platform macosx_13_0_arm64 --python-version 3.13 \
  --dest "$work/locked" --requirement requirements-locked.txt

echo "== briefcase create"
briefcase create macOS app
app="$work/stage/build/kuulas/macos/app/Kuulas.app"
echo "== slim"
python3 "$here/scripts/slim_bundle.py" "$app"
# Before `build`, which signs the app: anything added later would break the signature.
mkdir -p "$app/Contents/Resources/bin"
cp "$work/ffmpeg/ffmpeg" "$work/ffmpeg/ffprobe" "$app/Contents/Resources/bin/"
# TinyASR's helper program and its model (src/kuulas/local_tinyasr.py), with its licence.
mkdir -p "$app/Contents/Resources/tinyasr"
cp "$work/tinyasr/"* "$app/Contents/Resources/tinyasr/"
# The GUI model installer must not require a separate Terminal install of uv.
# The release workflow pins the tool version; copy both self-contained executables
# before signing, then exercise these exact files in the packaged selftest.
for tool in uv uvx; do
  tool_binary="$(command -v "$tool")"
  cp "$tool_binary" "$app/Contents/Resources/bin/$tool"
done
mkdir -p "$app/Contents/Resources/licenses/uv"
cp "$here/scripts/uv-licenses/LICENSE-MIT" "$here/scripts/uv-licenses/LICENSE-APACHE" \
  "$app/Contents/Resources/licenses/uv/"
uv --version > "$app/Contents/Resources/licenses/uv/version.txt"
# Sparkle, the updater (WP90, src/kuulas/updater.py). A Developer ID app outside the App
# Sandbox needs none of its XPC services, so they go. Briefcase signs every file of
# Contents/Frameworks and Resources, the files of one folder in parallel, and Sparkle's
# own binary raced its Autoupdate ("cannot find code object on disk", dmg run
# 50129477398). So Sparkle lives in Contents/Library/Frameworks, where Briefcase does not
# look, and is signed here, inside out as Sparkle's documentation orders it, with the
# release identity (hardened runtime and timestamp, for notarisation) or ad hoc. The
# app's own signature then seals it as it is.
sparkle="$app/Contents/Library/Frameworks/Sparkle.framework"
mkdir -p "$(dirname "$sparkle")"
ditto "$work/sparkle/Sparkle.framework" "$sparkle"
rm -rf "$sparkle/Versions/B/XPCServices" "$sparkle/XPCServices"
sign_nested() {
  if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
    codesign --force --options runtime --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$1"
  else
    codesign --force --sign - "$1"
  fi
}
sign_nested "$sparkle/Versions/B/Autoupdate"
sign_nested "$sparkle/Versions/B/Updater.app"
sign_nested "$sparkle"
codesign --verify --deep --strict "$sparkle"
mkdir -p "$app/Contents/Resources/licenses/sparkle"
cp "$work/sparkle/LICENSE" "$app/Contents/Resources/licenses/sparkle/LICENSE"

echo "== briefcase build"
briefcase build macOS app

selftest() {  # <Kuulas.app>
  local home="$work/selftest-home"
  rm -rf "$home" && mkdir -p "$home"
  # No locale variables, as when the app is started from Finder (v26.10.19.28 crashed on start then).
  env -u LC_ALL -u LC_MESSAGES HOME="$home" KUULAS_SELFTEST_HTTPS=1 \
    "$1/Contents/MacOS/Kuulas" --selftest
}
echo "== selftest (built app)"
selftest "$app"

if [ "$app_only" = true ]; then
  app_out="$out/Kuulas.app"
  if [ -e "$app_out" ]; then
    echo "refusing to replace existing app: $app_out" >&2
    exit 1
  fi
  ditto "$app" "$app_out"
  echo "== done"
  echo "app: $app_out"
  echo "label: $label"
  exit 0
fi

echo "== briefcase package"
if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
  briefcase package macOS app --identity "$APPLE_SIGNING_IDENTITY" --no-notarize -p dmg
else
  briefcase package macOS app --adhoc-sign -p dmg
fi
built="$(ls "$work"/stage/dist/*.dmg | head -1)"
dmg="$out/Kuulas $version-$commit.dmg"
cp "$built" "$dmg"
python3 "$here/packaging/dmg/restyle.py" "$dmg" Kuulas.app "$here/packaging/dmg/welcome-kuulas.png"

if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
  echo "== sign dmg"
  codesign --force --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$dmg"
  codesign --verify --verbose=2 "$dmg"
fi

echo "== selftest (app inside the dmg)"
mnt="$work/mnt"
mkdir -p "$mnt"
hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$dmg" >/dev/null
trap 'hdiutil detach -quiet "$mnt" 2>/dev/null || true' EXIT
selftest "$mnt/Kuulas.app"
# Briefcase signs, and applies the entitlements, only at package time. Without the
# microphone entitlement a hardened-runtime build records silence, so fail here.
entitlements="$(codesign -d --entitlements :- "$mnt/Kuulas.app" 2>/dev/null || true)"
if ! grep -q com.apple.security.device.audio-input <<<"$entitlements"; then
  echo "packaged app lacks the com.apple.security.device.audio-input entitlement" >&2
  exit 1
fi
if [ -n "${APPLE_SIGNING_IDENTITY:-}" ]; then
  codesign --verify --deep --strict --verbose=2 "$mnt/Kuulas.app"
fi
hdiutil detach -quiet "$mnt"
trap - EXIT

echo "== done"
du -sh "$app" | awk '{print "app bundle:", $1}'
ls -l "$dmg" | awk '{print "dmg:", $9, $10, $11, "(" $5 " bytes)"}'
du -h "$dmg" | awk '{print "dmg size:", $1}'
shasum -a 256 "$dmg"
echo "label: $label"
