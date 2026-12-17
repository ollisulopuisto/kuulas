#!/usr/bin/env python3
"""Write ``sparkle.json``: what the Sparkle feed needs to know about one release (WP90).

The release build (``.github/workflows/dmg.yml``, draft-release) signs the notarised
.dmg with Sparkle's ``sign_update`` and passes its output line here; the record goes
up with the release, and ``make_appcast.py`` reads it once the release is published.

    sparkle_item.py --dmg <file> --version 26.12.17.3 --build 202612171830 \\
        --signature 'sparkle:edSignature="..." length="..."' --out <sparkle.json>
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

#: The app's own minimum (stage_bundle.MIN_MACOS; a test checks they agree).
MIN_MACOS = "13.0"

_LINE = re.compile(r'sparkle:edSignature="([A-Za-z0-9+/=]{80,100})"\s+length="(\d+)"')


def record(dmg: Path, version: str, build: str, signature_line: str) -> dict:
    """The record, after checking that the signature is for this very file."""
    found = _LINE.search(signature_line)
    if found is None:
        raise SystemExit(f"sign_update said something else: {signature_line.strip()!r}")
    length = int(found.group(2))
    if length != dmg.stat().st_size:
        raise SystemExit(f"the signature is for {length} bytes, {dmg.name} has "
                         f"{dmg.stat().st_size}")
    if not re.fullmatch(r"20\d{10}", build):
        raise SystemExit(f"bad build number {build!r} (want YYYYMMDDHHMM)")
    return {"file": dmg.name, "version": version, "build": build,
            "edSignature": found.group(1), "length": length,
            "minimumSystemVersion": MIN_MACOS}


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--dmg", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--build", required=True)
    parser.add_argument("--signature", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    item = record(args.dmg, args.version, args.build, args.signature)
    args.out.write_text(json.dumps(item, indent=2) + "\n", encoding="utf-8")
    print(f"{args.out}: build {item['build']}, {item['length']} bytes")


if __name__ == "__main__":
    main()
