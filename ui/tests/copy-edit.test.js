// The copy editor (dev only, owner 2026-12-15): which catalog keys a clicked text came from,
// and that the app reaches the module only when the server offers it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { candidates, nearestCandidates, placeholders, plannedSaves } from "../copy-edit.js";

const catalog = {
  "ui.redo": "Tee uudelleen",
  "ui.redo_again": "Tee uudelleen",
  "ui.left_off": "Takaisin siihen, mihin jäit: {time} ({when})",
  "ui.files": { one: "Tuo {count} tiedosto", other: "Tuo {count} tiedostoa" },
  "ui.key": "Paina {key:play.toggle}",
  "ui.empty": "",
  "ui.just_name": "{name}",
  "ui.pair": "{a} · {b}",
};

describe("candidates", () => {
  test("a plain text finds every key that says it", () => {
    assert.deepEqual(candidates(catalog, { texts: ["Tee uudelleen"] }), [
      { key: "ui.redo", form: null },
      { key: "ui.redo_again", form: null },
    ]);
  });

  test("a filled-in template and a plural form are found", () => {
    assert.deepEqual(
      candidates(catalog, { texts: ["Takaisin siihen, mihin jäit: 0:05 (ma 14.12., 14.24)"] }),
      [{ key: "ui.left_off", form: null }],
    );
    assert.deepEqual(candidates(catalog, { texts: ["Tuo 3 tiedostoa"] }), [
      { key: "ui.files", form: "other" },
    ]);
    assert.deepEqual(candidates(catalog, { texts: ["Paina Välilyönti"] }), [
      { key: "ui.key", form: null },
    ]);
  });

  test("a data-i18n key comes first, texts are trimmed, nothing repeats, empty finds nothing", () => {
    assert.deepEqual(candidates(catalog, { keys: ["ui.redo"], texts: ["  Tee uudelleen \n"] }), [
      { key: "ui.redo", form: null },
      { key: "ui.redo_again", form: null },
    ]);
    assert.deepEqual(candidates(catalog, { texts: ["", "   "] }), []);
    assert.deepEqual(candidates(catalog, { texts: ["Jotain muuta"] }), []);
    // Placeholder-only templates would match everything: they are left out.
    assert.deepEqual(candidates(catalog, { texts: ["Olli · 3"] }), []);
  });
});

test("a word-for-word match comes before a template that the text also fits", () => {
  const both = { "a.template": "Tee {what}", "b.exact": "Tee uudelleen" };
  assert.deepEqual(candidates(both, { texts: ["Tee uudelleen"] }), [
    { key: "b.exact", form: null },
    { key: "a.template", form: null },
  ]);
});

test("the clicked element's own text wins; its parents count only when it has none", () => {
  const node = (text, attrs = {}, parent = null) => ({
    textContent: text,
    dataset: attrs.dataset ?? {},
    parentElement: parent,
    getAttribute: (name) => attrs[name] ?? null,
  });
  const rail = node("Kumoa Tee uudelleen", { "aria-label": "Pikakomennot" });
  const button = node("Kumoa", { "aria-label": "Kumoa" }, rail);
  const icon = node("", {}, button);
  const cat = { "ui.rail.label": "Pikakomennot", "ui.undo": "Kumoa" };
  const keys = (found) => found.map((item) => item.key);
  assert.deepEqual(keys(nearestCandidates(cat, button)), ["ui.undo"]);
  assert.deepEqual(keys(nearestCandidates(cat, icon)), ["ui.undo"]);
  assert.deepEqual(keys(nearestCandidates(cat, rail)), ["ui.rail.label"]);
});

test("a key t() really drew the text from comes first", () => {
  const node = { textContent: "Kumoa", dataset: {}, parentElement: null, getAttribute: () => null };
  const cat = { "a.undo": "Kumoa", "b.undo": "Kumoa", "c.undo": "Kumoa" };
  const traced = new Map([["Kumoa", new Set(["c.undo"])]]);
  assert.deepEqual(
    nearestCandidates(cat, node, traced).map((c) => [c.key, c.drawn]),
    [
      ["c.undo", true],
      ["a.undo", false],
      ["b.undo", false],
    ],
  );
});

test("one Save changes every ticked key that said the same, per language", () => {
  const catalogs = {
    fi: { "cmd.undo": "Kumoa", "cmd.undo.short": "Kumoa", "ui.undo": "Kumoa kaikki" },
    en: { "cmd.undo": "Undo", "cmd.undo.short": "Undo", "ui.undo": "Undo" },
  };
  const items = ["cmd.undo", "cmd.undo.short", "ui.undo"].map((key) => ({ key, form: null }));
  assert.deepEqual(plannedSaves(items, [true, true, true], catalogs, { fi: "Peru", en: "Undo" }), [
    { key: "cmd.undo", lang: "fi", text: "Peru", form: null },
    { key: "cmd.undo.short", lang: "fi", text: "Peru", form: null },
  ]);
  assert.deepEqual(plannedSaves(items, [false, true, false], catalogs, { fi: "Peru" }), [
    { key: "cmd.undo.short", lang: "fi", text: "Peru", form: null },
  ]);
  assert.deepEqual(plannedSaves(items, [false, false, false], catalogs, { fi: "Peru" }), []);
  assert.deepEqual(plannedSaves(items, [true, true, true], catalogs, { fi: "Kumoa" }), []);
});

test("t() tells a tracer every key and text it makes, and stops when cleared", async () => {
  const i18n = await import("../i18n.js");
  i18n.setCatalogs({ en: { "x.hello": "Hello {name}" } });
  i18n.setLanguageNow("en");
  const seen = [];
  i18n.setTracer((key, text) => seen.push([key, text]));
  i18n.t("x.hello", { name: "Olli" });
  i18n.setTracer(null);
  i18n.t("x.hello", { name: "Kari" });
  assert.deepEqual(seen, [["x.hello", "Hello Olli"]]);
});

test("placeholders lists the names a text fills, sorted, once each", () => {
  assert.deepEqual(placeholders("{b} ja {a}, taas {b}; {key:x.y}"), ["a", "b", "key:x.y"]);
  assert.deepEqual(placeholders("ei mitään"), []);
});

test("the app loads the editor only when the server offers it, by a dynamic import", () => {
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.doesNotMatch(app, /^import[^;]*copy-edit/m);
  assert.match(app, /fetch\("\/api\/dev\/copy-edit"\)/);
  assert.match(app, /import\(COPY_EDIT\)/);
});
