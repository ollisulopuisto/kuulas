"""Local Whisper on the Apple GPU (mlx-whisper), and the processor whenever that fails."""

import importlib.util
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from types import ModuleType, SimpleNamespace

import numpy as np
import pytest

from kuulas import local_whisper, whisper_mlx_worker
from kuulas.jobs import JobCancelledError
from kuulas.messages import t

SCRIPT = (Path(__file__).resolve().parents[1]
          / "scripts" / "spikes" / "whisper_mlx_compare.py")
CPU = [{"words": [{"word": " cpu", "start": 0.1, "end": 0.5}]}]
GPU = [{"words": [{"word": " gpu", "start": 0.1, "end": 0.5}]}]


def _mac(monkeypatch, version="15.8.3", machine="arm64", system="Darwin"):
    monkeypatch.delenv(local_whisper.DEVICE_ENV, raising=False)
    monkeypatch.setattr(local_whisper, "platform", SimpleNamespace(
        system=lambda: system, machine=lambda: machine,
        mac_ver=lambda: (version, ("", "", ""), machine)))


@pytest.mark.parametrize(("mac", "model", "expected"), [
    ({}, "large-v3-turbo", True),
    ({}, "turbo", True),
    ({"version": "14.0"}, "large-v3-turbo", True),
    ({"version": "26.1"}, "large-v3-turbo", True),
    ({"version": "13.7.8"}, "large-v3-turbo", False),
    ({"version": ""}, "large-v3-turbo", False),
    ({"machine": "x86_64"}, "large-v3-turbo", False),
    ({"system": "Linux", "version": ""}, "large-v3-turbo", False),
    ({}, "small", False),
])
def test_which_machines_and_models_use_the_gpu(monkeypatch, mac, model, expected):
    _mac(monkeypatch, **mac)
    assert local_whisper.uses_mlx(model) is expected


def test_the_gpu_can_be_turned_off(monkeypatch):
    _mac(monkeypatch)
    monkeypatch.setenv(local_whisper.DEVICE_ENV, "cpu")
    assert not local_whisper.uses_mlx("large-v3-turbo")


@pytest.fixture
def engines(monkeypatch, tmp_path):
    """Both engines faked; ``gpu`` is what the GPU's does."""
    _mac(monkeypatch)
    state = SimpleNamespace(ran=[], gpu=lambda: GPU, audio=tmp_path / "speech.wav")
    state.audio.touch()

    def mlx(*_args, **_options):
        state.ran.append("gpu")
        return state.gpu()

    def cpu(*_args, **_options):
        state.ran.append("cpu")
        return CPU

    monkeypatch.setattr(local_whisper, "recognise_mlx", mlx)
    monkeypatch.setattr(local_whisper, "recognise_cpu", cpu)
    monkeypatch.setattr(local_whisper, "_align_words",
                        lambda _path, raw, _progress, threads=None, kept=None:
                        (raw["segments"][0]["words"], 0))
    state.run = lambda **options: [word["w"] for word in local_whisper.local(
        state.audio, allow_low_memory=True, **options)]
    return state


def test_the_gpu_is_the_default_on_a_new_enough_mac(engines):
    assert engines.run() == ["gpu"]
    assert engines.ran == ["gpu"]


def test_an_old_mac_goes_straight_to_the_processor(engines, monkeypatch):
    _mac(monkeypatch, version="13.7.8")
    assert engines.run() == ["cpu"]
    assert engines.ran == ["cpu"]


@pytest.mark.parametrize("error", [
    RuntimeError("no network"), FileNotFoundError("uv"),
    local_whisper.WhisperError("error.transcribe.whisper_failed", error="nan")])
def test_a_gpu_failure_is_done_again_on_the_processor(engines, caplog, error):
    def fail():
        raise error

    engines.gpu = fail
    assert engines.run() == ["cpu"]
    assert engines.ran == ["gpu", "cpu"]
    assert "mlx-whisper failed" in caplog.text


def test_a_cancelled_gpu_run_does_not_start_again_on_the_processor(engines):
    def cancelled():
        raise JobCancelledError

    engines.gpu = cancelled
    with pytest.raises(JobCancelledError):
        engines.run()
    assert engines.ran == ["gpu"]


# -- the helper process --------------------------------------------------------------


@pytest.fixture
def helper(monkeypatch, tmp_path):
    """10 s of audio with speech at 2-4 s and 7-9 s; the helper process is faked and
    answers ``reply`` in the times of the joined speech."""
    rate = local_whisper.RATE
    state = SimpleNamespace(audio=tmp_path / "a.wav", heard=None, code=0, printed=[],
                            reply=[{"words": [{"word": "yksi", "start": 0.5, "end": 1.0},
                                              {"word": "kaksi", "start": 2.5,
                                               "end": 3.0}]}])
    state.audio.touch()
    state.speech = [{"start": 2 * rate, "end": 4 * rate},
                    {"start": 7 * rate, "end": 9 * rate}]
    # CI does not install the optional engine.
    monkeypatch.setitem(sys.modules, "faster_whisper", ModuleType("faster_whisper"))
    monkeypatch.setitem(sys.modules, "faster_whisper.audio", SimpleNamespace(
        decode_audio=lambda _path, sampling_rate: np.zeros(10 * sampling_rate)))
    monkeypatch.setitem(sys.modules, "faster_whisper.vad", SimpleNamespace(
        get_speech_timestamps=lambda _audio: state.speech))

    def run(command, _cwd, on_line, _cancel):
        audio, out = command[5:7]
        state.heard = np.fromfile(audio, dtype=np.float32).size / rate
        state.asked = command[7:]
        for line in state.printed:
            on_line(line)
        Path(out).write_text(json.dumps({"segments": state.reply}), encoding="utf-8")
        return state.code

    monkeypatch.setattr(local_whisper, "run_process", run)
    return state


def test_the_gpu_hears_only_speech_and_the_times_are_put_back(helper):
    segments = local_whisper.recognise_mlx(helper.audio, "fi", None)
    assert helper.heard == 4.0, "the silence is left out"
    assert helper.asked == [local_whisper.MLX_MODEL, local_whisper.MLX_REVISION, "fi"]
    assert segments == [{"words": [{"word": "yksi", "start": 2.5, "end": 3.0},
                                   {"word": "kaksi", "start": 7.5, "end": 8.0}]}]


def test_the_helpers_progress_is_passed_on(helper):
    helper.printed = ['{"progress": 0.5}', "Fetching 2 files", '{"progress": 1.0}']
    seen = []
    local_whisper.recognise_mlx(helper.audio, None, seen.append)
    assert seen == [0.45, 0.9]


class _Told:
    """A job's progress that keeps what it was told, in order."""

    cancelled = False

    def __init__(self):
        self.seen = []

    def __call__(self, value):
        self.seen.append(value)

    def note(self, message):
        self.seen.append(message)


def test_the_first_run_says_that_it_downloads(helper):
    """1.6 GB with an empty bar and no word looks like a crash (owner, 2026-12-30)."""
    helper.printed = ["Installed 30 packages", '{"downloaded": 0.0}',
                      '{"downloaded": 0.35}', '{"progress": 0.0}', '{"progress": 1.0}']
    told = _Told()
    local_whisper.recognise_mlx(helper.audio, None, told)
    assert told.seen == [
        str(t("job.whisper.preparing")), str(t("job.whisper.downloading", percent=0)),
        str(t("job.whisper.downloading", percent=35)), 0.0, 0.9]
    assert "35" in told.seen[2]


def test_the_processor_says_so_too_before_it_fetches_its_model(monkeypatch, helper):
    told = _Told()

    def model(*_args, **_options):
        assert told.seen == [str(t("job.whisper.preparing"))]
        return SimpleNamespace(transcribe=lambda *_a, **_k: (
            [SimpleNamespace(end=5.0, words=[SimpleNamespace(
                word="yksi", start=0.5, end=1.0)])], SimpleNamespace(duration=10.0)))

    monkeypatch.setattr(local_whisper, "_model_factory", lambda: model)
    local_whisper.recognise_cpu(helper.audio, "small", None, told, None)
    assert told.seen[1:] == [0.45]


def test_the_worker_reports_the_download_of_the_weights_only(capsys):
    bar = whisper_mlx_worker.Download(total=0, unit="B", desc="Reconstructing")
    other = whisper_mlx_worker.Download(total=0, unit="B", desc="Downloading bytes")
    bar.total = 300
    bar.update(300)  # config.json alone is not worth a word
    bar.total += 1_600_000_000
    for _ in range(1000):
        bar.update(1_600_000)
        other.update(1_600_000)
    lines = [json.loads(line)["downloaded"]
             for line in capsys.readouterr().out.splitlines()]
    assert lines[0] < 0.02
    assert lines[-1] == 1.0
    assert lines == sorted(lines)
    assert len(lines) <= 101


@pytest.mark.parametrize(("start", "end"), [
    (float("nan"), 1.0), (0.5, float("nan")), (0.5, float("inf")),
    (-1.0, 0.5), (0.5, 60.0)])
def test_impossible_times_are_a_failure_not_a_transcript(helper, start, end):
    helper.reply = [{"words": [{"word": "x", "start": start, "end": end}]}]
    with pytest.raises(local_whisper.WhisperError, match="Impossible"):
        local_whisper.recognise_mlx(helper.audio, None, None)


def test_no_words_is_a_failure(helper):
    helper.reply = []
    with pytest.raises(local_whisper.WhisperError, match="no word-timed"):
        local_whisper.recognise_mlx(helper.audio, None, None)


def test_no_speech_at_all_does_not_start_the_helper(helper):
    helper.speech = []
    with pytest.raises(local_whisper.WhisperError, match="no word-timed"):
        local_whisper.recognise_mlx(helper.audio, None, None)
    assert helper.heard is None


def test_a_word_over_a_joint_stays_in_one_part(helper):
    helper.reply = [{"words": [{"word": "x", "start": 1.9, "end": 2.3}]}]
    word = local_whisper.recognise_mlx(helper.audio, None, None)[0]["words"][0]
    assert (round(word["start"], 3), round(word["end"], 3)) == (6.9, 7.3)


def test_a_failed_helper_says_why(helper):
    helper.code, helper.printed = 1, ["Traceback", "OSError: no disk space"]
    with pytest.raises(local_whisper.WhisperError, match="no disk space"):
        local_whisper.recognise_mlx(helper.audio, None, None)


def test_cancelling_stops_the_helper(helper):
    progress = SimpleNamespace(cancelled=True)
    helper.code = -15
    with pytest.raises(JobCancelledError):
        local_whisper.recognise_mlx(helper.audio, None, progress)


def test_the_model_is_one_fixed_commit():
    assert len(local_whisper.MLX_REVISION) == 40


def test_the_workers_progress_and_words(capsys):
    with whisper_mlx_worker.Progress(total=200, unit="frames") as bar:
        bar.update(50)
        bar.update(300)
    assert [json.loads(line)["progress"]
            for line in capsys.readouterr().out.splitlines()] == [0.25, 1.0]
    assert whisper_mlx_worker.words_of([
        {"words": [{"word": " hei", "start": 0, "end": 1, "probability": 0.9},
                   {"word": " ", "start": 1, "end": 1}]},
        {"text": "no words"}]) == [
            {"words": [{"word": " hei", "start": 0.0, "end": 1.0}]}]


def test_the_worker_caps_what_mlx_keeps_before_it_loads_the_model(monkeypatch, tmp_path):
    """mlx otherwise holds every buffer it is done with: 5.4 GB at most in place of 2.7 GB
    for 8 minutes, with the same words in the same time (M1 Max, 2026-12-30)."""
    done = []

    class Whisper:
        def decode(self, _window, _options):
            """Wrapped by the worker."""

    def transcribe(*_args, **_options):
        done.append("transcribe")
        return {"segments": []}

    def download(*_args, **_options):
        return "folder"

    for name, module in {
            "mlx": ModuleType("mlx"),
            "mlx.core": SimpleNamespace(set_cache_limit=done.append),
            "mlx_whisper": SimpleNamespace(transcribe=transcribe),
            "mlx_whisper.transcribe": SimpleNamespace(),
            "mlx_whisper.whisper": SimpleNamespace(Whisper=Whisper),
            "huggingface_hub": SimpleNamespace(snapshot_download=download)}.items():
        monkeypatch.setitem(sys.modules, name, module)
    sys.modules["mlx"].core = sys.modules["mlx.core"]
    audio = tmp_path / "speech.f32"
    np.zeros(16, np.float32).tofile(audio)
    out = tmp_path / "words.json"
    assert whisper_mlx_worker.main([str(audio), str(out), "m", "r", ""]) == 0
    assert done == [whisper_mlx_worker.KEPT_BYTES, "transcribe"]
    assert whisper_mlx_worker.KEPT_BYTES == 100_000_000


# -- the comparison script -------------------------------------------------------------


def _compare_module():
    spec = importlib.util.spec_from_file_location("whisper_mlx_compare", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _words(*pairs):
    return [{"word": word, "start": start, "end": start + 0.1} for word, start in pairs]


def test_the_comparison_measures_shifts_only_between_the_same_words():
    compare = _compare_module().compare
    cpu = _words(("Hei,", 1.0), ("tämä", 2.0), ("on", 3.0), ("testi", 4.0))
    gpu = _words(("hei", 1.01), ("tämä", 2.0), ("oli", 3.0), ("testi.", 4.2))
    found = compare(cpu, gpu)
    assert found["same"] == 3
    assert found["shifts_ms"] == [0, 10, 200]
    assert found["moved"] == [(4.0, 4.2, "testi")], "over 50 ms"
    assert found["differences"] == [(3.0, "on", "oli")]


def test_the_comparison_survives_no_words_in_common():
    found = _compare_module().compare(_words(("a", 0.0)), [])
    assert (found["same"], found["shifts_ms"], found["moved"]) == (0, [], [])
    assert found["differences"] == [(0.0, "a", "")]


def test_the_report_says_which_words_moved_and_where(capsys):
    word = {"seconds": 2.0, "words": _words(("testi", 61.0))}
    moved = {"seconds": 1.0, "words": _words(("testi", 66.95))}
    _compare_module().report("gpu", word, moved)
    assert "testi: cpu 1:01.00  |  gpu 1:06.95" in capsys.readouterr().out


def _attempts(*attempts):
    """What Whisper's decoder gives at each temperature, the way mlx-whisper asks."""
    given = iter(attempts)
    decode = whisper_mlx_worker.least_bad(lambda _model, _window, _options: next(given))
    return [decode(None, None, SimpleNamespace(temperature=attempt.temperature))
            for attempt in attempts]


def _attempt(temperature, logprob, compression=1.5, no_speech=0.0):
    return Attempt(f"at {temperature}", temperature, logprob, compression, no_speech)


@dataclass(frozen=True)
class Attempt:
    text: str
    temperature: float
    avg_logprob: float
    compression_ratio: float
    no_speech_prob: float


def test_a_window_no_temperature_can_read_gets_the_likeliest_try_not_the_last():
    """mlx-whisper keeps the last try, which is drawn at temperature 1.0: random words,
    others on every run ("tut damage on ju ...", Olli's laptop, 2026-12-30)."""
    found = _attempts(_attempt(0.0, -1.1), _attempt(0.2, -1.4), _attempt(1.0, -3.0))
    assert found[-1].text == "at 0.0"
    assert found[-1].temperature == 1.0, "so it is not the next window's context"


def test_a_repeating_try_is_chosen_only_when_all_repeat():
    loop = _attempt(0.0, -0.1, compression=9.0)
    assert _attempts(loop, _attempt(0.4, -1.5), _attempt(1.0, -3.0))[-1].text == "at 0.4"
    assert _attempts(loop, _attempt(1.0, -3.0, compression=5.0))[-1].text == "at 0.0"


def test_a_last_try_that_is_good_enough_or_silence_is_kept():
    assert _attempts(_attempt(0.0, -1.1), _attempt(1.0, -0.9))[-1].text == "at 1.0"
    silent = _attempt(1.0, -3.0, no_speech=0.9)
    assert _attempts(_attempt(0.0, -1.1), silent)[-1].text == "at 1.0"


def test_one_windows_tries_are_not_the_next_ones():
    found = _attempts(_attempt(0.0, -0.1), _attempt(0.0, -1.2), _attempt(1.0, -3.0))
    assert found[-1].avg_logprob == -1.2


@pytest.fixture
def long_helper(helper, monkeypatch):
    """60 s of speech; ``cpu`` is what the processor finds in a piece it is given."""
    rate = local_whisper.RATE
    monkeypatch.setattr(sys.modules["faster_whisper.audio"], "decode_audio",
                        lambda _path, sampling_rate:
                        np.arange(100 * sampling_rate) / rate)
    helper.speech = [{"start": 0, "end": 20 * rate}, {"start": 50 * rate,
                                                      "end": 90 * rate}]
    helper.pieces = []
    helper.cpu = lambda: [{"words": [{"word": "puuttui", "start": 15.0, "end": 16.0}]}]

    def cpu(audio, model, language, progress, _threads):
        helper.pieces.append((round(float(audio[0]), 2), len(audio) / rate, language))
        assert model == "large-v3-turbo"
        if progress is not None:
            progress(0.3)
        return helper.cpu()

    monkeypatch.setattr(local_whisper, "recognise_cpu", cpu)
    helper.reply = [{"words": _words(*((f"w{at}", at) for at in range(0, 20, 4)))},
                    {"words": _words(*((f"w{at}", at) for at in range(44, 60, 4)))}]
    return helper


def _found(segments):
    return [(word["word"], word["start"]) for segment in segments
            for word in segment["words"]]


def test_a_stretch_of_speech_the_gpu_left_out_is_done_on_the_processor(long_helper):
    """mlx-whisper left out 40 words in a row of read Finnish, the same ones on each of
    three runs, and nothing in its answer says so (M2, 2026-12-30)."""
    seen = []
    found = _found(local_whisper.recognise_mlx(long_helper.audio, "fi", seen.append))
    assert long_helper.pieces[0] == (13.1, pytest.approx(44 - 13.1), "fi"), \
        "from a little before the words stopped"
    assert [word for word, _ in found] == [
        "w0", "w4", "w8", "w12", "w16", "puuttui", "w44", "w48", "w52", "w56"]
    assert dict(found)["puuttui"] == pytest.approx(13.1 + 15.0 + 30.0), \
        "in the recording's time, after the silence"
    assert seen == [0.9], "the piece's own progress (0.3) is not the recording's"


def test_filling_a_gap_says_what_goes_on_and_then_takes_it_back(long_helper):
    """The processor has a model of its own: 1.6 GB more on a Mac that has only used the
    GPU, and minutes of a bar that stands still look like a crash (owner, 2026-12-30)."""
    long_helper.reply = [{"words": _words(("yksi", 25.0))}]
    told = _Told()
    local_whisper.recognise_mlx(long_helper.audio, None, told)
    assert len({end for _start, end, _ in long_helper.pieces}) > 1, "two gaps"
    assert told.seen == [str(t("job.whisper.preparing")), str(t("job.whisper.filling")),
                         0.9], "once, and the bar moves again before the word times"


def test_speech_left_out_at_the_start_or_the_end_is_found_too(long_helper):
    long_helper.reply = [{"words": _words(*((f"w{at}", at) for at in range(16, 40, 4)))}]
    local_whisper.recognise_mlx(long_helper.audio, None, None)
    assert [round(seconds) for _, seconds, _ in long_helper.pieces][:2] == [16, 60 - 33]


def test_a_word_stretched_over_the_missing_ones_does_not_hide_them(long_helper):
    long_helper.reply[0]["words"][-1]["end"] = 44.0
    found = local_whisper.recognise_mlx(long_helper.audio, None, None)
    assert "puuttui" in dict(_found(found))


@pytest.mark.parametrize("error", [
    local_whisper.WhisperError("error.transcribe.whisper_failed", error="no speech"),
    OSError("net")])
def test_a_gap_the_processor_finds_nothing_in_stays(long_helper, error, caplog):
    """Laughter and music pass the speech detector too."""
    def fail():
        raise error

    long_helper.cpu = fail
    assert len(_found(local_whisper.recognise_mlx(long_helper.audio, None, None))) == 9
    assert "left out" in caplog.text


def test_cancelling_while_a_gap_is_filled_is_a_cancel(long_helper):
    def cancel():
        raise JobCancelledError

    long_helper.cpu = cancel
    with pytest.raises(JobCancelledError):
        local_whisper.recognise_mlx(long_helper.audio, None, None)


def test_ordinary_pauses_are_not_filled(long_helper):
    long_helper.reply = [{"words": _words(*((f"w{at}", at) for at in range(0, 60, 9)))}]
    told = _Told()
    local_whisper.recognise_mlx(long_helper.audio, None, told)
    assert long_helper.pieces == []
    assert told.seen == [str(t("job.whisper.preparing"))]


def test_a_try_that_skips_too_is_made_again_from_another_place(long_helper):
    """The model skips speech when a window starts at an unlucky place, on the processor
    as well: 17 words of 50 from one start, all from another (2026-12-30)."""
    late = [{"words": _words(("myöhä", 26.0))}]
    full = [{"words": _words(("vanha", 0.5),
                             *((f"p{at}", at) for at in range(4, 28, 4)))}]
    tries = [late, full]
    long_helper.cpu = lambda: tries.pop(0)
    found = [word for word, _ in _found(
        local_whisper.recognise_mlx(long_helper.audio, None, None))]
    assert len(long_helper.pieces) == 2, "no more once there is no gap"
    assert "myöhä" not in found, "the fuller try, not both"
    assert [word for word in found if word.startswith("p")] == [
        "p4", "p8", "p12", "p16", "p20", "p24"]
    assert "vanha" not in found, "a word from before the gap is there already"
