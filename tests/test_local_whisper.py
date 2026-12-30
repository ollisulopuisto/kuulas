"""Kuulas's on-device Whisper engine; model and alignment are injected in unit tests."""

import io
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

from kuulas import local_whisper, whisper_align_worker
from kuulas.clock import FLICKS
from kuulas.jobs import JobCancelledError
from kuulas.messages import t


def test_whisper_uses_turbo_word_timestamps_and_refines_with_wordalign(
    monkeypatch, tmp_path
):
    audio = tmp_path / "speech.wav"
    audio.touch()
    calls = {}
    segment = SimpleNamespace(
        start=0.0,
        end=1.0,
        words=[SimpleNamespace(word=" hello", start=0.1, end=0.5)],
    )

    class FakeModel:
        def __init__(self, model, **kwargs):
            calls["model"] = model
            calls["model_options"] = kwargs

        def transcribe(self, path, **kwargs):
            calls["path"] = path
            calls["options"] = kwargs
            return iter([segment]), SimpleNamespace(duration=1.0)

    monkeypatch.setattr(local_whisper, "_model_factory", lambda: FakeModel)
    monkeypatch.setattr(
        local_whisper,
        "_align_words",
        lambda path, raw, progress, threads=None, kept=None: (
            [{"word": "hello", "start": 0.16, "end": 0.5}], 0),
    )
    progress = []

    words = local_whisper.local(audio, progress=progress.append)

    assert calls["model"] == "large-v3-turbo"
    assert calls["model_options"]["compute_type"] == "int8"
    assert calls["path"] == str(audio)
    assert calls["options"]["word_timestamps"] is True
    assert calls["options"]["vad_filter"] is True
    assert words == [{"w": "hello", "s": round(0.16 * FLICKS),
                      "e": round(0.5 * FLICKS), "spk": ""}]
    assert progress[-1] == 1.0


def test_whisper_fails_when_word_alignment_is_unavailable(monkeypatch, tmp_path):
    audio = tmp_path / "speech.wav"
    audio.touch()
    segment = SimpleNamespace(
        start=0.0,
        end=1.0,
        words=[SimpleNamespace(word=" okay", start=0.2, end=0.6)],
    )

    class FakeModel:
        def __init__(self, *_args, **_kwargs):
            pass

        def transcribe(self, *_args, **_kwargs):
            return iter([segment]), SimpleNamespace(duration=1.0)

    monkeypatch.setattr(local_whisper, "_model_factory", lambda: FakeModel)
    def fail_alignment(*_args, **_options):
        raise RuntimeError

    monkeypatch.setattr(local_whisper, "_align_words", fail_alignment)

    with pytest.raises(local_whisper.WhisperError, match="alignment"):
        local_whisper.local(audio)



def test_alignment_worker_is_routed_by_app_launcher(monkeypatch):
    import sys  # noqa: PLC0415

    from kuulas import bundle, whisper_align_worker  # noqa: PLC0415

    args = ["audio.wav", "raw.json", "out.json"]
    seen = []
    monkeypatch.setattr(sys, "argv",
                        ["Kuulas", "-m", "kuulas.whisper_align_worker", *args])
    monkeypatch.setattr(whisper_align_worker, "main", lambda argv: seen.append(argv) or 0)
    assert bundle.main() == 0
    assert seen == [args]


def test_the_alignment_process_takes_its_paths_from_argv(monkeypatch, tmp_path):
    audio, raw, out = tmp_path / "a.wav", tmp_path / "raw.json", tmp_path / "out.json"
    sf.write(audio, np.zeros(1600, dtype=np.float32), 16000)
    raw.write_text("[]", encoding="utf-8")
    word = {"word": "hello", "ctc_start": 0.1}
    monkeypatch.setitem(sys.modules, "wordalign", SimpleNamespace(
        make_aligner=lambda: None, refined=lambda rows: rows,
        split_at_pauses=lambda groups: groups, groups_of=lambda _raw: [],
        align_raw=lambda _raw, _audio, _aligner, errors: [word]))
    monkeypatch.setattr(sys, "argv", ["worker", str(audio), str(raw), str(out)])
    assert whisper_align_worker.main() == 0
    assert json.loads(out.read_text(encoding="utf-8")) == {"words": [word], "rejected": 0}


def test_the_alignment_process_tells_how_far_it_is_past_the_log(monkeypatch, tmp_path):
    """In the app ``sys.stdout`` is the log file (``bundle._open_log``); only the stream
    the process was started with reaches Kuulas."""
    audio, raw, out = tmp_path / "a.wav", tmp_path / "raw.json", tmp_path / "out.json"
    sf.write(audio, np.zeros(1600, dtype=np.float32), 16000)
    raw.write_text("{}", encoding="utf-8")
    groups = [["a"], ["b"], ["c"], ["d"]]
    pipe, log = io.StringIO(), io.StringIO()

    def align_raw(_raw, _audio, aligner, errors):
        assert errors == []
        return [{"word": aligner("piece", group), "ctc_start": 0.1} for group in groups]

    monkeypatch.setitem(sys.modules, "wordalign", SimpleNamespace(
        make_aligner=lambda: lambda _piece, words: words[0], refined=lambda rows: rows,
        split_at_pauses=lambda found: found, groups_of=lambda _raw: groups,
        align_raw=align_raw))
    monkeypatch.setattr(sys, "__stdout__", pipe)
    monkeypatch.setattr(sys, "stdout", log)
    assert whisper_align_worker.main([str(audio), str(raw), str(out)]) == 0
    assert [json.loads(line)["aligned"] for line in pipe.getvalue().splitlines()] == [
        0.0, 0.25, 0.5, 0.75, 1.0]
    assert log.getvalue() == ""
    assert [row["word"] for row in json.loads(out.read_text())["words"]] == [*"abcd"]


class _Job:
    """A job's progress that keeps all it is told, in order."""

    cancelled = False

    def __init__(self):
        self.seen = []

    def __call__(self, value):
        self.seen.append(round(value, 3))

    def note(self, text):
        self.seen.append(("note", text))

    def stage(self, text):
        self.seen.append(("stage", text))


@pytest.fixture
def aligner(monkeypatch, tmp_path):
    """``_align_words`` with the process replaced by the lines it prints."""
    monkeypatch.setitem(sys.modules, "wordalign", SimpleNamespace())
    state = SimpleNamespace(lines=[], code=0, env=None, audio=tmp_path / "a.wav")
    state.audio.touch()

    def run(cmd, _cwd, on_line, cancel, env=None):
        state.env = env
        for line in state.lines:
            on_line(line)
        if cancel.is_set():
            return -15
        if state.code == 0:
            Path(cmd[-1]).write_text(json.dumps({"words": [
                {"word": "hei", "start": 1.0, "end": 1.5}], "rejected": 0}))
        return state.code

    monkeypatch.setattr(local_whisper, "run_process", run)
    return state


def test_the_word_timing_says_what_it_does_and_moves_the_bar(aligner):
    """It is half of the time for an hour, and the bar stood still (2026-12-30)."""
    aligner.lines = ["a warning", '{"aligned": 0.0}', '{"aligned": 0.5}',
                     '{"aligned": 1.0}']
    job = _Job()
    words, _ = local_whisper._align_words(aligner.audio, {}, job, threads=3)
    assert words[0]["word"] == "hei"
    assert job.seen == [("note", str(t("job.whisper.timing_preparing"))),
                        ("stage", str(t("job.whisper.timing"))), 0.0, 0.5, 1.0]
    assert aligner.env["OMP_NUM_THREADS"] == "3"


def test_cancelling_stops_the_word_timing(monkeypatch, aligner):
    monkeypatch.setattr(local_whisper.local_memory, "eligible", lambda: True)
    monkeypatch.setattr(local_whisper, "_recognise", lambda *_args, **_options: [])
    job = _Job()
    job.cancelled = True
    with pytest.raises(JobCancelledError):
        local_whisper.local(aligner.audio, progress=job)


def test_a_failed_word_timing_says_why(aligner):
    aligner.lines, aligner.code = ["Traceback", "OSError: no disk space"], 1
    with pytest.raises(local_whisper.WhisperError, match="no disk space"):
        local_whisper._align_words(aligner.audio, {}, None)


def test_the_two_steps_share_the_bar(monkeypatch, aligner):
    monkeypatch.setattr(local_whisper.local_memory, "eligible", lambda: True)

    def recognise(_source, _model, _language, progress, _threads, **_options):
        progress(0.45)
        progress(0.9)
        return []

    monkeypatch.setattr(local_whisper, "_recognise", recognise)
    aligner.lines = ['{"aligned": 0.0}', '{"aligned": 1.0}']
    job = _Job()
    local_whisper.local(aligner.audio, progress=job)
    assert [one for one in job.seen if isinstance(one, float)] == [
        0.3, 0.6, 0.6, 0.99, 1.0]
