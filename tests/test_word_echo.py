"""WP89: words a mic heard from another speaker (bleed) fold under the speaker's.

Owner 2026-12-17: "mic leak = same transcript on several channels at almost same
timestamp" ("tunne." on Tuija, Tuukka and Antto at 4:16,438 / 4:16,463 / 4:16,478).
"""

from budget import cpu_ms

from kuulas import word_echo

RATE = 1000  # frames per second: 1 frame = 1 ms, easy to read


def w(text, track, s, length=200):
    return {"w": text, "track": track, "s": s, "e": s + length, "muted": False}


def texts(words):
    return [(x["w"], x["track"]) for x in words]


def test_the_owners_case_one_word_on_three_tracks_within_40_ms():
    words = [
        # Antto is speaking: his track has the sentence around the word.
        w("ja", "antto", 3000), w("se", "antto", 3300), w("oli", "antto", 3600),
        w("tunne.", "tuija", 4438), w("tunne.", "tuukka", 4463),
        w("tunne.", "antto", 4478),
        w("joo", "antto", 5000),
    ]
    out = word_echo.fold(sorted(words, key=lambda x: x["s"]), RATE)
    assert texts(out) == [("ja", "antto"), ("se", "antto"), ("oli", "antto"),
                          ("tunne.", "antto"), ("joo", "antto")]
    kept = out[3]
    assert kept["echoes"] == ["tuija", "tuukka"]


def test_case_and_punctuation_do_not_matter():
    words = [w("Tunne.", "a", 1000), w("tunne", "b", 1020), w("x", "a", 1500),
             w("y", "a", 2000)]
    out = word_echo.fold(words, RATE)
    assert texts(out) == [("Tunne.", "a"), ("x", "a"), ("y", "a")]


def test_two_people_saying_different_words_at_once_stay():
    words = [w("joo", "a", 1000), w("ei", "b", 1010)]
    assert texts(word_echo.fold(words, RATE)) == [("joo", "a"), ("ei", "b")]


def test_a_lone_word_further_than_80_ms_is_not_an_echo():
    # Two people both say "joo" a moment apart: a real answer, not a leak.
    words = [w("joo", "a", 1000), w("joo", "b", 1150)]
    assert len(word_echo.fold(words, RATE)) == 2


def test_a_run_of_words_folds_with_a_looser_window():
    # ASR timing on the leaked copy drifts more, but three words in a row agree.
    words = sorted([
        w("mä", "a", 1000), w("olen", "a", 1300), w("tänä", "a", 1600),
        w("syksynä", "a", 1900),
        w("mä", "b", 1180), w("olen", "b", 1470), w("tänä", "b", 1790),
    ], key=lambda x: x["s"])
    out = word_echo.fold(words, RATE)
    assert texts(out) == [("mä", "a"), ("olen", "a"), ("tänä", "a"), ("syksynä", "a")]


def test_beyond_the_run_window_nothing_folds():
    words = sorted([
        w("mä", "a", 1000), w("olen", "a", 1300),
        w("mä", "b", 1400), w("olen", "b", 1700),
    ], key=lambda x: x["s"])
    assert len(word_echo.fold(words, RATE)) == 4


def test_the_track_with_more_speech_around_is_the_speaker():
    words = sorted([
        w("tunne.", "a", 5000), w("tunne.", "b", 5010),
        w("x", "b", 3500), w("y", "b", 4000), w("z", "b", 4500), w("q", "b", 6000),
    ], key=lambda x: x["s"])
    out = word_echo.fold(words, RATE)
    kept = [x for x in out if x["w"] == "tunne."]
    assert len(kept) == 1
    assert kept[0]["track"] == "b"
    assert kept[0]["echoes"] == ["a"]


def test_a_tie_keeps_the_earliest():
    words = [w("tunne", "a", 5000), w("tunne", "b", 5010)]
    out = word_echo.fold(words, RATE)
    assert texts(out) == [("tunne", "a")]


def test_the_words_given_are_not_changed():
    words = [w("tunne", "a", 5000), w("tunne", "b", 5010)]
    before = [dict(x) for x in words]
    word_echo.fold(words, RATE)
    assert words == before


def test_same_track_repeats_are_not_echoes():
    words = [w("no", "a", 1000), w("no", "a", 1030)]
    assert len(word_echo.fold(words, RATE)) == 2


def test_leak_cannot_join_two_real_repeats_on_the_same_track():
    words = [w("no", "a", 1000, 80), w("no", "b", 1050, 80), w("no", "a", 1100, 80)]
    out = word_echo.fold(words, RATE)
    assert [(x["track"], x["s"]) for x in out] == [("a", 1000), ("a", 1100)]
    assert out[0]["echoes"] == ["b"]


def test_long_input_is_quick():
    words = [w(f"w{i % 97}", "abcd"[i % 4], i * 90) for i in range(30000)]
    took_ms, _ = cpu_ms(lambda: word_echo.fold(words, RATE))
    assert took_ms < 1000


def test_keep_leaks_keeps_the_copies_marked_with_the_speakers_track():
    words = [w("tunne.", "tuija", 1000), w("tunne.", "tuukka", 1025),
             w("tunne.", "antto", 1040), w("ja", "antto", 400), w("oli", "antto", 700)]
    words.sort(key=lambda x: x["s"])
    folded = word_echo.fold(words, RATE)
    kept = word_echo.fold(words, RATE, keep_leaks=True)
    assert len(kept) == len(words)
    leaks = [x for x in kept if x.get("leak_of")]
    assert sorted(x["track"] for x in leaks) == ["tuija", "tuukka"]
    assert {x["leak_of"] for x in leaks} == {"antto"}
    speaker = next(x for x in kept if x["track"] == "antto" and x["w"] == "tunne.")
    assert speaker["echoes"] == next(x for x in folded if x["w"] == "tunne.")["echoes"]


def test_the_speaker_is_who_talks_around_the_word_and_not_who_talked_before():
    # b said 30 words a minute earlier; a is the one talking now.
    before = [w(f"sana{i}", "b", 300 * i) for i in range(30)]
    now = [w("ja", "a", 59_000), w("tunne", "a", 60_000), w("tunne", "b", 60_010),
           w("se", "a", 60_500)]
    out = word_echo.fold(before + now, RATE)
    assert [x["track"] for x in out if x["w"] == "tunne"] == ["a"]
