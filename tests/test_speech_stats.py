"""Tests for speech statistics over transcript words."""

from __future__ import annotations

from kuulas.speech_stats import speaker_stats


class TestSpeakerStats:
    def test_two_speakers_known_numbers(self):
        words = [
            {
                "w": "hello",
                "s": 0,
                "e": 24_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "world",
                "s": 24_000,
                "e": 48_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "hi",
                "s": 72_000,
                "e": 96_000,
                "spk": "B",
                "person": "",
                "track": "t2",
                "muted": False,
            },
            {
                "w": "there",
                "s": 96_000,
                "e": 120_000,
                "spk": "B",
                "person": "",
                "track": "t2",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["words"] == 2
        assert stats["A"]["seconds"] == 1.0
        assert stats["A"]["turns"] == 1
        assert stats["A"]["wpm"] == 120.0
        assert stats["B"]["words"] == 2
        assert stats["B"]["seconds"] == 1.0
        assert stats["B"]["turns"] == 1
        assert stats["B"]["wpm"] == 120.0

    def test_muted_words_ignored(self):
        words = [
            {
                "w": "one",
                "s": 0,
                "e": 48_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "two",
                "s": 48_000,
                "e": 96_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": True,
            },
            {
                "w": "three",
                "s": 96_000,
                "e": 144_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["words"] == 2
        assert stats["A"]["seconds"] == 2.0
        assert stats["A"]["turns"] == 1

    def test_turn_at_speaker_change(self):
        words = [
            {
                "w": "a",
                "s": 0,
                "e": 24_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "b",
                "s": 24_000,
                "e": 48_000,
                "spk": "B",
                "person": "",
                "track": "t2",
                "muted": False,
            },
            {
                "w": "c",
                "s": 48_000,
                "e": 72_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["turns"] == 2
        assert stats["B"]["turns"] == 1

    def test_turn_at_gap_over_one_and_half_seconds(self):
        words = [
            {
                "w": "a",
                "s": 0,
                "e": 24_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "b",
                "s": 120_000,
                "e": 144_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["turns"] == 2

    def test_no_turn_at_short_gap(self):
        words = [
            {
                "w": "a",
                "s": 0,
                "e": 24_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "b",
                "s": 72_000,
                "e": 96_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["turns"] == 1

    def test_wpm_rounded_to_one_decimal(self):
        # Three words in exactly 1.5 seconds -> 120.0 wpm
        words = [
            {
                "w": "one",
                "s": 0,
                "e": 24_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "two",
                "s": 24_000,
                "e": 48_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
            {
                "w": "three",
                "s": 48_000,
                "e": 72_000,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["wpm"] == 120.0

    def test_wpm_zero_when_no_time(self):
        words = [
            {
                "w": "x",
                "s": 100,
                "e": 100,
                "spk": "A",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert stats["A"]["wpm"] == 0

    def test_empty_input(self):
        assert speaker_stats([]) == {}

    def test_person_label_preferred_over_spk(self):
        words = [
            {
                "w": "one",
                "s": 0,
                "e": 48_000,
                "spk": "spk-0",
                "person": "alice",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert "alice" in stats
        assert "spk-0" not in stats

    def test_track_id_used_when_no_speaker(self):
        words = [
            {
                "w": "one",
                "s": 0,
                "e": 48_000,
                "spk": "",
                "person": "",
                "track": "t1",
                "muted": False,
            },
        ]
        stats = speaker_stats(words, rate=48_000)
        assert "t1" in stats
