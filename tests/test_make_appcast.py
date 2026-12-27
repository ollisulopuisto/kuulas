"""The Sparkle feed and the per-release update record (WP90)."""

from __future__ import annotations

import json
import sys
import xml.etree.ElementTree as ET  # our own output, not untrusted data
from pathlib import Path

import pytest

scripts_dir = Path(__file__).parent.parent / "scripts"
if str(scripts_dir) not in sys.path:
    sys.path.insert(0, str(scripts_dir))

import make_appcast  # noqa: E402
import sparkle_item  # noqa: E402
import stage_bundle  # noqa: E402

SPARKLE = "http://www.andymatuschak.org/xml-namespaces/sparkle"
SIG = "x" * 86 + "=="
ROOT = Path(__file__).parent.parent


# -- sparkle.json: written by the release build -----------------------------------------

def test_the_record_carries_what_sparkle_needs(tmp_path):
    dmg = tmp_path / "Kuulas.26.12.17.3-abc1234.dmg"
    dmg.write_bytes(b"d" * 1234)
    line = f'sparkle:edSignature="{SIG}" length="1234"'
    item = sparkle_item.record(dmg, "26.12.17.3", "202612171830", line)
    assert item == {"file": dmg.name, "version": "26.12.17.3", "build": "202612171830",
                    "edSignature": SIG, "length": 1234, "minimumSystemVersion": "13.0"}


def test_a_signature_for_another_file_or_a_garbled_line_is_refused(tmp_path):
    dmg = tmp_path / "Kuulas.dmg"
    dmg.write_bytes(b"d" * 10)
    with pytest.raises(SystemExit):
        sparkle_item.record(dmg, "26.12.17.3", "202612171830",
                            f'sparkle:edSignature="{SIG}" length="11"')
    with pytest.raises(SystemExit):
        sparkle_item.record(dmg, "26.12.17.3", "202612171830", "error: no key")
    with pytest.raises(SystemExit):
        sparkle_item.record(dmg, "26.12.17.3", "1",
                            f'sparkle:edSignature="{SIG}" length="10"')


def test_the_minimum_macos_is_the_apps():
    assert sparkle_item.MIN_MACOS == stage_bundle.MIN_MACOS


# -- appcast.xml: written when a release is published -----------------------------------

def release(tag, version, build, *, draft=False, published="2026-12-17T18:30:00Z",
            body="- **Better.** Words.", with_record=True, test=False):
    dmg = f"Kuulas.{version}-abc1234.dmg"
    base = f"https://dl/{tag}"
    assets = [{"name": dmg, "browser_download_url": f"{base}/{dmg}"},
              {"name": "SHA256.txt", "browser_download_url": f"{base}/SHA256.txt"}]
    if with_record:
        assets.append({"name": "sparkle.json",
                       "browser_download_url": f"https://dl/{tag}/sparkle.json"})
    record = {"file": dmg, "version": version, "build": build, "edSignature": SIG,
              "length": 99, "minimumSystemVersion": "13.0"}
    return {"tag_name": tag, "draft": draft, "prerelease": test,
            "published_at": published, "body": body, "html_url": f"https://gh/{tag}",
            "assets": assets}, record


def feed(*pairs):
    records = {f"https://dl/{r['tag_name']}/sparkle.json": rec for r, rec in pairs}
    return make_appcast.appcast([r for r, _ in pairs], lambda url: records[url])


def items(xml: str):
    root = ET.fromstring(  # noqa: S314
        xml)
    return root.findall("./channel/item")


def test_a_pre_release_is_a_test_version_that_only_those_who_asked_see():
    xml = feed(release("v1", "26.12.27.1", "202612270907"),
               release("t1", "26.12.27.1", "202612270940", test=True))
    test, released = items(xml)
    assert test.find(f"{{{SPARKLE}}}channel").text == "test"
    # The same number as the release before it, so the window says which build it is.
    assert test.find(f"{{{SPARKLE}}}shortVersionString").text == "26.12.27.1 test abc1234"
    assert released.find(f"{{{SPARKLE}}}channel") is None
    assert released.find(f"{{{SPARKLE}}}shortVersionString").text == "26.12.27.1"


def test_test_versions_never_push_a_release_out_of_the_feed():
    tests = [release(f"t{n}", "26.12.27.1", f"2026122710{n:02}", test=True)
             for n in range(20)]
    xml = feed(release("v1", "26.12.27.1", "202612270907"), *tests)
    marks = [i.find(f"{{{SPARKLE}}}channel") is not None for i in items(xml)]
    assert marks == [True] * make_appcast.KEEP_TEST + [False]


def test_each_published_release_with_a_record_is_an_item_newest_build_first():
    xml = feed(release("v1", "26.12.17.2", "202612171700"),
               release("v2", "26.12.17.3", "202612171830"))
    found = items(xml)
    assert [i.find(f"{{{SPARKLE}}}version").text for i in found] == [
        "202612171830", "202612171700"]
    first = found[0]
    assert first.find(f"{{{SPARKLE}}}shortVersionString").text == "26.12.17.3"
    assert first.find(f"{{{SPARKLE}}}minimumSystemVersion").text == "13.0"
    assert first.find("title").text == "Kuulas 26.12.17.3"
    assert first.find("pubDate").text == "Thu, 17 Dec 2026 18:30:00 +0000"
    enclosure = first.find("enclosure")
    assert enclosure.get("url") == "https://dl/v2/Kuulas.26.12.17.3-abc1234.dmg"
    assert enclosure.get("length") == "99"
    assert enclosure.get(f"{{{SPARKLE}}}edSignature") == SIG
    assert enclosure.get("type") == "application/octet-stream"


def test_drafts_and_releases_without_a_record_never_reach_testers():
    xml = feed(release("v1", "26.12.17.2", "202612171700", with_record=False),
               release("v2", "26.12.17.3", "202612171830", draft=True),
               release("v3", "26.12.17.4", "202612171900"))
    assert [i.find("title").text for i in items(xml)] == ["Kuulas 26.12.17.4"]


def test_a_record_naming_a_missing_dmg_is_skipped():
    rel, rec = release("v1", "26.12.17.2", "202612171700")
    rec["file"] = "gone.dmg"
    assert items(feed((rel, rec))) == []


def test_the_feed_keeps_the_newest_ten():
    pairs = [release(f"v{n}", f"26.12.{n}.1", f"2026120{n % 10}{n:04d}")
             for n in range(1, 15)]
    assert len(items(feed(*pairs))) == make_appcast.KEEP == 10


def test_the_release_notes_become_simple_html():
    body = ("- **Faster.** It is <quick> & small.\n- Second [link](https://x.y/z).\n\n"
            "Plain paragraph.")
    html = make_appcast.notes_html(body)
    assert html == ("<ul><li><b>Faster.</b> It is &lt;quick&gt; &amp; small.</li>"
                    '<li>Second <a href="https://x.y/z">link</a>.</li></ul>'
                    "<p>Plain paragraph.</p>")
    xml = feed(release("v1", "26.12.17.2", "202612171700", body=body))
    assert "&lt;quick&gt;" in items(xml)[0].find("description").text


def test_the_build_paragraph_never_reaches_the_update_window():
    """Releases up to 26.12.21.2 carry it in their text (owner 2026-12-21)."""
    body = ("- **Better.** Words.\r\n\r\n"
            "Apple-silicon test build from merged main d5cc104.\r\n"
            "App version: 26.12.21.2. Test build: v26.12.21.2-test.1.1.\r\n"
            "Native feature/UI acceptance is still pending."
            "\r\n\r\nThanks to Tuija.")
    assert make_appcast.notes_html(body) == (
        "<ul><li><b>Better.</b> Words.</li></ul><p>Thanks to Tuija.</p>")


def test_the_release_text_is_the_changelog_alone():
    text = (ROOT / ".github/workflows/dmg.yml").read_text(encoding="utf-8")
    assert '>> "$RUNNER_TEMP/release-notes.md"' not in text
    summary = text.split('>> "$GITHUB_STEP_SUMMARY" <<EOFNOTES')[1]
    assert "acceptance is still pending" in summary


def test_an_empty_feed_is_still_a_valid_feed():
    root = ET.fromstring(  # noqa: S314
        make_appcast.appcast([], lambda url: {}))
    assert root.find("./channel/title").text == "Kuulas"


def test_the_record_json_round_trips(tmp_path):
    dmg = tmp_path / "K.dmg"
    dmg.write_bytes(b"1")
    out = tmp_path / "sparkle.json"
    sparkle_item.main(["--dmg", str(dmg), "--version", "26.12.17.3", "--build",
                       "202612171830", "--signature",
                       f'sparkle:edSignature="{SIG}" length="1"', "--out", str(out)])
    assert json.loads(out.read_text())["edSignature"] == SIG


# -- the public key, derived from the release secret ------------------------------------

import base64  # noqa: E402

import sparkle_public_key  # noqa: E402

# RFC 8032, 7.1, test 1.
SEED = bytes.fromhex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")
PUBLIC = bytes.fromhex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a")


def b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


def test_the_public_key_comes_from_the_32_byte_seed_generate_keys_exports():
    assert sparkle_public_key.public_key(b64(SEED)) == b64(PUBLIC)


def test_the_longer_key_formats_carry_their_public_key_at_the_end():
    # libsodium's 64-byte secret key (seed + public), Sparkle's old 96-byte export
    # (expanded private key + public).
    assert sparkle_public_key.public_key(b64(SEED + PUBLIC)) == b64(PUBLIC)
    assert sparkle_public_key.public_key(b64(b"\1" * 64 + PUBLIC)) == b64(PUBLIC)


def test_a_key_of_another_shape_is_refused():
    with pytest.raises(SystemExit):
        sparkle_public_key.public_key(b64(b"x" * 31))
    with pytest.raises(SystemExit):
        sparkle_public_key.public_key("not base64!")


def test_the_env_key_wins_over_the_file_and_is_checked(tmp_path, monkeypatch):
    src = tmp_path / "src"
    (src / "packaging" / "sparkle").mkdir(parents=True)
    monkeypatch.setenv("SPARKLE_PUBLIC_KEY", b64(PUBLIC))
    assert stage_bundle.sparkle_public_key(src) == b64(PUBLIC)
    monkeypatch.setenv("SPARKLE_PUBLIC_KEY", "short")
    with pytest.raises(SystemExit):
        stage_bundle.sparkle_public_key(src)
    monkeypatch.setenv("SPARKLE_PUBLIC_KEY", "")
    assert stage_bundle.sparkle_public_key(src) is None
