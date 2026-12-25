// File > Import session…: what the page asks for and what it says afterwards.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { importedMarks, importResult, sessionRequest } from "../import-session.js";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { MENU, menuTargets } from "../menu-model.js";
import { resolveScope } from "../range-scope.js";

const catalog = (lang) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../../src/kuulas/locales/${lang}.json`, import.meta.url)),
      "utf8",
    ),
  );

describe("the request", () => {
  test("an absolute path to a Hindenburg or Audition session goes through, trimmed", () => {
    assert.deepEqual(sessionRequest("  /Users/o/Show/Show.nhsx "), {
      ok: true,
      body: { path: "/Users/o/Show/Show.nhsx" },
    });
    assert.equal(sessionRequest("/Users/o/Show.sesx").body.path, "/Users/o/Show.sesx");
    assert.equal(sessionRequest("C:\\Shows\\Show.NHSX").ok, true, "any case, Windows paths too");
  });

  test("quotes from a copied path are dropped", () => {
    assert.equal(sessionRequest('"/a/b.nhsx"').body.path, "/a/b.nhsx");
    assert.equal(sessionRequest("'/a/b.nhsx'").body.path, "/a/b.nhsx");
  });

  test("anything else is refused with a message key", () => {
    for (const bad of [
      "",
      "   ",
      "Show.nhsx",
      "~/Show.nhsx",
      "/a/../b.nhsx",
      "/a/b.wav",
      "/a/b",
      "/a/sesx",
    ]) {
      const r = sessionRequest(bad);
      assert.equal(r.ok, false, bad);
      assert.ok(r.key.startsWith("ui.import_session."), bad);
    }
    assert.equal(sessionRequest(null).ok, false);
  });
});

const ok = (n) => Array.from({ length: n }, (_, i) => ({ ok: true, path: `/a/${i}.wav` }));

describe("the result", () => {
  test("everything came in: a plain done", () => {
    assert.deepEqual(importResult({ report: ok(4), import_markers: 2, import_notes: [] }), {
      key: "ui.import_session.done",
      values: { count: 4 },
      kind: "ok",
      notes: [],
    });
  });

  test("something was left behind: the server's sentences go along, as a warning", () => {
    const notes = ["Not found: a.wav.", "Effects do not come along: DeNoise."];
    const r = importResult({
      report: [...ok(3), { ok: false, path: "a.wav" }],
      import_notes: notes,
    });
    assert.equal(r.key, "ui.import_session.done");
    assert.deepEqual(r.values, { count: 3 });
    assert.equal(r.kind, "warn");
    assert.deepEqual(r.notes, notes);
  });

  test("a session of markers only is an import too", () => {
    const r = importResult({ report: [], import_markers: 3, import_notes: [] });
    assert.deepEqual(
      [r.key, r.values, r.kind],
      ["ui.import_session.markers_done", { count: 3 }, "ok"],
    );
    const lost = importResult({
      report: [],
      import_markers: 3,
      import_notes: ["Not found: a.wav."],
    });
    assert.equal(lost.kind, "warn");
  });

  test("nothing came in: an error that says why", () => {
    const r = importResult({
      report: [{ ok: false, path: "a.wav" }],
      import_notes: ["Not found."],
    });
    assert.equal(r.kind, "error");
    assert.deepEqual(r.notes, ["Not found."]);
    assert.equal(importResult({ report: [] }).kind, "error");
  });
});

describe("the command", () => {
  test("is in the keymap (Alt+Mod+I), in the File menu, and named in both languages", () => {
    const entry = DEFAULT_KEYMAP.find((e) => e.id === "app.import_nhsx");
    assert.ok(entry);
    assert.deepEqual(entry.keys, { mac: "Alt+Mod+I", other: "Alt+Mod+I" });
    const file = MENU.find((menu) => menu.id === "file");
    assert.ok(menuTargets([file]).includes("app.import_nhsx"));
    for (const lang of ["en", "fi"]) {
      const messages = catalog(lang);
      for (const key of [
        "cmd.app.import_nhsx",
        "cmd.app.import_nhsx.hint",
        "ui.import_session.title",
        "ui.import_session.path",
        "ui.import_session.note",
        "ui.import_session.need_path",
        "ui.import_session.need_session",
        "ui.import_session.go",
        "ui.import_session.done",
        "ui.import_session.markers_done",
        "ui.import_session.nothing",
      ])
        assert.ok(messages[key], `${lang} ${key}`);
    }
  });
});

test("imported marks replace painted lanes but preserve explicit header scope", () => {
  const state = {
    project: { tracks: [{ id: "voice" }, { id: "interview" }] },
    rangeTracks: new Set(["voice"]),
    rangeMode: "all",
  };
  const marks = { inPoint: 2, outPoint: 8 };
  const after = { ...state, ...importedMarks(marks) };
  assert.deepEqual(resolveScope(after).tracks, ["voice", "interview"]);
  assert.deepEqual(
    resolveScope({ ...after, rangeMode: "selected", trackSelection: new Set(["voice"]) }).tracks,
    ["voice"],
  );
  assert.deepEqual(importedMarks({}), {});
  assert.deepEqual(importedMarks(undefined), {});
});
