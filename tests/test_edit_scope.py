from __future__ import annotations

import pytest

from kuulas import edit_scope, ops
from kuulas.model import Media, Project

RATE = 48000


def make_project_with_group() -> Project:
    """Project with 3 sync-grouped tracks (A, V, Z) and 1 ungrouped track (M)."""
    p = Project(rate=RATE)
    # Media
    ma = Media(id="ma", name="anna.wav", channels=1, frames=100 * RATE)
    mv = Media(id="mv", name="ville.wav", channels=1, frames=100 * RATE)
    mz = Media(id="mz", name="zoom.wav", channels=1, frames=100 * RATE)
    mm = Media(id="mm", name="music.wav", channels=2, frames=100 * RATE)
    p = ops.add_media(p, ma)
    p = ops.add_media(p, mv)
    p = ops.add_media(p, mz)
    p = ops.add_media(p, mm)

    # Tracks
    p = ops.add_track(p, track_id="A", name="Anna")
    p = ops.add_track(p, track_id="V", name="Ville")
    p = ops.add_track(p, track_id="Z", name="Zoom")
    p = ops.add_track(p, track_id="M", name="Music")

    # Clips
    p = ops.add_clip(p, "A", "ma", clip_id="ca", start=0, offset=0, length=100 * RATE)
    p = ops.add_clip(p, "V", "mv", clip_id="cv", start=0, offset=0, length=100 * RATE)
    p = ops.add_clip(p, "Z", "mz", clip_id="cz", start=0, offset=0, length=100 * RATE)
    p = ops.add_clip(p, "M", "mm", clip_id="cm", start=0, offset=0, length=100 * RATE)

    # Mark A, V, Z in sync
    return ops.mark_in_sync(p, ["ca", "cv", "cz"], main="ca", group_id="g_speech")


def test_sync_is_not_a_scope_for_a_range():
    """WP83: a range names its tracks; the sync group never widens it."""
    p = make_project_with_group()
    assert edit_scope.range_tracks(p, ["A"]) == ["A"]
    assert edit_scope.range_tracks(p, ["M"]) == ["M"]


def test_no_tracks_given_means_all_tracks():
    p = make_project_with_group()
    assert edit_scope.range_tracks(p) == ["A", "V", "Z", "M"]
    assert edit_scope.range_tracks(p, []) == ["A", "V", "Z", "M"]


def test_range_tracks_accepts_track_objects_and_keeps_project_order():
    p = make_project_with_group()
    assert edit_scope.range_tracks(p, [p.track("V"), "A", "V"]) == ["A", "V"]


def test_range_tracks_rejects_an_unknown_track():
    with pytest.raises(KeyError):
        edit_scope.range_tracks(make_project_with_group(), ["nope"])


def test_expand_clips_never_adds_sync_partners():
    p = make_project_with_group()
    assert edit_scope.expand_clips(p, ["ca"]) == ["ca"]


def test_expand_clips_adds_the_members_of_an_explicit_group_only():
    p = make_project_with_group()
    p = ops.group_clips(p, ["ca", "cm"])
    assert set(edit_scope.expand_clips(p, ["ca"])) == {"ca", "cm"}
    assert edit_scope.expand_clips(p, ["cv"]) == ["cv"]
