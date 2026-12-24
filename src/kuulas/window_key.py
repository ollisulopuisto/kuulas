"""Who holds a project's secret may talk to its server; nobody else on the computer.

127.0.0.1 is open to every account on the computer, and a program can send any Origin.
So the server asks for a secret that only this user has: the token ``ctl_discovery`` keeps
in a 0600 file. ``kuulas ctl`` sends it as a header. A window cannot send headers with
every image or WebSocket, so it opens ``/?key=<secret>`` once and gets a cookie.

Prior art: Jupyter's ``?token=`` address, its cookie per port and its private file that
opens the browser.
"""

from __future__ import annotations

import contextlib
import hashlib
import hmac
import html
import os
import shutil
import tempfile
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import quote

from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from starlette.requests import HTTPConnection

from . import messages
from .messages import error_body, t


def address(url: str, secret: str) -> str:
    """The address that lets a window in."""
    return f"{url}?key={quote(secret, safe='')}"


def _same(secret: str, given: str) -> bool:
    return hmac.compare_digest(secret.encode(), given.encode("utf-8", "surrogateescape"))


def _window_pass(secret: str) -> str:
    """What the cookie holds: made from the secret, but no use as the header or the key."""
    return hmac.new(secret.encode(), b"kuulas window", hashlib.sha256).hexdigest()


def _has_cookie(request: HTTPConnection, secret: str) -> bool:
    return _same(_window_pass(secret), request.cookies.get(_cookie(request), ""))


def _cookie(request: HTTPConnection) -> str:
    # Cookies do not know ports, so each project's is named by its own.
    return f"kuulas-{request.url.port or 80}"


def holds(request: HTTPConnection, secret: str) -> bool:
    """Does the request come with the secret: ``kuulas ctl``'s header, or the window's
    cookie on a request that no other page made? A page on another port gets our cookie
    sent along, but the browser says so in ``Sec-Fetch-Site``."""
    headers = request.headers
    given = headers.get("x-kuulas-token", "")
    authorization = headers.get("authorization", "")
    if not given and authorization.lower().startswith("bearer "):
        given = authorization[7:].strip()
    if given:
        return _same(secret, given)
    if headers.get("sec-fetch-site") in ("same-site", "cross-site"):
        return False
    return _has_cookie(request, secret)


def refusal(request: HTTPConnection, secret: str) -> Response | None:
    """The answer to a request that may not go on, or None. The page's own files hold
    nothing of the project and are open."""
    if request.url.path == "/":
        return _front_page(request, secret)
    if request.url.path.startswith("/api/") and not holds(request, secret):
        return JSONResponse(error_body("error.server.bad_request",
                                       detail="Invalid control token"), status_code=403)
    return None


def _front_page(request: HTTPConnection, secret: str) -> Response | None:
    """The answer to ``/``: the cookie for the right key, None (go on) for a window that
    has it, and otherwise a page that says what to do."""
    given = request.query_params.get("key")
    if given is not None and _same(secret, given):
        # On to the plain address: the secret stays out of the page's own address.
        answer = RedirectResponse("/", status_code=303,
                                  headers={"Cache-Control": "no-store"})
        # Lax, not Strict: the browser comes here from a file (``opener``).
        answer.set_cookie(_cookie(request), _window_pass(secret), httponly=True,
                          samesite="lax")
        return answer
    if given is None and _has_cookie(request, secret):
        return None
    return HTMLResponse(
        f'<!doctype html><html lang="{html.escape(messages.language())}"><head>'
        '<meta charset="utf-8"><title>Kuulas</title></head>'
        '<body style="font-family:system-ui;max-width:32rem;margin:4rem auto;'
        f'padding:0 1rem"><p>{html.escape(t("ui.window_key.missing"))}</p></body></html>',
        status_code=403, headers={"Cache-Control": "no-store"})


@contextlib.contextmanager
def opener(url: str) -> Iterator[str]:
    """The address of a file only this user can read, which sends the browser to ``url``.
    A browser gets its address as an argument, and other accounts see those."""
    folder = Path(tempfile.mkdtemp(prefix="kuulas-open-"))  # 0700
    try:
        page = folder / "open.html"
        there = html.escape(url, quote=True)
        with os.fdopen(os.open(page, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600),
                       "w", encoding="utf-8") as f:
            f.write('<!doctype html><meta charset="utf-8"><title>Kuulas</title>'
                    f'<meta http-equiv="refresh" content="0;url={there}">'
                    f'<a href="{there}">Kuulas</a>')
        yield page.as_uri()
    finally:
        shutil.rmtree(folder, ignore_errors=True)
