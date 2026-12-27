#!/usr/bin/env python3
"""Write Sparkle's feed, ``appcast.xml``, from the repository's releases (WP90).

Run by ``.github/workflows/appcast.yml`` whenever a release is published, edited or
deleted. An item is a published (not draft) release that carries ``sparkle.json``
(``sparkle_item.py``, written by the release build) and the .dmg it names; the newest
``KEEP`` builds are kept. Sparkle compares ``sparkle:version``, the app's build number
(CFBundleVersion, the commit time), so the newest build wins whatever its tag says.

A release published as a pre-release is a test version: it carries Sparkle's channel
mark, and only a Kuulas that asked for test versions (``kuulas/update_channel.py``)
looks at it.

    make_appcast.py --repo owner/name --out appcast.xml   (GITHUB_TOKEN optional)
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import urllib.request
from collections.abc import Callable
from datetime import datetime
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

KEEP = 10
#: Test versions are kept apart, so that they never push a release out of the feed.
KEEP_TEST = 3
TEST_CHANNEL = "test"
SPARKLE_NS = "http://www.andymatuschak.org/xml-namespaces/sparkle"
RECORD = "sparkle.json"
#: The first words of the paragraph the release build added to its text up to 26.12.21.2:
#: build facts for the owner, not for the update window.
BUILD_PARAGRAPH = "Apple-silicon test build from merged main"


def _inline(text: str) -> str:
    """Escape, then **bold** and [text](url): all the CHANGELOG uses."""
    out = html.escape(text, quote=False)
    out = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", out)
    return re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)",
                  lambda m: f'<a href="{m.group(2)}">{m.group(1)}</a>', out)


def notes_html(body: str) -> str:
    """The release notes (Markdown bullets and paragraphs) as the little HTML Sparkle's
    window shows."""
    parts: list[str] = []
    bullets: list[str] = []
    paragraph: list[str] = []

    def flush() -> None:
        if bullets:
            parts.append("<ul>" + "".join(f"<li>{_inline(b)}</li>" for b in bullets)
                         + "</ul>")
            bullets.clear()
        if paragraph:
            if not paragraph[0].startswith(BUILD_PARAGRAPH):
                parts.append(f"<p>{_inline(' '.join(paragraph))}</p>")
            paragraph.clear()

    for raw in (body or "").splitlines():
        line = raw.strip()
        if not line:
            flush()
        elif line.startswith(("- ", "* ")):
            if paragraph:
                flush()
            bullets.append(line[2:])
        elif bullets:
            bullets[-1] += " " + line
        else:
            paragraph.append(line)
    flush()
    return "".join(parts)


def _date(iso: str) -> str:
    return format_datetime(datetime.fromisoformat(iso.replace("Z", "+00:00")))


def items(releases: list[dict], fetch: Callable[[str], dict]) -> list[dict]:
    found = []
    for rel in releases:
        if rel.get("draft"):
            continue
        assets = {a["name"]: a["browser_download_url"] for a in rel.get("assets", [])}
        if RECORD not in assets:
            continue
        record = fetch(assets[RECORD])
        if record.get("file") not in assets:
            continue
        found.append({**record, "url": assets[record["file"]], "release": rel})
    found.sort(key=lambda r: int(r["build"]), reverse=True)
    released = [r for r in found if not r["release"].get("prerelease")][:KEEP]
    tests = [r for r in found if r["release"].get("prerelease")][:KEEP_TEST]
    return sorted(released + tests, key=lambda r: int(r["build"]), reverse=True)


def shown_version(item: dict) -> str:
    """A test version has the number of the release before it: say which build it is."""
    if not item["release"].get("prerelease"):
        return item["version"]
    commit = re.search(r"-([0-9a-f]{7,40})\.dmg$", item["file"])
    return f"{item['version']} test" + (f" {commit.group(1)}" if commit else "")


def appcast(releases: list[dict], fetch: Callable[[str], dict]) -> str:
    lines = ['<?xml version="1.0" encoding="utf-8"?>',
             f'<rss version="2.0" xmlns:sparkle="{SPARKLE_NS}">',
             "<channel>", "<title>Kuulas</title>"]
    for item in items(releases, fetch):
        rel = item["release"]
        notes = notes_html(rel.get("body", ""))
        lines += [
            "<item>",
            f"<title>{escape('Kuulas ' + shown_version(item))}</title>",
            *([f"<sparkle:channel>{TEST_CHANNEL}</sparkle:channel>"]
              if rel.get("prerelease") else []),
            f"<pubDate>{_date(rel['published_at'])}</pubDate>",
            f"<sparkle:version>{escape(item['build'])}</sparkle:version>",
            f"<sparkle:shortVersionString>{escape(shown_version(item))}"
            "</sparkle:shortVersionString>",
            f"<sparkle:minimumSystemVersion>{escape(item['minimumSystemVersion'])}"
            "</sparkle:minimumSystemVersion>",
            f"<link>{escape(rel.get('html_url', ''))}</link>",
            f"<description>{escape(notes)}</description>",
            f"<enclosure url={quoteattr(item['url'])} length=\"{int(item['length'])}\" "
            'type="application/octet-stream" '
            f"sparkle:edSignature={quoteattr(item['edSignature'])}/>",
            "</item>",
        ]
    lines += ["</channel>", "</rss>", ""]
    return "\n".join(lines)


def _get(url: str) -> bytes:
    if not url.startswith("https://"):
        raise SystemExit(f"not an https address: {url}")
    request = urllib.request.Request(  # noqa: S310 - https only, checked above
        url, headers={"User-Agent": "kuulas-appcast"})
    token = os.environ.get("GITHUB_TOKEN")
    if token and url.startswith("https://api.github.com/"):
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310 - https only
        return response.read()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--repo", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    releases: list[dict] = []
    for page in range(1, 6):
        batch = json.loads(_get(f"https://api.github.com/repos/{args.repo}/releases"
                                f"?per_page=100&page={page}"))
        releases += batch
        if len(batch) < 100:
            break
    text = appcast(releases, lambda url: json.loads(_get(url)))
    args.out.write_text(text, encoding="utf-8")
    print(f"{args.out}: {text.count('<item>')} items")


if __name__ == "__main__":
    main()
