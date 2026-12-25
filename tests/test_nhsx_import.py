import shutil
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from nhsx import read as read_nhsx

from kuulas.clock import FLICKS
from kuulas.messages import KuulasError
from kuulas.server import create_app
from kuulas.session import Session
from kuulas.view_memory import ViewMemory

FIXTURE = (Path(__file__).parents[2] / "podcast" / "packages" / "nhsx" /
           "tests" / "data" / "h-test A.nhsx")
RATE = 48_000


class Engine:
    def status(self):
        return {"playing": False, "position": 0, "until": None, "notices": []}


def write_audio(path: Path, seconds=20):
    rng = np.random.default_rng(91 + sum(path.name.encode()))
    sf.write(path, rng.uniform(-0.2, 0.2, seconds * RATE).astype(np.float32),
             RATE, subtype="PCM_16")


def test_import_real_nhsx_fixture_maps_regions_gains_and_fades(tmp_path):
    nhsx_path = tmp_path / "h-test A.nhsx"
    shutil.copy(FIXTURE, nhsx_path)
    audio = tmp_path / "h-test Files"
    audio.mkdir()
    parsed = read_nhsx(nhsx_path)
    for item in parsed.files:
        write_audio(audio / item.name)

    session = Session(tmp_path / "Imported.kuulas")
    try:
        session.command("import_nhsx", {"path": str(nhsx_path)})
        state = session.state
        assert len(state.media) == 11
        assert "<Session" in state.extra["nhsx"]["source_xml"]
        assert [track.name for track in state.tracks] == [
            "A1-A3", "A4", "A5", "A6", "A9-A10", "A11"]
        assert sum(len(track.clips) for track in state.tracks) == 11

        a10 = next(track for track in state.tracks if track.name == "A9-A10")
        gain_clip = next(clip for clip in a10.clips if session.store.meta(
            clip.media)["name"] == "A10_both_gain_clipgain.wav")
        assert gain_clip.start == round(102.601 * RATE)
        assert gain_clip.gain_db == 6
        assert next(track for track in state.tracks if track.name == "A11").gain_db == -6

        fade_clip = next(clip for track in state.tracks for clip in track.clips
                         if session.store.meta(clip.media)["name"] == "A8_fade_short.wav")
        assert fade_clip.fade_in == round(1.6 * RATE)
        assert "FadeIn" in fade_clip.extra["nhsx"]["source_xml"]
        plateau_clip = next(clip for track in state.tracks for clip in track.clips
                            if session.store.meta(clip.media)["name"] ==
                            "A7_fade_plateau.wav")
        assert len(plateau_clip.envelope) > 10
    finally:
        session.close()


def test_import_nhsx_keeps_word_times_on_the_source_file_clock(tmp_path):
    source = tmp_path / "speech.wav"
    write_audio(source)
    path = tmp_path / "words.nhsx"
    path.write_text(
        '<Session><AudioPool><File Id="1" Name="speech.wav" Path="speech.wav" '
        'VendorFile="x">'
        '<Transcription><p><w s="0.100" l="0.200" sp="A">hello</w></p>'
        '</Transcription></File></AudioPool><Tracks><Track Name="Voice" VendorTrack="y">'
        '<Region Ref="1" Start="1.000" Length="0.500" Offset="0.200" VendorRegion="z"/>'
        '</Track></Tracks></Session>', encoding="utf-8")

    session = Session(tmp_path / "Words.kuulas")
    try:
        session.command("import_nhsx", {"path": str(path)})
        media_id = session.state.media[0].id
        assert session.transcripts()[media_id] == [
            {"w": "hello", "s": round(0.1 * FLICKS),
             "e": round(0.3 * FLICKS), "spk": "A"}]
        assert "VendorFile" in session.state.media[0].extra.get("nhsx", {}).get(
            "source_xml", "")
        clip = session.state.tracks[0].clips[0]
        assert "VendorRegion" in clip.extra["nhsx"]["source_xml"]
        assert "VendorTrack" in session.state.tracks[0].extra["nhsx"]["source_xml"]
        assert "VendorRegion" in session.state.extra["nhsx"]["source_xml"]
    finally:
        session.close()


def test_import_nhsx_stereo_files_are_speech_not_music(tmp_path):
    nhsx_path = tmp_path / "h-test A.nhsx"
    shutil.copy(FIXTURE, nhsx_path)
    audio = tmp_path / "h-test Files"
    audio.mkdir()
    rng = np.random.default_rng(5)
    for item in read_nhsx(nhsx_path).files:
        noise = rng.uniform(-0.2, 0.2, (2 * RATE, 2)).astype(np.float32)
        sf.write(audio / item.name, noise, RATE, subtype="PCM_16")
    session = Session(tmp_path / "Imported.kuulas")
    try:
        session.command("import_nhsx", {"path": str(nhsx_path)})
        assert {track.kind for track in session.state.tracks} == {"speech"}
    finally:
        session.close()


def test_import_nhsx_invalid_xml_is_translated_and_changes_nothing(tmp_path):
    path = tmp_path / "broken.nhsx"
    path.write_text("<Session>", encoding="utf-8")
    session = Session(tmp_path / "Broken.kuulas")
    try:
        with pytest.raises(KuulasError) as exc:
            session.command("import_nhsx", {"path": str(path)})
        assert exc.value.key == "error.import.session_failed"
        assert not session.state.media
        assert not session.state.tracks
    finally:
        session.close()


def test_import_nhsx_missing_audio_is_reported_without_failing_the_project(tmp_path):
    path = tmp_path / "missing.nhsx"
    path.write_text(
        '<Session><AudioPool><File Id="1" Name="gone.wav" Path="gone.wav"/>'
        '</AudioPool><Tracks><Track Name="Voice"><Region Ref="1" Start="0" '
        'Length="1" Offset="0"/></Track></Tracks></Session>', encoding="utf-8")
    session = Session(tmp_path / "Missing.kuulas")
    try:
        session.command("import_nhsx", {"path": str(path)})
        assert not session.state.media
        assert len(session.last_import_report) == 1
        key = session.last_import_report[0].error.key
        assert key == "error.import.session_missing_media"
    finally:
        session.close()


def test_bad_audio_costs_only_its_nhsx_region(tmp_path):
    write_audio(tmp_path / "good.wav")
    (tmp_path / "broken.wav").write_bytes(b"not a wave file")
    path = tmp_path / "partial.nhsx"
    path.write_text(
        '<Session><AudioPool><File Id="1" Name="good.wav"/><File Id="2" '
        'Name="broken.wav"/></AudioPool><Tracks><Track Name="Voice">'
        '<Region Ref="1" Start="0" Length="1" Offset="0"/>'
        '<Region Ref="2" Start="2" Length="1" Offset="0"/>'
        '</Track></Tracks></Session>', encoding="utf-8")
    session = Session(tmp_path / "Partial.kuulas")
    try:
        session.command("import_nhsx", {"path": str(path)})
        assert len(session.state.media) == 1
        assert len(session.state.tracks[0].clips) == 1
        assert len(session.last_import_report) == 2
        assert sum(not result.ok for result in session.last_import_report) == 1
    finally:
        session.close()


def test_import_nhsx_command_endpoint_returns_translated_bad_file(tmp_path):
    path = tmp_path / "broken.nhsx"
    path.write_text("<Session>", encoding="utf-8")
    session = Session(tmp_path / "Api.kuulas")
    try:
        app = create_app(session, Engine(), language="en", ui_dir=tmp_path)
        with TestClient(app) as client:
            response = client.post("/api/command", json={
                "name": "import_nhsx", "args": {"path": str(path)}})
        assert response.status_code == 400
        assert response.json()["error"]["key"] == "error.import.session_failed"
    finally:
        session.close()


CLIPBOARD_SESSION = (
    '<Session><AudioPool><File Id="1" Name="speech.wav" Path="speech.wav"/></AudioPool>'
    '<Tracks><Track Name="Voice"><Region Ref="1" Start="1.000" Length="0.500" '
    'Offset="0.200"/></Track></Tracks>{clipboard}</Session>')
CLIPBOARD = (
    '<Clipboard>'
    '<Group><Clip Track="0" Name="start" Length="00:09.000" Mode="Block">'
    '<Region Ref="1" Track="0" Name="A" Length="2.000" Offset="1.000" Muted="True"/>'
    '<Region Ref="1" Track="0" Name="A" Start="3.000" Length="1.500" Offset="4.000" '
    'ClipGain="-3" FadeIn="0.100"/></Clip></Group>'
    '<Group/>'
    '<Group><Clip Track="0" Name="bad" Length="1.000" Mode="Block">'
    '<Region Ref="9" Track="0" Name="X" Length="1.000" Offset="0"/></Clip></Group>'
    '</Clipboard>')


def clipboard_entries(project):
    """The entries on the imported project's own clipboard (per project since WP65)."""
    from kuulas.clipboard_store import ClipboardStore, project_path  # noqa: PLC0415

    return ClipboardStore(project_path(project)).load().entries()


def import_clipboard_session(tmp_path, clipboard):
    write_audio(tmp_path / "speech.wav")
    path = tmp_path / "cb.nhsx"
    path.write_text(CLIPBOARD_SESSION.format(clipboard=clipboard), encoding="utf-8")
    session = Session(tmp_path / "cb.kuulas")
    try:
        session.command("import_nhsx", {"path": str(path)})
        return session.state, str(session.package.path), session.last_import_clipboard
    finally:
        session.close()


def test_import_nhsx_turns_clipboard_clips_into_pinned_entries(tmp_path):
    state, project, count = import_clipboard_session(tmp_path, CLIPBOARD)
    entries = clipboard_entries(project)
    assert count == 1
    assert len(entries) == 1  # the empty group and the bad Ref add none
    entry = entries[0]
    assert entry.pinned
    assert entry.name == "Hindenburg clipboard 1: start"
    assert entry.source_project == project
    assert entry.span == (0, 9 * RATE)
    first, second = entry.refs
    assert first.media_sha256 == second.media_sha256 == state.media[0].sha256
    assert (first.rel_start, first.offset, first.length) == (0, RATE, 2 * RATE)
    assert first.muted
    assert (second.rel_start, second.offset, second.length) == (
        3 * RATE, 4 * RATE, round(1.5 * RATE))
    assert not second.muted
    assert second.gain_db == -3
    assert second.fade_in == round(0.1 * RATE)


def test_import_nhsx_without_clipboard_adds_no_entries(tmp_path):
    state, project, count = import_clipboard_session(tmp_path, "")
    assert count == 0
    assert clipboard_entries(project) == ()
    assert len(state.tracks) == 1


def test_a_clipboard_clip_may_use_a_recording_that_no_track_uses(tmp_path):
    """The real session: the clipboard clip also holds "kari intro", cut from a file
    (Ref 2) that no track plays. The whole clip was skipped; the file must come in."""
    write_audio(tmp_path / "speech.wav")
    write_audio(tmp_path / "intro.wav")
    path = tmp_path / "cb2.nhsx"
    path.write_text(
        '<Session><AudioPool><File Id="1" Name="speech.wav" Path="speech.wav"/>'
        '<File Id="2" Name="intro.wav" Path="intro.wav"/></AudioPool>'
        '<Tracks><Track Name="Voice"><Region Ref="1" Start="1.000" Length="0.500" '
        'Offset="0.200"/></Track></Tracks>'
        '<Clipboard><Group><Clip Track="0" Name="start" Length="00:09.000" Mode="Block">'
        '<Region Ref="1" Track="0" Name="A" Length="2.000" Offset="1.000"/>'
        '<Region Ref="2" Track="1" Name="kari intro" Start="3.000" Length="1.500" '
        'Offset="0.500"/></Clip></Group></Clipboard></Session>', encoding="utf-8")
    session = Session(tmp_path / "cb2.kuulas")
    try:
        session.command("import_nhsx", {"path": str(path)})
        count = session.last_import_clipboard
        names = {m.name for m in session.state.media}
        project = str(session.package.path)
    finally:
        session.close()
    assert count == 1
    assert len(clipboard_entries(project)) == 1
    assert "intro.wav" in names


def test_nhsx_imports_markers_and_restores_in_out_in_one_undo_step(tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_VIEW_MEMORY_FILE", str(tmp_path / "view.json"))
    path = tmp_path / "markers.nhsx"
    path.write_text(
        '<Session><AudioPool/><Tracks/><Markers>'
        '<Marker Id="1" Name="Sisään" Time="01:02.500"/>'
        '<Marker Id="2" Name="Ulos" Time="01:12.500"/>'
        '<Marker Id="3" Name="Question" Time="01:00.000"/>'
        '<Marker Id="4" Name="Answer" Time="01:24.200"/>'
        '</Markers></Session>', encoding="utf-8")
    session = Session(tmp_path / "Markers.kuulas")
    try:
        before = session.history.head
        session.command("import_nhsx", {"path": str(path)})
        assert [(m.name, m.start) for m in session.state.markers] == [
            ("Question", 60 * RATE), ("Answer", round(84.2 * RATE))]
        assert session.last_import_marks == {
            "inPoint": round(62.5 * RATE), "outPoint": round(72.5 * RATE)}
        assert session.resume.view["inPoint"] == round(62.5 * RATE)
        assert session.resume.view["outPoint"] == round(72.5 * RATE)
        session.undo()
        assert session.history.head == before
        assert not session.state.markers
        session.redo()
        assert len(session.state.markers) == 2
    finally:
        session.close()


def test_nhsx_bad_marker_is_not_silently_placed_at_zero(tmp_path):
    path = tmp_path / "markers.nhsx"
    path.write_text(
        '<Session xmlns="urn:hindenburg"><AudioPool/><Tracks/><Markers>'
        '<Marker Id="3" Name="Good" Time="1:02:03.125"/>'
        '<Marker Id="4" Name="Bad" Time="no"/>'
        '<Marker Id="5" Name="Missing"/>'
        '<Marker Id="6" Name="Negative" Time="-1"/>'
        '<Marker Id="7" Name="Infinite" Time="inf"/>'
        '<Marker Id="8" Name="NaN" Time="nan"/>'
        '<Marker Id="9" Name="Too large" Time="1e308"/>'
        '</Markers></Session>', encoding="utf-8")
    session = Session(tmp_path / "Markers.kuulas")
    try:
        session.command("import_nhsx", {"path": str(path)})
        assert [(m.name, m.start) for m in session.state.markers] == [
            ("Good", round(3723.125 * RATE))]
    finally:
        session.close()


def test_nhsx_marker_response_has_marks_and_does_not_reuse_previous_import(
        tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_VIEW_MEMORY_FILE", str(tmp_path / "view.json"))
    path = tmp_path / "marks.nhsx"
    path.write_text('<Session><AudioPool/><Tracks/><Markers><Marker Id="1" Time="1"/>'
                    '</Markers></Session>', encoding="utf-8")
    session = Session(tmp_path / "Api.kuulas")
    try:
        app = create_app(session, Engine(), language="en", ui_dir=tmp_path)
        with TestClient(app) as client:
            result = client.post("/api/command", json={
                "name": "import_nhsx", "args": {"path": str(path)}})
            assert result.status_code == 200
            assert result.json()["import_marks"] == {"inPoint": RATE, "outPoint": None}
            assert result.json()["import_markers"] == 1
            path.write_text('<Session><AudioPool/><Tracks/></Session>', encoding="utf-8")
            result = client.post("/api/command", json={
                "name": "import_nhsx", "args": {"path": str(path)}})
            assert result.json()["import_marks"] == {}
    finally:
        session.close()


def test_nhsx_marker_import_preserves_the_view_and_existing_markers(
        tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_VIEW_MEMORY_FILE", str(tmp_path / "view.json"))
    path = tmp_path / "markers.nhsx"
    path.write_text(
        '<Session><AudioPool/><Tracks/><Markers>'
        '<Marker Id="1" Time="1"/><Marker Id="2" Time="2"/>'
        '<Marker Id="3" Name="Imported" Time="3"/>'
        '</Markers></Session>', encoding="utf-8")
    session = Session(tmp_path / "Markers.kuulas")
    try:
        session.edit("add_marker", {"marker_id": "k1", "name": "Existing", "start": 0})
        session.resume.remember({"zoom": 120, "inPoint": 5, "outPoint": 6})
        session.command("import_nhsx", {"path": str(path)})
        assert [(m.name, m.start) for m in session.state.markers] == [
            ("Existing", 0), ("Imported", 3 * RATE)]
        assert len({m.id for m in session.state.markers}) == 2
        view = ViewMemory().get(session.package.manifest["id"])
        assert (view["zoom"], view["inPoint"], view["outPoint"]) == (120, RATE, 2 * RATE)
        assert session.last_import_marker_count == 3
        # An invalid source range must not overwrite the editor's valid range.
        path.write_text(path.read_text().replace('Time="1"', 'Time="4"'),
                        encoding="utf-8")
        session.command("import_nhsx", {"path": str(path)})
        assert session.last_import_marks == {}
        assert session.resume.view["inPoint"] == RATE
        assert session.resume.view["outPoint"] == 2 * RATE
    finally:
        session.close()
