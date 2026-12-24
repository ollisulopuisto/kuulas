#!/bin/bash
# Fetch static arm64 ffmpeg and ffprobe for the tester bundle (WP73) into a folder.
#
#   scripts/fetch_ffmpeg.sh <folder>
#
# Why: libsndfile (soundfile) reads WAV, FLAC, OGG, MP3 and AIFF, but not m4a, aac,
# mp4, mov, mkv or webm, and kuulas needs ffprobe to measure them, so a tester's Mac
# without Homebrew could not import a phone recording. See docs/desktop.md.
#
# Source: https://ffmpeg.martin-riedl.de (static, signed, GPLv3 builds of release
# versions). Licence: the binaries are GPLv3 and are shipped as separate programs
# next to the app, not linked into it; docs/desktop.md has the notice and the source
# link. `KUULAS_FFMPEG_DIR=<folder with ffmpeg and ffprobe>` skips the download (for an
# offline build, or a build with your own ffmpeg).
#
# Cache: `KUULAS_FFMPEG_CACHE=<folder>` keeps a copy of the last good download there (the
# dmg workflow restores and saves that folder with actions/cache). A fresh download writes
# the copy and a `.fresh` marker file (the workflow saves the cache only then); when the
# host is down (it returned 521 for hours on 2026-10-21) and the folder holds both
# binaries, they are used instead and the build goes on. With no cache either, the last
# resort is the same pair of binaries kept as an asset of this repository's `ffmpeg-cache`
# release (`KUULAS_FFMPEG_FALLBACK_URL` overrides the address).
#
# Checksums: the version is fixed and `scripts/ffmpeg.sha256` lists what may be shipped: the
# two binaries, and the fallback zip (an older version, 9.0.2). The binaries' sums are the
# ones CI printed for 26.12.24.1. A download with another sum stops the build; a cached copy
# with another sum is passed over. To update ffmpeg, change `version` and the two sums
# together (the host lists the zip's sum at <address>.sha256).
set -euo pipefail

dest="${1:?usage: fetch_ffmpeg.sh <folder>}"
mkdir -p "$dest"

version="1795207104_9.1"
sums="$(cd "$(dirname "$0")" && pwd)/ffmpeg.sha256"
cache="${KUULAS_FFMPEG_CACHE:-}"
fallback_url="${KUULAS_FFMPEG_FALLBACK_URL:-https://github.com/ollisulopuisto/kuulas/releases/download/ffmpeg-cache/ffmpeg-arm64-macos.zip}"

fetch() {
  # The default environment may route curl through a local proxy that refuses this host.
  env -u HTTPS_PROXY -u HTTP_PROXY curl -fsSL --retry 3 -o "$1" "$2"
}

checked() {
  # Is file $1 the one the list has under the name $2?
  local want got
  want="$(awk -v name="$2" '$2 == name { print $1 }' "$sums")"
  got="$(shasum -a 256 "$1" | cut -d' ' -f1)"
  [ -n "$want" ] && [ "$got" = "$want" ]
}

refuse() {
  echo "ERROR: the checksum of $1 is not the one in $sums; nothing is shipped" >&2
  exit 1
}

download() {
  # Into $1; fails (non-zero) on any curl or unzip error.
  local tmp="$1" name
  for name in ffmpeg ffprobe; do
    fetch "$tmp/$name.zip" \
      "https://ffmpeg.martin-riedl.de/download/macos/arm64/$version/$name.zip" || return 1
    unzip -qo "$tmp/$name.zip" -d "$tmp" || return 1
    [ -f "$tmp/$name" ] || return 1
  done
}

if [ -n "${KUULAS_FFMPEG_DIR:-}" ]; then
  cp "$KUULAS_FFMPEG_DIR/ffmpeg" "$KUULAS_FFMPEG_DIR/ffprobe" "$dest/"
else
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  if download "$tmp"; then
    for name in ffmpeg ffprobe; do checked "$tmp/$name" "$name" || refuse "$name"; done
    install -m 755 "$tmp/ffmpeg" "$dest/ffmpeg"
    install -m 755 "$tmp/ffprobe" "$dest/ffprobe"
    if [ -n "$cache" ]; then
      mkdir -p "$cache"
      install -m 755 "$tmp/ffmpeg" "$cache/ffmpeg"
      install -m 755 "$tmp/ffprobe" "$cache/ffprobe"
      : > "$cache/.fresh"
    fi
  elif [ -n "$cache" ] && [ -x "$cache/ffmpeg" ] && [ -x "$cache/ffprobe" ] \
      && checked "$cache/ffmpeg" ffmpeg && checked "$cache/ffprobe" ffprobe; then
    echo "NOTICE: the ffmpeg download host is not answering; using the cached copy in $cache" >&2
    install -m 755 "$cache/ffmpeg" "$dest/ffmpeg"
    install -m 755 "$cache/ffprobe" "$dest/ffprobe"
  else
    echo "NOTICE: the ffmpeg download host is not answering and there is no usable cache; trying the fallback copy" >&2
    rm -rf "$tmp/fb" && mkdir -p "$tmp/fb"
    if ! fetch "$tmp/fb/ffmpeg.zip" "$fallback_url"; then
      echo "ERROR: could not download ffmpeg, no cached copy and the fallback failed" >&2
      exit 1
    fi
    checked "$tmp/fb/ffmpeg.zip" ffmpeg-arm64-macos.zip || refuse "the fallback copy"
    unzip -qo "$tmp/fb/ffmpeg.zip" -d "$tmp/fb"
    install -m 755 "$tmp/fb/ffmpeg" "$dest/ffmpeg"
    install -m 755 "$tmp/fb/ffprobe" "$dest/ffprobe"
  fi
fi

chmod 755 "$dest/ffmpeg" "$dest/ffprobe"
"$dest/ffmpeg" -version | head -1
"$dest/ffprobe" -version | head -1
shasum -a 256 "$dest/ffmpeg" "$dest/ffprobe"
