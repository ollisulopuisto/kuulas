#!/bin/bash
# Build the wheels the tester bundle installs instead of the ../podcast path
# dependencies (WP73): speechmix, nhsx, silencelearn, wordalign, the automixer app (shipped so a
# new user can mix without a podcast checkout; Kuulas runs it as its own process), and
# proxy_tools (pywebview needs it and publishes no wheel; Briefcase installs wheels only).
#
#   scripts/build_wheels.sh <out-folder>
#
# The podcast repo is read, never written: its origin/main is cloned (local
# clone, no network) into a temporary folder and built there, so a dirty or
# half-edited checkout cannot leak into a build. `PODCAST_SRC=<folder>` uses a
# clean checkout you made yourself (for example /private/tmp/podcast-main);
# `PODCAST_REPO=<folder>` says where the podcast repo is (default ../podcast).
#
# What builds a wheel runs its own code where the app is signed, so hatchling, setuptools
# and what they need have fixed versions and checksums (build-constraints.txt says how to
# renew them), and proxy_tools a fixed source.
set -euo pipefail

out="${1:?usage: build_wheels.sh <out-folder>}"
here="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$out"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

if [ -n "${PODCAST_SRC:-}" ]; then
  src="$PODCAST_SRC"
  if [ -n "$(git -C "$src" status --porcelain)" ]; then
    echo "PODCAST_SRC is not clean: $src" >&2
    exit 1
  fi
else
  repo="${PODCAST_REPO:-$here/../podcast}"
  sha="$(git -C "$repo" rev-parse origin/main)"
  git clone -q --local --no-hardlinks "$repo" "$tmp/podcast"
  git -C "$tmp/podcast" checkout -q --detach "$sha"
  src="$tmp/podcast"
fi
echo "podcast commit: $(git -C "$src" rev-parse --short HEAD)"

wheel() { uv build --wheel --build-constraints "$here/scripts/build-constraints.txt" \
  --require-hashes --out-dir "$out" "$@" >/dev/null; }

for pkg in speechmix nhsx silencelearn wordalign; do
  wheel "$src/packages/$pkg"
done
# Apps, not libraries: no dependency of Kuulas, but the bundle ships them
# (stage_bundle.APPS; the selftest runs `automixer --help` from the bundle).
# Built from a copy whose unused mlx and textual requirements are dropped (trim_deps.py
# says why: no macOS 12 wheel of mlx); the podcast source is never edited.
for app in automixer; do
  cp -R "$src/apps/$app" "$tmp/app-$app"
  python3 "$here/scripts/trim_deps.py" "$tmp/app-$app/pyproject.toml"
  wheel --no-sources "$tmp/app-$app"
done

# proxy_tools is a one-file pure-Python package; build its wheel from the sdist (the one
# in uv.lock; a test compares).
# The default environment may route curl through a local proxy that refuses PyPI.
sdist="proxy_tools-0.1.0.tar.gz"
sdist_sha256="ccb3751f529c047e2d8a58440d86b205303cf0fe8146f784d1cbcd94f0a28010"
env -u HTTPS_PROXY -u HTTP_PROXY curl -fsSL --retry 3 -o "$tmp/$sdist" \
  "https://files.pythonhosted.org/packages/f2/cf/77d3e19b7fabd03895caca7857ef51e4c409e0ca6b37ee6e9f7daa50b642/$sdist"
echo "$sdist_sha256  $tmp/$sdist" | shasum -a 256 -c - >/dev/null
wheel "$tmp/$sdist"

ls -1 "$out"
