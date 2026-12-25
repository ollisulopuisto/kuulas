import shutil
from pathlib import Path

import numpy as np
import soundfile as sf
from nhsx import read as read_nhsx
from test_sesx import clip, document, track

from kuulas import cli
from kuulas.resume import read_resume
from kuulas.session import Session

FIXTURE = (Path(__file__).parents[2] / "podcast" / "packages" / "nhsx" /
           "tests" / "data" / "h-test A.nhsx")


def test_import_nhsx_command_creates_a_project_with_the_session(tmp_path, capsys):
    nhsx_path = tmp_path / "h-test A.nhsx"
    shutil.copy(FIXTURE, nhsx_path)
    audio = tmp_path / "h-test Files"
    audio.mkdir()
    for item in read_nhsx(nhsx_path).files:
        sf.write(audio / item.name, np.zeros(48_000, dtype=np.float32), 48_000,
                 subtype="PCM_16")
    project = tmp_path / "Imported.kuulas"

    assert cli.main(["import-session", str(nhsx_path), str(project)]) == 0

    assert "Imported.kuulas" in capsys.readouterr().out
    session = Session(project)
    try:
        assert len(session.state.tracks) == 6
    finally:
        session.close()


def test_import_nhsx_command_reports_a_bad_file(tmp_path, capsys):
    bad = tmp_path / "bad.nhsx"
    bad.write_text("not xml")
    assert cli.main(["import-session", str(bad), str(tmp_path / "X.kuulas")]) == 1
    assert capsys.readouterr().err


def test_import_nhsx_folder_defaults_to_the_session_name_beside_it(tmp_path, capsys):
    nhsx_path = tmp_path / "h-test A.nhsx"
    shutil.copy(FIXTURE, nhsx_path)
    audio = tmp_path / "h-test Files"
    audio.mkdir()
    for item in read_nhsx(nhsx_path).files:
        sf.write(audio / item.name, np.zeros(48_000, dtype=np.float32), 48_000,
                 subtype="PCM_16")

    assert cli.main(["import-session", str(nhsx_path)]) == 0

    assert (tmp_path / "h-test A.kuulas").is_dir()


def test_import_nhsx_refuses_a_file_as_the_project_folder(tmp_path, capsys):
    nhsx_path = tmp_path / "a.nhsx"
    shutil.copy(FIXTURE, nhsx_path)
    assert cli.main(["import-session", "folder", str(nhsx_path)]) == 1
    assert "Traceback" not in capsys.readouterr().err
    assert nhsx_path.is_file()


def test_import_nhsx_command_remembers_the_session_marks(tmp_path, capsys):
    """Start-screen import (#254): the editor restores in/out from resume.json."""
    nhsx_path = tmp_path / "h-test A.nhsx"
    shutil.copy(FIXTURE, nhsx_path)
    audio = tmp_path / "h-test Files"
    audio.mkdir()
    for item in read_nhsx(nhsx_path).files:
        sf.write(audio / item.name, np.zeros(48_000, dtype=np.float32), 48_000,
                 subtype="PCM_16")
    project = tmp_path / "Marks.kuulas"

    assert cli.main(["import-session", str(nhsx_path), str(project)]) == 0

    resume = read_resume(project)
    assert resume is not None
    assert resume["in"] == round(62.5 * 48_000)
    assert resume["out"] == round(72.5 * 48_000)


def test_import_session_takes_an_audition_session_and_says_what_stayed_behind(
        tmp_path, capsys):
    sf.write(tmp_path / "a.wav", np.zeros(48_000, dtype=np.float32), 48_000)
    rack = '<effectsRack><slot><component name="DeNoise"/></slot></effectsRack>'
    source = tmp_path / "Ep.sesx"
    source.write_text(document(track("Anna", clip(0, 0, 4800), rack=rack)),
                      encoding="utf-8")
    assert cli.main(["import-session", str(source)]) == 0
    said = capsys.readouterr().out
    assert "1 tracks, 1 media files" in said
    assert "DeNoise" in said


def test_the_commands_old_name_still_works(tmp_path):
    assert cli.main(["import-nhsx", str(tmp_path / "gone.nhsx")]) == 1
