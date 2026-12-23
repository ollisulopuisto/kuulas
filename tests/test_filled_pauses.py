"""Uhms found from the audio (WP56): refinement, candidates, the cached job, the model."""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from test_candidates_session import EN, OTHER, f, steps, store, wav
from test_server import FakeEngine

from kuulas import candidates as cm
from kuulas import filled_pause_worker as worker
from kuulas import filled_pauses as fp
from kuulas import local_models
from kuulas.jobs import JobCancelledError
from kuulas.server import create_app
from kuulas.session import Session


@pytest.fixture
def bare(tmp_path):
    s = Session(tmp_path / "One.kuulas")
    s.import_media([str(wav(tmp_path / "a.wav", 1)), str(wav(tmp_path / "b.wav", 2))])
    yield s
    s.close()


@pytest.fixture
def session(bare):
    a, b = media_ids(bare)
    bare.set_transcript(a, EN, "transcript")
    bare.set_transcript(b, OTHER, "transcript")
    return bare


def media_ids(s: Session) -> list[str]:
    return [track.clips[0].media for track in s.state.tracks]


def heard(s: Session, *spans, media: int = 0) -> dict:
    return {media_ids(s)[media]: [(f(a), f(b)) for a, b in spans]}


def fillers(found) -> list:
    return [c for c in found if c.kind == "filler"]


# -- candidates --------------------------------------------------------------------


def test_an_uhm_the_transcript_lacks_becomes_a_filler_candidate(session):
    media = media_ids(session)[0]
    words = {media: [w for w in EN if w["w"] not in ("um,", "er")]}
    assert fillers(cm.detect(session.state, words)) == []
    [c] = fillers(cm.detect(session.state, words, uhms=heard(session, (7.0, 7.3))))
    assert (c.media, c.start, c.end) == (media, f(7.0), f(7.3))
    assert (c.scope, c.text) == ("track", "")
    assert c.reason == {"key": "candidate.reason.filler_heard", "params": {}}
    assert "audio" in cm.reason_text(c).lower()


def test_the_same_uhm_in_text_and_audio_is_one_candidate_that_keeps_its_word(session):
    media = media_ids(session)[0]
    found = cm.detect(session.state, {media: EN}, uhms=heard(session, (6.95, 7.35)))
    [c] = [c for c in fillers(found) if c.start > f(5)]
    assert (c.start, c.end, c.text) == (f(6.95), f(7.35), "er")


def test_an_uhm_inside_a_pause_does_not_swallow_the_pause(bare):
    media, other = media_ids(bare)
    words = {media: [EN[0], EN[-1]], other: OTHER}
    found = cm.detect(bare.state, words, uhms=heard(bare, (4.0, 4.4)))
    [c] = fillers(found)
    assert (c.start, c.end) == (f(4.0), f(4.4))
    pauses = [c for c in found if c.kind == "silence"]
    assert pauses
    assert all(c.end <= f(4.0) or c.start >= f(4.4) for c in pauses)


def test_an_unknown_recording_is_ignored(session):
    assert fillers(cm.detect(session.state, {}, uhms={"gone": [(0, f(1))]})) == []


# -- refinement --------------------------------------------------------------------


def levels(default: float, *spans) -> np.ndarray:
    """12 s of 10 ms levels in dB: ``default`` with ``(from s, to s, dB)`` spans."""
    out = np.full(1200, default)
    out[:200] = -20.0  # loud speech, so the 95th percentile is the same on every mic
    for a, b, db in spans:
        out[round(a * 100):round(b * 100)] = db
    return out


def test_an_uhm_louder_on_another_mic_of_the_group_is_left_out(session):
    a, b = media_ids(session)
    raw = {a: [(7.0, 7.4), (9.0, 9.4)]}
    db = {a: levels(-70, (7.0, 7.4, -30), (9.0, 9.4, -45)),
          b: levels(-70, (7.0, 7.4, -50), (9.0, 9.4, -25))}
    out = fp.refine(session.state, raw, db.get, {})
    assert [(s, e) for s, e in out[a] if s > f(8)] == []
    assert len(out[a]) == 1


@pytest.mark.parametrize(("on_a", "on_b", "kept"), [
    (-25, -28, [1, 0]), (-28, -25, [0, 1]), (-26, -26, None)])
def test_an_uhm_heard_on_two_mics_is_proposed_once_where_it_is_louder(
        session, on_a, on_b, kept):
    """The mics hear each other: 3 dB apart is normal, so the 6 dB rule is not enough."""
    mics = media_ids(session)
    raw = {mics[0]: [(7.0, 7.4)], mics[1]: [(7.1, 7.5)]}
    db = {mics[0]: levels(-70, (6.8, 7.7, on_a)), mics[1]: levels(-70, (6.8, 7.7, on_b))}
    out = fp.refine(session.state, raw, db.get, {})
    counts = [len(out[m]) for m in mics]
    assert counts == kept if kept else sum(counts) == 1


def test_copies_of_different_length_do_not_cost_both(session):
    """Real case, 464.8 s of the test recording: over the long copy the other mic was
    louder (it went on talking), over the short one this mic was; both were dropped."""
    a, b = media_ids(session)
    raw = {a: [(7.0, 7.4)], b: [(7.02, 7.16)]}
    db = {a: levels(-70, (6.8, 7.7, -32)),
          b: levels(-70, (6.8, 7.16, -45), (7.16, 7.7, -20))}
    out = fp.refine(session.state, raw, db.get, {})
    assert [len(out[a]), len(out[b])] == [1, 0]


def test_edges_move_out_to_a_quiet_point_at_most_100_ms(session):
    a = media_ids(session)[0]
    db = levels(-30, (6.94, 6.95, -60), (7.45, 7.46, -60), (6.80, 6.81, -90))
    [(start, end)] = fp.refine(session.state, {a: [(7.0, 7.4)]}, {a: db}.get, {})[a]
    assert f(6.94) <= start <= f(6.95)
    assert f(7.45) <= end <= f(7.46)


def test_edges_never_move_into_a_word(session):
    a = media_ids(session)[0]
    db = levels(-30, (6.92, 6.93, -60), (7.47, 7.48, -60))
    words = {a: [{"w": "ja", "s": f(6.5), "e": f(6.97)},
                 {"w": "me", "s": f(7.42), "e": f(8)}]}
    [(start, end)] = fp.refine(session.state, {a: [(7.0, 7.4)]}, {a: db}.get, words)[a]
    assert f(6.97) <= start <= f(7.0)
    assert f(7.4) <= end <= f(7.42)


def test_without_levels_the_uhm_is_kept_as_found(session):
    a = media_ids(session)[0]
    out = fp.refine(session.state, {a: [(7.0, 7.4)]}, lambda _m: None, {})
    assert out == {a: [(f(7.0), f(7.4))]}


# -- the job -----------------------------------------------------------------------


@pytest.fixture
def ready(tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_FILLED_PAUSE_MODEL", str(tmp_path / "model"))
    monkeypatch.setattr(fp.platform, "system", lambda: "Darwin")
    monkeypatch.setattr(fp.platform, "machine", lambda: "arm64")
    folder = tmp_path / "model"
    folder.mkdir()
    (folder / "model.safetensors").write_bytes(b"weights")
    (folder / fp.RECEIPT).write_text(json.dumps({"revision": fp.REVISION, "bytes": 7}))
    return folder


@pytest.fixture
def listener(monkeypatch):
    """The helper process, replaced: it hears one uhm at 7.0 to 7.3 s in every file."""
    calls = []

    def run(command, _cwd, on_line, _cancel):
        manifest, out = Path(command[-2]), Path(command[-1])
        files = json.loads(manifest.read_text())["files"]
        calls.append(sorted(files))
        on_line('{"progress": 0.5}')
        out.write_text(json.dumps({m: {"events": [[7.0, 7.3]]} for m in files}))
        return 0

    monkeypatch.setattr(fp, "run_process", run)
    return calls


def finish(s: Session, job: str) -> dict:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        item = next(j for j in s.jobs.list() if j["id"] == job)
        if item["state"] in ("completed", "failed", "cancelled"):
            return item
        time.sleep(0.01)
    raise AssertionError("the job did not finish")


def test_listening_adds_candidates_as_one_undo_step(bare, ready, listener):
    before = steps(bare)
    job = finish(bare, bare.filled_pauses_find()[0])
    assert job["state"] == "completed", job["error"]
    assert job["result"]["added"] >= 1
    assert steps(bare) == before + 1
    assert {r["reason"]["key"] for r in store(bare).values()} == {
        "candidate.reason.filler_heard"}
    bare.undo()
    assert store(bare) == {}


def test_a_recording_is_listened_to_once(bare, ready, listener):
    finish(bare, bare.filled_pauses_find()[0])
    finish(bare, bare.filled_pauses_find()[0])
    assert listener == [sorted(media_ids(bare))]


def test_finding_in_the_transcripts_later_keeps_the_heard_uhms(bare, ready, listener):
    finish(bare, bare.filled_pauses_find()[0])
    before = store(bare)
    assert bare.candidates_detect()["dropped"] == 0
    assert store(bare) == before != {}


def test_music_is_not_listened_to(bare, ready, listener):
    a, b = bare.state.tracks
    bare.edit("set_track", {"track_id": b.id, "kind": "music"})
    finish(bare, bare.filled_pauses_find()[0])
    assert listener == [[a.clips[0].media]]


def test_one_unreadable_file_does_not_cost_the_others(bare, ready, monkeypatch):
    a, b = media_ids(bare)

    def run(command, _cwd, _on_line, _cancel):
        Path(command[-1]).write_text(json.dumps(
            {a: {"events": [[7.0, 7.3]]}, b: {"error": "broken"}}))
        return 0

    monkeypatch.setattr(fp, "run_process", run)
    job = finish(bare, bare.filled_pauses_find()[0])
    assert job["state"] == "completed"
    assert job["result"]["added"] >= 1
    assert job["result"]["skipped"] == [bare.state.media_item(b).name]
    assert fp.cached(bare.store, b) is None


def test_a_crashing_helper_fails_the_job_with_its_last_lines(bare, ready, monkeypatch):
    def run(_command, _cwd, on_line, _cancel):
        on_line("out of memory")
        return 1

    monkeypatch.setattr(fp, "run_process", run)
    before = steps(bare)
    job = finish(bare, bare.filled_pauses_find()[0])
    assert job["state"] == "failed"
    assert "out of memory" in job["error"]["text"]
    assert steps(bare) == before


def test_listening_needs_the_model(bare, ready, listener):
    (ready / "model.safetensors").unlink()
    with pytest.raises(local_models.ModelError) as error:
        bare.filled_pauses_find()
    assert error.value.key == "error.filled_pauses.no_model"
    assert listener == []


# -- the model ---------------------------------------------------------------------


@pytest.mark.parametrize("receipt", [
    None, "not json", "[]", json.dumps({"revision": "other", "bytes": 7}),
    json.dumps({"revision": fp.REVISION, "bytes": 8})])
def test_only_a_complete_model_of_this_revision_is_ready(ready, receipt):
    assert fp.status()["ready"]
    if receipt is None:
        (ready / fp.RECEIPT).unlink()
    else:
        (ready / fp.RECEIPT).write_text(receipt)
    assert not fp.status()["ready"]


def test_the_helper_environment_is_pinned(ready):
    command = fp.worker_command("install", str(ready))
    assert command[:3] == ["uv", "run", "--no-project"]
    packages = [command[i + 1] for i, a in enumerate(command) if a == "--with"]
    assert len(packages) >= 4
    assert all("==" in p for p in packages)
    assert len(fp.REVISION) == 40


def test_install_cancellation_reaches_the_helper(ready, monkeypatch):
    class Cancelled:
        cancelled = True

        def __call__(self, *_args):
            pass

    monkeypatch.setattr(fp, "run_process", lambda *_a: -2)
    with pytest.raises(JobCancelledError):
        fp.install(Cancelled())


def test_a_bad_checksum_is_told_in_words(ready, monkeypatch):
    def run(_command, _cwd, on_line, _cancel):
        on_line("ValueError: error.filled_pauses.checksum")
        return 1

    monkeypatch.setattr(fp, "run_process", run)
    with pytest.raises(local_models.ModelError) as error:
        fp.install(lambda *_a: None)
    assert error.value.key == "error.filled_pauses.checksum"


def test_a_download_with_the_wrong_checksum_is_refused_and_removed(tmp_path):
    source = tmp_path / "source"
    source.write_bytes(b"not the model")
    target = tmp_path / "model.part"
    with pytest.raises(ValueError, match="checksum"):
        worker.download(source.as_uri(), target, "0" * 64, lambda _x: None)
    assert not target.exists()
    good = hashlib.sha256(b"not the model").hexdigest()
    worker.download(source.as_uri(), target, good, lambda _x: None)
    assert target.read_bytes() == b"not the model"


def test_windows_join_without_a_seam():
    """Each window's edges come from its neighbour: an uhm across a seam is one event."""
    seconds = 70
    truth = np.zeros(seconds * worker.FPS, dtype=np.float32)
    # Across the seam with the overlap (26 s), and where it would be without one (30 s).
    truth[round(25.8 * worker.FPS):round(26.3 * worker.FPS)] = 1
    truth[round(29.8 * worker.FPS):round(30.3 * worker.FPS)] = 1

    def infer(start: float, length: float) -> np.ndarray:
        p = truth[round(start * worker.FPS):round((start + length) * worker.FPS)].copy()
        p[:25] = p[-25:] = 0  # half a second at each end is unreliable
        return p

    probs = worker.stitch(seconds, infer)
    assert worker.events(probs) == [[25.8, 26.3], [29.8, 30.3]]


def test_events_reach_the_ends_of_the_file():
    probs = np.zeros(worker.FPS, dtype=np.float32)
    probs[:5] = probs[-5:] = 0.9
    assert worker.events(probs) == [[0.0, 0.1], [0.9, 1.0]]


# -- the API -----------------------------------------------------------------------


def test_the_api_reports_installs_and_listens(bare, ready, listener, monkeypatch):
    with TestClient(create_app(bare, FakeEngine())) as client:
        assert client.get("/api/filled-pauses/model").json()["ready"]
        response = client.post("/api/filled-pauses/find")
        assert response.status_code == 202
        assert finish(bare, response.json()["jobs"][0])["state"] == "completed"
        monkeypatch.setattr(fp, "install", lambda _progress: {"ready": True})
        response = client.post("/api/filled-pauses/model/install")
        assert response.status_code == 202
        assert finish(bare, response.json()["job"])["result"] == {"ready": True}
        (ready / fp.RECEIPT).unlink()
        response = client.post("/api/filled-pauses/find")
        assert response.status_code == 400
        assert response.json()["error"]["key"] == "error.filled_pauses.no_model"
