"""The copy editor: change a UI text where it shows, from a source checkout (owner,
2026-12-15, after Robin Sloan's "Getting the stank off": a 3,600-line catalog is no map of
which line is which; editing in place is).

Dev only, and it must never reach the app ("ei saa mennä ikinä tuotantoon"). Three walls:
scripts/stage_bundle.py leaves this file and ui/copy-edit.js out of the bundle (a test
checks), server.py imports it only if it is there, and it switches on only with
KUULAS_COPY_EDIT=1 in a checkout (pyproject.toml and .git beside src/), never frozen.

Its own texts are English literals on purpose: they are for whoever edits the catalogs and
must not ship in them.
"""

import json
import os
import re
import sys
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from kuulas import messages

ROOT = Path(__file__).resolve().parents[2]
LOCALES = Path(__file__).resolve().parent / "locales"
_PLACEHOLDER = re.compile(r"\{(key:[\w.-]+|\w+)\}")


def available(env: Mapping[str, str] | None = None, root: Path = ROOT) -> bool:
    """On only when asked for, in a checkout, outside a frozen app."""
    env = os.environ if env is None else env
    if env.get("KUULAS_COPY_EDIT") != "1" or getattr(sys, "frozen", False):
        return False
    return (root / "pyproject.toml").is_file() and (root / ".git").exists()


def _names(text: str) -> set[str]:
    return set(_PLACEHOLDER.findall(text))


# The only files a save may touch, by language: a path is never built from a request.
_FILES = {lang: f"{lang}.json" for lang in messages.LANGUAGES}


def _read(name: str) -> dict[str, Any]:
    return json.loads((LOCALES / name).read_text(encoding="utf-8"))


def problem(key: str, lang: str, text: str, form: str | None = None) -> str | None:
    """Why this save would be refused (unknown key or language, an empty text, a form the
    entry does not have, placeholders unlike the English ones), or None."""
    if lang not in _FILES:
        return f"unknown language {lang!r}"
    if not text.strip():
        return "empty text"
    source = _read(_FILES[messages.SOURCE])
    if key not in source:
        return f"unknown key {key!r}"
    english = source[key]
    plural = isinstance(english, dict)
    if plural != (form is not None) or (plural and form not in english):
        return f"{key!r} has no form {form!r}" if plural else f"{key!r} is not a plural"
    if plural:
        english = english[form]
    want, got = _names(english), _names(text)
    if want != got:
        missing = ", ".join(sorted(want - got)) or "-"
        extra = ", ".join(sorted(got - want)) or "-"
        return f"placeholders differ from the English: missing {missing}, extra {extra}"
    return None


def save(key: str, lang: str, text: str, form: str | None = None) -> None:
    """Write one message (one plural form with `form`) into its catalog file and the live
    catalog. Raises ValueError, writing nothing, when problem() has one."""
    why = problem(key, lang, text, form)
    if why is not None:
        raise ValueError(why)
    name = _FILES[lang]
    found = _read(name)
    if form is None:
        found[key] = text
    else:
        source = _read(_FILES[messages.SOURCE])
        entry = found.get(key)
        entry = dict(entry) if isinstance(entry, dict) else dict(source[key])
        entry[form] = text
        found[key] = entry
    path = LOCALES / name
    temporary = path.with_suffix(".json.tmp")
    text_out = json.dumps(found, ensure_ascii=False, indent=2) + "\n"
    temporary.write_text(text_out, encoding="utf-8")
    temporary.replace(path)
    messages._CATALOGS[lang][key] = found[key]


class SaveBody(BaseModel):
    key: str
    lang: str
    text: str
    form: str | None = None


def register(app: FastAPI) -> None:
    """The two routes; server.py calls this only when available() is true."""

    @app.get("/api/dev/copy-edit")
    def copy_edit_status():
        return {"languages": list(messages.LANGUAGES)}

    @app.put("/api/dev/copy-edit")
    def copy_edit_save(body: SaveBody):
        why = problem(body.key, body.lang, body.text, body.form)
        if why is not None:
            return JSONResponse({"detail": why}, status_code=400)
        save(body.key, body.lang, body.text, body.form)
        return {"saved": body.key}
