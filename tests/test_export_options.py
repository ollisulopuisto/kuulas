"""The export dialog's choices reach the engine: the in/out range, some tracks only,
a loudness target, a chosen name, and the mute/solo rule reported for a mix."""

import time
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from kuulas import export, messages
from kuulas.server import create_app
from kuulas.session import Session

RATE = 48000


def voice(path: Path, seconds: float, seed: int) -> Path:
    rng = np.random.default_rng(seed)
    audio = (rng.standard_normal(round(seconds * RATE)) * 0.1).astype(np.float32)
    sf.write(path, audio, RATE, subtype="PCM_16")
    return path


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Episode.kuulas")
    src = tmp_path / "src"
    src.mkdir()
    s.import_media([str(voice(src / "Olli.wav", 6, 1)),
                    str(voice(src / "Maija.wav", 6, 2)),
                    str(voice(src / "Ville.wav", 4, 3))])
    yield s
    s.close()


class _Engine:
    def status(self):
        return {"playing": False, "position": 0, "until": None, "notices": []}


def client_for(session, tmp_path):
    ui = tmp_path / "ui"
    ui.mkdir(exist_ok=True)
    return TestClient(create_app(session, _Engine(), language="en", ui_dir=ui))


def wait(session, job_id, timeout=60):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = next(j for j in session.jobs.list() if j["id"] == job_id)
        if job["state"] in {"completed", "failed", "cancelled"}:
            return job
        time.sleep(0.01)
    raise AssertionError(session.jobs.list())


def done(session, job_id):
    job = wait(session, job_id)
    assert job["state"] == "completed", job
    return job["result"]


def test_a_mix_of_the_in_out_range_is_only_that_long(session, tmp_path):
    result = done(session, session.export_mix(
        {"folder": str(tmp_path / "o"), "range": [RATE, 3 * RATE]})[0])
    assert sf.info(result["path"]).frames == 2 * RATE
    assert "0m01s" in Path(result["path"]).name  # the range is in the name
    assert result["settings"]["range"] == [RATE, 3 * RATE]


def test_a_whole_mix_has_no_range_in_its_name(session, tmp_path):
    result = done(session, session.export_mix({"folder": str(tmp_path / "o")})[0])
    assert sf.info(result["path"]).frames == session.state.length
    assert "\N{EN DASH}" not in Path(result["path"]).name


def test_a_chosen_name_never_overwrites_an_existing_file(session, tmp_path):
    args = {"folder": str(tmp_path / "o"), "name": "Cut for Maija"}
    first = done(session, session.export_mix(args)[0])
    assert Path(first["path"]).name == "Cut for Maija v1.flac"
    before = Path(first["path"]).read_bytes()
    session.edit("set_track", {"track_id": session.state.tracks[0].id, "gain_db": -6.0})
    second = done(session, session.export_mix(args)[0])
    assert Path(second["path"]).name == "Cut for Maija v2.flac"
    assert Path(first["path"]).read_bytes() == before


def test_a_name_with_braces_is_taken_literally(session, tmp_path):
    result = done(session, session.export_mix(
        {"folder": str(tmp_path / "o"), "name": "a {b} c"})[0])
    assert Path(result["path"]).name == "a {b} c v1.flac"


def test_only_the_chosen_tracks_are_written(session, tmp_path):
    olli, maija, _ville = session.state.tracks
    result = done(session, session.export_tracks(
        {"folder": str(tmp_path / "o"), "track_ids": [olli.id, maija.id]})[0])
    names = sorted(Path(p).name for p in result["paths"])
    assert len(names) == 2
    assert all("Ville" not in n for n in names)
    assert result["track_count"] == 2


def test_chosen_tracks_in_a_range(session, tmp_path):
    olli = session.state.tracks[0]
    result = done(session, session.export_tracks(
        {"folder": str(tmp_path / "o"), "track_ids": [olli.id], "range": [0, RATE]})[0])
    assert sf.info(result["paths"][0]).frames == RATE


def test_an_unknown_or_empty_track_choice_is_refused(session, tmp_path):
    with pytest.raises(messages.KuulasError) as e:
        session.export_tracks({"folder": str(tmp_path / "o"), "track_ids": ["nope"]})
    assert e.value.key == "error.export.bad_tracks"
    with pytest.raises(messages.KuulasError) as e:
        session.export_tracks({"folder": str(tmp_path / "o"), "track_ids": []})
    assert e.value.key == "error.export.bad_tracks"


def test_the_route_answers_400_for_bad_tracks(session, tmp_path):
    client = client_for(session, tmp_path)
    response = client.post("/api/export-tracks", json={"track_ids": ["nope"]})
    assert response.status_code == 400


def test_a_loudness_target_and_bitrate_reach_the_mix(session, tmp_path):
    result = done(session, session.export_mix(
        {"folder": str(tmp_path / "o"), "master_lufs": -16.0, "format": "mp3",
         "kbps": 160})[0])
    assert result["settings"]["master_lufs"] == -16.0
    assert result["settings"]["mp3_kbps"] == 160
    assert result["master"] is not None


def test_a_mix_says_which_tracks_came_out_as_silence(session, tmp_path):
    ville = session.state.tracks[2]
    session.edit("set_track", {"track_id": ville.id, "mute": True})
    result = done(session, session.export_mix({"folder": str(tmp_path / "o")})[0])
    assert result["silent"] == ["Ville"]


def test_a_loudness_target_set_to_off_clears_the_remembered_one(session, tmp_path):
    folder = str(tmp_path / "o")
    done(session, session.export_mix({"folder": folder, "master_lufs": -16.0})[0])
    assert session.export_settings()["mix"]["master_lufs"] == -16.0
    done(session, session.export_mix({"folder": folder, "master_lufs": None})[0])
    assert session.export_settings()["mix"]["master_lufs"] is None
    # and a later export that says nothing about it stays unmastered
    result = done(session, session.export_mix({"folder": folder})[0])
    assert result["master"] is None


def test_the_remembered_settings_route(session, tmp_path):
    done(session, session.export_mix(
        {"folder": str(tmp_path / "o"), "format": "flac"})[0])
    got = client_for(session, tmp_path).get("/api/export-settings").json()
    assert got["mix"]["format"] == "flac"
    assert got["tracks"] is None
    assert got["edit"]
    assert got["project"] == str(session.package.path)
    assert got["folder"].endswith("o")


def _audio(result):
    data, _ = sf.read(result["path"], dtype="float32")
    return data


def test_a_mix_of_chosen_tracks_mixes_only_those(session, tmp_path):
    olli, maija, ville = session.state.tracks
    chosen = done(session, session.export_mix(
        {"folder": str(tmp_path / "a"), "track_ids": [olli.id],
         "range": [0, 2 * RATE]})[0])
    session.edit("set_track", {"track_id": maija.id, "mute": True})
    session.edit("set_track", {"track_id": ville.id, "mute": True})
    reference = done(session, session.export_mix(
        {"folder": str(tmp_path / "b"), "range": [0, 2 * RATE]})[0])
    assert np.allclose(_audio(chosen), _audio(reference))
    assert np.abs(_audio(chosen)).max() > 0


def test_a_mix_of_chosen_tracks_keeps_solo(session, tmp_path):
    olli, _maija, ville = session.state.tracks
    session.edit("set_track", {"track_id": ville.id, "solo": True})
    result = done(session, session.export_mix(
        {"folder": str(tmp_path / "o"), "track_ids": [olli.id], "range": [0, RATE]})[0])
    assert np.abs(_audio(result)).max() == 0  # Olli is not soloed: silent, as today


def test_a_mix_of_unknown_tracks_is_refused(session, tmp_path):
    with pytest.raises(messages.KuulasError) as e:
        session.export_mix({"folder": str(tmp_path / "o"), "track_ids": ["nope"]})
    assert e.value.key == "error.export.bad_tracks"


def test_a_selection_mix_names_its_tracks_and_span_and_is_kept(session, tmp_path):
    olli, maija, _ville = session.state.tracks
    args = export_options_for(session, [olli.id, maija.id])
    first = done(session, session.export_mix(args)[0])
    name = Path(first["path"]).name
    assert f"0m01s\N{EN DASH}0m03s ({olli.name}, {maija.name}) " in name
    before = Path(first["path"]).read_bytes()
    done(session, session.export_mix(args)[0])  # the same content: reused, not rewritten
    assert Path(first["path"]).read_bytes() == before


def export_options_for(session, ids):
    return export.options("mix", export.MIX_FILE, {
        "range": [RATE, 3 * RATE], "track_ids": ids,
        "folder": str(session.package.path.parent / "sel")})


# -- a file named in the desktop window's save dialog (M1 check 11) ----------------------
# The owner wanted to name the file in the Mac's own save dialog rather than in the
# export options. The dialog has asked "Replace?" for an existing file, so that file is
# replaced; recorded or imported audio and the project package never are (ground rule 17).


def test_a_file_chosen_in_the_save_dialog_gets_exactly_that_name(session, tmp_path):
    target = tmp_path / "o" / "My cut.flac"
    result = done(session, session.export_mix({"file": str(target)})[0])
    assert Path(result["path"]) == target
    assert sf.info(target).frames == session.state.length
    assert sorted(p.name for p in target.parent.iterdir()) == ["My cut.flac"]


def test_the_extension_follows_the_format(session, tmp_path):
    folder = tmp_path / "o"
    a = done(session, session.export_mix(
        {"file": str(folder / "Show.mp3"), "format": "wav"})[0])
    assert Path(a["path"]).name == "Show.wav"
    # A dot that is not an audio extension is part of the name.
    b = done(session, session.export_mix(
        {"file": str(folder / "Show 1.2"), "format": "wav"})[0])
    assert Path(b["path"]).name == "Show 1.2.wav"


def test_the_save_dialog_may_replace_an_earlier_export(session, tmp_path):
    target = tmp_path / "o" / "Mix.flac"
    target.parent.mkdir()
    target.write_bytes(b"an earlier export")
    result = done(session, session.export_mix({"file": str(target)})[0])
    assert Path(result["path"]) == target
    assert sf.info(target).frames == session.state.length
    assert sorted(p.name for p in target.parent.iterdir()) == ["Mix.flac"]


def test_the_save_dialog_never_replaces_project_audio(session, tmp_path):
    source = tmp_path / "src" / "Olli.wav"
    before = source.read_bytes()
    with pytest.raises(export.ExportError):
        session.export_mix({"file": str(source), "format": "wav"})
    assert source.read_bytes() == before


def test_the_save_dialog_never_writes_into_the_project(session, tmp_path):
    with pytest.raises(export.ExportError):
        session.export_mix({"file": str(session.package.path / "mix.flac")})
    assert not (session.package.path / "mix.flac").exists()


@pytest.mark.parametrize("bad", ["relative.flac", "", "/a/../b.flac", "/x/\0.flac", 7])
def test_a_bad_save_path_is_refused(session, bad):
    with pytest.raises(export.ExportError):
        session.export_mix({"file": bad})


def test_a_saved_name_is_not_remembered_for_the_next_export(session, tmp_path):
    done(session, session.export_mix({"file": str(tmp_path / "o" / "Once.flac")})[0])
    later = done(session, session.export_mix({"folder": str(tmp_path / "p")})[0])
    assert "Once" not in Path(later["path"]).name
    assert " v1." in Path(later["path"]).name
    # The folder of the save dialog is remembered, as for a chosen folder.
    assert session.export_folder_hint()["folder"] == str(tmp_path / "p")


def test_the_route_takes_a_saved_file_and_refuses_a_bad_one(session, tmp_path):
    client = client_for(session, tmp_path)
    target = tmp_path / "o" / "Routed.flac"
    response = client.post("/api/export-mix", json={"file": str(target)})
    assert response.status_code == 202
    done(session, response.json()["jobs"][0])
    assert target.exists()
    assert client.post("/api/export-mix", json={"file": "nope.flac"}).status_code == 400


def test_the_folder_hint_suggests_a_file_name(session, tmp_path):
    hint = client_for(session, tmp_path).get("/api/export-folder").json()
    assert hint["title"] == "Episode"
