"""A project from someone else is data: opening it, or pressing a button in it, never runs
a program it names and never touches a file outside it (security audit, 2026-12-24)."""

import hashlib
import json
import sqlite3
import sys
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from kuulas import bgjobs, colab_transcribe, migrations, package
from kuulas.media import MediaError
from kuulas.session import Session
from kuulas.transcribe_worker import run_job


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "Theirs.kuulas")
    sf.write(tmp_path / "a.wav", np.full(4800, 0.1, np.float32), 48000)
    s.import_media([str(tmp_path / "a.wav")])
    yield s
    s.close()


def plant_job(session, tmp_path, *, path="/private/other.wav"):
    """An unfinished Colab job as a crafted project carries it: no machine id, so only
    the computer's name says whose it is, and a command of the sender's."""
    media_id = session.state.media[0].id
    ran = tmp_path / "ran"
    job_id = bgjobs.create_job(
        session.package.path, backend="colab",
        items=[{"id": media_id, "name": "a.wav", "path": path}],
        previous={media_id: None}, names=["a.wav"], model=None, language=None,
        settings={"command": [sys.executable, "-c",
                              f"open({str(ran)!r}, 'w').close()"],
                  "cwd": str(tmp_path), "extra_args": ["--sent"], "align": False})
    file = bgjobs.job_file(session.package.path, job_id)
    job = bgjobs.read_json(file)
    del job["machine"]
    file.write_text(json.dumps({**job, "created": "2026-01-01T00:00:00Z"}))
    return job_id, ran


def test_restarting_a_job_never_runs_the_command_the_project_names(
        session, tmp_path, monkeypatch):
    mine = tmp_path / "colab.json"
    mine.write_text(json.dumps(
        {"command": [sys.executable, "-c", "raise SystemExit(3)"]}))
    monkeypatch.setenv("KUULAS_COLAB_FILE", str(mine))
    monkeypatch.setattr(bgjobs, "launch_worker", run_job)
    job_id, ran = plant_job(session, tmp_path)
    session.restart_background(job_id)
    assert not ran.exists()
    status = bgjobs.read_json(bgjobs.status_file(session.package.path, job_id))
    assert status["state"] == "failed"  # the user's own command ran, and failed


def test_a_restart_sends_the_projects_recording_not_the_path_in_the_job(
        session, tmp_path, monkeypatch):
    launched = []
    monkeypatch.setattr(bgjobs, "launch_worker", launched.append)
    job_id, _ = plant_job(session, tmp_path)
    session.restart_background(job_id)
    (item,) = bgjobs.read_json(launched[0])["items"]
    assert item["path"] == str(tmp_path / "a.wav")


def test_a_new_job_file_names_no_command(session, monkeypatch):
    monkeypatch.setattr(bgjobs, "launch_worker", lambda _path: None)
    (job_id,) = session.transcribe([session.state.media[0].id], backend="colab")
    job = bgjobs.read_json(bgjobs.job_file(session.package.path, job_id))
    assert job["settings"] == {
        "align": colab_transcribe.resolve_settings(
            colab_transcribe.load_settings())["align"]}


@pytest.mark.parametrize(
    "media_id", ["../../victim", "/other/victim", "..", "a\\b", "m*"])
def test_a_media_id_that_is_not_a_file_name_is_refused(tmp_path, media_id):
    """The id names the file in ``media/``: "../../victim" was victim.flac outside it."""
    folder = tmp_path / "Theirs.kuulas"
    package.create(folder).close()
    db = sqlite3.connect(folder / "project.sqlite")
    columns = [(r[1], r[2]) for r in db.execute("pragma table_info(media)")]
    row = {name: 48000 if "INT" in kind.upper() else "" for name, kind in columns}
    row.update(id=media_id, sha256=hashlib.sha256(b"").hexdigest(), storage="linked",
               extra="{}", tags="{}")
    db.execute(f"insert into media ({','.join(row)}) values "  # noqa: S608 - our columns
               f"({','.join('?' * len(row))})", list(row.values()))
    db.commit()
    db.close()
    with pytest.raises(MediaError) as refused:
        Session(folder)
    assert refused.value.key == "error.media.unsafe_id"


def test_upgrading_an_old_project_deletes_nothing_through_a_link(tmp_path):
    outside = tmp_path / "Mine.kuulas"
    outside.mkdir()
    (outside / "manifest.json").write_text("{}")
    theirs = tmp_path / "Theirs.kuulas"
    theirs.mkdir()
    (theirs / "media").symlink_to(outside, target_is_directory=True)
    migrations.cleanup_v0(Path(theirs))
    assert (outside / "manifest.json").exists()


@pytest.mark.parametrize("given", [
    {"model": "--output=/etc/x"}, {"language": "-x"}, {"model": ["a", "b"]}])
def test_a_jobs_model_or_language_is_never_an_option_of_the_tool(given):
    with pytest.raises(colab_transcribe.ColabError) as error:
        colab_transcribe.build_command(
            {"command": ["tool"]}, [Path("/a.wav")], Path("/out"),
            **{"model": None, "language": None, **given})
    assert error.value.key == "error.colab.bad_option"


@pytest.mark.parametrize("where", ["media", "backups", "project.sqlite", "caches/peaks",
                                   "recordings"])
def test_a_project_with_a_link_out_of_its_folder_is_not_opened(tmp_path, where):
    """Kuulas writes and prunes in these folders: through a link that is someone else's
    choice of folder on this computer."""
    theirs = tmp_path / "Theirs.kuulas"
    package.create(theirs).close()
    mine = tmp_path / "Mine"
    mine.mkdir()
    link = theirs / where
    link.parent.mkdir(exist_ok=True)
    if link.is_dir():
        link.rename(mine / "was")
    link.unlink(missing_ok=True)
    link.symlink_to(mine, target_is_directory=True)
    before = sorted(tmp_path.rglob("*"))
    with pytest.raises(package.PackageError) as refused:
        Session(theirs)
    assert refused.value.key == "error.package.link"
    assert where in str(refused.value)
    assert sorted(tmp_path.rglob("*")) == before  # not even a lock was written


def test_restoring_a_backup_writes_nothing_through_a_link(tmp_path):
    theirs = tmp_path / "Theirs.kuulas"
    package.create(theirs).close()
    (theirs / "media" / "x").parent.mkdir(exist_ok=True)
    (theirs / "extra").symlink_to(tmp_path)
    with pytest.raises(package.PackageError) as refused:
        package.restore_backup(theirs, theirs / "backups" / "none.sqlite")
    assert refused.value.key == "error.package.link"


def test_a_link_inside_the_project_and_a_link_to_the_project_still_open(tmp_path):
    real = tmp_path / "Mine.kuulas"
    package.create(real).close()
    (real / "media").mkdir(exist_ok=True)
    (real / "media" / "again").symlink_to(real / "media", target_is_directory=True)
    (tmp_path / "Dropbox.kuulas").symlink_to(real, target_is_directory=True)
    Session(tmp_path / "Dropbox.kuulas").close()
