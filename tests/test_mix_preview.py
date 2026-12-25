"""Preview mix (owner, 2026-12-25: "render a selection of the session and hear it with
auto mix and all the goodies"): a range mixed into the project's cache and heard at its
place, apart from the remembered render and the history. The automixer is a fake
script."""

import json
import sys
import textwrap
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from test_automix_session import wait_job
from test_render_listen_api import ListenEngine

from kuulas import automix, messages, mix_preview
from kuulas.server import create_app
from kuulas.session import Session

RATE = 48000
SECONDS = 40
FAKE = textwrap.dedent('''
    import json, os, sys, time
    import numpy as np, soundfile as sf
    argv = sys.argv[1:]
    if "-o" not in argv:
        sys.exit(0)
    out = argv[argv.index("-o") + 1]
    stems = argv[0]
    with open(os.environ["FAKE_LOG"], "a") as f:
        f.write(json.dumps(argv) + "\\n")
    if "--fail" in argv:
        print("boom", flush=True)
        sys.exit(3)
    if "--hang" in argv:
        print("working", flush=True)
        time.sleep(60)
    with open(os.path.join(stems, "tracks.json")) as f:
        frames = json.load(f)["frames"]
    sf.write(out, np.full((frames, 2), 0.25, dtype="float32"), 48000)
''')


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
    rng = np.random.default_rng(1)
    for name in ("Olli", "Maija"):
        audio = (rng.standard_normal(SECONDS * RATE) * 0.1).astype(np.float32)
        sf.write(src / f"{name}.wav", audio, RATE, subtype="PCM_16")
    s.import_media([str(src / "Olli.wav"), str(src / "Maija.wav")])
    yield s
    s.close()


@pytest.fixture
def runs(tmp_path, monkeypatch):
    """The fake automixer as the stored settings; the list of its runs."""
    script = tmp_path / "fake_automixer.py"
    script.write_text(FAKE, encoding="utf-8")
    calls = tmp_path / "calls.jsonl"
    monkeypatch.setenv("FAKE_LOG", str(calls))
    monkeypatch.setenv("KUULAS_AUTOMIXER_FILE", str(tmp_path / "automixer.json"))

    def store(*extra):
        automix.save_settings({"command": [sys.executable, str(script)],
                               "cwd": str(tmp_path), "extra_args": list(extra),
                               "output_dir": str(tmp_path / "mixes")})
    store()

    def read():
        return ([json.loads(x) for x in calls.read_text("utf-8").splitlines()]
                if calls.exists() else [])
    read.store = store
    return read


@pytest.fixture
def client(session, tmp_path):
    engine = ListenEngine(session)
    ui = tmp_path / "ui"
    ui.mkdir()
    with TestClient(create_app(session, engine, language="en", ui_dir=ui)) as c:
        c.engine = engine
        yield c


A, B = 10 * RATE, 20 * RATE


def made(session, a=A, b=B, **params):
    answer = session.mix_preview({"range": [a, b], **params})
    wait_job(session, answer["jobs"][0])
    return answer


def folder(session) -> Path:
    return Path(session.package.path) / "caches" / mix_preview.FOLDER


def waves(session) -> list[Path]:
    return sorted(folder(session).glob("*.wav"))


# -- what is made, and where -----------------------------------------------------------


def test_only_the_range_is_mixed_into_the_cache(session, runs, tmp_path):
    before = len(session.history.nodes())
    assert made(session)["range"] == [A, B]
    [wave] = waves(session)
    assert sf.info(wave).frames == B - A
    assert len(runs()) == 1
    # Nothing beside the project, no undo step, and the remembered mix is not replaced.
    assert not (tmp_path / "mixes").exists()
    assert len(session.history.nodes()) == before
    assert "render" not in session.state.mix_done
    assert session.mix_preview_status() == {
        "available": True, "current": True, "range": [A, B], "asked": [A, B],
        "reason": None}


def test_no_finished_file_and_no_ad_spot_in_a_preview(session, runs):
    made(session, deliver="mp3", ad_spot=2.0, target_lufs=-14)
    [argv] = runs()
    assert not [x for x in argv if x.startswith(("--deliver", "--ad"))]
    assert "-14.0" in argv or "-14" in argv


def test_a_short_range_is_widened_around_its_middle_and_cut_at_the_edges(session):
    rate, length = RATE, SECONDS * RATE
    least = mix_preview.LEAST_S * rate
    a, b = mix_preview.span([A, A + rate], length, rate)
    assert b - a == least
    assert (a + b) // 2 == A + rate // 2
    assert mix_preview.span([0, 10], length, rate) == (0, least)
    assert mix_preview.span([length - 10, length + 99], length, rate) == (
        length - least, length)
    assert mix_preview.span([0, 10], rate, rate) == (0, rate)  # a short edit: all of it


@pytest.mark.parametrize("bad", [None, [5], [9, 3], "x", [1.5, 2.5]])
def test_a_bad_range_is_refused_before_anything_runs(session, runs, bad):
    with pytest.raises(automix.AutomixError) as e:
        session.mix_preview({"range": bad})
    assert e.value.key == "error.automix.bad_range"
    assert runs() == []


def test_a_range_past_the_end_is_refused(session, runs):
    end = SECONDS * RATE
    with pytest.raises(automix.AutomixError):
        session.mix_preview({"range": [end + 5, end + RATE]})
    assert runs() == []


# -- the same thing is not mixed twice -------------------------------------------------


def test_the_same_range_again_is_ready_at_once(session, runs):
    made(session)
    assert session.mix_preview({"range": [A, B]}) == {"jobs": [], "range": [A, B]}
    assert len(runs()) == 1


def test_another_loudness_or_setting_mixes_again(session, runs):
    made(session)
    made(session, target_lufs=-14)
    runs.store("--minimal")
    made(session, target_lufs=-14)
    assert len(runs()) == 3


def test_a_new_preview_takes_the_old_ones_files_away(session, runs):
    made(session)
    [old] = waves(session)
    stranger = Path(session.package.path) / "caches" / "peaks" / "keep.npy"
    stranger.write_bytes(b"x")
    made(session, A, B + RATE)
    [new] = waves(session)
    assert new != old
    assert stranger.exists()
    assert {p.name.split(" preview ")[0] for p in folder(session).iterdir()} == {
        new.name.split(" preview ")[0]}


def test_closing_the_project_leaves_no_preview_behind(tmp_path, session, runs):
    made(session)
    where = folder(session)
    session.close()
    assert list(where.iterdir()) == []


# -- when it no longer matches the edit ------------------------------------------------


def test_only_an_edit_that_is_heard_in_the_range_makes_it_old(session, runs):
    made(session)
    track = session.state.tracks[0]
    clip = track.clips[0].id
    session.edit("split_clip", {"clip_id": clip, "at": 30 * RATE})
    last = session.state.tracks[0].clips[-1].id
    session.edit("set_clip", {"clip_id": last, "gain_db": -6.0})
    assert session.mix_preview_status()["current"] is True
    first = session.state.tracks[0].clips[0].id
    session.edit("set_clip", {"clip_id": first, "gain_db": -6.0})
    status = session.mix_preview_status()
    assert (status["current"], status["reason"]) == (False, "edited")
    session.undo()
    assert session.mix_preview_status()["current"] is True


def test_a_cut_in_a_long_clip_before_the_range_keeps_the_sound_there(session):
    """Splits give new ids and the pieces new edges: neither is heard."""
    before = mix_preview.heard_key(session.state, A, B)
    clip = session.state.tracks[0].clips[0].id
    session.edit("split_clip", {"clip_id": clip, "at": 2 * RATE})
    assert mix_preview.heard_key(session.state, A, B) == before
    session.edit("set_clip", {"clip_id": session.state.tracks[0].clips[0].id,
                              "muted": True})
    assert mix_preview.heard_key(session.state, A, B) == before


def test_a_fade_that_reaches_the_range_from_far_away_is_heard(session):
    clip = session.state.tracks[0].clips[0].id
    keys = [mix_preview.heard_key(session.state, A, B)]
    for seconds in (2, 12, 14):
        session.edit("set_clip", {"clip_id": clip, "fade_in": seconds * RATE})
        keys.append(mix_preview.heard_key(session.state, A, B))
    assert keys[1] == keys[0]
    assert len(set(keys)) == 3


def test_a_file_that_is_gone_is_told(session, runs):
    made(session)
    [wave] = waves(session)
    wave.unlink()
    assert session.mix_preview_status()["reason"] == "missing"


# -- failing and cancelling ------------------------------------------------------------


def test_a_failed_preview_keeps_the_last_good_one(session, runs):
    made(session)
    [wave] = waves(session)
    runs.store("--fail")
    answer = session.mix_preview({"range": [0, A]})
    wait_job(session, answer["jobs"][0], state="failed")
    assert wave.exists()
    assert session.mix_preview_status()["range"] == [A, B]


def test_a_second_run_waits_for_no_one_but_is_refused(session, runs):
    runs.store("--hang")
    first = session.mix_preview({"range": [A, B]})["jobs"][0]
    with pytest.raises(automix.AutomixError) as e:
        session.mix_preview({"range": [0, A]})
    assert e.value.key == "error.mix_preview.busy"
    session.jobs.cancel(first)
    wait_job(session, first, state="cancelled")
    runs.store()
    made(session)


# -- the API and the engine ------------------------------------------------------------


def test_the_mix_plays_at_its_place_and_an_edit_there_ends_it(client, session, runs):
    r = client.post("/api/mix-preview", json={"range": [A, B]})
    assert r.status_code == 202
    wait_job(session, r.json()["jobs"][0])
    r = client.post("/api/mix-preview/listen", json={"on": True})
    assert r.status_code == 200
    preview = r.json()["mix_preview"]
    assert (preview["listening"], preview["range"]) == (True, [A, B])
    # The old banner is about the remembered render, which this is not.
    assert r.json()["render"]["listening"] is False
    project, _ = client.engine.source
    assert project.tracks[0].clips[0].start == A
    track = session.state.tracks[0]
    session.edit("set_track", {"track_id": track.id, "gain_db": -3.0})
    assert client.engine.source is None
    preview = client.get("/api/state").json()["mix_preview"]
    assert (preview["listening"], preview["current"]) == (False, False)


def test_listening_back_to_the_edit(client, session, runs):
    made(session)
    client.post("/api/mix-preview/listen", json={"on": True})
    r = client.post("/api/mix-preview/listen", json={"on": False})
    assert r.json()["mix_preview"]["listening"] is False
    assert r.json()["mix_preview"]["current"] is True


def test_nothing_or_an_old_one_is_refused_in_words(client, session, runs):
    r = client.post("/api/mix-preview/listen", json={"on": True})
    assert r.status_code == 409
    assert r.json()["error"]["key"] == "error.mix_preview.none"
    made(session)
    track = session.state.tracks[0]
    session.edit("set_track", {"track_id": track.id, "gain_db": -3.0})
    r = client.post("/api/mix-preview/listen", json={"on": True})
    assert r.json()["error"]["key"] == "error.mix_preview.stale"
