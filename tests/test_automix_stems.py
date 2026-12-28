"""The stems kuulas gives the automixer (WP68): the folder route reads tracks.json
strictly (podcast repo, docs/KUULAS-INTEGRATION.md, "Status (2026-10-19)"), so
the export must satisfy these rules. Speech-mix tracks are left out of this
export, music is stereo, the project must be 48 kHz."""

import json
import threading
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from kuulas import automix, export, messages, stem_ranges
from kuulas.model import Clip, Track
from kuulas.session import Session

RATE = 48000


class Reports:
    def __call__(self, *_args, **_kwargs):
        pass


def tone(path: Path, rate: int, seed: int, channels: int = 1) -> str:
    rng = np.random.default_rng(seed)
    audio = (rng.standard_normal((rate * 2, channels)) * 0.1).astype(np.float32)
    sf.write(path, audio, rate, subtype="PCM_16")
    return str(path)


def build(tmp_path, rate=48000):
    s = Session(tmp_path / "Episode.kuulas", rate=rate)
    src = tmp_path / "src"
    src.mkdir()
    s.import_media([tone(src / "Olli.wav", rate, 1), tone(src / "Maija.wav", rate, 2),
                    tone(src / "Theme.wav", rate, 3), tone(src / "Room.wav", rate, 4)])
    return s


@pytest.fixture
def session(tmp_path):
    s = build(tmp_path)
    tracks = s.state.tracks
    s.edit("set_track", {"track_id": tracks[2].id, "kind": "music", "name": "Theme"})
    s.edit("set_track", {"track_id": tracks[3].id, "name": "Room"})
    yield s
    s.close()


def stems(session, tmp_path):
    """Export the way the automixer run does; returns (folder, tracks.json)."""
    out = tmp_path / "stems"
    done = automix.export_stems(session, out)
    folder = Path(done["path"])
    return folder, json.loads((folder / "tracks.json").read_text("utf-8"))


def test_manifest_satisfies_the_folder_routes_rules(session, tmp_path):
    folder, listing = stems(session, tmp_path)
    assert listing["version"] == 1
    assert listing["rate"] == 48000
    assert listing["start_frame"] == 0
    assert listing["processing"] == "dry"
    names = [t["name"] for t in listing["tracks"]]
    assert len(set(names)) == len(names)
    for track in listing["tracks"]:
        info = sf.info(folder / track["file"])
        assert info.frames == listing["frames"], track["name"]
        assert info.samplerate == 48000, track["name"]
        assert info.channels == track["channels"], track["name"]
        if track["kind"] == "music":
            assert track["channels"] == 2, "music must be stereo"
    assert automix.check_stems(folder) is None


def test_speech_and_music_tracks_are_exported(session, tmp_path):
    _folder, listing = stems(session, tmp_path)
    assert {t["kind"] for t in listing["tracks"]} == {"speech", "music"}
    assert [t["name"] for t in listing["tracks"]] == ["Olli", "Maija", "Theme", "Room"]


def test_a_mono_music_file_is_exported_as_stereo(session, tmp_path):
    _folder, listing = stems(session, tmp_path)
    music = next(t for t in listing["tracks"] if t["kind"] == "music")
    assert music["channels"] == 2


def test_the_normal_tracks_export_still_has_every_track(session, tmp_path):
    args = session.tracks_export_args({"folder": str(tmp_path / "n")})
    result = export.run(session, args)
    listing = json.loads((Path(result["path"]) / "tracks.json").read_text("utf-8"))
    assert {t["kind"] for t in listing["tracks"]} == {"speech", "music"}
    assert len(listing["tracks"]) == 4


def test_a_muted_track_is_marked_not_audible(session, tmp_path):
    session.edit("set_track", {"track_id": session.state.tracks[1].id, "mute": True})
    _folder, listing = stems(session, tmp_path)
    assert {t["name"]: t["audible"] for t in listing["tracks"]}["Maija"] is False


@pytest.mark.parametrize(("field", "value"), [
    ("version", 2), ("rate", 44100), ("start_frame", 10), ("processing", "as_heard"),
    ("frames", 5)])
def test_check_stems_refuses_what_the_automixer_refuses(session, tmp_path, field, value):
    folder, listing = stems(session, tmp_path)
    listing[field] = value
    (folder / "tracks.json").write_text(json.dumps(listing), encoding="utf-8")
    with pytest.raises(automix.AutomixError) as e:
        automix.check_stems(folder)
    assert e.value.key == "error.automix.bad_stems"
    assert field in e.value.params["detail"]


def test_check_stems_refuses_mono_music(session, tmp_path):
    folder, listing = stems(session, tmp_path)
    listing["tracks"][0]["kind"] = "music"  # a mono file claimed to be music
    (folder / "tracks.json").write_text(json.dumps(listing), encoding="utf-8")
    with pytest.raises(automix.AutomixError):
        automix.check_stems(folder)


def test_a_mono_mastered_file_is_exported_as_stereo(session, tmp_path):
    tracks = session.state.tracks
    session.edit("set_track", {"track_id": tracks[0].id, "kind": "mastered"})
    _folder, listing = stems(session, tmp_path)
    mastered = next(t for t in listing["tracks"] if t["kind"] == "mastered")
    assert mastered["channels"] == 2


def test_check_stems_refuses_mono_mastered(session, tmp_path):
    folder, listing = stems(session, tmp_path)
    listing["tracks"][0]["kind"] = "mastered"  # a mono file claimed to be mastered
    (folder / "tracks.json").write_text(json.dumps(listing), encoding="utf-8")
    with pytest.raises(automix.AutomixError) as e:
        automix.check_stems(folder)
    assert "mastered must be stereo" in e.value.params["detail"]


def test_a_project_not_at_48k_is_refused_before_anything_runs(tmp_path):
    s = build(tmp_path, rate=44100)
    ran = []

    def runner(*_a):
        ran.append(1)
        return 0

    try:
        with pytest.raises(automix.AutomixError) as e:
            automix.run(s, {}, {"command": ["x"]}, Reports(), threading.Event(),
                        run_process=runner)
        assert e.value.key == "error.automix.bad_rate"
        assert e.value.params["rate"] == 44100
        assert "44100" in str(messages.t(e.value.key, **e.value.params))
        with pytest.raises(automix.AutomixError):
            s.automix({})  # also refused when the job is queued
        assert ran == []
    finally:
        s.close()


def _peak(path) -> float:
    return float(np.abs(sf.read(path)[0]).max())


def test_every_track_gain_is_in_its_stem(session, tmp_path):
    """What the owner hears balanced in Kuulas is what the automixer starts from: the
    track gain of the music tracks (the automixer keeps their balance) and of the
    speech tracks (it does not equalise the speakers against each other)."""
    tracks = session.state.tracks
    folder, before = stems(session, tmp_path)
    session.edit("set_track", {"track_id": tracks[2].id, "gain_db": -12.0})
    session.edit("set_track", {"track_id": tracks[0].id, "gain_db": -6.0})
    folder_after, _after = stems(session, tmp_path / "again")
    files = {t["name"]: t["file"] for t in before["tracks"]}
    music = files["Theme"]
    assert _peak(folder_after / music) == pytest.approx(
        _peak(folder / music) * 10 ** (-12 / 20), rel=0.02)
    speech = files[tracks[0].name]
    assert _peak(folder_after / speech) == pytest.approx(
        _peak(folder / speech) * 10 ** (-6 / 20), rel=0.02)
    untouched = files[tracks[1].name]
    assert _peak(folder_after / untouched) == pytest.approx(
        _peak(folder / untouched), rel=0.001)


def test_the_bus_gain_is_in_the_stems_of_its_tracks(session, tmp_path):
    """The owner balances by ear with track and bus together; both reach the automixer."""
    tracks = session.state.tracks
    folder, before = stems(session, tmp_path)
    session.edit("add_bus", {"bus_id": "b1", "name": "Mics"})
    session.edit("set_bus", {"bus_id": "b1", "gain_db": -6.0})
    session.edit("set_track", {"track_id": tracks[0].id, "bus": "b1", "gain_db": -6.0})
    folder_after, _after = stems(session, tmp_path / "again")
    files = {t["name"]: t["file"] for t in before["tracks"]}
    name = files[tracks[0].name]
    assert _peak(folder_after / name) == pytest.approx(
        _peak(folder / name) * 10 ** (-12 / 20), rel=0.02)
    other = files[tracks[1].name]
    assert _peak(folder_after / other) == pytest.approx(_peak(folder / other), rel=0.001)


def test_ducking_automation_reaches_music_stem_without_affecting_speech(
        session, tmp_path):
    tracks = session.state.tracks
    music_id = tracks[2].id
    session.edit("set_track", {"track_id": music_id, "duck": False})
    session.edit("set_track_automation", {"track_id": music_id,
                                           "points": [[0, -18.0], [RATE * 2, -18.0]]})
    before, listing = stems(session, tmp_path)
    music = next(t for t in listing["tracks"] if t["id"] == music_id)
    speech = next(t for t in listing["tracks"] if t["id"] == tracks[0].id)
    music_audio = sf.read(before / music["file"])[0]
    speech_audio = sf.read(before / speech["file"])[0]
    assert np.max(np.abs(music_audio)) > 0

    session.edit("set_track", {"track_id": music_id, "duck": True})
    ducked, _ = stems(session, tmp_path / "ducked")
    assert np.max(np.abs(sf.read(ducked / music["file"])[0])) == pytest.approx(
        np.max(np.abs(music_audio)) * 10 ** (-18 / 20), rel=0.02)
    assert np.max(np.abs(sf.read(ducked / speech["file"])[0])) == pytest.approx(
        np.max(np.abs(speech_audio)), rel=0.001)


def test_a_mastered_track_lists_the_gain_its_clips_already_have(session, tmp_path):
    track, other = session.state.tracks[:2]
    clip = track.clips[0]
    session.edit("set_track", {"track_id": track.id, "kind": "mastered", "gain_db": -3.0})
    session.edit("split_clip", {"clip_id": clip.id, "at": clip.start + RATE})
    first, second = session.state.track(track.id).clips
    session.edit("set_clip", {"clip_id": second.id, "gain_db": -6.0})
    tracks = {x["id"]: x for x in stems(session, tmp_path)[1]["tracks"]}
    assert tracks[track.id]["clip_gains"] == [
        {"start_frame": first.start, "frames": RATE, "gain_db": -3.0},
        {"start_frame": second.start, "frames": second.length, "gain_db": -9.0}]
    assert "clip_gains" not in tracks[other.id]
    session.edit("set_clip", {"clip_id": first.id, "muted": True})
    tracks = {x["id"]: x for x in stems(session, tmp_path / "b")[1]["tracks"]}
    assert [g["gain_db"] for g in tracks[track.id]["clip_gains"]] == [-9.0]


def test_clip_gains_follow_a_range_on_the_stem_clock():
    clips = (Clip("a", "m", start=0, offset=0, length=100, gain_db=1.0),
             Clip("b", "m", start=100, offset=0, length=100),
             Clip("c", "m", start=400, offset=0, length=10))
    got = stem_ranges.clip_gains(Track("t", "T", clips=clips), 50, 100, 2.0)
    assert got == [{"start_frame": 0, "frames": 50, "gain_db": 3.0},
                   {"start_frame": 50, "frames": 50, "gain_db": 2.0}]


def test_the_log_says_how_a_finished_track_was_moved():
    event = {"event": "as_is", "track": "Clip", "lufs": -17.5, "change_db": 2.5}
    assert automix.event_log_line(event) == "as is: Clip -17.5 LUFS, changed +2.5 dB"
    assert automix.event_log_line({**event, "short_db": 1.0}).endswith(
        "1.0 dB short of it: peaks")
