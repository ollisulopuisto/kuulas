"""A background transcription that ends tells the user with a macOS notification."""

from __future__ import annotations

import subprocess

import pytest

from kuulas import transcribe_worker


class _Run:
    def __init__(self, error=None):
        self.calls = []
        self.error = error

    def __call__(self, argv, **kwargs):
        self.calls.append(argv)
        if self.error:
            raise self.error


@pytest.fixture
def mac(monkeypatch):
    monkeypatch.setattr(transcribe_worker.sys, "platform", "darwin")


JOB = {"names": ["Take 1", "Take 2"]}


def test_a_finished_job_notifies_with_the_names_as_arguments(mac):
    run = _Run()
    assert transcribe_worker.notify_finished(JOB, "completed", run=run) is True
    (argv,) = run.calls
    assert argv[0] == "/usr/bin/osascript"
    assert argv[-2] == "Take 1, Take 2"  # the body is an argument, not part of the script
    assert "Take" not in " ".join(a for a in argv if a.startswith("display"))


def test_a_failed_job_notifies_too(mac):
    run = _Run()
    assert transcribe_worker.notify_finished(JOB, "failed", run=run) is True
    assert run.calls


@pytest.mark.parametrize("state", ["cancelled", "interrupted", "running"])
def test_a_cancel_is_the_users_own_act_and_says_nothing(mac, state):
    run = _Run()
    assert transcribe_worker.notify_finished(JOB, state, run=run) is False
    assert run.calls == []


def test_other_systems_have_no_osascript(monkeypatch):
    monkeypatch.setattr(transcribe_worker.sys, "platform", "linux")
    run = _Run()
    assert transcribe_worker.notify_finished(JOB, "completed", run=run) is False
    assert run.calls == []


def test_a_notification_that_cannot_be_shown_never_fails_the_job(mac):
    assert transcribe_worker.notify_finished(
        JOB, "completed", run=_Run(error=subprocess.TimeoutExpired("osascript", 10))
    ) is True
    assert transcribe_worker.notify_finished(
        JOB, "completed", run=_Run(error=FileNotFoundError())
    ) is True
