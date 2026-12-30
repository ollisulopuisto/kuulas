"""Cancelling a local Whisper run keeps what it had done (owner, 2026-12-30)."""

import json
import os
import sys
from pathlib import Path
from types import ModuleType, SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

from kuulas import (
    bgjobs,
    kept_work,
    local_whisper,
    whisper_align_worker,
    whisper_mlx_worker,
)
from kuulas.clock import FLICKS
from kuulas.jobs import JobCancelledError
from kuulas.transcribe_worker import run_job

RATE = local_whisper.RATE
RAW = [{"words": [{"word": " yksi", "start": 1.0, "end": 1.5},
                  {"word": " kaksi", "start": 2.0, "end": 2.5}]}]


@pytest.fixture
def audio(tmp_path):
    path = tmp_path / "a.wav"
    sf.write(path, np.zeros(10 * RATE, np.float32), RATE)
    return path


@pytest.fixture
def kept(audio):
    return kept_work.of("m0", audio, "large-v3-turbo", "fi")


class _Stop:
    """A job's progress that is cancelled once it has been told ``after`` values."""

    def __init__(self, after):
        self.after, self.seen = after, []

    def __call__(self, value):
        self.seen.append(value)

    @property
    def cancelled(self):
        return len(self.seen) >= self.after


# -- what is kept --------------------------------------------------------------------


def test_the_same_recording_and_choices_find_the_same_work(audio, kept):
    kept.save_raw(RAW)
    assert kept_work.of("m0", audio, "large-v3-turbo", "fi").raw() == RAW
    for other in (("m1", "large-v3-turbo", "fi"), ("m0", "small", "fi"),
                  ("m0", "large-v3-turbo", None)):
        assert kept_work.of(other[0], audio, *other[1:]).raw() is None


@pytest.mark.parametrize("text", ["", "{", "[1]", '{"segments": [{"words": [{}]}]}',
                                  '{"segments": []}'])
def test_a_damaged_file_is_no_work_not_an_error(kept, text):
    kept.save_raw(RAW)
    kept.path("raw.json").write_text(text, encoding="utf-8")
    assert kept.raw() is None


def test_a_line_cut_short_by_the_stop_is_left_out(kept):
    kept.add("cpu.jsonl", {"end": 1})
    with kept.path("cpu.jsonl").open("a", encoding="utf-8") as file:
        file.write('{"end": 2')
    assert kept.lines("cpu.jsonl") == [{"end": 1}]
    kept.add("cpu.jsonl", {"end": 3})  # what follows is not lost behind it
    assert kept.lines("cpu.jsonl") == [{"end": 1}, {"end": 3}]


def test_a_full_disk_does_not_stop_the_transcription(kept, monkeypatch):
    def full(*_args, **_options):
        raise OSError("no space")

    monkeypatch.setattr(Path, "mkdir", full)
    kept.save_raw(RAW)
    kept.add("cpu.jsonl", {"end": 1})
    assert kept.raw() is None


def test_old_work_is_swept_away_and_new_stays(audio, kept):
    old = kept_work.of("old", audio, "small", None)
    old.save_raw(RAW)
    kept.save_raw(RAW)
    os.utime(old.path("raw.json"), (1, 1))
    kept_work.sweep()
    assert not old.folder.exists()
    assert kept.raw() == RAW


# -- the engine goes on from it --------------------------------------------------------


@pytest.fixture
def eligible(monkeypatch):
    monkeypatch.setattr(local_whisper.local_memory, "eligible", lambda: True)


def test_a_stop_in_the_word_timing_does_not_recognise_again(
        monkeypatch, eligible, audio, kept):
    ran = []
    monkeypatch.setattr(local_whisper, "_recognise",
                        lambda *_a, **_k: ran.append("recognise") or RAW)

    def stopped(*_args, **_options):
        raise JobCancelledError

    monkeypatch.setattr(local_whisper, "_align_words", stopped)
    with pytest.raises(JobCancelledError):
        local_whisper.local(audio, language="fi", kept=kept)
    monkeypatch.setattr(local_whisper, "_align_words",
                        lambda _path, raw, *_a, **_k: (raw["segments"][0]["words"], 0))
    words = local_whisper.local(audio, language="fi", kept=kept)
    assert [word["w"] for word in words] == ["yksi", "kaksi"]
    assert ran == ["recognise"]


def _processor(monkeypatch, heard, count=10):
    """faster-whisper that hears one word a second."""
    def transcribe(source, **options):
        samples = (sf.read(source, dtype="float32")[0] if isinstance(source, str)
                   else source)
        heard.append((len(samples) / RATE, options["language"]))
        seconds = len(samples) / RATE
        return (SimpleNamespace(end=i + 1.0, words=[SimpleNamespace(
            word=f"w{count - round(seconds) + i}", start=i + 0.2, end=i + 0.8)])
            for i in range(round(seconds))), SimpleNamespace(
                duration=seconds, language="fi")

    monkeypatch.setattr(local_whisper, "_model_factory", lambda: lambda *_a, **_k:
                        SimpleNamespace(transcribe=transcribe))
    monkeypatch.setitem(sys.modules, "faster_whisper", ModuleType("faster_whisper"))
    monkeypatch.setitem(sys.modules, "faster_whisper.audio", SimpleNamespace(
        decode_audio=lambda path, sampling_rate: sf.read(path, dtype="float32")[0]))


def test_the_processor_goes_on_from_the_last_finished_segment(monkeypatch, audio, kept):
    heard = []
    _processor(monkeypatch, heard)
    stop = _Stop(4)
    with pytest.raises(JobCancelledError):
        local_whisper.recognise_cpu(audio, "small", None, stop, None, kept=kept)
    told = []
    segments = local_whisper.recognise_cpu(audio, "small", None, told.append, None,
                                           kept=kept)
    words = [word for segment in segments for word in segment["words"]]
    assert [word["word"] for word in words] == [f"w{i}" for i in range(10)]
    assert [round(word["start"], 3) for word in words] == [i + 0.2 for i in range(10)]
    # The language found at the start is not guessed again from the middle.
    assert heard == [(10.0, None), (6.0, "fi")]
    assert told[0] == pytest.approx(0.45)


def test_the_processor_with_nothing_left_starts_no_model(monkeypatch, audio, kept):
    kept.add("cpu.jsonl", {"words": RAW[0]["words"], "end": 10.0, "language": "fi"})
    monkeypatch.setattr(local_whisper, "_model_factory",
                        lambda: pytest.fail("model loaded"))
    monkeypatch.setitem(sys.modules, "faster_whisper", ModuleType("faster_whisper"))
    monkeypatch.setitem(sys.modules, "faster_whisper.audio", SimpleNamespace(
        decode_audio=lambda path, sampling_rate: np.zeros(10 * RATE, np.float32)))
    assert local_whisper.recognise_cpu(audio, "small", None, None, None,
                                       kept=kept) == RAW


@pytest.fixture
def gpu(monkeypatch):
    """The GPU's helper process, replaced by one that notes where it keeps its work."""
    state = SimpleNamespace(kept=[], fail=False,
                            speech=[{"start": 0, "end": 4 * RATE}])
    monkeypatch.setitem(sys.modules, "faster_whisper", ModuleType("faster_whisper"))
    monkeypatch.setitem(sys.modules, "faster_whisper.audio", SimpleNamespace(
        decode_audio=lambda _path, sampling_rate: np.zeros(10 * sampling_rate)))
    monkeypatch.setitem(sys.modules, "faster_whisper.vad", SimpleNamespace(
        get_speech_timestamps=lambda _audio: state.speech))

    def run(command, _cwd, _on_line, _cancel):
        path = Path(command[10])
        state.kept.append(path)
        path.write_text('{"seek": 1}\n', encoding="utf-8")
        Path(command[6]).write_text(json.dumps({"segments": RAW}), encoding="utf-8")
        return int(state.fail)

    monkeypatch.setattr(local_whisper, "run_process", run)
    return state


def test_the_gpus_work_is_only_for_the_same_speech(gpu, audio, kept):
    """Its times are in the joined speech: with other cuts they would be other times."""
    local_whisper.recognise_mlx(audio, "fi", None, kept=kept)
    local_whisper.recognise_mlx(audio, "fi", None, kept=kept)
    gpu.speech = [{"start": RATE, "end": 5 * RATE}]
    local_whisper.recognise_mlx(audio, "fi", None, kept=kept)
    first, second, third = gpu.kept
    assert first == second != third
    assert first.parent == kept.folder


def test_what_a_failed_gpu_left_is_not_gone_on_from(gpu, monkeypatch, audio, kept):
    gpu.fail = True
    monkeypatch.setattr(local_whisper, "uses_mlx", lambda _model: True)
    monkeypatch.setattr(local_whisper, "recognise_cpu", lambda *_a, **_k: RAW)
    assert local_whisper._recognise(audio, "turbo", "fi", None, None, kept=kept) == RAW
    assert not gpu.kept[0].exists()


# -- inside the GPU's helper -----------------------------------------------------------


@pytest.fixture
def mlx(monkeypatch, tmp_path):
    """mlx-whisper with windows of 10 s and one word in each, over 40 s of speech. Like
    the real one it passes over a silent window (the second) without moving the bar."""
    state = SimpleNamespace(calls=[], stop_at=None, audio=tmp_path / "s.f32",
                            out=tmp_path / "out.json", kept=tmp_path / "gpu.jsonl")
    np.zeros(40 * RATE, np.float32).tofile(state.audio)

    class Whisper:
        def decode(self, _window, _options):
            """Wrapped by the worker."""

    module = SimpleNamespace(add_word_timestamps=lambda *, segments, **_options: [
        segment.update(words=[{"word": segment["text"], "start": segment["start"],
                               "end": segment["end"]}]) for segment in segments])

    def transcribe(_audio, **options):
        state.calls.append(options)
        seek = round(float(options.get("clip_timestamps", "0")) * 100)
        found = []
        with module.tqdm.tqdm(total=4000) as bar:
            while seek < 4000:
                if seek == state.stop_at:
                    raise KeyboardInterrupt
                if seek != 1000:
                    segments = [{"seek": seek, "start": seek / 100,
                                 "end": seek / 100 + 1, "text": f" s{seek}",
                                 "temperature": 1.0 if seek == 0 else 0.0}]
                    module.add_word_timestamps(segments=segments, model=None)
                    found += segments
                    bar.update(1000)
                seek += 1000
        return {"segments": found}

    for name, fake in {
            "mlx": ModuleType("mlx"),
            "mlx.core": SimpleNamespace(set_cache_limit=lambda _bytes: None),
            "mlx_whisper": SimpleNamespace(transcribe=transcribe),
            "mlx_whisper.transcribe": module,
            "mlx_whisper.whisper": SimpleNamespace(Whisper=Whisper),
            "huggingface_hub": SimpleNamespace(
                snapshot_download=lambda *_a, **_k: "folder")}.items():
        monkeypatch.setitem(sys.modules, name, fake)
    sys.modules["mlx"].core = sys.modules["mlx.core"]
    original = module.add_word_timestamps

    def run():
        module.add_word_timestamps = original  # each run is a process of its own
        whisper_mlx_worker.main([str(state.audio), str(state.out), "m", "r", "fi",
                                 str(state.kept)])
        return [word["word"] for segment in json.loads(state.out.read_text())["segments"]
                for word in segment["words"]]

    state.run = run
    return state


def test_the_gpu_goes_on_from_the_window_it_was_stopped_in(mlx, capsys):
    mlx.stop_at = 3000
    with pytest.raises(KeyboardInterrupt):
        mlx.run()
    mlx.stop_at = None
    capsys.readouterr()
    assert mlx.run() == [" s0", " s2000", " s3000"]
    assert mlx.calls[1]["clip_timestamps"] == "30.0"
    # The bar goes on too, and the text before the stop is the next window's context,
    # but not that of a window that was guessed (temperature over 0.5).
    said = [json.loads(line)["progress"] for line in capsys.readouterr().out.splitlines()]
    assert said == [0.75, 1.0]
    assert mlx.calls[1]["initial_prompt"] == "s2000"


def test_a_whole_run_is_the_same_as_before(mlx):
    assert mlx.run() == [" s0", " s2000", " s3000"]
    assert "clip_timestamps" not in mlx.calls[0]
    assert "initial_prompt" not in mlx.calls[0]


def test_a_folder_that_cannot_be_written_does_not_stop_the_gpu(mlx):
    mlx.kept = mlx.kept / "missing" / "gpu.jsonl"
    assert mlx.run() == [" s0", " s2000", " s3000"]


# -- the word times ---------------------------------------------------------------------


def test_the_word_timing_goes_on_from_the_piece_it_was_stopped_in(
        monkeypatch, audio, tmp_path, capsys):
    raw, out, kept = (tmp_path / name for name in ("raw.json", "out.json", "a.jsonl"))
    raw.write_text("{}", encoding="utf-8")
    groups = [["a"], ["b"], ["c"], ["d"]]
    asked, stop_at = [], ["c"]

    def aligner(_piece, words):
        if words == stop_at:
            raise KeyboardInterrupt
        asked.append(words[0])
        if words == ["b"]:
            raise RuntimeError("too short")
        return [(0.0, 1.0)]

    def align_raw(_raw, _audio, align, errors):
        rows = []
        for group in groups:
            try:
                rows.append({"word": group[0], "ctc_start": align("piece", group)[0][0]})
            except RuntimeError as exc:
                errors.append(str(exc))
                rows.append({"word": group[0], "ctc_start": None})
        return rows

    monkeypatch.setitem(sys.modules, "wordalign", SimpleNamespace(
        make_aligner=lambda: aligner, refined=lambda rows: rows,
        split_at_pauses=lambda found: found, groups_of=lambda _raw: groups,
        align_raw=align_raw))
    args = [str(audio), str(raw), str(out), str(kept)]
    with pytest.raises(KeyboardInterrupt):
        whisper_align_worker.main(args)
    stop_at[0] = None
    assert whisper_align_worker.main(args) == 0
    assert asked == ["a", "b", "c", "d"]
    found = json.loads(out.read_text())
    assert [row["word"] for row in found["words"]] == [*"abcd"]
    assert found["rejected"] == 1


def test_new_words_do_not_get_the_old_words_times(kept):
    kept.save_raw(RAW)
    kept.add("aligned.jsonl", {"spans": [[0, 1]]})
    kept.save_raw(RAW)
    assert kept.lines("aligned.jsonl") == []


# -- the job --------------------------------------------------------------------------


def _job(folder, audio, previous=None):
    names = ("a", "b")
    return bgjobs.create_job(
        folder, backend="local", local_engine="whisper", model="large-v3-turbo",
        items=[{"id": f"m{i}", "name": n, "path": str(audio)}
               for i, n in enumerate(names)],
        previous={"m0": None, "m1": previous}, names=list(names), language="fi",
        settings=None)


def _whisper(cancelled_in):
    """Whisper that is cancelled in the word timing of the recording ``cancelled_in``."""
    ran = []

    def whisper(_path, *, kept, **_options):
        ran.append(kept)
        kept.save_raw(RAW)
        if len(ran) == cancelled_in:
            raise JobCancelledError
        return [{"w": "tarkka", "s": 0, "e": FLICKS, "spk": ""}]

    whisper.ran = ran
    return whisper


def test_a_stop_in_the_word_timing_still_gives_the_text(tmp_path, audio):
    folder = tmp_path / "P.kuulas"
    job_id = _job(folder, audio)
    whisper = _whisper(cancelled_in=2)
    assert run_job(bgjobs.job_file(folder, job_id), whisper=whisper) == "cancelled"
    first, second = (json.loads(bgjobs.result_file(folder, job_id, media).read_text())
                     for media in ("m0", "m1"))
    assert (first["timing"], first["words"][0]["w"]) == ("ctc-v1", "tarkka")
    # Its times are Whisper's own, and it says so.
    assert (second["timing"], [w["w"] for w in second["words"]]) == (
        "whisper", ["yksi", "kaksi"])
    assert whisper.ran[0].raw() is None, "a finished recording leaves nothing behind"
    assert whisper.ran[1].raw() == RAW, "the next run only corrects the times"


def test_a_stopped_rerun_leaves_the_transcript_there_was(tmp_path, audio):
    folder = tmp_path / "P.kuulas"
    job_id = _job(folder, audio, previous="revision")
    run_job(bgjobs.job_file(folder, job_id), whisper=_whisper(cancelled_in=2))
    assert not bgjobs.result_file(folder, job_id, "m1").exists()
