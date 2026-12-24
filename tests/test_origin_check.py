"""A page on another site must not be able to drive the local server (Origin check)."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from kuulas.server import create_app
from kuulas.session import Session


def _client(tmp_path: Path) -> TestClient:
    session = Session(tmp_path / "Origin.kuulas")
    engine = MagicMock()
    engine.status.return_value = {
        "playing": False, "position": 0, "until": None, "notices": []}
    engine.rate = 48000
    return TestClient(create_app(session, engine))


def test_a_foreign_origin_is_refused_on_a_write(tmp_path: Path):
    res = _client(tmp_path).post(
        "/api/transport", json={"action": "pause"}, headers={"Origin": "https://evil.example"})
    assert res.status_code == 403


def test_a_foreign_origin_is_refused_on_a_read_too(tmp_path: Path):
    res = _client(tmp_path).get("/api/state", headers={"Origin": "https://evil.example"})
    assert res.status_code == 403


def test_origin_null_is_refused_on_a_write(tmp_path: Path):
    res = _client(tmp_path).post(
        "/api/transport", json={"action": "pause"}, headers={"Origin": "null"})
    assert res.status_code == 403


def test_the_apps_own_origin_and_no_origin_pass(tmp_path: Path):
    client = _client(tmp_path)
    for origin in ("http://127.0.0.1:8765", "http://localhost:8765", "http://[::1]:8765"):
        host = origin.removeprefix("http://")
        assert client.get("/api/state", headers={
            "Origin": origin, "Host": host}).status_code == 200
    assert client.get("/api/state").status_code == 200


def test_another_programs_page_on_this_computer_is_another_site(tmp_path: Path):
    """A page a development server or another app serves on localhost could change the
    settings that name the program Kuulas runs."""
    client = _client(tmp_path)
    for origin in ("http://127.0.0.1:3000", "http://localhost:8765", "http://127.0.0.1",
                   "https://127.0.0.1:8765"):
        headers = {"Origin": origin, "Host": "127.0.0.1:8765"}
        assert client.post("/api/transport", json={"action": "pause"},
                           headers=headers).status_code == 403
        with pytest.raises(WebSocketDisconnect), client.websocket_connect(
                "/api/live", headers=headers):
            pass


def test_live_websocket_refuses_foreign_origin(tmp_path: Path):
    client = _client(tmp_path)
    with pytest.raises(WebSocketDisconnect) as exc, client.websocket_connect(
        "/api/live", headers={"Origin": "https://evil.example"}
    ):
        pass
    assert exc.value.code in (1008, 4403)


def test_live_websocket_refuses_foreign_host(tmp_path: Path):
    client = _client(tmp_path)
    with pytest.raises(WebSocketDisconnect) as exc, client.websocket_connect(
        "/api/live", headers={"Host": "evil.example"}
    ):
        pass
    assert exc.value.code in (1008, 4403)


def test_live_websocket_allows_loopback_origin_and_no_origin(tmp_path: Path):
    client = _client(tmp_path)
    with client.websocket_connect(
        "/api/live", headers={"Origin": "http://127.0.0.1:8765", "Host": "127.0.0.1:8765"}
    ) as ws:
        msg = ws.receive_json()
        assert msg["type"] == "hello"

    with client.websocket_connect("/api/live") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "hello"


def test_responses_include_security_headers(tmp_path: Path):
    client = _client(tmp_path)
    for path in ("/", "/api/state"):
        res = client.get(path)
        assert res.headers.get("x-frame-options") == "DENY"
        assert res.headers.get("x-content-type-options") == "nosniff"
        assert "frame-ancestors 'none'" in res.headers["content-security-policy"]


def test_error_responses_include_security_headers(tmp_path: Path):
    client = _client(tmp_path)
    res = client.get("/api/state", headers={"Origin": "https://evil.example"})
    assert res.status_code == 403
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert "frame-ancestors 'none'" in res.headers["content-security-policy"]


def test_the_page_runs_only_its_own_script_files(tmp_path: Path):
    """The second wall behind the text-only rule: text of a project that ends up as
    markup still runs nothing and sends nothing out."""
    page = _client(tmp_path).get("/", headers={"Host": "127.0.0.1:8765"})
    policy = dict(part.strip().split(" ", 1)
                  for part in page.headers["content-security-policy"].split(";"))
    assert policy["default-src"] == "'self'"
    # pywebview calls eval for the window's messages; no inline script, no other origin.
    assert policy["script-src"] == "'self' 'unsafe-eval'"
    # Named in full: older WebKit does not count ws: as 'self'.
    assert policy["connect-src"] == "'self' ws://127.0.0.1:8765"
    assert policy["object-src"] == policy["base-uri"] == "'none'"
