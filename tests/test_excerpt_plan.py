"""The excerpt plan: which parts of each media file travel, plus handles.

An edit sent for review or copied into another project carries only the
stretches the edit uses, each widened by a handle on both sides. All times
are seconds.
"""

from kuulas.excerpt_plan import excerpt_ranges

# -- excerpt_ranges ---------------------------------------------------------


def test_a_used_range_is_widened_by_the_handle_on_both_sides():
    # The default handle is 2.0 s.
    assert excerpt_ranges([("m1", 10.0, 20.0)]) == {"m1": ((8.0, 22.0),)}


def test_the_handle_can_be_changed():
    assert excerpt_ranges([("m1", 10.0, 20.0)], handle=0.0) == {
        "m1": ((10.0, 20.0),)
    }
    assert excerpt_ranges([("m1", 10.0, 20.0)], handle=5.5) == {
        "m1": ((4.5, 25.5),)
    }


def test_the_widened_start_is_not_below_zero():
    assert excerpt_ranges([("m1", 1.0, 5.0)]) == {"m1": ((0.0, 7.0),)}
    assert excerpt_ranges([("m1", 0.0, 5.0)]) == {"m1": ((0.0, 7.0),)}


def test_the_widened_end_is_not_above_the_media_duration():
    plan = excerpt_ranges([("m1", 95.0, 100.0)], duration={"m1": 100.0})
    assert plan == {"m1": ((93.0, 100.0),)}


def test_a_media_the_duration_does_not_give_is_not_clamped():
    # m1 has no duration, m2 does: only m2's end is clamped, and duration
    # None clamps nothing.
    plan = excerpt_ranges(
        [("m1", 95.0, 100.0), ("m2", 95.0, 100.0)],
        duration={"m2": 100.0},
    )
    assert plan == {"m1": ((93.0, 102.0),), "m2": ((93.0, 100.0),)}
    assert excerpt_ranges([("m1", 95.0, 100.0)]) == {"m1": ((93.0, 102.0),)}


def test_a_use_past_the_media_end_is_dropped():
    # The clamp empties the widened range — its end is the media's
    # duration, its start lies past it — so nothing of this media travels
    # and the media is absent, not present with no ranges.
    plan = excerpt_ranges([("m1", 150.0, 160.0)], duration={"m1": 100.0})
    assert plan == {}


def test_overlapping_ranges_merge():
    plan = excerpt_ranges([("m1", 10.0, 20.0), ("m1", 18.0, 30.0)])
    assert plan == {"m1": ((8.0, 32.0),)}


def test_a_range_inside_another_is_swept_up():
    plan = excerpt_ranges([("m1", 10.0, 90.0), ("m1", 40.0, 50.0)])
    assert plan == {"m1": ((8.0, 92.0),)}


def test_touching_ranges_merge():
    # 20 + handle reaches 24 - handle: they meet, and meeting is one.
    plan = excerpt_ranges([("m1", 12.0, 20.0), ("m1", 24.0, 30.0)])
    assert plan == {"m1": ((10.0, 32.0),)}


def test_a_gap_stays_two_ranges():
    plan = excerpt_ranges([("m1", 10.0, 20.0), ("m1", 30.0, 40.0)])
    assert plan == {"m1": ((8.0, 22.0), (28.0, 42.0))}


def test_ranges_on_separate_media_stay_apart():
    # The two stretches overlap in time, but they are parts of different
    # files: no cross-media merge.
    plan = excerpt_ranges([("m1", 10.0, 20.0), ("m2", 15.0, 25.0)])
    assert plan == {"m1": ((8.0, 22.0),), "m2": ((13.0, 27.0),)}


def test_empty_and_reversed_ranges_are_ignored():
    # A zero-length use is dropped before the widening: it plays nothing,
    # and a handle is context around played audio, not a way to conjure a
    # stretch out of nothing. A reversed range is malformed the same way.
    plan = excerpt_ranges([
        ("m1", 5.0, 5.0),
        ("m1", 7.0, 3.0),
        ("m1", 10.0, 12.0),
    ])
    assert plan == {"m1": ((8.0, 14.0),)}


def test_the_same_uses_in_any_order_give_the_same_plan():
    a = [("m1", 10.0, 20.0), ("m2", 5.0, 8.0), ("m1", 30.0, 40.0)]
    b = [("m1", 30.0, 40.0), ("m2", 5.0, 8.0), ("m1", 10.0, 20.0)]
    assert excerpt_ranges(a) == excerpt_ranges(b)
    # The keys are sorted, so the plan also serialises the same way.
    assert list(excerpt_ranges(a)) == ["m1", "m2"]


# -- total_seconds ----------------------------------------------------------


# -- savings ----------------------------------------------------------------


# -- covers -----------------------------------------------------------------


def test_a_use_that_starts_exactly_at_the_media_end_is_dropped():
    assert excerpt_ranges([("m1", 10.0, 12.0)], handle=0.0, duration={"m1": 10.0}) == {}
