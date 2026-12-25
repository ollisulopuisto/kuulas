"""What an edit touches (WP19a, rewritten by WP83: sync never moves anything) and
free-vs-drift sync states (R51), through the Session.

Scenes are numbered as in the storyboard (docs/ui-sketches.html). Tracks:
A (Anna), V (Ville), Z (Zoom, the group's main), M (music, in no group).
"""

import threading

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from kuulas import ops, sync_state
from kuulas.model import Clip
from kuulas.server import create_app
from kuulas.session import Session

RATE = 48000
SEC = 10  # seconds of each recording


def _wav(path, seed):
    rng = np.random.default_rng(seed)
    sf.write(path, (rng.standard_normal(SEC * RATE) * 0.1).astype(np.float32), RATE,
             subtype="PCM_16")
    return str(path)


@pytest.fixture
def s(tmp_path):
    session = Session(tmp_path / "Talk.kuulas")
    paths = [_wav(tmp_path / f"{n}.wav", i) for i, n in enumerate(("a", "v", "z", "m"))]
    session.import_media(paths[:3])
    session.import_media(paths[3:])  # a second import: music has a clock of its own
    p = session.state
    ids = [t.id for t in p.tracks]
    names = dict(zip(("A", "V", "Z", "M"), ids, strict=True))
    session.names = names
    session.clip_of = {k: p.track(v).clips[0].id for k, v in names.items()}
    # Rename the tracks to the short ids by looking them up; keep the real ids.
    main = session.clip_of["Z"]
    session.edit("mark_in_sync", {"clip_ids": [session.clip_of[k] for k in "AVZ"],
                                  "main": main, "group_id": "g"})
    session.edit("set_track", {"track_id": names["M"], "kind": "music"})
    yield session
    session.close()


def clips_on(s, key):
    return s.state.track(s.names[key]).clips


def span(s, key):
    cs = clips_on(s, key)
    return [(c.start, c.end) for c in cs]


GAP = (4 * RATE, 5 * RATE + RATE // 5)  # 1.2 s


def drifting(s):
    """The clips in undecided drift, in timeline order; free ones are not."""
    return [d for d in s.sync_overview() if d["state"] == "drift"]


def test_scene1_range_cut_acts_on_the_tracks_it_names_and_shows_drift(s):
    s.edit("cut_range", {"start": GAP[0], "end": GAP[1], "track_ids": [s.names["A"]]})
    cut = GAP[1] - GAP[0]
    assert clips_on(s, "V")[-1].end == SEC * RATE  # sync is not a scope
    late = clips_on(s, "A")[-1]
    state = s.sync_state(late.id)
    assert (state.state, state.offset) == ("drift", -cut)
    assert [d["clip_id"] for d in drifting(s)] == [late.id]
    cause = s.sync_cause(late.id)
    assert cause["op"] == "cut_range"
    assert cause["track_id"] == s.names["A"]


def test_scene2_a_range_cut_with_no_tracks_cuts_all_tracks(s):
    s.edit("cut_range", {"start": GAP[0], "end": GAP[1]})
    cut = GAP[1] - GAP[0]
    for k in "AVZM":
        assert clips_on(s, k)[-1].end == SEC * RATE - cut
    assert drifting(s) == []


def test_scene3_gain_on_chosen_clips_touches_exactly_those(s):
    chosen = [s.clip_of["A"], s.clip_of["M"]]
    s.edit("adjust_clip_gain", {"clip_ids": chosen, "delta_db": 2.0})
    gains = {k: clips_on(s, k)[0].gain_db for k in "AVZM"}
    assert gains == {"A": 2.0, "V": 0.0, "Z": 0.0, "M": 2.0}


def test_scene4_nudging_one_clip_never_moves_its_sync_partners(s):
    a = s.clip_of["A"]
    s.edit("nudge_clips", {"clip_ids": [a], "delta": 2400})
    assert clips_on(s, "V")[0].start == 0
    assert [(d["clip_id"], d["offset"]) for d in drifting(s)] == [(a, 2400)]


def test_scene4_an_explicit_group_nudges_together_and_stays_in_sync(s):
    ids = [s.clip_of[k] for k in "AVZ"]
    s.edit("group_clips", {"clip_ids": ids})
    s.edit("nudge_clips", {"clip_ids": [ids[0]], "delta": 2400})
    assert [clips_on(s, k)[0].start for k in "AVZ"] == [2400] * 3
    assert clips_on(s, "M")[0].start == 0
    assert drifting(s) == []


def test_scene5_backspace_leaves_a_gap_and_shifts_nothing(s):
    s.edit("split_clips", {"at": GAP[0], "clip_ids": [s.clip_of["A"]]})
    s.edit("split_clips", {"at": GAP[1], "clip_ids": [clips_on(s, "A")[1].id]})
    cough = clips_on(s, "A")[1].id
    before = span(s, "V"), span(s, "Z")
    s.edit("delete_clips", {"clip_ids": [cough]})
    assert (span(s, "V"), span(s, "Z")) == before
    assert span(s, "A") == [(0, GAP[0]), (GAP[1], SEC * RATE)]
    assert drifting(s) == []


def test_scene6_resync_then_close_gap_equals_the_group_wide_cut(s):
    cut = GAP[1] - GAP[0]
    s.edit("cut_range", {"start": GAP[0], "end": GAP[1], "track_ids": [s.names["A"]]})
    s.command("resync_from", {"frame": GAP[0]})
    assert s.last_resync["resynced"] == 1
    assert drifting(s) == []
    # Anna is back, with the hole where her cut was.
    assert span(s, "A")[-1] == (GAP[1], SEC * RATE)
    s.edit("ripple_delete", {"start": GAP[0], "end": GAP[1],
                             "track_ids": [s.names[k] for k in "AVZ"]})
    after = {k: span(s, k) for k in "AVZ"}
    joined = [(0, GAP[0]), (GAP[0], SEC * RATE - cut)]
    assert after["A"] == after["V"] == after["Z"] == joined


def test_scene6_reference_equals_scene1(s, tmp_path):
    """The same project cut group-wide in one go gives the same clips."""
    other = Session(tmp_path / "Other.kuulas")
    try:
        other.import_media([str(tmp_path / f"{n}.wav") for n in ("a", "v", "z", "m")])
        ids = [t.id for t in other.state.tracks]
        clips = [other.state.track(i).clips[0].id for i in ids]
        other.edit("mark_in_sync", {"clip_ids": clips[:3], "main": clips[2]})
        other.edit("cut_range", {"start": GAP[0], "end": GAP[1], "track_ids": ids[:3]})
        group_wide = [[(c.start, c.end, c.offset) for c in other.state.track(i).clips]
                      for i in ids[:3]]
    finally:
        other.close()
    s.edit("cut_range", {"start": GAP[0], "end": GAP[1], "track_ids": [s.names["A"]]})
    s.command("resync_from", {"frame": GAP[0]})
    s.edit("ripple_delete", {"start": GAP[0], "end": GAP[1],
                             "track_ids": [s.names[k] for k in "AVZ"]})
    mine = [[(c.start, c.end, c.offset) for c in clips_on(s, k)] for k in "AVZ"]
    assert mine == group_wide


def test_ripple_trim_shifts_only_the_tracks_it_is_given(s):
    a = s.clip_of["A"]
    s.edit("split_clips", {"at": 4 * RATE, "clip_ids": [a]})
    first = clips_on(s, "A")[0].id
    s.edit("ripple_trim", {"clip_id": first, "edge": "end", "frame": 3 * RATE,
                           "track_ids": [s.names["A"]]})
    assert clips_on(s, "V")[0].end == SEC * RATE
    assert clips_on(s, "A")[-1].start == 3 * RATE


def test_ripple_trim_with_no_tracks_keeps_every_track_together(s):
    for k in "AVZ":
        s.edit("split_clips", {"at": 4 * RATE, "clip_ids": [s.clip_of[k]]})
    first = clips_on(s, "A")[0].id
    s.edit("ripple_trim", {"clip_id": first, "edge": "end", "frame": 3 * RATE})
    assert [clips_on(s, k)[-1].end for k in "AVZ"] == [SEC * RATE - RATE] * 3


def test_cut_words_cuts_the_given_tracks_or_all(s):
    rows = []
    for k in "AVZ":
        media = s.state.track(s.names[k]).clips[0].media
        rows.append(media)
    words = [{"w": "one", "s": 1.0, "e": 1.4, "p": 0.9},
             {"w": "two", "s": 4.0, "e": 5.2, "p": 0.9},
             {"w": "three", "s": 6.0, "e": 6.4, "p": 0.9}]
    s.set_transcript(rows[0], words, "t")
    idx = next(i for i, w in enumerate(s.timeline_words()) if w["w"] == "two")
    s.command("cut_words", {"indices": [idx], "track_ids": [s.names["A"]]})
    assert clips_on(s, "V")[-1].end == SEC * RATE  # only Anna's track was cut
    assert [d["track_id"] for d in drifting(s)] == [s.names["A"]]
    s.undo()
    s.command("cut_words", {"indices": [idx]})
    assert clips_on(s, "V")[-1].end == clips_on(s, "A")[-1].end < SEC * RATE
    assert clips_on(s, "M")[-1].end == clips_on(s, "A")[-1].end
    assert drifting(s) == []


# -- R51: free vs drift ----------------------------------------------------------


def drifted(s):
    a = s.clip_of["A"]
    s.edit("nudge_clips", {"clip_ids": [a], "delta": 14400})  # +300 ms
    return a


def test_u_toggles_free_and_a_free_clip_never_shows_drift(s):
    a = drifted(s)
    assert s.sync_state(a).state == "drift"
    s.edit("set_free", {"clip_ids": [a]})
    st = s.sync_state(a)
    assert (st.state, st.offset) == ("free", 14400)  # "+300 ms · free"
    assert drifting(s) == []
    s.edit("set_free", {"clip_ids": [a]})  # U again re-links it
    assert s.sync_state(a).state == "drift"


def test_pieces_split_from_a_free_clip_stay_free(s):
    a = s.clip_of["A"]
    s.edit("set_free", {"clip_ids": [a]})
    s.edit("split_clips", {"at": 5 * RATE, "clip_ids": [a]})
    assert all(c.free for c in clips_on(s, "A"))


def test_resync_skips_free_clips_and_says_so(s):
    a, v = s.clip_of["A"], s.clip_of["V"]
    s.edit("nudge_clips", {"clip_ids": [a], "delta": 14400})
    s.edit("nudge_clips", {"clip_ids": [v], "delta": 4800})
    s.edit("set_free", {"clip_ids": [v]})
    s.command("resync_from", {"frame": 0})
    assert s.last_resync["resynced"] == 1
    assert s.last_resync["skipped"] == 1
    assert s.last_resync["message"].startswith("Synced 1 clip to ")
    assert s.last_resync["message"].endswith("skipped 1 free")
    assert clips_on(s, "A")[0].start == 0
    assert clips_on(s, "V")[0].start == 4800  # free: left alone


def test_nothing_resyncs_by_itself(s):
    a = drifted(s)
    s.edit("adjust_clip_gain", {"clip_ids": [a], "delta_db": 1.0})
    assert clips_on(s, "A")[0].start == 14400


def test_drift_is_in_timeline_order_and_has_a_cause(s):
    s.edit("nudge_clips", {"clip_ids": [s.clip_of["V"]], "delta": 2400})
    s.edit("nudge_clips", {"clip_ids": [s.clip_of["A"]], "delta": 4800})
    rows = drifting(s)
    assert [r["track_id"] for r in rows] == [s.names["V"], s.names["A"]]
    assert [r["offset"] for r in rows] == [2400, 4800]
    assert s.sync_cause(rows[0]["clip_id"])["op"] == "nudge_clips"


def test_the_free_flag_round_trips_and_is_not_written_when_off(s):
    c = clips_on(s, "A")[0]
    assert "free" not in c.to_dict()
    p = ops.set_free(s.state, [c.id], True)
    d = p.clip(c.id).to_dict()
    assert d["free"] is True
    assert Clip.from_dict(d).free is True


def test_the_page_can_read_drift_and_sync(s, tmp_path):
    class NoEngine:
        def status(self):
            return {"playing": False, "position": 0, "until": None, "notices": []}

    ui = tmp_path / "ui"
    ui.mkdir()
    with TestClient(create_app(s, NoEngine(), language="en", ui_dir=ui)) as c:
        assert c.get("/api/group-editing").status_code == 404  # retired (WP83)
        a = s.clip_of["A"]
        s.edit("nudge_clips", {"clip_ids": [a], "delta": 2400})
        rows = c.get("/api/sync").json()["clips"]
        assert [(r["clip_id"], r["state"], r["offset"]) for r in rows] == [
            (a, "drift", 2400)]
        r = c.post("/api/command", json={"name": "resync", "args": {"clip_ids": [a]}})
        assert r.json()["resync"]["resynced"] == 1
        assert c.get("/api/sync").json()["clips"] == []
        s.edit("nudge_clips", {"clip_ids": [a], "delta": 2400})
        s.edit("set_free", {"clip_ids": [a]})
        sync = c.get("/api/sync").json()["clips"]
        assert [(r["clip_id"], r["state"], r["offset"]) for r in sync] == [
            (a, "free", 2400)]
        # A free clip is not drifting, so it has no cause.
        assert c.get(f"/api/sync-cause/{a}").json() == {"cause": None}


def test_sync_overview_lists_drift_and_free_clips_for_the_badges(s):
    a, v = s.clip_of["A"], s.clip_of["V"]
    s.edit("nudge_clips", {"clip_ids": [a], "delta": 14400})
    s.edit("nudge_clips", {"clip_ids": [v], "delta": 4800})
    s.edit("set_free", {"clip_ids": [v]})
    rows = {r["clip_id"]: (r["state"], r["offset"]) for r in s.sync_overview()}
    assert rows == {a: ("drift", 14400), v: ("free", 4800)}
    # The same head asked twice is the same answer (memoized on the edit state).
    assert s.sync_overview() == s.sync_overview()


def test_an_edit_does_not_wait_for_the_sync_badges(s, monkeypatch):
    # The page asks for them after every edit, and in a long episode they took a second
    # with the session locked: the next cut waited for that (2026-12-25).
    started, release, gave_up = threading.Event(), threading.Event(), []
    real = sync_state.overview

    def held(project):
        started.set()
        if not release.wait(30):
            gave_up.append(True)
        return real(project)

    monkeypatch.setattr(sync_state, "overview", held)
    badges = threading.Thread(target=s.sync_overview)
    badges.start()
    assert started.wait(30)
    s.edit("nudge_clips", {"clip_ids": [s.clip_of["A"]], "delta": 14400})
    release.set()
    badges.join(30)
    assert not gave_up
    # The late answer was of the old state, and is not served for the new one.
    assert [r["offset"] for r in s.sync_overview()] == [14400]
