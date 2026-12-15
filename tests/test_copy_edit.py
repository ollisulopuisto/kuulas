"""The copy editor (dev only, owner 2026-12-15): edit a UI text where it shows, from a
source checkout. It must never reach the app: its files stay out of the bundle
(tests/test_stage_bundle.py) and it switches on only with KUULAS_COPY_EDIT=1 in a
checkout."""

import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kuulas import copy_edit, messages
from kuulas.engine import Engine
from kuulas.server import create_app
from kuulas.session import Session

REPO = Path(__file__).resolve().parents[1]
ORIGIN = {"origin": "http://127.0.0.1:8000"}


@pytest.fixture
def locales(tmp_path, monkeypatch):
    """A copy of the catalogs, with the live catalogs restored afterwards."""
    folder = tmp_path / "locales"
    shutil.copytree(REPO / "src" / "kuulas" / "locales", folder)
    monkeypatch.setattr(copy_edit, "LOCALES", folder)
    saved = {lang: dict(found) for lang, found in messages._CATALOGS.items()}
    yield folder
    for lang, found in saved.items():
        messages._CATALOGS[lang].clear()
        messages._CATALOGS[lang].update(found)


def test_off_unless_asked_for_in_a_checkout(tmp_path):
    assert not copy_edit.available(env={})
    assert not copy_edit.available(env={"KUULAS_COPY_EDIT": "0"})
    assert copy_edit.available(env={"KUULAS_COPY_EDIT": "1"})
    # Not a checkout (no pyproject.toml and .git beside src/): off whatever the variable.
    assert not copy_edit.available(env={"KUULAS_COPY_EDIT": "1"}, root=tmp_path)


def test_off_in_a_frozen_app(monkeypatch):
    monkeypatch.setattr("sys.frozen", True, raising=False)
    assert not copy_edit.available(env={"KUULAS_COPY_EDIT": "1"})


def test_a_save_writes_the_catalog_as_it_was_formatted(locales):
    before = (locales / "fi.json").read_text(encoding="utf-8")
    key = "ui.loudness.pending"
    copy_edit.save(key, "fi", "Mitataan…")
    after = (locales / "fi.json").read_text(encoding="utf-8")
    assert json.loads(after)[key] == "Mitataan…"
    # Only that one line changed: the order, indent and non-ASCII letters are kept.
    changed = [pair for pair in zip(before.splitlines(), after.splitlines(), strict=True)
               if pair[0] != pair[1]]
    old, new = f'  "{key}": "Mitataan äänekkyyttä…",', f'  "{key}": "Mitataan…",'
    assert changed == [(old, new)]
    assert messages.catalog("fi")[key] == "Mitataan…"


def test_a_plural_form_is_saved_on_its_own(locales):
    key = next(k for k, v in json.loads((locales / "en.json").read_text()).items()
               if isinstance(v, dict))
    copy_edit.save(key, "en", "Just {count}", form="other")
    entry = json.loads((locales / "en.json").read_text())[key]
    assert entry["other"] == "Just {count}"
    assert "one" in entry


@pytest.mark.parametrize(("key", "lang", "text", "form", "why"), [
    ("no.such.key", "fi", "x", None, "unknown key"),
    ("ui.loudness.pending", "sv", "x", None, "unknown language"),
    ("ui.loudness.pending", "fi", "   ", None, "empty"),
    ("ui.loudness.pending", "fi", "x", "other", "not a plural"),
])
def test_bad_saves_are_refused_and_write_nothing(locales, key, lang, text, form, why):
    before = (locales / "fi.json").read_text(encoding="utf-8")
    with pytest.raises(ValueError, match=why):
        copy_edit.save(key, lang, text, form=form)
    assert (locales / "fi.json").read_text(encoding="utf-8") == before


def test_placeholders_must_match_the_english(locales):
    en = json.loads((locales / "en.json").read_text())
    key = next(k for k, v in en.items() if isinstance(v, str) and "{name}" in v)
    with pytest.raises(ValueError, match="name"):
        copy_edit.save(key, "fi", "ilman paikkamerkkiä")
    with pytest.raises(ValueError, match="extra"):
        copy_edit.save(key, "fi", "{name} {extra}")


@pytest.fixture
def session(tmp_path):
    s = Session(tmp_path / "C.kuulas")
    yield s
    s.close()


def client_for(session, tmp_path):
    ui = tmp_path / "ui"
    ui.mkdir(exist_ok=True)
    return TestClient(create_app(session, Engine(session), language="en", ui_dir=ui))


def test_no_routes_without_the_switch(session, tmp_path, monkeypatch):
    monkeypatch.delenv("KUULAS_COPY_EDIT", raising=False)
    client = client_for(session, tmp_path)
    assert client.get("/api/dev/copy-edit").status_code == 404
    put = client.put("/api/dev/copy-edit", headers=ORIGIN,
                     json={"key": "ui.loudness.pending", "lang": "fi", "text": "x"})
    assert put.status_code in (404, 405)


def test_routes_with_the_switch(session, tmp_path, monkeypatch, locales):
    monkeypatch.setenv("KUULAS_COPY_EDIT", "1")
    client = client_for(session, tmp_path)
    assert client.get("/api/dev/copy-edit").json() == {"languages": ["en", "fi"]}
    body = {"key": "ui.loudness.pending", "lang": "fi", "text": "Mitataan…"}
    ok = client.put("/api/dev/copy-edit", headers=ORIGIN, json=body)
    assert ok.status_code == 200
    assert client.get("/api/locales/fi").json()["ui.loudness.pending"] == "Mitataan…"
    bad = client.put("/api/dev/copy-edit", headers=ORIGIN,
                     json={"key": "no.such.key", "lang": "fi", "text": "x"})
    assert bad.status_code == 400
