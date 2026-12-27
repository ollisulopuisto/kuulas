"""The HTTP API (WP3): FastAPI TestClient, the engine replaced by a fake."""

import asyncio
import inspect
import json
import socket
import time
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
import uvicorn
from fastapi.testclient import TestClient
from test_history import heavy_hour, register
from test_music_report import clip, media, state, track

from kuulas import cli, messages, plugins, transcribe
from kuulas import edit_points as ep
from kuulas.clipboard import ClipRef, Entry
from kuulas.clipboard_store import ClipboardStore
from kuulas.engine import EngineError
from kuulas.playplan import PlaybackRequestError
from kuulas.resume import read_resume
from kuulas.server import create_app, pick_language, placeholder
from kuulas.session import Session
from kuulas.view_memory import ViewMemory

RATE = 48000
WORDS = [{"word": "hello", "start": 0.1, "end": 0.4},
         {"word": "there", "start": 0.5, "end": 0.9}]


@pytest.fixture(autouse=True)
def english():
    messages.set_language("en")
    yield
    messages.set_language("en")


class FakeEngine:
    """What the API needs of an Engine: the public surface, no device."""

    def __init__(self, session=None):
        self.calls: list[tuple] = []
        self.position = 0
        self.playing = False
        self.until = None
        self.notices: list[dict] = []
        self.fail_play = False
        self.buffer_mode = "auto"

    def set_buffer_mode(self, mode):
        if mode not in ("low", "auto", "safe"):
            raise ValueError(mode)
        self.buffer_mode = mode
        return mode

    def status(self):
        return {"playing": self.playing, "position": self.position,
                "until": self.until, "notices": list(self.notices),
                "buffer_mode": self.buffer_mode, "blocksize": 1024}

    def play(self, at=None, until=None, *, rate=1.0, preserve_pitch=True, skip=None,
             loop=None):
        self.calls.append(("play", at, until))
        self.play_options = {"rate": rate, "preserve_pitch": preserve_pitch,
                             "skip": skip, "loop": loop}
        if rate not in (1.0, -1.0) and preserve_pitch and not 0.5 <= rate <= 3.0:
            # as the real engine: pitch kept is forward from 0.5x to 3x
            raise PlaybackRequestError("error.engine.stretch_unavailable", speed=rate)
        if self.fail_play:
            raise EngineError("error.engine.no_device")
        self.playing, self.until = True, until
        if at is not None:
            self.position = at

    def meter(self):
        # dBFS, as Engine.meter(): the floor while stopped, else what the callback saw
        if not self.playing:
            return dict.fromkeys(
                ("l", "r", "rms_l", "rms_r", "hold_l", "hold_r", "short_term"), -90.0)
        return {"l": -12.0, "r": -14.0, "hold_l": -6.0, "hold_r": -9.0,
                "rms_l": -30.0, "rms_r": -30.0, "short_term": -22.345}

    def set_rate(self, rate):
        self.calls.append(("set_rate", rate))
        return self.playing

    def stop(self):
        self.calls.append(("stop",))
        self.playing = False

    def seek(self, frame):
        self.calls.append(("seek", frame))
        self.position = frame

    def scrub(self, frame, velocity=None):
        self.calls.append(("scrub", frame) if velocity is None
                          else ("scrub", frame, velocity))
        self.position = frame

    def close(self):
        self.calls.append(("close",))


def wav(path: Path, seconds: float = 1.0, seed: int = 0) -> Path:
    rng = np.random.default_rng(seed)
    sf.write(path, (rng.standard_normal(round(seconds * RATE)) * 0.1).astype(np.float32),
             RATE, subtype="PCM_16")
    return path


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Talk.kuulas")
    yield s
    s.close()


@pytest.fixture
def engine():
    return FakeEngine()


@pytest.fixture
def client(session, engine, tmp_path):
    ui = tmp_path / "ui"
    ui.mkdir()
    with TestClient(create_app(session, engine, language="en", ui_dir=ui)) as c:
        yield c


@pytest.fixture
def loaded(client, tmp_path):
    """A project with one track holding one second of audio."""
    r = client.post("/api/import", json={"paths": [str(wav(tmp_path / "a.wav"))],
                                         "copy": False})
    assert r.status_code == 200, r.text
    return r.json()


def media_id(body) -> str:
    return body["project"]["media"][0]["id"]


# -- state and edits -----------------------------------------------------------


def test_state_shape(client):
    body = client.get("/api/state").json()
    assert body["project"]["rate"] == RATE
    assert isinstance(body["head"], str)
    assert body["can_undo"] is False
    assert body["can_redo"] is False
    assert body["missing"] == []


def test_history_step_preview_is_read_only_geometry(client, loaded, session):
    node = session.history.head
    clip = session.state.tracks[0].clips[0]
    track_id = session.state.tracks[0].id
    assert loaded["project"]["tracks"][0]["clips"][0]["id"] == clip.id
    session.edit("move_clip", {"clip_id": clip.id, "start": 2 * RATE})
    head = session.history.head
    state = session.state
    material_head = session.history.material_head

    response = client.get(f"/api/history/{node}/preview")

    assert response.status_code == 200
    assert response.json() == {
        "clips": [{"track": track_id,
                   "clip": clip.id, "start": 0, "end": clip.length}],
    }
    assert session.history.head == head
    assert session.history.material_head == material_head
    assert session.state == state


def test_history_preview_rejects_a_node_from_another_edit(client, loaded, session):
    other_edit = session.history.create_edit("Other")
    foreign_node = next(edit["head"] for edit in session.history.edits()
                        if edit["id"] == other_edit)

    response = client.get(f"/api/history/{foreign_node}/preview")

    assert response.status_code == 404


def test_edit_applies_an_op_and_returns_the_state(client, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    r = client.post("/api/edit", json={"op": "set_track", "label": "quieter",
                                       "args": {"track_id": track, "gain_db": -6.0}})
    assert r.status_code == 200
    body = r.json()
    assert body["project"]["tracks"][0]["gain_db"] == -6.0
    assert body["can_undo"] is True
    assert body["head"] != loaded["head"]
    assert client.get("/api/history").json()["nodes"][-1]["label"] == "quieter"


def test_edit_error_is_400_with_key_and_text(client):
    r = client.post("/api/edit", json={"op": "set_track",
                                       "args": {"track_id": "nope", "gain_db": 0}})
    assert r.status_code == 400
    err = r.json()["error"]
    assert err["key"] == "error.edit.no_track"
    assert err["params"] == {"track_id": "nope"}
    assert err["text"] == "There is no track nope."


def test_unknown_op_is_400(client):
    r = client.post("/api/edit", json={"op": "no_such_op", "args": {}})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.edit.unknown"


def test_ctl_token_is_required_for_every_api_request(session, engine, tmp_path):
    ui = tmp_path / "ui"
    ui.mkdir()
    token = "secret-ctl-token"  # noqa: S105
    app = create_app(session, engine, language="en", ui_dir=ui, ctl_token=token)
    with TestClient(app) as c:
        # CLI/MCP clients have no Origin header, so they must prove possession
        # of the discovery token before invoking editor actions.
        refused = c.post("/api/transport", json={"action": "stop"})
        assert refused.status_code == 403
        wrong = c.post("/api/transport", json={"action": "stop"},
                        headers={"X-Kuulas-Token": "not-the-token"})
        assert wrong.status_code == 403

        accepted = c.post("/api/transport", json={"action": "stop"},
                          headers={"X-Kuulas-Token": token})
        assert accepted.status_code == 200
        bearer = c.post("/api/transport", json={"action": "stop"},
                        headers={"Authorization": f"Bearer {token}"})
        assert bearer.status_code == 200
        # Reading needs it too, and an Origin header proves nothing: another account on
        # the computer can send any (the window's cookie: test_window_key.py).
        assert c.get("/api/state").status_code == 403
        browser = c.post("/api/transport", json={"action": "stop"},
                         headers={"Origin": "http://testserver"})
        assert browser.status_code == 403


def test_malformed_request_is_400_in_the_error_shape(client):
    r = client.post("/api/edit", json={"args": {}})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.server.bad_request"


def test_error_text_follows_accept_language(client):
    r = client.post("/api/edit", json={"op": "set_track", "args": {"track_id": "x"}},
                    headers={"Accept-Language": "fi-FI,fi;q=0.9,en;q=0.5"})
    err = r.json()["error"]
    assert err["key"] == "error.edit.no_track"
    assert err["text"] == "Raitaa x ei ole."
    # and the next request without a header is back in the default language
    r = client.post("/api/edit", json={"op": "set_track", "args": {"track_id": "x"}})
    assert r.json()["error"]["text"] == "There is no track x."


def test_language_setting_round_trip_and_beats_accept_language(client):
    assert client.get("/api/language").json() == {"setting": "auto", "language": "en"}
    r = client.put("/api/language", json={"setting": "fi"})
    assert r.json() == {"setting": "fi", "language": "fi"}
    # An explicit choice outranks the browser's Accept-Language.
    r = client.post("/api/edit", json={"op": "set_track", "args": {"track_id": "x"}},
                    headers={"Accept-Language": "en"})
    assert r.json()["error"]["text"] == "Raitaa x ei ole."
    r = client.put("/api/language", json={"setting": "auto"})
    assert r.json()["setting"] == "auto"
    r = client.post("/api/edit", json={"op": "set_track", "args": {"track_id": "x"}},
                    headers={"Accept-Language": "fi"})
    assert r.json()["error"]["text"] == "Raitaa x ei ole."


def test_language_setting_refuses_an_unknown_language(client):
    r = client.put("/api/language", json={"setting": "sv"})
    assert r.status_code == 400


def test_pick_language():
    assert pick_language("fi-FI,fi;q=0.9", "en") == "fi"
    assert pick_language("sv, fi;q=0.8, en;q=0.5", "en") == "fi"
    assert pick_language("en;q=0.2, fi;q=0.9", "en") == "fi"
    assert pick_language("de", "fi") == "fi"
    assert pick_language(None, "fi") == "fi"
    assert pick_language("*;q=0.1,garbage;;", "fi") == "fi"


def test_unexpected_failure_is_500_and_the_server_lives(client, session, monkeypatch):
    def boom(*_a, **_k):
        raise RuntimeError("disk on fire")
    monkeypatch.setattr(session, "edit", boom)
    r = client.post("/api/edit", json={"op": "set_track", "args": {}})
    assert r.status_code == 500
    assert r.json()["error"]["key"] == "error.server.internal"
    assert client.get("/api/state").status_code == 200


def test_command(client, loaded):
    r = client.post("/api/command", json={"name": "relink", "args": {}})
    assert r.status_code == 200
    assert r.json()["project"]["tracks"]
    r = client.post("/api/command", json={"name": "nope", "args": {}})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.edit.unknown"


def test_undo_and_redo(client, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    client.post("/api/edit", json={"op": "set_track",
                                   "args": {"track_id": track, "gain_db": -6.0}})
    undone = client.post("/api/undo").json()
    assert undone["project"]["tracks"][0]["gain_db"] == 0.0
    assert undone["can_redo"] is True
    redone = client.post("/api/redo").json()
    assert redone["project"]["tracks"][0]["gain_db"] == -6.0
    # nothing to redo: not an error, the state comes back unchanged
    again = client.post("/api/redo")
    assert again.status_code == 200
    assert again.json()["head"] == redone["head"]


def test_history_lists_the_steps(client, loaded):
    body = client.get("/api/history").json()
    assert body["head"] == loaded["head"]
    assert [n["id"] for n in body["nodes"]][-1] == body["head"]
    assert body["nodes"][0]["label"] == "new project"


def test_restore_adds_a_step_instead_of_rewinding(client, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    before = client.get("/api/history").json()["nodes"]
    client.post("/api/edit", json={"op": "set_track",
                                   "args": {"track_id": track, "gain_db": -6.0}})
    r = client.post("/api/restore", json={"node": loaded["head"]})
    assert r.status_code == 200
    body = r.json()
    assert body["project"]["tracks"][0]["gain_db"] == 0.0
    assert "context" in body
    nodes = client.get("/api/history").json()["nodes"]
    assert len(nodes) == len(before) + 2  # the edit, and the restore
    assert nodes[-1]["label"].startswith("restored to")
    # the step that was current before the restore is still reachable
    assert body["can_undo"] is True
    assert client.post("/api/undo").json()["project"]["tracks"][0]["gain_db"] == -6.0


def test_restore_of_an_unknown_step_is_404(client):
    r = client.post("/api/restore", json={"node": "nope"})
    assert r.status_code == 404
    assert r.json()["error"]["key"] == "error.history.no_step"


# -- import and upload ---------------------------------------------------------


def test_import_returns_the_report_per_file(client, tmp_path):
    good = wav(tmp_path / "good.wav")
    bad = tmp_path / "bad.wav"
    bad.write_bytes(b"")
    r = client.post("/api/import", json={"paths": [str(good), str(bad)], "copy": True})
    assert r.status_code == 200
    body = r.json()
    assert len(body["project"]["tracks"]) == 1
    ok, failed = body["report"]
    assert ok["ok"] is True
    assert ok["path"] == str(good)
    assert ok["media"] == body["project"]["media"][0]["id"]
    assert failed["ok"] is False
    assert failed["error"]["key"] == "error.media.empty"
    assert "empty" in failed["error"]["text"]


def test_import_of_only_bad_files_is_500_with_the_report(client, tmp_path):
    bad = tmp_path / "bad.wav"
    bad.write_bytes(b"")
    r = client.post("/api/import", json={"paths": [str(bad)]})
    assert r.status_code == 500
    body = r.json()
    assert body["error"]["key"] == "error.media.empty"
    assert body["report"][0]["ok"] is False
    assert client.get("/api/state").json()["project"]["tracks"] == []


def test_upload_imports_the_file(client, session, tmp_path):
    src = wav(tmp_path / "upload me.wav")
    with src.open("rb") as f:
        r = client.post("/api/upload",
                        files=[("files", ("upload me.wav", f, "audio/wav"))])
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["project"]["media"]) == 1
    assert body["report"][0]["ok"] is True
    saved = session.package.path / "uploads" / "upload me.wav"
    assert saved.exists()
    assert not list((session.package.path / "uploads").glob("*.partial"))


def test_upload_never_overwrites_and_keeps_only_the_file_name(client, session, tmp_path):
    a = wav(tmp_path / "a.wav", seed=1)
    b = wav(tmp_path / "b.wav", seed=2)
    for src, claimed in ((a, "take.wav"), (b, "../../take.wav")):
        with src.open("rb") as f:
            assert client.post("/api/upload", files=[("files", (claimed, f))]
                               ).status_code == 200
    uploads = sorted(p.name for p in (session.package.path / "uploads").iterdir())
    assert len(uploads) == 2
    assert "take.wav" in uploads
    assert not (session.package.path.parent / "take.wav").exists()


def test_upload_without_files_is_400(client):
    r = client.post("/api/upload")
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.server.bad_request"


# -- peaks ---------------------------------------------------------------------


def test_peak_tiles_are_binary_with_etag_and_long_cache(client, loaded):
    media = media_id(loaded)
    r = client.get(f"/api/peaks/{media}/256/0")
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/octet-stream"
    pairs = np.frombuffer(r.content, dtype="<f4").reshape(-1, 2)
    assert 0 < len(pairs) <= 1024
    assert (pairs[:, 0] <= pairs[:, 1]).all()
    assert r.headers["etag"]
    cache = r.headers["cache-control"]
    assert "immutable" in cache
    assert "max-age=31536000" in cache


def test_peak_tile_matches_the_media_store(client, session, loaded):
    media = media_id(loaded)
    body, etag = session.store.peak_tile(media, 1024, 0)
    r = client.get(f"/api/peaks/{media}/1024/0")
    assert r.content == body
    assert r.headers["etag"] == f'"{etag}"'


def test_peak_tile_304_on_if_none_match(client, loaded):
    media = media_id(loaded)
    first = client.get(f"/api/peaks/{media}/256/0")
    etag = first.headers["etag"]
    again = client.get(f"/api/peaks/{media}/256/0", headers={"If-None-Match": etag})
    assert again.status_code == 304
    assert again.content == b""
    assert again.headers["etag"] == etag
    listed = client.get(f"/api/peaks/{media}/256/0",
                        headers={"If-None-Match": f'"x", W/{etag}'})
    assert listed.status_code == 304
    other = client.get(f"/api/peaks/{media}/256/0", headers={"If-None-Match": '"old"'})
    assert other.status_code == 200


def test_peak_tile_unknown_media_level_or_tile_is_404(client, loaded):
    media = media_id(loaded)
    for url in ("/api/peaks/nope/256/0", f"/api/peaks/{media}/300/0",
                f"/api/peaks/{media}/256/999"):
        r = client.get(url)
        assert r.status_code == 404, url
        assert r.json()["error"]["key"].startswith("error.")


# -- words and transcripts -----------------------------------------------------


def test_transcript_import_then_words(client, loaded):
    media = media_id(loaded)
    assert client.get("/api/words").json() == {"words": []}
    r = client.post(f"/api/transcript/{media}", json=WORDS)
    assert r.status_code == 200
    assert r.json()["can_undo"] is True
    words = client.get("/api/words").json()["words"]
    assert [w["w"] for w in words] == ["hello", "there"]


def test_words_include_current_transcript_provenance(client, loaded, session):
    media = media_id(loaded)
    session.history.add_transcript(
        media, transcribe.parse(WORDS),
        engine={"backend": "local", "tool": "whisper", "model": "large-v3-turbo",
                "language": "fi"},
    )
    body = client.get("/api/words").json()
    info = body["transcript_info"][media]
    assert info["revision"] == session.history.transcript_rev(media)
    assert info["engine"] == {
        "backend": "local", "tool": "whisper", "model": "large-v3-turbo",
        "language": "fi",
    }
    assert info["created_utc"].endswith("Z")


def test_words_name_the_people_they_refer_to(client, loaded, session):
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    assert "people" not in client.get("/api/words").json()
    pid = session.create_person("Anna Virtanen")
    session.set_media_person(media, pid)
    body = client.get("/api/words").json()
    assert {w["person"] for w in body["words"]} == {pid}
    assert body["people"] == {pid: "Anna Virtanen"}


def test_words_show_only_what_is_heard(client, loaded, session):
    """A soft-cut or muted stretch is not in the transcript at all (owner, 2026-10-21):
    no strikethrough, no marker. The recording still counts as transcribed."""
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    track = session.state.tracks[0]
    mute = {"track_id": track.id, "ranges": [[0, round(0.45 * RATE)]]}
    session.edit("mute_ranges", mute)
    body = client.get("/api/words").json()
    assert [w["w"] for w in body["words"]] == ["there"]
    assert body["transcribed"] == [media]


def test_words_fold_mic_leak_under_the_speaker(client, loaded, session, monkeypatch):
    """WP89 (owner 2026-12-17): the same word on several tracks a few ms apart is one
    word, shown on the speaker's track with the leaked tracks in ``echoes``;
    ``cut_words`` counts positions in the same folded list."""
    rate = session.state.rate
    ms = rate // 1000

    def word(text, track, at_ms, index):
        return {"w": text, "spk": "", "person": "", "s": at_ms * ms,
                "e": (at_ms + 200) * ms, "track": track, "clip": "c", "media": "m",
                "index": index, "muted": False}

    fake = [word("ja", "antto", 3000, 0), word("oli", "antto", 3600, 1),
            word("tunne.", "tuija", 4438, 0), word("tunne.", "tuukka", 4463, 0),
            word("tunne.", "antto", 4478, 2)]
    monkeypatch.setattr(session, "timeline_words", lambda: fake)
    words = client.get("/api/words").json()["words"]
    assert [(w["w"], w["track"]) for w in words] == [
        ("ja", "antto"), ("oli", "antto"), ("tunne.", "antto")]
    assert words[2]["echoes"] == ["tuija", "tuukka"]
    assert len(session.heard_words()) == 3


def test_exports_fold_mic_leak_like_the_panel(loaded, session, monkeypatch):
    """Subtitles and the transcript text say a leaked word once, as the panel does
    (owner 2026-12-20: the folding did not reach the exports)."""
    ms = session.state.rate // 1000

    def word(track, at_ms, index):
        return {"w": "tunne.", "spk": "", "person": "", "s": at_ms * ms,
                "e": (at_ms + 200) * ms, "track": track, "clip": "c", "media": "m",
                "index": index, "muted": False}

    fake = [word("tuija", 4438, 0), word("tuukka", 4463, 0), word("antto", 4478, 0)]
    monkeypatch.setattr(session, "timeline_words", lambda: fake)
    for text in (session.subtitles("srt"), session.subtitles("vtt"),
                 session.transcript_text("txt"), session.transcript_text("md")):
        assert text.count("tunne.") == 1, text


def test_words_with_leaks_keep_the_copies_and_cut_words_counts_the_same(
        client, loaded, session, monkeypatch):
    """View > Show mic leak: ``/api/words?leaks=1`` keeps the leaked copies, marked with
    ``leak_of``, and ``cut_words`` with ``leaks`` counts positions in that same list."""
    ms = session.state.rate // 1000

    def word(text, track, at_ms, index):
        return {"w": text, "spk": "", "person": "", "s": at_ms * ms,
                "e": (at_ms + 200) * ms, "track": track, "clip": "c", "media": "m",
                "index": index, "muted": False}

    fake = [word("ja", "antto", 300, 0), word("tunne.", "tuija", 438, 0),
            word("tunne.", "antto", 478, 1), word("loppu", "antto", 900, 2)]
    monkeypatch.setattr(session, "timeline_words", lambda: fake)
    words = client.get("/api/words?leaks=1").json()["words"]
    assert [(w["w"], w["track"], w.get("leak_of")) for w in words] == [
        ("ja", "antto", None), ("tunne.", "tuija", "antto"),
        ("tunne.", "antto", None), ("loppu", "antto", None)]
    assert len(client.get("/api/words").json()["words"]) == 3
    # Position 3 is "loppu" only in the list with the leaks.
    r = client.post("/api/command", json={"name": "cut_words",
                                          "args": {"indices": [3], "leaks": True}})
    assert r.status_code == 200, r.text
    step = session.history.nodes()[-1]
    assert "loppu" in step["label"]


def test_a_muted_track_leaves_no_words_but_stays_transcribed(client, loaded, session):
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    session.edit("set_track", {"track_id": session.state.tracks[0].id, "mute": True})
    body = client.get("/api/words").json()
    assert body["words"] == []
    assert body["transcribed"] == [media]


def test_cut_words_counts_positions_in_the_heard_words(client, loaded, session):
    """The panel only shows heard words, so the index it sends is a position in them."""
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    track = session.state.tracks[0]
    mute = {"track_id": track.id, "ranges": [[0, round(0.45 * RATE)]]}
    session.edit("mute_ranges", mute)
    session.command("cut_words", {"indices": [0]})  # "there", the only heard word
    assert [w["w"] for w in session.timeline_words()] == ["hello"]
    r = client.post("/api/command", json={"name": "cut_words", "args": {"indices": [1]}})
    assert r.status_code == 400


def test_material_search_finds_a_cut_word_with_its_reason(client, loaded, session):
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    def search(q):
        return client.get("/api/material-search", params={"q": q}).json()

    assert search("there") == {"hits": []}
    session.command("cut_words", {"indices": [1]})  # "there"
    body = search("there")
    [hit] = body["hits"]
    assert (hit["media"], hit["status"], hit["match"]) == (media, "cut", "there")
    assert hit["before"] == "hello"
    assert search("hello") == {"hits": []}


def test_a_muted_hit_says_where_it_is_on_the_timeline(client, loaded, session):
    """Muted and gated words are still on the timeline, so the list can take you there."""
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    track = session.state.tracks[0]
    mute = {"track_id": track.id, "ranges": [[round(0.45 * RATE), RATE]]}
    session.edit("mute_ranges", mute)
    [hit] = client.get("/api/material-search", params={"q": "there"}).json()["hits"]
    assert hit["status"] == "muted"
    assert hit["track"] == track.id
    assert hit["at"] == round(0.5 * RATE)


def cut_there(client, loaded, session):
    """Import "hello there" and cut "there" with the transcript's X."""
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    session.command("cut_words", {"indices": [1]})
    return media


def test_put_back_plan_names_the_seam_and_how_far_things_move(client, loaded, session):
    media = cut_there(client, loaded, session)
    r = client.post("/api/put-back/plan", json={"media": media, "first": 1, "last": 1})
    assert r.status_code == 200
    plan = r.json()
    assert plan["blocked"] == ""
    assert (plan["site"]["kind"], plan["mode"]) == ("seam", "insert")
    assert plan["at"] == round(0.45 * RATE)
    assert plan["shift"] == round(0.45 * RATE)
    assert plan["text"] == "there"
    assert [o["outcome"] for o in plan["outcomes"]] == ["restored"]


def test_put_back_command_restores_the_words_in_one_step(client, loaded, session):
    media = cut_there(client, loaded, session)
    assert [w["w"] for w in session.heard_words()] == ["hello"]
    before = session.history.head
    plan = client.post("/api/put-back/plan", json={"media": media, "first": 1,
                                                   "last": 1}).json()
    r = client.post("/api/command", json={"name": "put_back", "args": {
        "media": media, "start": plan["start"], "end": plan["end"]}})
    assert r.status_code == 200, r.text
    assert [w["w"] for w in session.heard_words()] == ["hello", "there"]
    assert session.history.nodes_page(2)[1]["id"] == before  # exactly one new step
    client.post("/api/undo")
    assert [w["w"] for w in session.heard_words()] == ["hello"]


def test_put_back_that_cannot_be_placed_says_so(client, loaded, session):
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    clips = [c.id for c in session.state.tracks[0].clips]
    session.edit("delete_clips", {"clip_ids": clips})
    plan = client.post("/api/put-back/plan", json={"media": media, "first": 1,
                                                   "last": 1}).json()
    assert plan["blocked"] == "none"
    r = client.post("/api/command", json={"name": "put_back", "args": {
        "media": media, "start": plan["start"], "end": plan["end"]}})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.put_back.blocked"


def test_material_search_needs_a_query(client, loaded):
    assert client.get("/api/material-search").json() == {"hits": []}


def test_transcript_import_accepts_the_whisper_shape(client, loaded):
    media = media_id(loaded)
    segments = {"segments": [{"words": WORDS}]}
    assert client.post(f"/api/transcript/{media}", json=segments).status_code == 200
    assert len(client.get("/api/words").json()["words"]) == 2


def test_transcript_import_errors(client, loaded):
    media = media_id(loaded)
    nothing = client.post(f"/api/transcript/{media}", json=[])
    assert nothing.status_code == 400
    assert nothing.json()["error"]["key"] == "error.transcript.empty"
    junk = client.post(f"/api/transcript/{media}", json=[1, 2])
    assert junk.status_code == 400
    assert junk.json()["error"]["key"] == "error.transcript.unreadable"
    unknown = client.post("/api/transcript/nope", json=WORDS)
    assert unknown.status_code == 404


def test_word_correction_is_a_new_revision(client, loaded):
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    r = client.put("/api/words", json={"media": media, "start": 1, "end": 1,
                                      "w": "world"})
    assert r.status_code == 200
    assert [w["w"] for w in client.get("/api/words").json()["words"]] == [
        "hello", "world"]
    client.post("/api/undo")
    assert [w["w"] for w in client.get("/api/words").json()["words"]] == [
        "hello", "there"]


def test_word_correction_errors(client, loaded):
    media = media_id(loaded)
    client.post(f"/api/transcript/{media}", json=WORDS)
    bad = client.put("/api/words", json={"media": media, "start": 9, "end": 9, "w": "x"})
    assert bad.status_code == 400
    assert bad.json()["error"]["key"] == "error.edit.no_word"
    unknown = client.put("/api/words", json={"media": "nope", "start": 0, "end": 0,
                                            "w": "x"})
    assert unknown.status_code == 404


# -- edit points (WP19i) -------------------------------------------------------


def click_wav(path: Path, at: int) -> Path:
    """Quiet noise with one loud click at sample ``at``."""
    rng = np.random.default_rng(3)
    audio = (rng.standard_normal(RATE) * 0.001).astype(np.float32)
    audio[at:at + 20] = 0.8
    sf.write(path, audio, RATE, subtype="PCM_16")
    return path


def test_edit_points_transients_and_cache(client, tmp_path, session, monkeypatch):
    client.post("/api/import", json={"paths": [str(click_wav(tmp_path / "c.wav", 24000))],
                                     "copy": False})
    first = client.get("/api/edit-points", params={"mode": "transients"}).json()
    assert len(first["points"]) == 1
    assert abs(first["points"][0] - 24000) <= 48
    # Asked again at the same head: served from the cache, nothing recomputed.
    calls = []
    monkeypatch.setattr(ep, "edit_points", lambda *a, **k: calls.append(1) or [])
    assert client.get("/api/edit-points", params={"mode": "transients"}).json() == first
    assert calls == []


def test_edit_points_for_one_track(client, tmp_path):
    path = click_wav(tmp_path / "c.wav", 24000)
    body = client.post("/api/import", json={"paths": [str(path)], "copy": False}).json()
    track = body["project"]["tracks"][0]["id"]
    got = client.get("/api/edit-points", params={"mode": "transients", "track": track})
    assert len(got.json()["points"]) == 1
    none = client.get("/api/edit-points", params={"mode": "transients", "track": "nope"})
    assert none.json()["points"] == []


def test_edit_points_unknown_mode_is_a_400(client, loaded):
    r = client.get("/api/edit-points", params={"mode": "bogus"})
    assert r.status_code == 400


# -- transport -----------------------------------------------------------------


def test_transport_get_is_the_engine_status(client, engine):
    engine.position = 1234
    assert client.get("/api/transport").json()["position"] == 1234


def test_transport_scrub_carries_the_drag_velocity(client, engine):
    client.post("/api/transport", json={"action": "scrub", "at": 700, "velocity": -2.5})
    assert engine.calls == [("scrub", 700, -2.5)]


def test_transport_post_drives_the_engine(client, engine):
    r = client.post("/api/transport", json={"action": "play", "at": 100, "until": 900})
    assert r.status_code == 200
    assert r.json()["playing"] is True
    client.post("/api/transport", json={"action": "seek", "at": 500})
    client.post("/api/transport", json={"action": "scrub", "at": 600})
    r = client.post("/api/transport", json={"action": "stop"})
    assert r.json()["playing"] is False
    assert engine.calls == [("play", 100, 900), ("seek", 500), ("scrub", 600),
                            ("stop",)]


def test_transport_errors(client, engine):
    r = client.post("/api/transport", json={"action": "rewind"})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.server.bad_transport"
    r = client.post("/api/transport", json={"action": "seek"})
    assert r.status_code == 400
    engine.fail_play = True
    r = client.post("/api/transport", json={"action": "play"})
    assert r.status_code == 500
    assert r.json()["error"]["key"] == "error.engine.no_device"


def test_transport_play_takes_a_skip_list(client, engine):
    r = client.post("/api/transport", json={"action": "play", "at": 100, "until": 900,
                                            "skip": [[300, 500], [600, 650]]})
    assert r.status_code == 200
    assert engine.calls == [("play", 100, 900)]
    assert engine.play_options == {"rate": 1.0, "preserve_pitch": True,
                                   "skip": ((300, 500), (600, 650)), "loop": None}


def test_transport_play_without_skip_plays_everything(client, engine):
    client.post("/api/transport", json={"action": "play", "at": 100})
    assert engine.play_options["skip"] == ()


@pytest.mark.parametrize("skip", [[[500, 300]], [[1]], [[1, 2, 3]], [[-5, 10]]])
def test_transport_refuses_a_malformed_skip_with_a_translated_400(client, engine, skip):
    r = client.post("/api/transport", json={"action": "play", "at": 0, "skip": skip})
    assert r.status_code == 400
    error = r.json()["error"]
    assert error["key"] == "error.engine.bad_skip"
    assert error["text"] != error["key"]
    assert engine.calls == []  # nothing played


def test_transport_refuses_a_skip_that_is_not_a_list(client, engine):
    r = client.post("/api/transport", json={"action": "play", "skip": "soon"})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.server.bad_request"
    assert engine.calls == []


def test_transport_play_takes_a_loop(client, engine):
    r = client.post("/api/transport", json={"action": "play", "at": 0,
                                            "loop": [48000, 240000]})
    assert r.status_code == 200
    assert engine.play_options["loop"] == (48000, 240000)


@pytest.mark.parametrize("loop", [[500, 300], [1], [0, 100], [-5, 96000], [0, 96000, 5]])
def test_transport_refuses_a_bad_loop_with_a_translated_400(client, engine, loop):
    r = client.post("/api/transport", json={"action": "play", "at": 0, "loop": loop})
    assert r.status_code == 400
    error = r.json()["error"]
    assert error["key"] == "error.engine.bad_loop"
    assert error["text"] != error["key"]
    assert engine.calls == []


def test_transport_tape_speed_and_the_refused_pitch_kept_speed(client, engine):
    r = client.post("/api/transport", json={"action": "play", "at": 0, "speed": -2.0,
                                            "preserve_pitch": False})
    assert r.status_code == 200
    assert engine.play_options["rate"] == -2.0
    r = client.post("/api/transport", json={"action": "play", "at": 0, "speed": -1.5})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.engine.stretch_unavailable"
    r = client.post("/api/transport", json={"action": "play", "at": 0, "speed": 1.35})
    assert r.status_code == 200
    assert engine.play_options["rate"] == 1.35
    assert engine.play_options["preserve_pitch"] is True


def test_transport_rate_changes_fast_listening_while_it_plays(client, engine):
    r = client.post("/api/transport", json={"action": "rate", "speed": 1.55})
    assert r.status_code == 200
    assert engine.calls[-1] == ("set_rate", 1.55)


# -- the push channel ----------------------------------------------------------


def test_live_says_hello_with_the_head(client, loaded):
    with client.websocket_connect("/api/live") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "hello"
        assert hello["head"] == loaded["head"]
        assert ws.receive_json() == {"type": "jobs", "jobs": []}


def test_live_delivers_a_state_changed_notice_after_an_edit(client, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    with client.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        body = client.post("/api/edit", json={
            "op": "set_track", "args": {"track_id": track, "gain_db": -3.0}}).json()
        note = ws.receive_json()
        assert note == {"type": "state_changed", "head": body["head"]}
        client.post("/api/undo")
        assert ws.receive_json()["head"] == loaded["head"]


def test_live_pushes_the_heard_position_while_playing(session, engine, tmp_path):
    app = create_app(session, engine, language="en", ui_dir=tmp_path, tick=0.01)
    with TestClient(app) as c, c.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        engine.playing, engine.position = True, 4800
        msg = ws.receive_json()
        while msg["type"] != "anchor":
            msg = ws.receive_json()
        # an anchor replaced the 30 Hz "position" stream (precise cursor, 2026-10-20)
        assert (msg["position"], msg["playing"]) == (4800, True)
        engine.playing, engine.position = False, 5000
        # a last anchor when playback stops, so the playhead lands exactly
        while msg["type"] != "anchor" or msg["playing"]:
            msg = ws.receive_json()
        assert msg["position"] == 5000


METER_FLOOR = {"l": -90.0, "r": -90.0, "hold_l": -90.0, "hold_r": -90.0,
               "rms_l": -90.0, "rms_r": -90.0, "short_term": -90.0}


def test_live_pushes_the_level_meter_while_playing(session, engine, tmp_path):
    app = create_app(session, engine, language="en", ui_dir=tmp_path, tick=0.01,
                     meter_every=0.0)
    with TestClient(app) as c, c.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        engine.playing, engine.position = True, 4800
        msg = ws.receive_json()
        while msg["type"] != "meter":
            msg = ws.receive_json()
        # Peak dBFS and shared output LUFS both reach the display; RMS stays internal.
        assert msg == {"type": "meter", "meter": {"l": -12.0, "r": -14.0,
                                                  "hold_l": -6.0, "hold_r": -9.0,
                                                  "rms_l": -30.0, "rms_r": -30.0,
                                                  "short_term": -22.3}}


def test_live_sends_one_zero_meter_frame_when_playback_stops_then_none(
        session, engine, tmp_path):
    app = create_app(session, engine, language="en", ui_dir=tmp_path, tick=0.01,
                     meter_every=0.0)
    with TestClient(app) as c, c.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        engine.playing = True
        msg = ws.receive_json()
        while msg["type"] != "meter":
            msg = ws.receive_json()
        engine.playing = False
        # The round that was under way still says playing and may read the meter after the
        # stop, so what counts starts at the anchor that says stopped.
        while msg["type"] != "anchor" or msg["playing"]:
            msg = ws.receive_json()
        engine.notices.append({"id": 1, "key": "k", "params": {}, "text": "t"})
        after = []
        while msg["type"] != "notice":
            msg = ws.receive_json()
            after.append(msg)
        assert [m["meter"] for m in after if m["type"] == "meter"] == [METER_FLOOR]


def test_live_meter_waits_for_its_period_between_frames(session, engine, tmp_path):
    # a period far longer than the test: only the first frame can go out, however many
    # ticks there are (no timing in the assertion)
    app = create_app(session, engine, language="en", ui_dir=tmp_path, tick=0.005,
                     meter_every=1000.0, correct_every=0.0)
    with TestClient(app) as c, c.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        engine.playing = True
        seen, positions = 0, 0
        while positions < 20:
            engine.position += 100  # corrections every tick: every tick sends an anchor
            msg = ws.receive_json()
            seen += msg["type"] == "meter"
            positions += msg["type"] == "anchor"
        assert seen == 1


def test_live_pushes_engine_notices_once(session, engine, tmp_path):
    app = create_app(session, engine, language="en", ui_dir=tmp_path, tick=0.01)
    with TestClient(app) as c, c.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        engine.notices.append({"id": 1, "key": "notice.engine.block_failed",
                               "params": {"count": 2}, "text": "two blocks failed"})
        msg = ws.receive_json()
        assert msg == {"type": "notice", "id": 1, "key": "notice.engine.block_failed",
                       "params": {"count": 2}, "text": "two blocks failed"}
        engine.notices.append({"id": 2, "key": "k", "params": {}, "text": "t"})
        assert ws.receive_json()["id"] == 2  # not 1 again


def test_live_tells_when_another_window_changes_the_clipboard(session, engine, tmp_path):
    app = create_app(session, engine, language="en", ui_dir=tmp_path, tick=0.01)
    with TestClient(app) as c, c.websocket_connect("/api/live") as ws:
        ws.receive_json()
        ws.receive_json()
        other = ClipboardStore(session.clipboard.path)  # another window, same user file
        fresh = Entry("x1", "", 1.0, refs=(ClipRef("a" * 64, 0, 10),), span=(0, 10))
        other.update(lambda h: h.add(fresh))
        assert ws.receive_json() == {"type": "clipboard_changed"}
        other.update(lambda h: h.pin("x1"))
        assert ws.receive_json() == {"type": "clipboard_changed"}


# -- the page and the process --------------------------------------------------


def test_root_serves_a_translated_placeholder_without_a_ui(client):
    en = client.get("/")
    assert en.status_code == 200
    assert "text/html" in en.headers["content-type"]
    assert "coming" in en.text.lower()
    fi = client.get("/", headers={"Accept-Language": "fi"})
    assert 'lang="fi"' in fi.text
    assert "coming" not in fi.text.lower()


def test_placeholder_escapes_the_language():
    source = inspect.getsource(placeholder)
    assert "html.escape(messages.language())" in source


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_locale_catalog_is_served_for_the_ui(client, lang):
    r = client.get(f"/api/locales/{lang}")
    assert r.status_code == 200
    assert r.json() == messages._CATALOGS[lang]


def test_unknown_locale_is_a_translated_404(client):
    r = client.get("/api/locales/xx", headers={"Accept-Language": "fi"})
    assert r.status_code == 404
    assert r.json()["error"]["key"] == "error.api.no_language"
    assert "xx" in r.json()["error"]["text"]


def test_ui_files_are_served_from_the_ui_folder(session, engine, tmp_path):
    ui = tmp_path / "ui"
    ui.mkdir()
    (ui / "index.html").write_text("<p>the real ui</p>")
    (ui / "app.js").write_text("export {}")
    with TestClient(create_app(session, engine, language="en", ui_dir=ui)) as c:
        assert "the real ui" in c.get("/").text
        assert c.get("/app.js").text == "export {}"
        assert c.get("/api/state").status_code == 200


def test_server_binds_localhost_only(session, engine, tmp_path):
    app = create_app(session, engine, language="en", ui_dir=tmp_path)
    sock = cli.bind_local()
    try:
        config = cli.uvicorn_config(app, sock)
        assert isinstance(config, uvicorn.Config)
        assert config.host == "127.0.0.1"
        assert sock.getsockname()[0] == "127.0.0.1"
        assert sock.getsockname()[1] != 0
    finally:
        sock.close()


def test_open_creates_the_package_and_serves_on_localhost(tmp_path, monkeypatch):
    seen = {}

    def fake_run(self, sockets=None):
        seen["config"] = self.config
        seen["hosts"] = [s.getsockname()[0] for s in sockets]
        seen["exists"] = (tmp_path / "New.kuulas" / "manifest.json").exists()

    monkeypatch.setattr(uvicorn.Server, "run", fake_run)
    opened = []
    monkeypatch.setattr(cli.webbrowser, "open", lambda url: opened.append(url) or True)
    assert cli.main(["open", str(tmp_path / "New.kuulas"), "--no-browser"]) == 0
    assert seen["config"].host == "127.0.0.1"
    assert seen["exists"]
    assert seen["hosts"] == ["127.0.0.1"]
    assert opened == []


def test_a_small_answer_is_sent_at_once():
    # With Nagle's algorithm on, the body waited for the browser's delayed ACK: 40 ms on
    # every small answer and every small file of the page (2026-12-25). asyncio turns it
    # off only where the accepted socket names its protocol, and on a Mac it does not.
    async def accepted() -> int:
        done = asyncio.get_running_loop().create_future()

        class Server(asyncio.Protocol):
            def connection_made(self, transport):
                done.set_result(transport.get_extra_info("socket").getsockopt(
                    socket.IPPROTO_TCP, socket.TCP_NODELAY))
                transport.close()

        sock = cli.bind_local()
        server = await asyncio.get_running_loop().create_server(Server, sock=sock)
        _reader, writer = await asyncio.open_connection(*sock.getsockname())
        try:
            return await done
        finally:
            writer.close()
            server.close()

    assert asyncio.run(accepted()) != 0


def test_bind_local_gives_a_free_port_each_time():
    a, b = cli.bind_local(), cli.bind_local()
    try:
        assert a.getsockname()[1] != b.getsockname()[1]
        assert isinstance(a, socket.socket)
    finally:
        a.close()
        b.close()


# -- budget (ground rule 14) ---------------------------------------------------


def test_edit_round_trip_on_the_heavy_hour_is_under_50_ms(tmp_path, engine):
    s = Session(tmp_path / "Heavy.kuulas")
    try:
        project = heavy_hour()
        for m in project.media:
            register(s.history, m.id, m.frames)
        s.history.commit("heavy hour", project)
        ui = tmp_path / "ui"
        ui.mkdir()
        with TestClient(create_app(s, engine, language="en", ui_dir=ui)) as c:
            def edit(i: int) -> float:
                started = time.perf_counter()
                r = c.post("/api/edit", json={
                    "op": "set_track", "args": {"track_id": "t0", "gain_db": -i * 0.1}})
                body = r.json()  # the client has the new state when it has parsed it
                took = time.perf_counter() - started
                assert r.status_code == 200
                assert len(body["project"]["tracks"][0]["clips"]) == 301
                return took

            edit(0)  # one warm-up run: imports, first connection
            times = [edit(i) for i in range(1, 8)]  # best of 7 runs
        best = min(times)
        timings = ", ".join(f"{t * 1000:.1f} ms" for t in times)
        assert best < 0.050, (
            f"best was {best * 1000:.1f} ms (budget < 50 ms); runs: [{timings}]"
        )
    finally:
        s.close()


def test_json_responses_are_plain_json(client):
    r = client.get("/api/state")
    assert json.loads(r.content)["project"]["rate"] == RATE


def test_get_music_report_json(client):
    r = client.get("/api/music-report")
    assert r.status_code == 200
    assert "rows" in r.json()
    assert isinstance(r.json()["rows"], list)


def test_get_music_report_csv(client):
    r = client.get("/api/music-report?format=csv")
    assert r.status_code == 200
    assert "text/csv" in r.headers["content-type"]
    assert r.content.startswith(b"\xef\xbb\xbf")
    assert "Order;Title;Artist" in r.text


def test_get_music_report_html(client):
    r = client.get("/api/music-report?format=html")
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]
    assert "<!DOCTYPE html>" in r.text
    assert "<table" in r.text


def test_music_report_downloads_are_named_after_the_project(client, session):
    """The GUI saves the report as a download: the name starts with the project."""
    title = session.export_title()
    csv_disposition = client.get("/api/music-report?format=csv").headers[
        "content-disposition"]
    assert f'filename="{title} music-report.csv"' in csv_disposition
    html = client.get("/api/music-report?format=html&download=1")
    assert f'filename="{title} music-report.html"' in html.headers["content-disposition"]
    # Without download=1 the page opens inline, as before.
    inline = client.get("/api/music-report?format=html")
    assert "content-disposition" not in inline.headers


def test_get_music_report_bad_format_returns_400(client):
    r = client.get("/api/music-report?format=unsupported")
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.music_report.bad_format"


# -- the history panel's pages and what undo reports ----------------------------


def test_history_page_is_newest_first_and_pages_backwards(client, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    for g in (-1.0, -2.0, -3.0):
        client.post("/api/edit", json={"op": "set_track", "label": f"gain {g}",
                                       "args": {"track_id": track, "gain_db": g}})
    first = client.get("/api/history", params={"limit": 2}).json()
    assert [n["label"] for n in first["nodes"]] == ["gain -3.0", "gain -2.0"]
    assert first["head"] == first["nodes"][0]["id"]
    assert first["nodes"][0]["is_head"] is True
    assert first["nodes"][1]["side"] == "past"
    assert first["can_undo"] is True
    assert first["can_redo"] is False
    assert first["more"] is True
    cursor = first["nodes"][-1]["id"]
    second = client.get("/api/history", params={"limit": 2, "before": cursor}).json()
    assert second["nodes"][0]["label"] == "gain -1.0"
    assert {"id", "label", "created", "author", "is_marker", "op", "parent",
            "side"} <= set(second["nodes"][0])
    assert second["nodes"][0]["op"] == "set_track"
    assert "context" not in second["nodes"][0]
    # the whole of it eventually ends
    before = second["nodes"][-1]["id"]
    last = client.get("/api/history", params={"limit": 50, "before": before}).json()
    assert last["more"] is False


def test_history_page_marks_markers_and_the_redo_side(client, session, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    client.post("/api/edit", json={"op": "set_track", "label": "quieter",
                                   "args": {"track_id": track, "gain_db": -6.0}})
    session.history.session_closed()
    client.post("/api/undo")
    page = client.get("/api/history", params={"limit": 10}).json()
    marker = page["nodes"][0]
    assert marker["is_marker"] is True
    assert marker["marker"] == "closed"
    assert marker["side"] == "redo"
    assert page["can_redo"] is True


def test_history_page_limit_is_checked(client):
    r = client.get("/api/history", params={"limit": 0})
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.server.bad_request"
    r = client.get("/api/history", params={"limit": 100000})
    assert r.status_code == 400


def test_history_without_a_limit_still_lists_everything(client, loaded):
    body = client.get("/api/history").json()
    assert body["nodes"][0]["label"] == "new project"


def test_undo_across_a_marker_says_which_step_and_which_marker(client, session, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    client.post("/api/edit", json={"op": "set_track", "label": "quieter",
                                   "args": {"track_id": track, "gain_db": -6.0}})
    session.history.session_closed()
    session.history.session_opened()
    undone = client.post("/api/undo").json()
    assert undone["moved"]["direction"] == "undo"
    assert undone["moved"]["step"]["label"] == "quieter"
    assert undone["moved"]["step"]["created"]
    assert undone["moved"]["crossed_marker"] is True
    redone = client.post("/api/redo").json()
    assert redone["moved"]["direction"] == "redo"
    # the markers lie after the step, so redoing it passes none
    assert redone["moved"]["crossed_marker"] is False


def test_undo_without_a_marker_does_not_claim_one(client, loaded):
    track = loaded["project"]["tracks"][0]["id"]
    client.post("/api/edit", json={"op": "set_track", "label": "quieter",
                                   "args": {"track_id": track, "gain_db": -6.0}})
    undone = client.post("/api/undo").json()
    assert undone["moved"]["crossed_marker"] is False
    assert undone["moved"]["step"]["label"] == "quieter"


def test_nothing_to_undo_reports_no_move(client):
    assert client.post("/api/undo").json()["moved"] is None


# -- the build label ------------------------------------------------------------

def test_build_label_is_served(client):
    body = client.get("/api/build").json()
    assert body["build"].startswith("v") or body["build"] == "unknown"
    assert isinstance(body["test"], bool)


# -- the view memory (WP35) ---------------------------------------------------

def test_view_memory_round_trip_does_not_touch_the_project(client, session):
    before = client.get("/api/state").json()
    assert client.get("/api/view-memory").json() == {"view": None}
    r = client.put("/api/view-memory", json={"view": {"zoom": 3.5, "future": [1]}})
    assert r.status_code == 200
    got = client.get("/api/view-memory").json()["view"]
    assert got == {"zoom": 3.5, "future": [1], "saved_at": got["saved_at"]}  # + the stamp
    after = client.get("/api/state").json()
    assert after["head"] == before["head"]
    assert after["can_undo"] == before["can_undo"]


def test_view_memory_put_writes_resume_json_into_the_project(client, session):
    head = client.get("/api/state").json()["head"]
    client.put("/api/view-memory?now=true", json={"view": {"playhead": 4800, "zoom": 2}})
    assert read_resume(session.package.path)["playhead"] == 4800
    assert client.get("/api/state").json()["head"] == head


def _resume_file(session, saved_at, **fields):
    record = {"version": 1, "saved_at": saved_at, "host": "other-mac", "user": "olli",
              **fields}
    path = session.package.path / "resume.json"
    path.write_text(json.dumps(record), encoding="utf-8")


def _local(session, saved_at, view):
    ViewMemory().put(session.package.manifest["id"], {**view, "saved_at": saved_at})


def test_a_put_stamps_saved_at_on_the_per_user_record(client, session):
    client.put("/api/view-memory", json={"view": {"zoom": 1}})
    stamp = ViewMemory().get(session.package.manifest["id"])["saved_at"]
    assert stamp.endswith("Z")
    assert client.get("/api/view-memory").json()["view"]["saved_at"] >= stamp


def test_restore_only_local(client, session):
    _local(session, "2026-10-18T10:00:00Z", {"playhead": 10, "zoom": 3})
    view = client.get("/api/view-memory").json()["view"]
    assert (view["playhead"], view["zoom"]) == (10, 3)


def test_restore_only_resume(client, session):
    _resume_file(session, "2026-10-18T10:00:00Z", playhead=77, **{"in": 5, "out": 9},
                 focus_track="t1", zoom=2.5, scroll=40)
    view = client.get("/api/view-memory").json()["view"]
    assert view == {"saved_at": "2026-10-18T10:00:00Z", "playhead": 77, "inPoint": 5,
                    "outPoint": 9, "focusTrack": "t1", "zoom": 2.5, "scroll": 40}


def test_restore_newer_resume_wins_and_keeps_other_local_keys(client, session):
    _local(session, "2026-10-18T10:00:00Z", {"playhead": 10, "zoom": 3, "laneHeight": 60})
    _resume_file(session, "2026-10-18T11:00:00Z", playhead=99)
    view = client.get("/api/view-memory").json()["view"]
    assert (view["playhead"], view["zoom"], view["laneHeight"]) == (99, 3, 60)
    assert view["saved_at"] == "2026-10-18T11:00:00Z"


def test_restore_newer_local_wins(client, session):
    _local(session, "2026-10-18T12:00:00Z", {"playhead": 10})
    _resume_file(session, "2026-10-18T11:00:00Z", playhead=99)
    assert client.get("/api/view-memory").json()["view"]["playhead"] == 10


def test_restore_a_local_record_without_saved_at_loses_to_resume(client, session):
    ViewMemory().put(session.package.manifest["id"], {"playhead": 10})
    _resume_file(session, "2026-10-18T11:00:00Z", playhead=99)
    assert client.get("/api/view-memory").json()["view"]["playhead"] == 99


@pytest.mark.parametrize("text", ["{nope", "[1]", '{"playhead": 5}', ""])
def test_restore_ignores_a_corrupt_resume_file(client, session, text):
    _local(session, "2026-10-18T10:00:00Z", {"playhead": 10})
    (session.package.path / "resume.json").write_text(text, encoding="utf-8")
    assert client.get("/api/view-memory").json()["view"]["playhead"] == 10


def test_restore_ignores_a_conflicted_copy(client, session):
    name = "resume (Mac's conflicted copy 2026-10-18).json"
    (session.package.path / name).write_text(
        json.dumps({"version": 1, "saved_at": "2030-01-01T00:00:00Z", "playhead": 99}),
        encoding="utf-8")
    assert client.get("/api/view-memory").json() == {"view": None}


def test_view_memory_is_keyed_by_the_project(client, session):
    client.put("/api/view-memory", json={"view": {"zoom": 1}})
    assert ViewMemory().get(session.package.manifest["id"])["zoom"] == 1


@pytest.mark.parametrize("body", [{"view": 5}, {"view": [1]}, {},
                                  {"view": {"a": "x" * 40_000}}])
def test_view_memory_junk_is_a_translated_400(client, body):
    r = client.put("/api/view-memory", json=body)
    assert r.status_code == 400
    assert r.json()["error"]["text"]


def test_plugins_endpoint_lists_the_scan(client, monkeypatch):
    seen = []
    items = [{"name": "Accentize dxRevive", "format": "VST3", "path": "/p/a.vst3"}]
    monkeypatch.setattr(plugins, "list_plugins",
                        lambda refresh=False: seen.append(refresh) or items)
    assert client.get("/api/plugins").json() == {"plugins": items}
    client.get("/api/plugins?refresh=1")
    assert seen == [False, True]


# -- saved versions (checkpoints) in the history answer ---------------------------


def _edit(client, loaded, label, gain):
    track = loaded["project"]["tracks"][0]["id"]
    client.post("/api/edit", json={"op": "set_track", "label": label,
                                   "args": {"track_id": track, "gain_db": gain}})


def _save(client, name):
    client.post("/api/command", json={"name": "save_checkpoint", "args": {"name": name}})


def test_history_page_carries_the_saved_versions(client, loaded):
    _edit(client, loaded, "one", -1.0)
    _save(client, "Draft A")
    _edit(client, loaded, "two", -2.0)
    page = client.get("/api/history", params={"limit": 10}).json()
    by_label = {n["label"]: n for n in page["nodes"]}
    saved = by_label["one"]["checkpoint"]
    assert saved["name"] == "Draft A"
    assert saved["kind"] == "manual"
    assert saved["created"]
    assert by_label["two"]["checkpoint"] is None
    full = client.get("/api/history").json()
    names = [n["checkpoint"]["name"] for n in full["nodes"] if n["checkpoint"]]
    assert names == ["Draft A"]


def test_history_page_can_list_only_the_saved_versions(client, session, loaded):
    _edit(client, loaded, "one", -1.0)
    _save(client, "Draft A")
    _edit(client, loaded, "two", -2.0)
    session.checkpoint("Sent to Ville", "sent")
    _edit(client, loaded, "three", -3.0)
    page = client.get("/api/history", params={"limit": 10, "saved": 1}).json()
    assert [n["label"] for n in page["nodes"]] == ["two", "one"]
    assert [n["checkpoint"]["kind"] for n in page["nodes"]] == ["sent", "manual"]
    assert page["more"] is False
    first = client.get("/api/history", params={"limit": 1, "saved": 1}).json()
    assert first["more"] is True


def test_rename_checkpoint_changes_only_the_name(client, loaded):
    _edit(client, loaded, "one", -1.0)
    _save(client, "Draft A")
    node = client.get("/api/history", params={"limit": 1}).json()["nodes"][0]["id"]
    r = client.post("/api/command", json={
        "name": "rename_checkpoint", "args": {"node": node, "name": "  Final cut "}})
    assert r.status_code == 200
    page = client.get("/api/history", params={"limit": 1}).json()
    assert page["nodes"][0]["checkpoint"]["name"] == "Final cut"
    assert page["nodes"][0]["checkpoint"]["kind"] == "manual"


def test_history_page_says_what_a_restore_rolled_back(client, loaded):
    _edit(client, loaded, "one", -1.0)
    _edit(client, loaded, "two", -2.0)
    _edit(client, loaded, "three", -3.0)
    page = client.get("/api/history", params={"limit": 10}).json()
    target = {n["label"]: n for n in page["nodes"]}["one"]["id"]
    assert client.post("/api/restore", json={"node": target}).status_code == 200
    page = client.get("/api/history", params={"limit": 10}).json()
    head = page["nodes"][0]
    assert head["restore_target"] == target
    assert head["rolled_back_by"] is None
    by_label = {n["label"]: n for n in page["nodes"]}
    assert by_label["two"]["side"] == by_label["three"]["side"] == "rolled_back"
    assert by_label["two"]["rolled_back_by"] == head["id"]
    assert by_label["one"]["side"] == "past"
    assert by_label["one"]["restore_target"] is None


def test_history_page_names_steps_from_their_op_and_the_current_tracks(client, loaded):
    track = loaded["project"]["tracks"][0]
    client.post("/api/edit", json={"op": "set_track",
                                   "args": {"track_id": track["id"], "gain_db": -3.0}})
    page = client.get("/api/history", params={"limit": 5}).json()
    step = page["nodes"][0]
    assert step["label"] == "set_track"  # what was stored stays as it was
    assert step["name"] == f"Track settings: {track['name']} · gain \u22123.0 dB"
    assert step["name_base"] == f"Track settings: {track['name']}"
    assert step["name_detail"] == "gain \u22123.0 dB"
    assert step["run"] == f"set_track:{track['id']}"
    client.post("/api/restore", json={"node": page["nodes"][1]["id"]})
    client.post("/api/restore", json={"node": step["id"]})
    head = client.get("/api/history", params={"limit": 1}).json()["nodes"][0]
    assert head["name"] == f"Restored to: {step['name']}"
    assert head["run"] is None


def test_get_music_report_range(client):
    assert client.get("/api/music-report?start=0&end=48000").json() == {"rows": []}
    bad = client.get("/api/music-report?start=10&end=10")
    assert bad.status_code == 400
    assert bad.json()["error"]["key"] == "error.music_report.bad_range"


def test_state_has_no_read_only_note_for_a_project_you_can_edit(client):
    assert "read_only" not in client.get("/api/state").json()


def test_state_names_who_holds_a_read_only_project(session, engine, tmp_path):
    # A second open of one folder (a second window) is read-only and says who holds it.
    second = Session(tmp_path / "Talk.kuulas")
    try:
        ui = tmp_path / "ui"
        ui.mkdir()
        with TestClient(create_app(second, engine, language="en", ui_dir=ui)) as other:
            note = other.get("/api/state").json()["read_only"]
        assert note["host"]
        assert note["user"] is not None
        assert note["opened_utc"]
    finally:
        second.close()


def test_cut_list_download_is_json_with_a_file_name(client, loaded):
    r = client.get("/api/cut-list")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/json")
    assert "cut-list.json" in r.headers["content-disposition"]
    body = r.json()
    assert body["format"] == "kuulas-cut-list"
    assert [t["cuts"] for t in body["tracks"]] == [[]]


def test_cut_list_lists_a_ripple_cut_of_the_edit(client, loaded):
    r = client.post("/api/edit", json={"op": "ripple_delete",
                                       "args": {"start": 12_000, "end": 24_000}})
    assert r.status_code == 200, r.text
    body = client.get("/api/cut-list").json()
    [cut] = body["tracks"][0]["cuts"]
    assert (cut["at"], cut["removed"]) == (12_000, 12_000)
    assert [(s["at"], s["removed"]) for s in body["seams"]] == [(12_000, 12_000)]


def test_meter_message_preserves_lufs_warmup_and_silence():
    from kuulas.server import meter_message  # noqa: PLC0415

    peaks = dict.fromkeys(("l", "r", "hold_l", "hold_r", "rms_l", "rms_r"), -90.0)
    assert meter_message({**peaks, "short_term": None})["meter"]["short_term"] is None
    assert meter_message({**peaks, "short_term": -90})["meter"]["short_term"] == -90


class TestLiveTranscriptEndpoint:
    """The take-so-far's words over HTTP: search works DURING the take."""

    def test_no_recorder_reports_not_live(self, client):
        r = client.get("/api/record/live-transcript")
        assert r.status_code == 200
        assert r.json() == {"live": False, "flushing": False, "words": []}

    def test_words_and_search_come_from_the_recorder(self, session, engine, tmp_path):
        class FakeRecorder:
            def set_publish(self, publish):
                pass
            def live_transcript_flushing(self):
                return False
            def live_transcript_words(self, track):
                assert track == "t1"
                return [{"track": "t1", "w": "hei", "s": 0, "e": 10}]
            def live_transcript_search(self, q):
                assert q == "hei"
                return [{"track": "t1", "w": "hei", "s": 0, "e": 10}]
        ui = tmp_path / "ui"
        ui.mkdir()
        app = create_app(session, engine, language="en", ui_dir=ui,
                         recorder=FakeRecorder())
        with TestClient(app) as c:
            r = c.get("/api/record/live-transcript", params={"track": "t1"})
            assert r.json()["words"] == [{"track": "t1", "w": "hei", "s": 0, "e": 10}]
            r = c.get("/api/record/live-transcript", params={"q": "hei"})
            assert r.json()["words"] == [{"track": "t1", "w": "hei", "s": 0, "e": 10}]

    def test_post_toggles_live_transcription_for_the_active_take(self, session, engine,
                                                                tmp_path):
        class FakeRecorder:
            enabled = False
            def set_publish(self, publish):
                pass
            def set_live_transcription(self, enabled):
                self.enabled = enabled
                return {"live_transcript_enabled": enabled}
        ui = tmp_path / "ui"
        ui.mkdir()
        recorder = FakeRecorder()
        app = create_app(session, engine, language="en", ui_dir=ui, recorder=recorder)
        with TestClient(app) as c:
            r = c.post("/api/record/live-transcript", json={"enabled": True})
            assert r.status_code == 200
            assert r.json() == {"live_transcript_enabled": True}
            assert recorder.enabled is True

    def test_start_request_carries_the_live_transcription_choice(self, session, engine,
                                                                tmp_path):
        class FakeRecorder:
            def set_publish(self, publish):
                pass
            def start(self, **kwargs):
                self.kwargs = kwargs
                return {"take": "take-1"}
        ui = tmp_path / "ui"
        ui.mkdir()
        recorder = FakeRecorder()
        app = create_app(session, engine, language="en", ui_dir=ui, recorder=recorder)
        with TestClient(app) as c:
            r = c.post("/api/record/start", json={"live_transcription": True})
            assert r.status_code == 200
            assert recorder.kwargs["live_transcription"] is True


def test_solo_music_warning_is_in_api_and_downloads(client, session, monkeypatch):
    project = state(
        media_items=[media("m", "a" * 64)],
        tracks=[track("music", "music", [clip("bed", 0, 0, RATE)]),
                replace(track("solo", "speech", []), solo=True)])
    monkeypatch.setattr(type(session.history), "state", property(lambda self: project))
    notice = "Solo is active: some music is excluded from this report."
    assert client.get("/api/music-report").json() == {"rows": [], "warnings": [notice]}
    for format in ("csv", "html"):
        response = client.get(f"/api/music-report?format={format}")
        assert response.status_code == 200
        assert notice in response.text
    assert client.get(f"/api/music-report?start={RATE * 2}&end={RATE * 3}").json() == {
        "rows": []}


def test_buffer_setting_is_taken_and_an_unknown_choice_refused(client, engine):
    r = client.put("/api/engine/buffer", json={"mode": "safe"})
    assert r.json() == {"mode": "safe", "blocksize": 1024}
    assert engine.buffer_mode == "safe"
    r = client.put("/api/engine/buffer", json={"mode": "turbo"})
    assert r.status_code == 400
    assert engine.buffer_mode == "safe"
