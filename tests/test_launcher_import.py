"""Import another editor's session from the start screen into a new project."""

import re

import numpy as np
import pytest
import soundfile as sf
from test_sesx import clip, document, track

from kuulas import desktop, messages
from kuulas.session import Session


class Webview:
    class FileDialog:
        OPEN = "open"
        SAVE = "save"


class Window:
    def __init__(self, answers):
        self.answers = iter(answers)
        self.calls, self.alerts = [], []

    def create_file_dialog(self, kind, **options):
        self.calls.append((kind, options))
        return next(self.answers)

    def evaluate_js(self, script):
        self.alerts.append(script)


def bridge(tmp_path, answers):
    instance = desktop.Bridge(Webview, tmp_path / "recents")
    instance._window = Window(answers)
    opened = []
    instance._opener = opened.append
    return instance, opened


def test_start_page_offers_session_import_in_both_languages():
    for lang in ("en", "fi"):
        messages.set_language(lang)
        page = desktop.launcher_html([])
        assert 'id="import-session"' in page
        assert messages.t("desktop.launcher.import_session") in page
        assert 'wire("import-session", "import", "import_session_project")' in page


def test_import_creates_new_project_and_opens_after_import(tmp_path):
    source = tmp_path / "Interview.nhsx"
    sf.write(tmp_path / "speech.wav", np.zeros(4800), 48000)
    source.write_text('<Session><AudioPool><File Id="1" Name="speech.wav" '
                      'Path="speech.wav"/></AudioPool><Tracks><Track Name="Guest">'
                      '<Region Ref="1" Start="0" Length="0.1" Offset="0"/>'
                      '</Track></Tracks></Session>')
    target = tmp_path / "Interview.kuulas"
    instance, opened = bridge(tmp_path, [[str(source)], [str(target)]])
    assert instance.import_session_project()
    assert opened == [str(target)]
    assert instance._window.calls[0][0] == "open"
    assert instance._window.calls[1][1]["save_filename"] == "Interview.kuulas"
    assert source.read_text().startswith('<Session>')
    session = Session(target)
    try:
        assert session.state.tracks[0].name == "Guest"
        assert len(session.state.media) == 1
    finally:
        session.close()


def test_what_was_left_behind_is_said_before_the_project_opens(tmp_path):
    """The import happens before the project has a window, so nobody else can say it."""
    source = tmp_path / "Ep.sesx"
    source.write_text(document(
        track("Guest", clip(0, 0, 4800)), files=("0", "gone.wav")), encoding="utf-8")
    instance, opened = bridge(tmp_path, [[str(source)], [str(tmp_path / "Ep.kuulas")]])
    assert instance.import_session_project()
    (alert,) = instance._window.alerts
    assert "gone.wav" in alert
    assert opened


#: pywebview 6 takes a file filter only in this form (``webview.util.parse_file_type``).
FILTER = re.compile(r"^([\w ]+)\((\*(?:\.(?:\w+|\*))*(?:;\*(?:\.(?:\w+|\*))*)*)\)$")


@pytest.mark.parametrize("lang", ["en", "fi"])
def test_the_file_dialogs_filters_are_ones_the_window_library_takes(tmp_path, lang):
    """A hyphen in the Finnish name made the start page's import fail without a word."""
    messages.set_language(lang)
    try:
        instance, _ = bridge(tmp_path, [None, None, None])
        instance.import_session_project()
        instance.pick_session()
        instance.pick_media()
        for _, options in instance._window.calls:
            for one in options["file_types"]:
                assert FILTER.match(one), one
        assert "*.nhsx;*.sesx" in instance._window.calls[0][1]["file_types"][0]
    finally:
        messages.set_language("en")


@pytest.mark.parametrize("answers", [[None], [["source.nhsx"], None]])
def test_cancel_does_not_create_or_open_project(tmp_path, answers):
    instance, opened = bridge(tmp_path, answers)
    assert not instance.import_session_project()
    assert not opened
    assert not list(tmp_path.glob("*.kuulas"))


def test_existing_project_is_never_imported_into(tmp_path):
    target = tmp_path / "Existing.kuulas"
    target.mkdir()
    sentinel = target / "recorded.wav"
    sentinel.write_bytes(b"recording")
    instance, opened = bridge(tmp_path, [["source.nhsx"], [str(target)]])
    assert not instance.import_session_project()
    assert not opened
    assert sentinel.read_bytes() == b"recording"
    assert not (target / "manifest.json").exists()
    assert instance._window.alerts


def test_bad_source_does_not_open_project(tmp_path):
    source = tmp_path / "Bad.nhsx"
    source.write_text("broken")
    instance, opened = bridge(tmp_path, [[str(source)], [str(tmp_path / "New")]])
    assert not instance.import_session_project()
    assert not opened
    assert instance._window.alerts
