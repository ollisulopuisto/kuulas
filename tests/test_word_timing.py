"""Exact word starts carried onto an edited fast transcript (WP88).

The fast Colab run gives Whisper's times; the aligned run brings the same words with
new times and ``i``, each word's index in the fast file. Meanwhile the user may have
corrected words (``Session.correct_words``: a range becomes new tokens that share the
range's time span). ``carry`` gives the current words the aligned times.
"""

from kuulas.word_timing import carry, matched_share


def w(text, s, e, **extra):
    return {"w": text, "s": s, "e": e, "spk": "", **extra}


FAST = [w("yksi", 100, 200), w("kaksi", 300, 400), w("kolme", 500, 600),
        w("neljä", 700, 800)]
ALIGNED = [w("yksi", 110, 190, i=0), w("kaksi", 320, 390, i=1),
           w("kolme", 480, 590, i=2), w("neljä", 720, 790, i=3)]


def test_an_unedited_transcript_takes_the_aligned_times():
    out = carry(FAST, ALIGNED, [dict(x) for x in FAST])
    assert [(x["w"], x["s"], x["e"]) for x in out] == [
        ("yksi", 110, 190), ("kaksi", 320, 390), ("kolme", 480, 590),
        ("neljä", 720, 790)]


def test_a_corrected_word_keeps_its_text_and_takes_the_new_time():
    current = [dict(x) for x in FAST]
    current[1] = {**current[1], "w": "kakkonen"}
    out = carry(FAST, ALIGNED, current)
    assert out[1]["w"] == "kakkonen"
    assert (out[1]["s"], out[1]["e"]) == (320, 390)


def test_a_split_word_shares_the_new_span_in_its_old_proportions():
    # "kolme" 500-600 split into "kol" 500-540 and "me" 540-600
    current = [FAST[0], FAST[1], w("kol", 500, 540), w("me", 540, 600), FAST[3]]
    out = carry(FAST, ALIGNED, current)
    assert [(x["w"], x["s"], x["e"]) for x in out[2:4]] == [
        ("kol", 480, 524), ("me", 524, 590)]


def test_merged_words_span_the_aligned_words_they_replace():
    current = [FAST[0], w("kaksikolme", 300, 600), FAST[3]]
    out = carry(FAST, ALIGNED, current)
    assert (out[1]["s"], out[1]["e"]) == (320, 590)


def test_a_deleted_word_stays_deleted():
    current = [FAST[0], FAST[2], FAST[3]]
    out = carry(FAST, ALIGNED, current)
    assert [x["w"] for x in out] == ["yksi", "kolme", "neljä"]
    assert out[1]["s"] == 480


def test_a_word_the_aligner_left_out_keeps_its_fast_time():
    aligned = [x for x in ALIGNED if x["i"] != 2]
    out = carry(FAST, aligned, [dict(x) for x in FAST])
    assert (out[2]["s"], out[2]["e"]) == (500, 600)


def test_a_word_that_moved_past_its_neighbour_is_put_back_in_time_order():
    aligned = [w("yksi", 110, 190, i=0), w("kolme", 250, 290, i=2),
               w("kaksi", 320, 390, i=1), w("neljä", 720, 790, i=3)]
    out = carry(FAST, aligned, [dict(x) for x in FAST])
    assert [x["w"] for x in out] == ["yksi", "kolme", "kaksi", "neljä"]


def test_other_fields_stay_and_no_index_leaks_into_the_transcript():
    current = [{**x, "spk": "Olli"} for x in FAST]
    out = carry(FAST, ALIGNED, current)
    assert all(x["spk"] == "Olli" for x in out)
    assert all("i" not in x for x in out)


def test_every_word_has_some_length():
    aligned = [w("yksi", 110, 110, i=0), *ALIGNED[1:]]
    out = carry(FAST, aligned, [dict(x) for x in FAST])
    assert out[0]["e"] > out[0]["s"]


def test_the_matched_share_tells_an_edit_from_another_transcript():
    assert matched_share(FAST, [dict(x) for x in FAST]) == 1.0
    assert matched_share(FAST, [w("aivan", 0, 1), w("muuta", 2, 3)]) == 0.0
    assert matched_share([], []) == 0.0
