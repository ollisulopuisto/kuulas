#!/bin/bash
# Build TinyASR's helper program (native/tinyasr) and fetch its model files into a folder.
#
#   scripts/build_tinyasr.sh [<folder>]   (default: build/tinyasr, where a source checkout
#                                          looks for them, src/kuulas/local_tinyasr.py)
#
# Needs Rust. The library comes from crates.io by the checksum in native/tinyasr/Cargo.lock,
# the two model files (about 40 MB) from TinyASR's repository at one fixed commit, by the
# checksums in scripts/tinyasr.sha256. Licences: TinyASR is Apache-2.0 and the
# speech detector MIT (docs/LICENSES.md); both texts go along.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
dest="${1:-$here/build/tinyasr}"
mkdir -p "$dest"
commit="1aeee83863b9fd795a8b994965d379735dfdab67"

# The oldest macOS the app supports (stage_bundle.MIN_MACOS).
export MACOSX_DEPLOYMENT_TARGET=13.0
cargo build --release --locked --manifest-path "$here/native/tinyasr/Cargo.toml" \
  --target-dir "$here/build/tinyasr-target"
install -m 755 "$here/build/tinyasr-target/release/kuulas-tinyasr" "$dest/"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for name in hu-fi-et.tzf silero_vad.onnx LICENSE; do
  case "$name" in
    LICENSE) url="https://raw.githubusercontent.com/dkaraush/tinyasr/$commit/LICENSE" ;;
    *) url="https://raw.githubusercontent.com/dkaraush/tinyasr/$commit/models/$name.gz" ;;
  esac
  curl -fsSL --retry 3 -o "$tmp/file" "$url"
  if [ "$name" = LICENSE ]; then mv "$tmp/file" "$tmp/$name"; else gunzip -c "$tmp/file" > "$tmp/$name"; fi
  want="$(awk -v name="$name" '$2 == name { print $1 }' "$here/scripts/tinyasr.sha256")"
  got="$(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$tmp/$name")"
  if [ -z "$want" ] || [ "$got" != "$want" ]; then
    echo "ERROR: the checksum of $name is not the one in scripts/tinyasr.sha256" >&2
    exit 1
  fi
  install -m 644 "$tmp/$name" "$dest/$name"
done
install -m 644 "$here/native/tinyasr/LICENSE-SILERO" "$dest/LICENSE-SILERO"
ls -l "$dest"
