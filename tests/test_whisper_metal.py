"""Local Whisper on the Apple GPU: chosen by hand, and never able to cost a transcript."""

import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest

from kuulas import local_whisper
from kuulas.jobs import JobCancelledError

SCRIPT = (Path(__file__).resolve().parents[1]
          / "scripts" / "spikes" / "whisper_metal_compare.py")


def _speech():
    return SimpleNamespace(start=0.0, end=1.0, words=[
        SimpleNamespace(word=" hello", start=0.1, end=0.5)])


@pytest.fixture
def engine(monkeypatch, tmp_path):
    """A fake model that records its options; ``on_metal`` is what it yields there."""
    state = SimpleNamespace(loads=[], on_metal=lambda: iter([_speech()]),
                            audio=tmp_path / "speech.wav")
    state.audio.touch()

    class FakeModel:
        def __init__(self, _model, **options):
            state.loads.append(options)
            self.device = options["device"]

        def transcribe(self, *_args, **_options):
            heard = state.on_metal() if self.device == "mps" else iter([_speech()])
            return heard, SimpleNamespace(duration=1.0)

    monkeypatch.delenv(local_whisper.DEVICE_ENV, raising=False)
    monkeypatch.setattr(local_whisper, "_model_factory", lambda: FakeModel)
    monkeypatch.setattr(
        local_whisper, "_align_words",
        lambda _path, raw, _progress, threads=None: (raw["segments"][0]["words"], 0))
    state.run = lambda **options: local_whisper.local(
        state.audio, allow_low_memory=True, **options)
    return state


@pytest.mark.parametrize("value", [None, "", "cpu", "auto", "cuda", "nonsense"])
def test_the_processor_is_used_unless_metal_is_asked_for(engine, monkeypatch, value):
    if value is not None:
        monkeypatch.setenv(local_whisper.DEVICE_ENV, value)
    assert [word["w"] for word in engine.run(cpu_threads=6)] == ["hello"]
    assert engine.loads == [{"device": "cpu", "compute_type": "int8", "cpu_threads": 6}]


@pytest.mark.parametrize("value", ["mps", "metal", " Metal "])
def test_metal_runs_in_float16_when_asked_for(engine, monkeypatch, value):
    monkeypatch.setenv(local_whisper.DEVICE_ENV, value)
    assert [word["w"] for word in engine.run()] == ["hello"]
    assert engine.loads == [{"device": "mps", "compute_type": "float16"}]


def _raises():
    raise RuntimeError("no Metal here")


def _breaks_midway():
    yield _speech()
    raise RuntimeError("the GPU went away")


@pytest.mark.parametrize("on_metal", [_raises, _breaks_midway, lambda: iter([])])
def test_a_metal_failure_is_done_again_on_the_processor(
        engine, monkeypatch, caplog, on_metal):
    monkeypatch.setenv(local_whisper.DEVICE_ENV, "mps")
    engine.on_metal = on_metal
    words = engine.run()
    assert [word["w"] for word in words] == ["hello"], "nothing doubled, nothing lost"
    assert [load["device"] for load in engine.loads] == ["mps", "cpu"]
    assert "Metal" in caplog.text


def test_a_cancelled_metal_run_does_not_start_again_on_the_processor(
        engine, monkeypatch):
    monkeypatch.setenv(local_whisper.DEVICE_ENV, "mps")

    class Cancelled:
        cancelled = True

        def __call__(self, _fraction):
            pass

    with pytest.raises(JobCancelledError):
        engine.run(progress=Cancelled())
    assert [load["device"] for load in engine.loads] == ["mps"]


def _compare_module():
    spec = importlib.util.spec_from_file_location("whisper_metal_compare", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _words(*pairs):
    return [{"word": word, "start": start, "end": start + 0.1} for word, start in pairs]


def test_the_comparison_measures_shifts_only_between_the_same_words():
    compare = _compare_module().compare
    cpu = _words(("Hei,", 1.0), ("tämä", 2.0), ("on", 3.0), ("testi", 4.0))
    metal = _words(("hei", 1.01), ("tämä", 2.0), ("oli", 3.0), ("testi.", 4.2))
    found = compare(cpu, metal)
    assert found["same"] == 3
    assert found["shifts_ms"] == [0, 10, 200]
    assert found["moved"] == 1, "over 50 ms"
    assert found["differences"] == [(3.0, "on", "oli")]


def test_the_comparison_survives_no_words_in_common():
    found = _compare_module().compare(_words(("a", 0.0)), [])
    assert (found["same"], found["shifts_ms"], found["moved"]) == (0, [], 0)
    assert found["differences"] == [(0.0, "a", "")]


def test_the_processor_speed_is_shown_even_if_metal_then_fails(
        monkeypatch, tmp_path, capsys):
    # The first run on a Mac failed on Metal and threw away the finished processor time.
    module = _compare_module()

    def run(command, **_options):
        out = Path(command[command.index("--out") + 1])
        if "mps" in command:
            return SimpleNamespace(returncode=1)
        out.write_text('{"seconds": 2.0, "segments": []}', encoding="utf-8")
        return SimpleNamespace(returncode=0)

    monkeypatch.setattr(module.subprocess, "run", run)
    monkeypatch.setattr(local_whisper, "_align_words",
                        lambda *_args, **_options: (_words(("hei", 0.0)), 0))
    args = SimpleNamespace(model="tiny", language="fi", metal_type=None)
    audio = tmp_path / "excerpt.wav"
    assert module._measure("cpu", audio, 10.0, args, 2)["seconds"] == 2.0
    assert module._measure("mps", audio, 10.0, args, 2) is None
    shown = capsys.readouterr().out
    assert "5.0 x real time" in shown
    assert "mps FAILED" in shown


def test_mlx_words_take_the_shape_of_the_recognisers():
    found = _compare_module().words_of([
        {"words": [{"word": " hei", "start": 0, "end": 1, "probability": 0.9},
                   {"word": " ", "start": 1, "end": 1}]},
        {"text": "no words"}])
    assert found == [{"words": [{"word": " hei", "start": 0.0, "end": 1.0}]}]
