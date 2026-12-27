"""Test versions through the updater: the setting, and what the release text says."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from kuulas import messages, update_channel

scripts_dir = Path(__file__).parent.parent / "scripts"
if str(scripts_dir) not in sys.path:
    sys.path.insert(0, str(scripts_dir))

import make_appcast  # noqa: E402
import release_notes  # noqa: E402


@pytest.fixture
def settings(tmp_path, monkeypatch):
    path = tmp_path / "kuulas" / "settings.json"
    monkeypatch.setattr(messages, "settings_file", lambda: path)
    return path


def test_test_versions_are_off_until_chosen(settings):
    assert update_channel.channels() == []
    update_channel.save(True)
    assert update_channel.channels() == ["test"]
    update_channel.save(False)
    assert update_channel.channels() == []


def test_the_other_settings_stay(settings):
    settings.parent.mkdir()
    settings.write_text(json.dumps({"log_level": "DEBUG"}))
    update_channel.save(True)
    assert json.loads(settings.read_text()) == {"log_level": "DEBUG",
                                                "test_updates": True}


@pytest.mark.parametrize("text", ["{", "[]", '{"test_updates": "yes"}'])
def test_a_damaged_file_never_brings_test_versions(settings, text):
    settings.parent.mkdir()
    settings.write_text(text)
    assert update_channel.channels() == []


def test_the_feed_and_the_app_name_the_same_channel():
    assert make_appcast.TEST_CHANNEL == update_channel.CHANNEL


CHANGELOG = ("# Changelog\n\n## [Unreleased]\n{new}\n"
             "## [v1.2] - 2026\n\n- Old.\n\n## [v1.1]\n")


def test_a_test_version_tells_what_is_new_since_the_release():
    text = CHANGELOG.format(new="\n- New.\n")
    assert release_notes.notes(text, "1.2") == "- New."


def test_a_release_tells_its_own_section():
    assert release_notes.notes(CHANGELOG.format(new=""), "1.2") == "- Old."


def test_a_version_without_a_section_stops_the_build():
    with pytest.raises(SystemExit):
        release_notes.notes(CHANGELOG.format(new="\n- New.\n"), "1.3")
