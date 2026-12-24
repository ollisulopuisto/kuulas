"""The finished file (MP3, M4A, FLAC) the automixer makes beside the WAV, with chapters:
what Kuulas asks for, and what it says about the answer. The fake tool follows the
contract in docs/PODCAST-MAGIC.md, "The finished file"."""

import json
import sys
import textwrap
import threading
from pathlib import Path

import pytest
from test_automix import Reports, voice

from kuulas import automix, automix_delivery
from kuulas.markers import Marker
from kuulas.messages import KuulasError
from kuulas.session import Session

RATE = 48000
SCRIPT = textwrap.dedent('''
    import json, os, sys
    import numpy as np, soundfile as sf
    argv = sys.argv[1:]
    mode = os.environ.get("FAKE_DELIVER", "ok")
    if "--help" in argv:
        print("usage: fake\\n  --events   print @@kuulas lines")
        # An automixer with only the longer flag does not have the short one.
        print("  --deliver-kbps N" if mode == "old" else
              "  --deliver {mp3,m4a,flac}\\n  --deliver-kbps N\\n  --chapters FILE")
        sys.exit(0)
    out = argv[argv.index("-o") + 1]
    given = None
    if "--chapters" in argv:
        with open(argv[argv.index("--chapters") + 1], encoding="utf-8") as f:
            given = json.load(f)
    with open(os.environ["FAKE_LOG"], "w") as f:
        json.dump({"argv": argv, "chapters": given}, f)
    sf.write(out, np.zeros(4800, dtype="float32"), 48000)
    if "--deliver" in argv:
        kind = argv[argv.index("--deliver") + 1]
        target = os.path.splitext(out)[0] + "." + kind
        event = {"schema": 1, "event": "delivered", "format": kind, "path": target,
                 "ok": True, "checks": [{"name": "decodes", "ok": True, "detail": ""}]}
        if mode in ("ok", "lost", "silent"):
            if mode != "lost":
                open(target, "wb").write(b"finished")
        elif mode == "check":
            event.update(ok=False, path=None, checks=[
                {"name": "decodes", "ok": True, "detail": ""},
                {"name": "length", "ok": False, "detail": "3 s short"}])
        elif mode == "error":
            event.update(ok=False, path=None, checks=[], error="no encoder")
        if mode != "silent":
            print("@@kuulas " + json.dumps(event), flush=True)
    print("PROGRESS 100 done", flush=True)
''')


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Episode.kuulas")
    src = tmp_path / "src"
    src.mkdir()
    s.import_media([str(voice(src / "Olli.wav", 3, 1))])
    yield s
    s.close()


@pytest.fixture
def tool(tmp_path, monkeypatch):
    script = tmp_path / "fake_deliver.py"
    script.write_text(SCRIPT, encoding="utf-8")
    monkeypatch.setenv("FAKE_LOG", str(tmp_path / "call.json"))
    root = tmp_path / "tmp"
    root.mkdir()
    monkeypatch.setattr(automix.tempfile, "tempdir", str(root))
    automix.clear_capability_cache()
    yield {"command": [sys.executable, str(script)], "cwd": str(tmp_path),
           "extra_args": []}
    automix.clear_capability_cache()


def mix(session, tool, **params):
    return automix.run(session, params, tool, Reports(), threading.Event())


def asked(tmp_path):
    return json.loads((tmp_path / "call.json").read_text(encoding="utf-8"))


def chapter(at_s, name):
    return Marker(id=f"c{at_s}", start=round(at_s * RATE), name=name, kind="chapter")


def add(session, *pairs):
    for at_s, name in pairs:
        session.edit("add_marker", {"marker_id": None, "name": name,
                                    "start": round(at_s * RATE), "kind": "chapter"})


# -- which chapters, and when -------------------------------------------------


def test_chapters_count_from_the_first_sample_of_the_mix():
    marks = [chapter(0, "Alku"), chapter(60, " Keskustelu "), chapter(120, "Loppu")]
    assert automix_delivery.chapters(marks, RATE) == [
        (0, "Alku"), (60 * RATE, "Keskustelu"), (120 * RATE, "Loppu")]


def test_a_range_starts_with_the_chapter_it_is_in_and_ends_at_its_end():
    marks = [chapter(0, "Alku"), chapter(60, "Keskustelu"), chapter(120, "Loppu")]
    assert automix_delivery.chapters(marks, RATE, 90 * RATE, 120 * RATE) == [
        (0, "Keskustelu")]
    assert automix_delivery.chapters(marks, RATE, 60 * RATE, 130 * RATE) == [
        (0, "Keskustelu"), (60 * RATE, "Loppu")]


def test_a_range_before_the_first_chapter_has_none():
    assert automix_delivery.chapters([chapter(60, "A")], RATE, 0, 30 * RATE) == []


def test_other_markers_are_not_chapters():
    marks = [Marker(id="m", start=0, name="Muistiin")]
    assert automix_delivery.chapters(marks, RATE) == []


@pytest.mark.parametrize(("marks", "key"), [
    ([chapter(61, "  ")], "error.automix.chapter_unnamed"),
    ([chapter(61, "A"), Marker(id="b", start=61 * RATE, name="B", kind="chapter")],
     "error.automix.chapter_twice"),
])
def test_a_chapter_that_cannot_be_written_is_named_by_its_time(marks, key):
    with pytest.raises(KuulasError) as e:
        automix_delivery.chapters(marks, RATE)
    assert e.value.key == key
    assert e.value.params["time"] == "00:01:01"


def test_times_are_judged_in_the_milliseconds_the_file_holds():
    # The automixer refuses the whole run for a chapter at the end, or two at one time;
    # the times it gets are rounded, so that is what has to be compared.
    end = 10 * RATE
    marks = [Marker(id="a", start=0, name="Alku", kind="chapter"),
             Marker(id="b", start=end - 10, name="Loppu", kind="chapter")]
    assert automix_delivery.chapters(marks, RATE, 0, end) == [(0, "Alku")]
    marks[1] = Marker(id="b", start=10, name="Heti", kind="chapter")
    with pytest.raises(KuulasError) as e:
        automix_delivery.chapters(marks, RATE, 0, end)
    assert e.value.key == "error.automix.chapter_twice"


# -- what a run asks for ------------------------------------------------------


@pytest.mark.parametrize(("params", "want"), [
    ({}, None),
    ({"deliver": ""}, None),
    ({"deliver": "mp3"}, ("mp3", None)),
    ({"deliver": "m4a", "deliver_kbps": 128}, ("m4a", 128)),
    ({"deliver": "flac", "deliver_kbps": 128}, ("flac", None)),
])
def test_the_choice(params, want):
    assert automix_delivery.parse(params) == want


@pytest.mark.parametrize("params", [
    {"deliver": "ogg"}, {"deliver": ["mp3"]},
    {"deliver": "mp3", "deliver_kbps": 9999},
    {"deliver": "mp3", "deliver_kbps": True}, {"deliver": "mp3", "deliver_kbps": "128"}])
def test_a_bad_choice_is_refused(params):
    with pytest.raises(KuulasError):
        automix_delivery.parse(params)


def test_a_plain_mix_asks_for_no_file(session, tool, tmp_path):
    add(session, (0, "Alku"))
    result = mix(session, tool)
    assert "--deliver" not in asked(tmp_path)["argv"]
    assert "--chapters" not in asked(tmp_path)["argv"]
    assert result["delivered"] is None


def test_the_file_lands_beside_the_wav_with_its_chapters(session, tool, tmp_path):
    add(session, (0, "Alku"), (1.5, "”Loppu” & muuta"))
    result = mix(session, tool, deliver="mp3", deliver_kbps=128)
    call = asked(tmp_path)
    at = call["argv"].index("--deliver")
    assert call["argv"][at:at + 4] == ["--deliver", "mp3", "--deliver-kbps", "128"]
    assert call["chapters"]["chapters"] == [
        {"startTime": 0.0, "title": "Alku"},
        {"startTime": 1.5, "title": "”Loppu” & muuta"}]
    wav = Path(result["path"])
    made = Path(result["delivered"]["path"])
    assert made == wav.with_suffix(".mp3")
    assert made.read_bytes() == b"finished"
    assert result["delivered"]["ok"] is True
    assert any(made.name in x and "2" in x for x in result["summary"])
    assert not list(tmp_path.glob("*.partial*"))


def test_a_range_moves_the_chapters(session, tool, tmp_path):
    add(session, (0, "Alku"), (2, "Loppu"))
    mix(session, tool, deliver="m4a", range=[RATE, 3 * RATE])
    assert asked(tmp_path)["chapters"]["chapters"] == [
        {"startTime": 0.0, "title": "Alku"}, {"startTime": 1.0, "title": "Loppu"}]


def test_without_chapters_the_file_is_still_made(session, tool, tmp_path):
    result = mix(session, tool, deliver="flac")
    assert "--chapters" not in asked(tmp_path)["argv"]
    assert result["delivered"]["ok"] is True


def test_a_file_already_there_is_never_replaced(session, tool, tmp_path, monkeypatch):
    monkeypatch.setattr(automix.export_names, "stamp", lambda _when: "NOW")
    first = Path(mix(session, tool, deliver="mp3")["delivered"]["path"])
    first.write_bytes(b"keep me")
    Path(first.with_suffix(".wav")).unlink()  # only the finished file was kept
    second = Path(mix(session, tool, deliver="mp3")["delivered"]["path"])
    assert second != first
    assert first.read_bytes() == b"keep me"


# -- when it does not work ----------------------------------------------------


@pytest.mark.parametrize(("mode", "says"), [
    ("check", "length: 3 s short"), ("error", "no encoder"), ("lost", ""),
    ("silent", "")])
def test_a_failed_file_is_said_and_the_wav_stays(
        session, tool, tmp_path, monkeypatch, mode, says):
    monkeypatch.setenv("FAKE_DELIVER", mode)
    result = mix(session, tool, deliver="mp3")
    assert Path(result["path"]).is_file()
    assert result["delivered"]["ok"] is False
    assert result["delivered"]["path"] is None
    assert says in result["delivered"]["problem"]
    assert result["delivered"]["problem"]
    assert any("MP3" in x for x in result["warnings"])
    assert not list(tmp_path.glob("*.mp3"))  # nothing unchecked is left lying about


def test_an_older_automixer_mixes_and_says_the_file_was_not_made(
        session, tool, tmp_path, monkeypatch):
    monkeypatch.setenv("FAKE_DELIVER", "old")
    add(session, (0, "Alku"))
    result = mix(session, tool, deliver="mp3")
    assert Path(result["path"]).is_file()
    assert "--deliver" not in asked(tmp_path)["argv"]
    assert "--chapters" not in asked(tmp_path)["argv"]
    assert result["delivered"]["ok"] is False
    assert any("MP3" in x for x in result["warnings"])


def test_an_unnamed_chapter_stops_the_run_before_the_mix(session, tool, tmp_path):
    add(session, (1, ""))
    with pytest.raises(KuulasError) as e:
        session.automix({"deliver": "mp3"})
    assert e.value.key == "error.automix.chapter_unnamed"
    assert not (tmp_path / "call.json").exists()


def test_a_bad_format_is_refused_before_the_job(session):
    with pytest.raises(KuulasError):
        session.automix({"deliver": "ogg"})
