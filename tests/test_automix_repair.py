"""Speech tracks repaired together, alone or not at all (``Track.repair`` and the
automixer's ``--track-plugin``)."""

import json
import sys
import textwrap
import threading
from dataclasses import replace

import pytest
from test_automix import Reports, voice

from kuulas import automix, export, ops
from kuulas.model import Project, Track
from kuulas.session import Session

SCRIPT = textwrap.dedent('''
    import json, os, sys
    import numpy as np, soundfile as sf
    argv = sys.argv[1:]
    if "--help" in argv:
        print("usage: fake")
        if os.environ.get("FAKE_TAGS", "1") == "1":
            print("  --track-plugin TRACK=PLUGIN[#RUN]")
        else:
            print("  --track-plugin-params X")
        sys.exit(0)
    out = argv[argv.index("-o") + 1]
    with open(os.environ["FAKE_LOG"], "w") as f:
        json.dump(argv, f)
    open(os.path.splitext(out)[0] + " flags.txt", "w").close()
    sf.write(out, np.zeros(4800, dtype="float32"), 48000)
''')


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Episode.kuulas")
    src = tmp_path / "src"
    src.mkdir()
    s.import_media([str(voice(src / f"{n}.wav", 3, i))
                    for i, n in enumerate(("Olli", "Tuija", "Vieras"), 1)])
    yield s
    s.close()


@pytest.fixture
def mix(session, tmp_path, monkeypatch):
    script = tmp_path / "fake_tags.py"
    script.write_text(SCRIPT, encoding="utf-8")
    monkeypatch.setenv("FAKE_LOG", str(tmp_path / "call.json"))
    monkeypatch.setattr(automix, "check_plugins", lambda *_a, **_k: None)
    automix.clear_capability_cache()

    def run(plugins):
        settings = {"command": [sys.executable, str(script)], "cwd": str(tmp_path),
                    "extra_args": [], "options": {"speech_plugins": plugins}}
        result = automix.run(session, {}, settings, Reports(), threading.Event())
        return json.loads((tmp_path / "call.json").read_text()), result

    yield run
    automix.clear_capability_cache()


def choose(session, *choices):
    ids = [x.id for x in session.state.tracks]
    session.edit("set_speech_repair",
                 {"tracks": dict(zip(ids, choices, strict=True))})


def tags(argv):
    return [argv[i + 1] for i, word in enumerate(argv) if word == "--track-plugin"]


def test_shared_tracks_get_one_tag_and_the_rest_a_run_of_their_own(session, mix):
    choose(session, "shared", "shared", "")
    argv, _result = mix(["/x/Fix.vst3"])
    assert tags(argv) == ["Olli=/x/Fix.vst3", "Tuija=/x/Fix.vst3", "Vieras=/x/Fix.vst3#2"]
    assert "--speech-plugins" not in argv  # it would repair every track without a tag


def test_a_track_left_out_gets_no_tag(session, mix):
    choose(session, "none", "", "")
    argv, _result = mix(["/x/Fix.vst3"])
    assert tags(argv) == ["Tuija=/x/Fix.vst3#2", "Vieras=/x/Fix.vst3#3"]
    choose(session, "none", "none", "none")
    argv, _result = mix(["/x/Fix.vst3"])
    assert tags(argv) == []
    assert "--speech-plugins" not in argv


def test_without_a_choice_the_command_is_as_before(session, mix):
    argv, _result = mix(["/x/Fix.vst3"])
    assert tags(argv) == []
    assert argv[argv.index("--speech-plugins") + 1] == "/x/Fix.vst3"


def test_a_muted_track_is_not_named(session, mix):
    choose(session, "shared", "shared", "shared")
    session.edit("set_track", {"track_id": session.state.tracks[1].id, "mute": True})
    argv, _result = mix(["/x/Fix.vst3"])
    assert tags(argv) == ["Olli=/x/Fix.vst3", "Vieras=/x/Fix.vst3"]


def test_an_older_automixer_repairs_each_and_says_so(session, mix, monkeypatch):
    monkeypatch.setenv("FAKE_TAGS", "0")
    choose(session, "shared", "shared", "")
    argv, result = mix(["/x/Fix.vst3"])
    assert tags(argv) == []
    assert "--speech-plugins" in argv
    assert any("on its own" in w for w in result["warnings"])


def listing(*names):
    return [{"id": n, "name": n.split("/")[0], "kind": "speech", "audible": True}
            for n in names]


def test_the_choice_needs_one_plugin_and_names_that_differ():
    shared = {"A": "shared", "A/2": "shared", "B": "shared"}
    one = {"speech_plugins": ["p"]}
    assert automix.repair_tags({"speech_plugins": ["p", "q"]}, listing("A", "B"),
                               shared) == (None, None)
    assert automix.repair_tags({}, listing("A", "B"), shared) == (None, None)
    assert automix.repair_tags(one, listing("A", "A/2"), shared) == (
        None, "warn.automix.repair_names")
    assert automix.repair_tags({"speech_plugins": ["/x/a=b"]}, listing("A", "B"),
                               shared) == (None, "warn.automix.repair_unsupported")


def test_earshot_goes_by_the_name_the_tool_knows():
    words, _why = automix.repair_tags(
        {"speech_plugins": [automix.plugins.EARSHOT]}, listing("A", "B"),
        {"A": "shared", "B": "shared"})
    assert words == ["--track-plugin", "A=earshot", "--track-plugin", "B=earshot"]


def test_the_progress_counts_the_shared_tracks_as_one():
    names = automix._bus_names(["A", "B", "Music", "C"], listing("A", "B", "C"),
                               {"A": "shared", "C": "shared"})
    assert names == ["A + C", "B", "Music"]


def test_the_choice_is_saved_undone_and_changes_no_sound(session):
    before = export.audio_key(session.state)
    choose(session, "shared", "none", "")
    assert [x.repair for x in session.state.tracks] == ["shared", "none", ""]
    assert export.audio_key(session.state) == before
    session.undo()
    assert [x.repair for x in session.state.tracks] == ["", "", ""]


def test_the_file_has_it_only_when_chosen():
    track = Track("t", "Olli")
    assert "repair" not in track.to_dict()
    told = replace(track, repair="shared")
    assert Track.from_dict(told.to_dict()) == told


@pytest.mark.parametrize("tracks", [{"t": "both"}, ["t"], {"gone": "none"}])
def test_a_bad_choice_is_refused(tracks):
    with pytest.raises(ops.EditError):
        ops.set_speech_repair(Project(tracks=(Track("t", "Olli"),)), tracks)
