// The keys of the Settings window (settings-window.js): its own while it has the focus.
import assert from "node:assert/strict";
import { test } from "node:test";
import { settingsKey } from "../settings-window.js";

const key = (name, more = {}) => ({ key: name, code: "", ...more });

test("Escape and Mod+W close it", () => {
  assert.deepEqual(settingsKey(key("Escape"), "field"), { type: "close" });
  assert.deepEqual(settingsKey(key("w", { metaKey: true }), "field"), { type: "close" });
  assert.equal(settingsKey(key("w"), "field"), null);
});

test("Mod and a digit choose a pane by position; a digit with no pane does nothing", () => {
  const digit = (n) => settingsKey(key(String(n), { code: `Digit${n}`, ctrlKey: true }), "field");
  assert.deepEqual(digit(1), { type: "pane", id: "general" });
  assert.deepEqual(digit(4), { type: "pane", id: "listen" });
  assert.equal(digit(9), null);
});

test("the arrows move along the toolbar, and through the matches from the search field", () => {
  assert.deepEqual(settingsKey(key("ArrowRight"), "tabs"), { type: "step", by: 1 });
  assert.deepEqual(settingsKey(key("ArrowDown"), "search"), { type: "match", by: 1 });
  assert.equal(settingsKey(key("ArrowRight"), "field"), null, "a slider keeps its arrows");
});
