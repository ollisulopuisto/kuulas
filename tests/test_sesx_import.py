"""An Adobe Audition session comes into a project as tracks, clips and markers."""

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from test_sesx import clip, cue, document, fader, mute, pan, pan_points, track

from kuulas.messages import KuulasError
from kuulas.server import create_app
from kuulas.session import Session

RATE = 48_000


class Engine:
    def status(self):
        return {"playing": False, "position": 0, "until": None, "notices": []}


def tone(path, seconds=4.0, rate=RATE, channels=1, hz=220.0):
    t = np.arange(round(seconds * rate)) / rate
    wave = (0.2 * np.sin(2 * np.pi * hz * t)).astype(np.float32)
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, np.repeat(wave[:, None], channels, axis=1), rate, subtype="PCM_16")


def files(*names):
    return "".join(f'<file absolutePath="C:\\rec\\{name}" id="{i}" '
                   f'relativePath="rec/{name}"/>' for i, name in enumerate(names))


@pytest.fixture
def bring(tmp_path):
    """``bring(text, name=...)``: import the session text into a new project."""
    sessions = []

    def run(text):
        path = tmp_path / "Episode.sesx"
        path.write_text(text, encoding="utf-8-sig")
        session = Session(tmp_path / f"P{len(sessions)}.kuulas")
        sessions.append(session)
        session.command("import_sesx", {"path": str(path)})
        return session

    yield run
    for session in sessions:
        session.close()


def test_tracks_clips_levels_and_markers_come_in_as_one_step(bring, tmp_path):
    tone(tmp_path / "rec" / "anna.wav")
    tone(tmp_path / "rec" / "theme music.wav", channels=2)
    session = bring(document(
        track("Anna", clip(0, 0, 48_000, source=24_000, fade_in=480, fade_out=960,
                           name="anna",
                           parts=fader("clipGain", 0.5) + mute("clipMute")
                           + pan("clipPan", 50))
              + clip(1, 96_000, 120_000, name="The good bit"),
              parts=fader("trackFader", 2) + mute("trackMute") + pan("trackPan", -100))
        + track("Empty")
        + track("Music", clip(0, 10, 20, file=1, parts=fader("clipGain")
                              + mute("clipMute", on=True)), solo="true"),
        files=files("anna.wav", "theme music.wav"),
        xmp=cue([(48_000, 0, "Start"), (96_000, 48_000, "Ad")])))
    state = session.state
    assert [(t.name, t.kind, t.solo, t.mute) for t in state.tracks] == [
        ("Anna", "speech", False, False), ("Music", "music", True, False)]
    anna, music = state.tracks
    assert anna.gain_db == pytest.approx(6.0206, abs=1e-3)
    assert anna.pan == -1
    first, second = anna.clips
    assert (first.start, first.length, first.offset) == (0, 48_000, 24_000)
    assert (first.fade_in, first.fade_out, first.pan) == (480, 960, 0.5)
    assert first.gain_db == pytest.approx(-6.0206, abs=1e-3)
    # A clip's name is worth keeping when somebody wrote it.
    assert (first.name, second.name) == ("", "The good bit")
    assert music.clips[0].muted
    assert [(m.name, m.start, m.end, m.kind) for m in state.markers] == [
        ("Start", 48_000, None, "marker"), ("Ad", 96_000, 144_000, "region")]
    assert session.last_import_marker_count == 2
    assert [r.ok for r in session.last_import_report] == [True, True]
    session.undo()
    assert not session.state.tracks
    assert not session.state.markers


def test_overlaps_and_crossfades_play_as_in_audition(bring, tmp_path):
    tone(tmp_path / "rec" / "a.wav")
    session = bring(document(
        track("A", clip(0, 0, 48_000, tail=1, fade_out=4800)
              + clip(1, 43_200, 96_000, source=60_000, head=0, fade_in=4800, z=1)
              + clip(2, 60_000, 70_000, z=2)), files=files("a.wav")))
    clips = session.state.tracks[0].clips
    assert [(c.start, c.end, c.offset) for c in clips] == [
        (0, 45_600, 0), (45_600, 60_000, 62_400), (60_000, 70_000, 0),
        (70_000, 96_000, 86_800)]
    assert (clips[0].xfade_out, clips[1].xfade_in) == (4800, 4800)
    assert (clips[1].xfade_out, clips[2].xfade_in) == (0, 0)


def test_a_session_at_another_rate_keeps_its_times(bring, tmp_path):
    tone(tmp_path / "rec" / "a.wav", rate=44_100)
    keys = [(44_100, 0.65), (66_150, 0.3)]
    session = bring(document(
        track("A", clip(0, 44_100, 88_200, source=22_050, parts=fader(
            "clipGain", keys=keys))), files=files("a.wav"), rate="44100"))
    (one,) = session.state.tracks[0].clips
    assert (one.start, one.length, one.offset) == (48_000, 48_000, 24_000)
    assert (one.envelope[0][0], one.envelope[-1][0]) == (48_000, 72_000)


def test_a_clip_past_the_end_of_its_file_stops_there_and_a_loop_goes_on(bring, tmp_path):
    tone(tmp_path / "rec" / "a.wav", seconds=1)
    session = bring(document(
        track("A", clip(0, 0, 60_000)) + track("B", clip(0, 0, 60_000, looped="true"))
        + track("C", clip(0, 0, 100, source=50_000)), files=files("a.wav")))
    a, b = session.state.tracks
    assert [(c.start, c.length) for c in a.clips] == [(0, 48_000)]
    assert [(c.start, c.length, c.offset) for c in b.clips] == [
        (0, 48_000, 0), (48_000, 12_000, 0)]


def test_a_missing_recording_is_named_and_the_rest_comes_in(bring, tmp_path):
    tone(tmp_path / "rec" / "a.wav")
    session = bring(document(
        track("A", clip(0, 0, 100)) + track("B", clip(0, 0, 100, file=1))
        + track("C", clip(0, 0, 100, file=9)),
        files=files("a.wav", "gone.wav", "never used.wav")))
    assert [t.name for t in session.state.tracks] == ["A"]
    bad = [r for r in session.last_import_report if not r.ok]
    assert [(r.error.key, r.error.params["name"]) for r in bad] == [
        ("error.import.session_missing_media", "gone.wav")]


def test_two_recordings_with_one_name_are_not_mixed_up(bring, tmp_path):
    """Only one of them is there: its namesake must not stand in for the other."""
    tone(tmp_path / "one" / "mic.wav")
    listed = ('<file absolutePath="C:\\e\\one\\mic.wav" id="0" relativePath=""/>'
              '<file absolutePath="C:\\e\\two\\mic.wav" id="1" relativePath=""/>')
    session = bring(document(track("A", clip(0, 0, 100))
                             + track("B", clip(0, 0, 100, file=1)), files=listed))
    assert [t.name for t in session.state.tracks] == ["A"]


def test_what_did_not_come_along_is_told(bring, tmp_path):
    tone(tmp_path / "rec" / "a.wav")
    rack = '<effectsRack><slot><component name="DeNoise"/></slot></effectsRack>'
    stretch = '<clipStretch stretchRatio="1.5" pitchAdjustment="0"/>'
    moves = pan("clipPan", keys=pan_points((0, 0.5), (90, 1)))
    session = bring(document(track("A", clip(0, 0, 90, stretch=stretch, parts=moves)
                                   + clip(1, 500, 400), rack=rack),
                             files=files("a.wav")))
    effects, stretched, panned, unread = session.last_import_notes
    assert "DeNoise" in effects
    assert stretched.startswith("1 clip was stretched")
    assert panned.startswith("1 pan move")
    assert unread.startswith("1 damaged clip")


def test_a_long_list_of_names_is_cut_and_the_rest_counted(bring, tmp_path):
    tone(tmp_path / "rec" / "a.wav")
    names = ["a.wav", *(f"gone {i}.wav" for i in range(7))]
    session = bring(document(
        "".join(track(str(i), clip(0, 0, 100, file=i)) for i in range(8)),
        files=files(*names)))
    (note,) = session.last_import_notes
    assert "gone 0.wav, gone 1.wav, gone 2.wav, gone 3.wav, gone 4.wav and 2 more" in note


def test_a_file_that_is_no_session_changes_nothing(tmp_path):
    path = tmp_path / "bad.sesx"
    path.write_text("<Session/>", encoding="utf-8")
    session = Session(tmp_path / "P.kuulas")
    try:
        with pytest.raises(KuulasError) as error:
            session.command("import_sesx", {"path": str(path)})
        assert error.value.key == "error.import.session_failed"
        assert not session.state.media
        with pytest.raises(KuulasError):
            session.command("import_sesx", {"path": str(tmp_path / "gone.sesx")})
    finally:
        session.close()


def test_import_session_picks_the_reader_by_the_files_ending(tmp_path):
    tone(tmp_path / "rec" / "a.wav")
    audition = tmp_path / "A.SESX"
    audition.write_text(document(track("Audition", clip(0, 0, 100)),
                                 files=files("a.wav")), encoding="utf-8")
    hindenburg = tmp_path / "H.nhsx"
    hindenburg.write_text(
        '<Session><AudioPool><File Id="1" Name="a.wav" Path="rec/a.wav"/></AudioPool>'
        '<Tracks><Track Name="Hindenburg"><Region Ref="1" Start="0" Length="0.1" '
        'Offset="0"/></Track></Tracks></Session>', encoding="utf-8")
    session = Session(tmp_path / "P.kuulas")
    try:
        session.command("import_session", {"path": str(audition)})
        session.command("import_session", {"path": str(hindenburg)})
        assert [t.name for t in session.state.tracks] == ["Audition", "Hindenburg"]
        assert len(session.state.media) == 1  # one recording, linked once
        with pytest.raises(KuulasError) as error:
            session.command("import_session", {"path": str(tmp_path / "song.logicx")})
        assert error.value.key == "error.import.session_failed"
        assert error.value.params["path"].endswith("song.logicx")
    finally:
        session.close()


def test_the_server_answers_with_the_report_and_what_was_left_behind(tmp_path):
    tone(tmp_path / "rec" / "a.wav")
    path = tmp_path / "Ep.sesx"
    rack = '<effectsRack><slot><component name="Echo"/></slot></effectsRack>'
    path.write_text(document(track("A", clip(0, 0, 100), rack=rack),
                             files=files("a.wav"), xmp=cue([(0, 0, "x")])),
                    encoding="utf-8")
    bad = tmp_path / "bad.sesx"
    bad.write_text("nothing", encoding="utf-8")
    session = Session(tmp_path / "P.kuulas")
    try:
        app = create_app(session, Engine(), language="en", ui_dir=tmp_path)
        client = TestClient(app)
        got = client.post("/api/command", json={
            "name": "import_session", "args": {"path": str(path)}})
        assert got.status_code == 200
        body = got.json()
        assert [row["ok"] for row in body["report"]] == [True]
        assert body["import_markers"] == 1
        assert body["import_marks"] == {}
        assert body["import_notes"] == ["Effects do not come along: Echo."]
        for wrong in (bad, tmp_path / "x.txt"):
            refused = client.post("/api/command", json={
                "name": "import_session", "args": {"path": str(wrong)}})
            assert refused.status_code == 400
    finally:
        session.close()
