"""Every take can be found and put back at any time (WP12e, ground rule 17, BUGS #82): the
Material list shows it, used or not, and putting it back never replaces anything."""

import json

import pytest
from test_record_session import (
    RATE,
    api,
    offline,
    recording_status,
    recordings,
    session,  # noqa: F401 - the fixture
    write_take,
)

from kuulas import record_take as rt
from kuulas.record_session import RecordError


def take(session, name="Take 1", at=2 * RATE, **kw):  # noqa: F811
    write_take(recordings(session), name,
               plan=rt.TakePlan(name, at=at, track_id=None, track_name="Olli", channel=1),
               **kw)


def rows(session, tmp_path, rs):  # noqa: F811
    with api(session, tmp_path, rs) as c:
        return c.get("/api/material").json()["rows"]


def test_a_take_undone_off_the_timeline_goes_back_to_its_own_place(session, tmp_path):  # noqa: F811
    take(session)
    rs = offline(session)
    rs.import_take("Take 1")
    session.undo()
    assert not any(tr.clips for tr in session.state.tracks)
    (row,) = rows(session, tmp_path, rs)
    assert (row["state"], row["take"], row["take_at_s"]) == ("unused", "Take 1", 2.0)
    result = rs.restore_take("Take 1")
    (track,) = [tr for tr in session.state.tracks if tr.clips]
    assert (track.clips[0].start, track.clips[0].length) == (2 * RATE, RATE)
    assert (result["start"], result["tracks"]) == (2 * RATE, 1)


def test_putting_a_take_back_replaces_nothing_even_on_a_full_track(session):  # noqa: F811
    take(session)
    rs = offline(session)
    rs.import_take("Take 1")
    before = session.state.tracks
    rs.restore_take("Take 1")
    assert session.state.tracks[:len(before)] == before
    assert len(session.state.tracks) == len(before) + 1
    assert session.state.tracks[-1].name == "Olli (Take 1)"
    session.undo()  # one step
    assert session.state.tracks == before


def test_a_take_that_never_reached_the_project_is_in_the_list(session, tmp_path):  # noqa: F811
    take(session)
    rs = offline(session)
    (row,) = rows(session, tmp_path, rs)
    assert row["loose"] is True
    assert (row["name"], row["take"], row["seconds"], row["state"]) == (
        "Take 1", "Take 1", 1.0, "unused")
    rs.restore_take("Take 1")
    (row,) = rows(session, tmp_path, rs)  # the same take, once, now with its recording
    assert row["loose"] is False
    assert row["state"] == "used"


def test_every_microphone_of_a_take_comes_back_together(session):  # noqa: F811
    folder = recordings(session)
    take(session, at=0)
    data = json.loads((folder / "Take 1.take.json").read_text())
    second = folder / "Take 1-Maija.wav"
    second.write_bytes((folder / "Take 1-Olli.wav").read_bytes()[:-3] + b"\x01\x02\x03")
    data["channels"].append({"channel": 2, "name": "Maija"})
    data["segments"][0]["files"]["Maija"] = {"file": second.name, "frames": RATE}
    (folder / "Take 1.take.json").write_text(json.dumps(data))
    rt.write_plan(folder, rt.TakePlan(
        "Take 1", 0, "t1", "Olli", 1,
        lanes=(rt.Lane(1, "Olli", "t1", "Olli"), rt.Lane(2, "Maija", "t2", "Maija"))))
    rs = offline(session)
    assert rs.restore_take("Take 1")["tracks"] == 2
    assert [tr.name for tr in session.state.tracks] == ["Olli (Take 1)", "Maija (Take 1)"]
    assert len(session.state.sync_groups) == 1


def test_the_take_recording_now_is_not_offered_and_nothing_is_put_back_meanwhile(
        session, tmp_path):  # noqa: F811
    take(session, state="recording")
    take(session, "Take 0")
    rs = offline(session)
    recording_status(rs)
    assert [t["take"] for t in rs.takes()] == ["Take 0"]
    with pytest.raises(RecordError) as refused:
        rs.restore_take("Take 0")
    assert refused.value.key == "error.edit.recording_paused"
    assert not session.state.tracks


def test_a_take_with_no_sound_or_no_files_is_not_offered(session):  # noqa: F811
    take(session)
    (recordings(session) / "Take 1-Olli.wav").unlink()
    rs = offline(session)
    assert rs.takes() == []
    with pytest.raises(RecordError) as refused:
        rs.restore_take("Take 1")
    assert refused.value.key == "error.record.take_not_found"


def test_a_damaged_snapshot_hides_only_its_own_take(session):  # noqa: F811
    take(session)
    damaged = ("[]", "{", '{"segments": 3}', '{"segments": [{"files": []}]}')
    for n, text in enumerate(damaged):
        (recordings(session) / f"Bad {n}.take.json").write_text(text)
    assert [t["take"] for t in offline(session).takes()] == ["Take 1"]


def test_the_page_puts_a_take_back(session, tmp_path):  # noqa: F811
    take(session)
    with api(session, tmp_path, offline(session)) as c:
        answer = c.post("/api/record/restore", json={"take": "Take 1"})
        assert answer.status_code == 200
        body = answer.json()
        assert body["restored"]["start"] == 2 * RATE
        assert body["project"]["tracks"][0]["clips"][0]["start"] == 2 * RATE
        assert c.post("/api/record/restore", json={"take": "../x"}).status_code == 400
        assert c.post("/api/record/restore", json={"take": "No"}).status_code == 404
