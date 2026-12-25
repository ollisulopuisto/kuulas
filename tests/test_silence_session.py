"""Auto-Silence through the session: options, the preview job, Open all gates."""

import time
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from kuulas.ops import EditError
from kuulas.session import Session

RATE = 48000


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Talk.kuulas")
    yield s
    s.close()


def burst_wav(path: Path, talk, seconds, seed) -> Path:
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(round(seconds * RATE)) * 0.0005
    for a, b in talk:
        lo, hi = round(a * RATE), round(b * RATE)
        x[lo:hi] = rng.standard_normal(hi - lo) * 0.2
    sf.write(path, x.astype(np.float32), RATE, subtype="PCM_16")
    return path


def talkers(session, tmp_path):
    a = burst_wav(tmp_path / "a.wav", [(0.5, 2.0), (4.0, 5.0)], 6.0, seed=1)
    b = burst_wav(tmp_path / "b.wav", [(2.5, 3.5)], 6.0, seed=2)
    session.import_media([str(a), str(b)])


def wait_job(session, job_id, seconds=20):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        job = next(j for j in session.jobs.list() if j["id"] == job_id)
        if job["state"] in ("completed", "failed", "cancelled"):
            return job
        time.sleep(0.02)
    raise AssertionError("job did not finish")


def test_explicit_default_options_give_the_same_clip_ranges_as_none(tmp_path):
    silences = []
    for name, args in (("Plain", {}), ("Explicit", {
            "margin_db": 12, "min_open_s": 0.4, "min_closed_s": 0.3,
            "open_before_s": 0.15, "open_after_s": 0.4, "dominance_db": 6,
            "method": "threshold"})):
        s = Session(tmp_path / f"{name}.kuulas")
        try:
            talkers(s, tmp_path)
            s.command("auto_silence", args)
            silences.append([[c.auto_silence for c in t.clips] for t in s.state.tracks])
        finally:
            s.close()
    assert silences[0] == silences[1]
    assert any(ranges for track in silences[0] for ranges in track)


def test_the_options_change_what_is_closed(session, tmp_path):
    talkers(session, tmp_path)
    session.command("auto_silence", {})
    default = [[c.auto_silence for c in t.clips] for t in session.state.tracks]
    session.command("auto_silence", {"min_closed_s": 3.0})
    assert [[c.auto_silence for c in t.clips] for t in session.state.tracks] != default


def test_a_bad_option_is_refused_and_changes_nothing(session, tmp_path):
    talkers(session, tmp_path)
    steps = len(session.history.nodes())
    with pytest.raises(EditError) as e:
        session.command("auto_silence", {"margin_db": "loud"})
    assert e.value.key == "error.silence.bad_option"
    assert len(session.history.nodes()) == steps


def test_open_gates_clears_the_named_tracks_in_one_undo_step(session, tmp_path):
    talkers(session, tmp_path)
    session.command("auto_silence", {})
    gated = session.state
    assert any(c.auto_silence for t in gated.tracks for c in t.clips)
    a, b = (t.id for t in gated.tracks)
    steps = len(session.history.nodes())
    session.command("open_gates", {"track_ids": [a]})
    assert not any(c.auto_silence for c in session.state.track(a).clips)
    assert [c.auto_silence for c in session.state.track(b).clips] == [
        c.auto_silence for c in gated.track(b).clips]
    assert len(session.history.nodes()) == steps + 1
    session.undo()
    assert session.state == gated


class IdleEngine:
    def __getattr__(self, name):
        raise AssertionError(name)


def test_open_gates_without_names_opens_every_gated_track(session, tmp_path):
    talkers(session, tmp_path)
    session.command("auto_silence", {})
    session.command("open_gates", {})
    assert not any(c.auto_silence for t in session.state.tracks for c in t.clips)


def test_a_flagged_clip_stays_open_through_auto_silence_and_a_trim(session, tmp_path):
    """Un-silencing a clip is a clip property: Auto-Silence run again must not close the
    mic under it again (a trim is covered by the model tests)."""
    talkers(session, tmp_path)
    a = session.state.tracks[0]
    clip = a.clips[0]
    session.command("auto_silence", {})
    session.edit("set_clips_ungated", {"clip_ids": [clip.id], "value": True})
    silence = session.state.track(a.id).clips[0].auto_silence
    assert not silence
    session.command("auto_silence", {})  # re-run: replaces the gate, the flag still wins
    silence = session.state.track(a.id).clips[0].auto_silence
    assert not silence


def test_auto_silence_never_touches_a_mastered_track(session, tmp_path):
    """A mastered clip is finished audio: Auto-Silence measures and gates speech only
    (owner 2026-12-11). The same quiet stretches on a speech track are closed."""
    talkers(session, tmp_path)
    mastered = session.state.tracks[1]
    session.edit("set_track", {"track_id": mastered.id, "kind": "mastered"})
    session.command("auto_silence", {})
    speech, after = session.state.tracks
    assert any(c.auto_silence for c in speech.clips)
    assert after.kind == "mastered"
    assert not any(c.auto_silence for c in after.clips)
