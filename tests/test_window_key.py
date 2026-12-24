"""Another user account on the same computer reaches 127.0.0.1 too. Only who holds the
project's secret may read or drive it: the window Kuulas opened (a cookie it got from the
address it opened) and ``kuulas ctl`` (the token in the 0600 discovery file)."""

import re
import stat
import threading
from pathlib import Path

import pytest
import uvicorn
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from kuulas import cli
from kuulas.engine import Engine
from kuulas.server import create_app
from kuulas.session import Session

TOKEN = "the-project's-secret"  # noqa: S105 - made up
HOST = "http://127.0.0.1:8765"
WS = "ws://127.0.0.1:8765/api/live"  # in full: the test client forgets its base here


@pytest.fixture
def app(tmp_path):
    session = Session(tmp_path / "A.kuulas")
    engine = Engine(session)
    ui = tmp_path / "ui"
    ui.mkdir()
    (ui / "index.html").write_text("<title>the page</title>", encoding="utf-8")
    yield create_app(session, engine, language="en", ui_dir=ui, ctl_token=TOKEN)
    engine.close()
    session.close()


@pytest.fixture
def stranger(app):
    with TestClient(app, base_url=HOST) as client:
        yield client


def opened(client) -> None:
    assert client.get("/", params={"key": TOKEN}).text == "<title>the page</title>"


@pytest.mark.parametrize("headers", [
    {}, {"Origin": HOST}, {"X-Kuulas-Token": "wrong"}, {"Authorization": "Bearer ä"},
    {"Cookie": "kuulas-8765=wrong"}])
def test_without_the_secret_nothing_is_read_or_changed(stranger, headers):
    headers = {k: v.encode() for k, v in headers.items()}
    assert stranger.get("/api/state", headers=headers).status_code == 403
    assert stranger.post("/api/transport", json={"action": "stop"},
                         headers=headers).status_code == 403
    with pytest.raises(WebSocketDisconnect) as refused, stranger.websocket_connect(
            WS, headers=headers):
        pass
    assert refused.value.code == 1008


def test_the_address_the_window_opens_gives_it_the_cookie(stranger):
    answer = stranger.get("/", params={"key": TOKEN}, follow_redirects=False)
    assert answer.status_code == 303
    assert answer.headers["location"] == "/"  # the secret leaves the address
    assert answer.headers["cache-control"] == "no-store"
    cookie = answer.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert cookie.startswith("kuulas-8765=")  # each project has a port of its own
    assert stranger.get("/api/state").status_code == 200
    assert stranger.post("/api/transport", json={"action": "stop"},
                         headers={"Origin": HOST}).status_code == 200
    with stranger.websocket_connect(WS, headers={"Origin": HOST}) as ws:
        assert ws.receive_json()["type"] == "hello"


def test_the_cookie_does_not_hold_the_secret_itself(app, stranger):
    """A browser stores cookies and sends them to other ports: what it holds must not
    work as the token of ``kuulas ctl`` or as the key of the address."""
    opened(stranger)
    value = stranger.cookies["kuulas-8765"]
    assert TOKEN not in value
    with TestClient(app, base_url=HOST) as other:
        assert other.get("/api/state",
                         headers={"X-Kuulas-Token": value}).status_code == 403
        assert other.get("/", params={"key": value}).status_code == 403


@pytest.mark.parametrize("key", ["", "wrong", "ä"])
def test_a_wrong_key_gives_no_cookie_and_says_what_to_do(stranger, key):
    answer = stranger.get("/", params={"key": key})
    assert answer.status_code == 403
    assert "set-cookie" not in answer.headers
    assert "Open the project from Kuulas" in answer.text
    assert stranger.get("/").status_code == 403  # nor without a key


def test_the_token_of_kuulas_ctl_works_without_a_cookie(stranger):
    for headers in ({"X-Kuulas-Token": TOKEN}, {"Authorization": f"Bearer {TOKEN}"}):
        assert stranger.get("/api/state", headers=headers).status_code == 200


@pytest.mark.parametrize("site", ["same-site", "cross-site"])
def test_another_page_in_the_same_browser_cannot_use_the_cookie(stranger, site):
    # Cookies do not know ports: a page on another port sends ours along, and an image
    # request has no Origin.
    opened(stranger)
    headers = {"Sec-Fetch-Site": site, "Sec-Fetch-Mode": "no-cors"}
    assert stranger.get("/api/state", headers=headers).status_code == 403
    assert stranger.get("/api/state",
                        headers={"Sec-Fetch-Site": "same-origin"}).status_code == 200


def test_the_browser_is_opened_through_a_private_file(tmp_path, monkeypatch):
    """Other accounts see the arguments of every program, and a browser is started with
    the address as one. Jupyter does the same."""
    seen = {}
    done = threading.Event()

    def fake_run(self, sockets=None):
        self.started = True
        seen["port"] = sockets[0].getsockname()[1]
        assert done.wait(10)

    def fake_open(url):
        path = Path(url.removeprefix("file://"))
        seen.update(url=url, path=path, text=path.read_text(encoding="utf-8"),
                    mode=stat.S_IMODE(path.stat().st_mode))
        done.set()
        return True

    monkeypatch.setattr(uvicorn.Server, "run", fake_run)
    monkeypatch.setattr(cli.webbrowser, "open", fake_open)
    assert cli.main(["open", str(tmp_path / "New.kuulas")]) == 0
    key = re.search(rf"http://127\.0\.0\.1:{seen['port']}/\?key=([\w-]+)", seen["text"])
    assert key
    assert key[1] not in seen["url"]
    assert seen["mode"] == 0o600
    assert not seen["path"].exists()  # gone with the server


def test_the_terminal_shows_an_address_without_the_secret(tmp_path, monkeypatch, capsys):
    """What a program prints ends up in logs. The printed file still opens the project."""
    seen = {}

    def fake_run(self, sockets=None):
        seen["out"] = capsys.readouterr().out
        page = re.search(r"file://(\S+/open\.html)", seen["out"])
        seen["text"] = Path(page[1]).read_text(encoding="utf-8")

    monkeypatch.setattr(uvicorn.Server, "run", fake_run)
    assert cli.main(["open", str(tmp_path / "New.kuulas"), "--no-browser"]) == 0
    key = re.search(r"\?key=([\w-]+)", seen["text"])[1]
    assert key not in seen["out"]
