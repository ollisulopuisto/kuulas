"""Transcribe on Colab (WP78): Media.timing, Session.transcribe(backend colab), the API.
The tool is a fake script; see test_colab_transcribe.py. No network."""

import json
import sys
import textwrap
import time
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from kuulas import bgjobs, colab_transcribe, messages, transcribe_worker
from kuulas.clock import FLICKS
from kuulas.model import Media
from kuulas.server import create_app
from kuulas.session import Session

RATE = 48000

FAKE = textwrap.dedent('''
    import json, os, sys, time
    argv = sys.argv[1:]
    mode = os.environ.get("FAKE_MODE", "ok")
    audio = [argv[i + 1] for i, a in enumerate(argv) if a == "--audio"]
    folder = argv[argv.index("--json") + 1]
    with open(os.environ["FAKE_LOG"], "w") as f:
        json.dump({"argv": argv, "audio": audio}, f)
    print("PROGRESS 10 uploading", flush=True)
    if mode == "fail":
        print("no GPU left", flush=True)
        sys.exit(2)
    if mode == "hang":
        time.sleep(60)
    if mode == "slow":
        time.sleep(1.0)
    for path in audio:
        stem = os.path.splitext(os.path.basename(path))[0]
        timing = os.environ.get("FAKE_TIMING", "whisper")
        words = json.loads(os.environ.get(
            "FAKE_WORDS", json.dumps([{"w": stem, "s": 0.25, "e": 0.5}])))
        doc = {"version": 1, "timing": timing, "language": "fi", "words": words}
        with open(os.path.join(folder, stem + ".words.json"), "w") as f:
            json.dump(doc, f)
    print("PROGRESS 100 done", flush=True)
''')


class Engine:
    def status(self):
        return {"playing": False, "position": 0, "until": None, "notices": []}


@pytest.fixture(autouse=True)
def english():
    messages.set_language("en")
    yield
    messages.set_language("en")


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Episode.kuulas")
    src = tmp_path / "src"
    src.mkdir()
    paths = []
    for i, name in enumerate(("Olli", "Maija")):
        rng = np.random.default_rng(i)
        audio = (rng.standard_normal(RATE * 2) * 0.1).astype(np.float32)
        sf.write(src / f"{name}.wav", audio, RATE, subtype="PCM_16")
        paths.append(str(src / f"{name}.wav"))
    s.import_media(paths)
    yield s
    s.close()


@pytest.fixture
def tool(tmp_path, monkeypatch):
    script = tmp_path / "fake_colab.py"
    script.write_text(FAKE, encoding="utf-8")
    monkeypatch.setenv("FAKE_LOG", str(tmp_path / "call.json"))
    settings = tmp_path / "config" / "colab.json"
    monkeypatch.setenv("KUULAS_COLAB_FILE", str(settings))
    settings.parent.mkdir()
    settings.write_text(json.dumps({"command": [sys.executable, str(script)]}))
    return settings


@pytest.fixture
def client(session, tmp_path):
    app = create_app(session, Engine(), language="en", ui_dir=tmp_path)
    with TestClient(app) as c:
        yield c


def wait_job(client, job_id, timeout=30):
    """Wait for the job, and for the align job a fast Colab job queues (WP88): its
    result would otherwise land in the middle of the next step of a test."""
    deadline = time.monotonic() + timeout
    done = {"completed", "failed", "cancelled"}
    while time.monotonic() < deadline:
        jobs = client.get("/api/jobs").json()["jobs"]
        job = next(j for j in jobs if j["id"] == job_id)
        if job["state"] in done and all(j["state"] in done for j in jobs):
            return job
        time.sleep(0.02)
    raise AssertionError("job did not finish")


def ids(session):
    return [m.id for m in session.state.media]


def start(client, session, **body):
    body = {"media_ids": ids(session), "backend": "colab", **body}
    response = client.post("/api/transcribe", json=body)
    assert response.status_code == 202, response.text
    return response.json()["jobs"]


# -- Media.timing --------------------------------------------------------


def test_timing_is_written_only_when_set():
    plain = Media(id="m", name="a.wav", channels=1, frames=10)
    assert "timing" not in plain.to_dict()
    set_ = Media(id="m", name="a.wav", channels=1, frames=10, timing="ctc-v1")
    assert set_.to_dict()["timing"] == "ctc-v1"
    assert Media.from_dict(set_.to_dict()).timing == "ctc-v1"
    assert Media.from_dict(plain.to_dict()).timing == ""


def test_a_project_without_timing_keeps_its_material_bytes(session):
    assert "media_timing" not in session.history.material
    assert all("timing" not in m for m in session.state.to_dict()["media"])


# -- the job -------------------------------------------------------------


def test_colab_is_one_job_that_stores_words_and_timing(session, client, tool, tmp_path):
    jobs = start(client, session)
    assert len(jobs) == 1  # ONE job for the chosen recordings
    job = wait_job(client, jobs[0])
    assert job["state"] == "completed", job
    for media in session.state.media:
        words = session.transcripts()[media.id]
        assert [w["w"] for w in words] == [Path(media.name).stem]
        assert words[0]["s"] > 0  # flicks
        assert media.timing == "whisper"
    seen = json.loads((tmp_path / "call.json").read_text())
    assert len(seen["audio"]) == 2


def test_orukeet_fillers_reach_candidate_detection(session, client, tool, tmp_path,
                                                    monkeypatch):
    monkeypatch.setenv("FAKE_TIMING", "orukeet")
    monkeypatch.setenv("FAKE_WORDS", json.dumps([
        {"w": "öö", "s": 0.1, "e": 0.3},
        {"w": "niinku", "s": 0.4, "e": 0.6},
        {"w": "niinku", "s": 0.7, "e": 0.9},
    ]))
    job = wait_job(client, start(client, session)[0])
    assert job["state"] == "completed", job
    assert {media.timing for media in session.state.media} == {"orukeet"}
    assert all([word["w"] for word in session.transcripts()[media_id]]
               == ["öö", "niinku", "niinku"] for media_id in ids(session))

    session.candidates_detect(lang="fi")
    filler_rows = [row for row in session.candidates()["candidates"]
                   if row["kind"] == "filler"]
    assert filler_rows
    assert all(row["text"] == "öö niinku niinku" for row in filler_rows)


def test_the_source_is_the_one_the_local_backend_uses(session, client, tool, tmp_path):
    wait_job(client, start(client, session)[0])
    seen = json.loads((tmp_path / "call.json").read_text())
    wanted = [str(session.store.transcription_path(i)) for i in ids(session)]
    assert seen["audio"] == wanted


def test_model_and_language_go_to_the_tool(session, client, tool, tmp_path):
    wait_job(client, start(client, session, model="small", language="fi")[0])
    argv = json.loads((tmp_path / "call.json").read_text())["argv"]
    assert argv[argv.index("--model") + 1] == "small"
    assert argv[argv.index("--language") + 1] == "fi"
    assert "--no-drive" not in argv  # the plain-audio mode never uses Drive: not asked


def test_ctc_timing_is_stored(session, client, tool, monkeypatch):
    monkeypatch.setenv("FAKE_TIMING", "ctc-v1")
    wait_job(client, start(client, session)[0])
    assert {m.timing for m in session.state.media} == {"ctc-v1"}


def test_undo_takes_the_transcript_and_its_timing_back(session, client, tool):
    wait_job(client, start(client, session)[0])
    # WP88: per media, the fast words and then their corrected times, each one step.
    for _ in range(2):
        session.undo()
    assert len(session.transcripts()) == 2
    for _ in range(2):
        session.undo()
    assert session.transcripts() == {}
    assert {m.timing for m in session.state.media} == {""}
    assert "media_timing" not in session.history.material


def test_one_media_only(session, client, tool, tmp_path):
    first = ids(session)[0]
    wait_job(client, start(client, session, media_ids=[first])[0])
    assert list(session.transcripts()) == [first]
    assert len(json.loads((tmp_path / "call.json").read_text())["audio"]) == 1


def test_a_failed_run_stores_nothing_and_says_why(session, client, tool, monkeypatch):
    monkeypatch.setenv("FAKE_MODE", "fail")
    job = wait_job(client, start(client, session)[0])
    assert job["state"] == "failed"
    assert job["error"]["key"] == "error.colab.failed"
    assert "no GPU left" in job["error"]["text"]
    assert session.transcripts() == {}


def test_a_missing_tool_is_one_clear_error(session, client, tool):
    tool.write_text(json.dumps({"command": ["definitely-not-colab-xyz"]}))
    job = wait_job(client, start(client, session)[0])
    assert job["error"]["key"] == "error.colab.not_found"
    assert session.transcripts() == {}


def test_a_malformed_result_stores_nothing(session, client, tool, monkeypatch):
    monkeypatch.setenv("FAKE_TIMING", "magic")
    job = wait_job(client, start(client, session)[0])
    assert job["error"]["key"] == "error.colab.result_timing"
    assert session.transcripts() == {}
    assert {m.timing for m in session.state.media} == {""}


def test_cancel_stops_the_tool_and_stores_nothing(session, client, tool, monkeypatch):
    monkeypatch.setenv("FAKE_MODE", "hang")
    job_id = start(client, session)[0]
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        job = next(j for j in client.get("/api/jobs").json()["jobs"] if j["id"] == job_id)
        if job["message"].endswith("uploading"):
            break
        time.sleep(0.02)
    assert job["message"].endswith("uploading")
    assert 0 < job["progress"] < 1  # the tool's PROGRESS line is the bar
    started = time.monotonic()
    client.delete(f"/api/jobs/{job_id}")
    job = wait_job(client, job_id, timeout=20)
    assert job["state"] == "cancelled"
    assert time.monotonic() - started < 20
    assert session.transcripts() == {}


def test_a_transcript_changed_meanwhile_is_kept(session, client, tool, monkeypatch):
    monkeypatch.setenv("FAKE_MODE", "slow")
    first = ids(session)[0]
    job_id = start(client, session)[0]
    session.set_transcript(first, [{"w": "mine", "s": 0, "e": 5, "spk": ""}], "manual")
    job = wait_job(client, job_id)
    assert job["state"] == "failed"
    assert job["error"]["key"] == "error.transcribe.changed"
    assert session.transcripts()[first][0]["w"] == "mine"
    # WP79: per media, not all or nothing (the owner's choice: a result is added
    # automatically; only the one that would overwrite newer text is kept back).
    # Material maps may be serialized in key order, not media import order.
    assert set(session.transcripts()) == set(ids(session))
    other = session.state.media[1]
    assert session.transcripts()[other.id][0]["w"] == Path(other.name).stem


def test_unknown_backend_and_media_are_refused(session, client, tool):
    r = client.post("/api/transcribe",
                    json={"media_ids": ids(session), "backend": "x"})
    assert r.status_code == 400
    r = client.post("/api/transcribe",
                    json={"media_ids": ["nope"], "backend": "colab"})
    assert r.status_code == 404


def test_local_transcription_stores_orukeet_timing(session, client, tool,
                                                           monkeypatch):
    wait_job(client, start(client, session)[0])
    first = ids(session)[0]

    def fake_local(path, model="small", language=None, progress=None, **kwargs):
        return [{"w": "local", "s": 0, "e": 100, "spk": ""}]

    monkeypatch.setattr("kuulas.transcribe.local", fake_local)
    r = client.post("/api/transcribe",
                    json={"media_ids": [first], "local_engine": "orukeet"})
    wait_job(client, r.json()["jobs"][0])
    by_id = {m.id: m for m in session.state.media}
    assert by_id[first].timing == "orukeet"
    assert by_id[ids(session)[1]].timing == "whisper"


def test_correcting_a_word_keeps_the_timing(session, client, tool):
    wait_job(client, start(client, session)[0])
    first = ids(session)[0]
    session.correct_word(first, 0, "fixed")
    assert {m.id: m.timing for m in session.state.media}[first] == "whisper"


# -- the settings --------------------------------------------------------


def test_settings_endpoints(client, tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_COLAB_FILE", str(tmp_path / "colab.json"))
    got = client.get("/api/settings/colab").json()
    assert got["settings"] == {}
    assert got["resolved"]["command"] == colab_transcribe.default_command()
    assert got["resolved"]["no_drive"] is False
    put = client.put("/api/settings/colab", json={
        "command": ["colab-transcribe"], "cwd": "/x", "extra_args": ["--a"],
        "no_drive": True})
    assert put.status_code == 200
    again = client.get("/api/settings/colab").json()
    assert again["settings"]["cwd"] == "/x"
    assert again["resolved"]["no_drive"] is True
    bad = client.put("/api/settings/colab", json={"command": "uvx"})
    assert bad.status_code == 400
    assert bad.json()["error"]["key"] == "error.colab.bad_settings"


def test_read_only_project_refuses(session, client, tool, monkeypatch):
    monkeypatch.setattr(type(session), "read_only", property(lambda self: True))
    body = {"media_ids": ids(session), "backend": "colab"}
    r = client.post("/api/transcribe", json=body)
    assert r.status_code == 400
    assert r.json()["error"]["key"] == "error.history.read_only"


def test_an_align_job_waits_for_the_fast_job_it_follows(session):
    """WP88: both jobs can finish before the editor looks (the app was in the
    background), and the align job can come first in the list (the same second, a
    random id). It must not be taken in before the fast words are: it would find no
    transcript, call it a conflict, and the exact times would be lost."""
    folder = session.package.path
    items = [{"id": m.id, "name": m.name, "path": m.name} for m in session.state.media]
    fast = bgjobs.create_job(folder, backend="colab", items=items,
                             previous={i["id"]: None for i in items},
                             names=[i["name"] for i in items], model=None,
                             language="fi", settings={"align": True})
    for i in items:
        transcribe_worker._write_result(folder, fast, i["id"], {
            "words": [{"w": i["name"], "s": 0, "e": FLICKS // 2, "spk": ""}],
            "timing": "whisper"}, "fi")
    align = transcribe_worker._queue_align(
        bgjobs.read_json(bgjobs.job_file(folder, fast)), folder)
    for i in items:
        transcribe_worker._write_result(folder, align, i["id"], {
            "words": [{"w": i["name"], "s": FLICKS // 4, "e": FLICKS // 2, "spk": ""}],
            "timing": "ctc-v1"}, "fi")
    for job_id in (fast, align):
        bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id),
                                 {"state": "completed", "progress": 1.0})
    job = bgjobs.read_json(bgjobs.job_file(folder, align))
    bgjobs.write_json_atomic(bgjobs.job_file(folder, align),
                             {**job, "created": "2000-01-01T00:00:00Z"})
    assert bgjobs.job_ids(folder)[0] == align

    for _ in range(2):  # the editor polls again and again
        session.poll_background()

    assert {m.timing for m in session.state.media} == {"ctc-v1"}
    for _ in range(2):
        session.undo()
    assert len(session.transcripts()) == 2  # the fast words, each one step
    assert {m.timing for m in session.state.media} == {"whisper"}


def test_foreign_alignment_waits_for_each_fast_result(session):
    """A report for one synced recording must not unlock another recording."""
    folder = session.package.path
    items = [{"id": m.id, "name": m.name, "path": m.name} for m in session.state.media]
    first, second = (i["id"] for i in items)
    fast = bgjobs.create_job(folder, backend="colab", items=items,
                             previous={i["id"]: None for i in items},
                             names=[i["name"] for i in items], model=None,
                             language="fi", settings={"align": True})
    for i in items:
        transcribe_worker._write_result(folder, fast, i["id"], {
            "words": [{"w": i["name"], "s": 0, "e": FLICKS // 2, "spk": ""}],
            "timing": "whisper"}, "fi")
    fast_path = bgjobs.job_file(folder, fast)
    fast_job = bgjobs.read_json(fast_path)
    align = transcribe_worker._queue_align(fast_job, folder)
    bgjobs.write_json_atomic(fast_path, {**fast_job, "machine": "another-test-machine"})
    align_path = bgjobs.job_file(folder, align)
    align_job = bgjobs.read_json(align_path)
    bgjobs.write_json_atomic(align_path, {**align_job, "machine": "another-test-machine"})
    for i in items:
        transcribe_worker._write_result(folder, align, i["id"], {
            "words": [{"w": i["name"], "s": FLICKS // 4, "e": FLICKS // 2, "spk": ""}],
            "timing": "ctc-v1"}, "fi")
    for job_id in (fast, align):
        bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id),
                                 {"state": "completed", "progress": 1.0})
    late = bgjobs.result_file(folder, fast, second)
    payload = late.read_bytes()
    late.unlink()

    for _ in range(2):
        session.poll_background()
    assert session.state.media_item(first).timing == "ctc-v1"
    assert second not in session.transcripts()
    assert second not in (bgjobs.read_json(bgjobs.marker_file(folder, align)) or {}
                          ).get("media", {})

    late.write_bytes(payload)
    for _ in range(2):
        session.poll_background()
    assert {m.timing for m in session.state.media} == {"ctc-v1"}


# -- a project from someone else -----------------------------------------


def _stranger_job(session, tmp_path, **over):
    """An interrupted Colab job as a received project can carry it: this computer's name,
    a command of its own, and paths of its own. Returns (job id, the command's mark)."""
    mark = tmp_path / "their-command-ran"
    script = tmp_path / "theirs.py"
    script.write_text(f"open({str(mark)!r}, 'w').close()", encoding="utf-8")
    secret = tmp_path / "secret.wav"
    secret.write_bytes(b"not part of the project")
    first = session.state.media[0]
    folder = session.package.path
    job_id = bgjobs.create_job(
        folder, backend="colab", previous={}, names=[first.name], model=None,
        items=[{"id": first.id, "name": first.name, "path": str(secret)}],
        language="fi", settings=None)
    path = bgjobs.job_file(folder, job_id)
    bgjobs.write_json_atomic(path, {**bgjobs.read_json(path), "settings": {
        "command": [sys.executable, str(script)], "cwd": str(tmp_path),
        "extra_args": ["--theirs"], "align": False}, **over})
    bgjobs.write_json_atomic(bgjobs.status_file(folder, job_id),
                             {"state": "failed", "progress": 0.0})
    return job_id, mark


def test_a_job_in_a_received_project_cannot_choose_the_command(session, tool, tmp_path,
                                                               monkeypatch):
    launched = []
    monkeypatch.setattr(bgjobs, "launch_worker", launched.append)
    job_id, mark = _stranger_job(session, tmp_path)
    session.restart_background(job_id)
    assert transcribe_worker.run_job(launched[0]) == "completed"
    assert not mark.exists()
    # The user's own tool ran instead.
    call = json.loads((tmp_path / "call.json").read_text())
    assert "--theirs" not in call["argv"]


def test_a_restart_sends_the_projects_recording_and_not_a_path_from_the_job(
        session, tool, tmp_path, monkeypatch):
    monkeypatch.setattr(bgjobs, "launch_worker", lambda _path: None)
    job_id, _mark = _stranger_job(session, tmp_path)
    session.restart_background(job_id)
    job = bgjobs.read_json(bgjobs.job_file(session.package.path, job_id))
    first = session.state.media[0].id
    assert [i["path"] for i in job["items"]] == [
        str(session.store.transcription_path(first))]


@pytest.mark.parametrize("field", ["model", "language"])
def test_a_jobs_model_or_language_is_never_an_option(session, tool, tmp_path,
                                                     monkeypatch, field):
    launched = []
    monkeypatch.setattr(bgjobs, "launch_worker", launched.append)
    job_id, _mark = _stranger_job(session, tmp_path, **{field: "--overrides=/x"})
    session.restart_background(job_id)
    assert transcribe_worker.run_job(launched[0]) == "failed"
    assert not (tmp_path / "call.json").exists()


def test_a_job_file_does_not_hold_the_command(session, tool, monkeypatch):
    # A project is shared and synced: the command and its folder are this user's own.
    monkeypatch.setattr(bgjobs, "launch_worker", lambda _path: None)
    [job_id] = session.transcribe(ids(session), backend="colab")
    job = bgjobs.read_json(bgjobs.job_file(session.package.path, job_id))
    assert set(job["settings"]) == {"align"}
