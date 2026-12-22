import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createPrefs } from "../prefs.js";
import { DEFAULT_LAYOUT, WORKSPACE_TOOLBARS } from "../toolbar-model.js";
import {
  readLayout,
  readMode,
  readVisible,
  writeLayout,
  writeMode,
  writeVisible,
} from "../toolbar-prefs.js";

const memoryStorage = () => {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
};
const known = new Set(Object.values(WORKSPACE_TOOLBARS).flat());

describe("the layout", () => {
  test("nothing stored: the default", () => {
    assert.deepEqual(readLayout(createPrefs(memoryStorage()), known), DEFAULT_LAYOUT);
  });

  test("what the user arranged comes back in that order", () => {
    const prefs = createPrefs(memoryStorage());
    writeLayout(prefs, ["app.automix", "edit.split"]);
    assert.deepEqual(readLayout(prefs, known), ["app.automix", "edit.split"]);
  });

  test("an empty arrangement is kept: the user removed every button", () => {
    const prefs = createPrefs(memoryStorage());
    writeLayout(prefs, []);
    assert.deepEqual(readLayout(prefs, known), []);
  });

  test("damaged storage falls back to the default", () => {
    const storage = memoryStorage();
    storage.setItem("kuulas.toolbar.layout", "{not json");
    assert.deepEqual(readLayout(createPrefs(storage), known), DEFAULT_LAYOUT);
  });

  test("no storage at all: the default, and writing is only 'not remembered'", () => {
    const prefs = createPrefs(null);
    assert.deepEqual(readLayout(prefs, known), DEFAULT_LAYOUT);
    assert.doesNotThrow(() => writeLayout(prefs, ["edit.undo"]));
  });
});

describe("each workspace's own layout (owner 2026-12-11)", () => {
  test("nothing stored: each workspace's own default", () => {
    const prefs = createPrefs(memoryStorage());
    for (const [workspace, layout] of Object.entries(WORKSPACE_TOOLBARS))
      assert.deepEqual(readLayout(prefs, known, workspace), layout, workspace);
  });

  test("an arrangement in one workspace leaves the others alone", () => {
    const prefs = createPrefs(memoryStorage());
    writeLayout(prefs, ["app.automix"], "sound");
    assert.deepEqual(readLayout(prefs, known, "sound"), ["app.automix"]);
    assert.deepEqual(readLayout(prefs, known, "edit"), DEFAULT_LAYOUT);
    assert.deepEqual(readLayout(prefs, known, "material"), WORKSPACE_TOOLBARS.material);
  });

  test("the layout from before workspaces becomes Editointi's, only Editointi's", () => {
    const storage = memoryStorage();
    storage.setItem("kuulas.toolbar.layout", JSON.stringify(["clip.mute", "edit.split"]));
    const prefs = createPrefs(storage);
    assert.deepEqual(readLayout(prefs, known, "edit"), ["clip.mute", "edit.split"]);
    assert.deepEqual(readLayout(prefs, known, "sound"), WORKSPACE_TOOLBARS.sound);
    writeLayout(prefs, ["edit.remove"], "edit");
    assert.deepEqual(readLayout(prefs, known, "edit"), ["edit.remove"], "its own wins once saved");
  });
});

describe("the mode and the visibility", () => {
  test("the default shows icons with text: text is what helps people find things", () => {
    const prefs = createPrefs(memoryStorage());
    assert.equal(readMode(prefs), "labels");
    assert.equal(readVisible(prefs), true);
  });

  test("a choice is remembered", () => {
    const prefs = createPrefs(memoryStorage());
    writeMode(prefs, "icons");
    writeVisible(prefs, false);
    assert.equal(readMode(prefs), "icons");
    assert.equal(readVisible(prefs), false);
  });

  test("a value that is not a mode is the default", () => {
    const storage = memoryStorage();
    storage.setItem("kuulas.toolbar.mode", "huge");
    assert.equal(readMode(createPrefs(storage)), "labels");
  });
});
