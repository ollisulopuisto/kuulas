"""Closing a window while a transcription runs: the window stays and asks.

The job runs in a process of its own, so it would go on unseen. The answer comes back
through quit_window."""

from __future__ import annotations

import json
import threading

from kuulas import bgjobs, desktop


class _Webview:
    class FileDialog:
        FOLDER = "folder"
        SAVE = "save"


class _Window:
    def __init__(self, fail=False):
        self.scripts = []
        self.destroyed = 0
        self.fail = fail

    def evaluate_js(self, script):
        if self.fail:
            raise RuntimeError("no page")
        self.scripts.append(script)

    def destroy(self):
        self.destroyed += 1


class _Project:
    folder = "/p/Show.kuulas"

    def record_busy(self):
        return None

    def stop(self):
        pass


def _job(state, foreign=False):
    return {"id": "j1", "title": "Take 1", "state": state, "foreign": foreign}


def _bridge(tmp_path, monkeypatch, jobs, window=None):
    bridge = desktop.Bridge(_Webview, tmp_path / "recents.json")
    bridge._window = window or _Window()
    bridge._project = _Project()
    monkeypatch.setattr(desktop.bgjobs, "job_ids", lambda folder: [j["id"] for j in jobs])
    monkeypatch.setattr(desktop.bgjobs, "describe", lambda folder, job_id: jobs[0])
    return bridge


def test_a_window_with_nothing_running_closes(tmp_path, monkeypatch):
    bridge = _bridge(tmp_path, monkeypatch, [_job("completed")])
    assert bridge.closing() is True
    assert bridge._window.scripts == []


def test_the_launcher_page_closes(tmp_path, monkeypatch):
    bridge = _bridge(tmp_path, monkeypatch, [_job("running")])
    bridge._project = None
    assert bridge.closing() is True


def test_another_computers_job_is_not_asked_about(tmp_path, monkeypatch):
    bridge = _bridge(tmp_path, monkeypatch, [_job("running", foreign=True)])
    assert bridge.closing() is True


def test_a_running_job_vetoes_the_close_and_the_page_asks(tmp_path, monkeypatch):
    window = _MainThreadWindow()
    bridge = _bridge(tmp_path, monkeypatch, [_job("running")], window=window)
    assert bridge.closing() is False
    assert window.asked.wait(30)
    (script,) = bridge._window.scripts
    assert script.startswith("window.kuulasQuitAsk&&window.kuulasQuitAsk(")
    info = json.loads(script.split("kuulasQuitAsk(")[1].rstrip(")"))
    assert info == {"count": 1, "titles": ["Take 1"]}


class _MainThreadWindow(_Window):
    """pywebview on the Mac: ``closing`` runs on the Cocoa main thread, and evaluate_js
    queues the script on that same thread and waits for it. Called from the hook it can
    never finish (owner, 2026-12-16: Kuulas would not quit while Colab transcribed)."""

    def __init__(self, fail=False):
        super().__init__(fail)
        self.main = threading.get_ident()
        self.asked = threading.Event()

    def evaluate_js(self, script):
        assert threading.get_ident() != self.main, "evaluate_js on the main thread hangs"
        super().evaluate_js(script)
        self.asked.set()


def test_the_question_is_not_asked_on_the_closing_thread(tmp_path, monkeypatch):
    window = _MainThreadWindow()
    bridge = _bridge(tmp_path, monkeypatch, [_job("running")], window=window)
    assert bridge.closing() is False  # returns at once; the page is asked meanwhile
    assert window.asked.wait(30)
    assert window.scripts[0].startswith("window.kuulasQuitAsk&&")


def test_a_page_that_cannot_be_asked_closes_as_before(tmp_path, monkeypatch):
    window = _MainThreadWindow(fail=True)
    bridge = _bridge(tmp_path, monkeypatch, [_job("queued")], window=window)
    bridge.closing()
    deadline = threading.Event()
    for _ in range(200):
        if window.destroyed:
            break
        deadline.wait(0.01)
    assert window.destroyed == 1  # nobody to ask: the window closes after all
    assert bridge.closing() is True


def test_continue_in_the_background_leaves_the_job_and_closes(tmp_path, monkeypatch):
    cancelled = []
    monkeypatch.setattr(bgjobs, "request_cancel", lambda f, j: cancelled.append(j))
    bridge = _bridge(tmp_path, monkeypatch, [_job("running")])
    bridge.quit_window(False)
    assert cancelled == []
    assert bridge._window.destroyed == 1
    assert bridge.closing() is True  # the answer was given: the close goes through


def test_cancel_asks_the_job_to_stop_and_closes(tmp_path, monkeypatch):
    cancelled = []
    monkeypatch.setattr(bgjobs, "request_cancel", lambda f, j: cancelled.append((f, j)))
    bridge = _bridge(tmp_path, monkeypatch, [_job("running")])
    bridge.quit_window(True)
    assert cancelled == [("/p/Show.kuulas", "j1")]
    assert bridge._window.destroyed == 1
