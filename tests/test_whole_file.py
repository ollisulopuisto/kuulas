"""One writer for every small file: the old one or the new one, never half."""

import json
import os
from concurrent.futures import ThreadPoolExecutor

import pytest

from kuulas import automix, colab_transcribe, logsetup, messages, ui_prefs, whole_file


def test_a_failed_write_leaves_the_old_file_and_no_leftovers(tmp_path, monkeypatch):
    path = tmp_path / "settings.json"
    whole_file.write_text(path, "old")

    def full_disk(_fd):
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(os, "fsync", full_disk)
    with pytest.raises(OSError, match="No space"):
        whole_file.write_text(path, "new")
    assert path.read_text() == "old"
    assert os.listdir(tmp_path) == ["settings.json"]


def test_many_writers_at_once_leave_one_whole_file(tmp_path):
    path = tmp_path / "new folder" / "settings.json"
    texts = [json.dumps({"writer": n, "fill": str(n) * 20_000}) for n in range(8)]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda text: whole_file.write_text(
            path, text, make_folder=True), texts * 5))
    assert path.read_text() in texts
    assert os.listdir(path.parent) == ["settings.json"]


def test_a_folder_that_is_gone_is_not_made_again(tmp_path):
    """A project moved while it was open must not leave a ghost of itself behind."""
    with pytest.raises(OSError, match="No such file"):
        whole_file.write_text(tmp_path / "Moved.kuulas" / "resume.json", "{}")
    assert not os.listdir(tmp_path)


def test_a_link_left_in_the_folder_is_never_written_through(tmp_path):
    recording = tmp_path / "recording.wav"
    recording.write_text("audio")
    path = tmp_path / "settings.json"
    (tmp_path / "settings.json.tmp").symlink_to(recording)
    whole_file.write_text(path, "new")
    assert recording.read_text() == "audio"


@pytest.mark.parametrize(("save", "path"), [
    (lambda: messages.save_language_setting("fi"), messages.settings_file),
    (lambda: logsetup.save_level_setting("DEBUG"), messages.settings_file),
    (lambda: automix.save_settings({"command": "x"}), automix.settings_path),
    (lambda: colab_transcribe.save_settings({"model": "x"}),
     colab_transcribe.settings_path),
    (lambda: ui_prefs.update({"kuulas.theme": "dark"}), ui_prefs.prefs_path),
])
def test_settings_survive_a_crash_while_they_are_written(
        save, path, tmp_path, monkeypatch):
    monkeypatch.setenv("KUULAS_SETTINGS_FILE", str(tmp_path / "settings.json"))
    file = path()
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text('{"kept": 1}', encoding="utf-8")

    def crash(*_a, **_k):
        raise OSError(5, "crash")

    monkeypatch.setattr(os, "fsync", crash)
    monkeypatch.setattr(os, "replace", crash)
    with pytest.raises((OSError, automix.AutomixError, colab_transcribe.ColabError)):
        save()
    assert file.read_text(encoding="utf-8") == '{"kept": 1}'
