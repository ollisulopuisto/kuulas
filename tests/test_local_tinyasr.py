"""TinyASR as a third local engine: its helper program, and what differs."""

import json
import re
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

from kuulas import (
    bgjobs,
    colab_transcribe,
    local_engines,
    local_memory,
    local_tinyasr,
)
from kuulas.clock import FLICKS
from kuulas.jobs import JobCancelledError
from kuulas.transcribe_worker import run_job

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def helper(monkeypatch, tmp_path):
    """The helper program faked: ``reply`` is its words, ``printed`` its lines."""
    audio = tmp_path / "speech.wav"
    sf.write(audio, np.zeros((96_000, 2), dtype=np.float32), 48_000)
    state = SimpleNamespace(audio=audio, code=0, printed=[], command=None, samples=None,
                            folder=tmp_path / "tinyasr", reply=[
        {"word": "öö", "start": 0.5, "end": 0.7},
        {"word": "niin", "start": 0.8, "end": 1.0}])
    state.folder.mkdir()
    for name in (local_tinyasr.PROGRAM, "hu-fi-et.tzf", local_tinyasr.VAD):
        (state.folder / name).touch()

    def run_process(command, _cwd, on_line, _cancel, **_options):
        state.command = command
        state.samples = np.fromfile(command[3], dtype="<f4")
        for line in state.printed:
            on_line(line)
        if state.code == 0:
            Path(command[4]).write_text(json.dumps({"words": state.reply}))
        return state.code

    monkeypatch.setattr(local_tinyasr, "run_process", run_process)
    monkeypatch.setattr(local_tinyasr, "folder", lambda: state.folder)
    return state


def test_the_words_keep_the_times_tinyasr_gave_them(helper):
    words = local_tinyasr.local(helper.audio)
    assert [word["w"] for word in words] == ["öö", "niin"]
    assert (words[0]["s"], words[1]["e"]) == (FLICKS // 2, FLICKS)


def test_the_program_gets_its_files_finnish_and_the_threads(helper):
    local_tinyasr.local(helper.audio, cpu_threads=3)
    assert helper.command[:3] == [str(helper.folder / name) for name in (
        local_tinyasr.PROGRAM, "hu-fi-et.tzf", local_tinyasr.VAD)]
    assert helper.command[5:] == ["fi", "3"]


@pytest.mark.parametrize("rate", [16_000, 44_100, 48_000])
def test_a_long_stereo_recording_reaches_the_program_as_mono_16_khz(helper, rate):
    """Over the joints of the blocks too: the same tone as resampled in one go."""
    seconds = local_tinyasr.BLOCK_S * 2 + 1
    tone = 0.5 * np.sin(2 * np.pi * 440 * np.arange(seconds * rate) / rate)
    sf.write(helper.audio, np.stack([tone, tone], axis=1), rate, subtype="FLOAT")
    local_tinyasr.local(helper.audio)
    wanted = 0.5 * np.sin(2 * np.pi * 440 * np.arange(seconds * 16_000) / 16_000)
    assert abs(len(helper.samples) - len(wanted)) <= 1
    middle = slice(1_000, len(wanted) - 1_000)  # the filter's own edges
    assert np.abs(helper.samples[middle] - wanted[middle]).max() < 0.01


def test_it_tells_how_far_it_is(helper):
    helper.printed = ["a log line", '{"progress": 0.5}', "null"]
    seen = []
    local_tinyasr.local(helper.audio, progress=seen.append)
    assert seen == [0.5, 1.0]


def test_silence_gives_no_words(helper):
    helper.reply = []
    assert local_tinyasr.local(helper.audio) == []


def test_another_language_is_refused_before_anything_runs(helper):
    with pytest.raises(local_tinyasr.TinyasrError) as error:
        local_tinyasr.local(helper.audio, language="en")
    assert error.value.key == "error.tinyasr.language"
    assert helper.command is None


def test_a_failed_helper_says_why(helper):
    helper.code, helper.printed = 1, ["Traceback", "OSError: no disk space"]
    with pytest.raises(local_tinyasr.TinyasrError, match="no disk space") as error:
        local_tinyasr.local(helper.audio)
    assert error.value.key == "error.tinyasr.failed"


@pytest.mark.parametrize(("start", "end"), [
    (float("nan"), 1.0), (0.5, float("inf")), (-1.0, 0.5), (0.5, 60.0)])
def test_impossible_times_are_a_failure_not_a_transcript(helper, start, end):
    helper.reply = [{"word": "x", "start": start, "end": end}]
    with pytest.raises(local_tinyasr.TinyasrError, match="Impossible"):
        local_tinyasr.local(helper.audio)


def test_cancelling_during_recognition_stops_it(helper, monkeypatch):
    progress = SimpleNamespace(cancelled=False)
    run = local_tinyasr.run_process

    def cancelled(*args, **options):
        progress.cancelled = True
        run(*args, **options)
        return -15

    monkeypatch.setattr(local_tinyasr, "run_process", cancelled)
    with pytest.raises(JobCancelledError):
        local_tinyasr.local(helper.audio, progress=progress)


def test_a_cancel_before_recognition_does_not_start_the_program(helper):
    with pytest.raises(JobCancelledError):
        local_tinyasr.local(helper.audio, progress=SimpleNamespace(cancelled=True))
    assert helper.command is None


@pytest.mark.parametrize("name", [
    local_tinyasr.PROGRAM, "hu-fi-et.tzf", local_tinyasr.VAD])
def test_a_missing_file_is_named(helper, name):
    (helper.folder / name).unlink()
    with pytest.raises(local_tinyasr.TinyasrError) as error:
        local_tinyasr.local(helper.audio)
    assert error.value.key == "error.tinyasr.missing"
    assert error.value.params["path"].endswith(name)


def test_the_app_carries_it_and_a_checkout_builds_it(monkeypatch, tmp_path):
    assert local_tinyasr.folder() == ROOT / "build" / "tinyasr"
    monkeypatch.setattr(local_tinyasr.bundle, "resources_dir", lambda _file: tmp_path)
    assert local_tinyasr.folder() == tmp_path / "tinyasr"


def test_what_is_shipped_is_pinned():
    """tinyasr before 0.2.0 drops words (docs/TINYASR.md)."""
    lock = (ROOT / "native/tinyasr/Cargo.lock").read_text(encoding="utf-8")
    assert re.search(
        r'name = "tinyasr"\nversion = "0\.2\.0"\n.*\nchecksum = "\w{64}"', lock)
    script = (ROOT / "scripts/build_tinyasr.sh").read_text(encoding="utf-8")
    assert re.search(r'^commit="[0-9a-f]{40}"$', script, re.MULTILINE)
    assert "cargo build --release --locked" in script
    sums = (ROOT / "scripts/tinyasr.sha256").read_text(encoding="utf-8").split()
    assert sums[1::2] == ["hu-fi-et.tzf", local_tinyasr.VAD, "LICENSE"]
    assert all(len(value) == 64 for value in sums[::2])


def test_a_tinyasr_job_runs_tinyasr_and_says_so_in_the_result(tmp_path):
    folder = tmp_path / "P.kuulas"
    items = [{"id": "m0", "name": "a.wav", "path": str(tmp_path / "a.wav")}]
    job_id = bgjobs.create_job(
        folder, backend="local", items=items, previous={"m0": None}, names=["a.wav"],
        model="hu-fi-et", language=None, settings=None, local_engine="tinyasr")

    def engine(_path, **options):
        assert options["model"] == "hu-fi-et"
        return [{"w": "hei", "s": 0, "e": FLICKS, "spk": ""}]

    def wrong(*_args, **_options):
        raise AssertionError("another engine ran")

    assert run_job(bgjobs.job_file(folder, job_id), local=wrong, whisper=wrong,
                   tinyasr=engine) == "completed"
    result = colab_transcribe.read_words_json(bgjobs.result_file(folder, job_id, "m0"))
    assert result["timing"] == "tinyasr"
    assert result["engine"]["tool"] == "tinyasr"


def test_only_the_large_models_need_the_memory(monkeypatch):
    assert {name: local_engines.needs_memory(name) for name in local_engines.ENGINES} == {
        "whisper": True, "orukeet": True, "tinyasr": False}
    assert local_memory.MINIMUM_BYTES == 16 * 1024**3
