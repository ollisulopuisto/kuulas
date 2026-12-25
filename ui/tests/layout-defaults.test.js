// New defaults are for new users; whoever used Kuulas before keeps the screen (owner 2026-12-22).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  DEFAULTS_KEY,
  legacyLayout,
  PREVIEW_BUTTON_KEY,
  SELECTION_BAR_KEY,
  settleDefaults,
} from "../layout-defaults.js";
import { createPrefs, loadPrefs } from "../prefs.js";
import { CLASSIC_TOOLBARS, WORKSPACE_TOOLBARS } from "../toolbar-model.js";
import { readLayout, writeLayout } from "../toolbar-prefs.js";
import { readLayouts, WORKSPACE_LAYOUTS_KEY, WORKSPACES } from "../workspace-model.js";

const storageOf = (entries = {}) => {
  const data = new Map(Object.entries(entries));
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
};
const known = new Set(
  [...Object.values(CLASSIC_TOOLBARS), ...Object.values(WORKSPACE_TOOLBARS)].flat(),
);
const layoutsOf = (prefs) =>
  readLayouts(prefs.getJson(WORKSPACE_LAYOUTS_KEY, null), legacyLayout(prefs));

describe("a new user", () => {
  test("gets the calm defaults, now and at the next start", () => {
    const prefs = createPrefs(storageOf());
    for (let start = 0; start < 2; start++) {
      settleDefaults(prefs);
      for (const name of WORKSPACES)
        assert.deepEqual(readLayout(prefs, known, name), WORKSPACE_TOOLBARS[name], name);
      assert.equal(layoutsOf(prefs).edit.sidebarShown, false);
      assert.equal(prefs.get(SELECTION_BAR_KEY), "on");
    }
  });

  test("with no storage at all, too", () => {
    const prefs = createPrefs(null);
    assert.doesNotThrow(() => settleDefaults(prefs));
    assert.equal(layoutsOf(prefs).edit.sidebarShown, false);
  });

  test("somebody else's keys in the browser's storage are not use of Kuulas", () => {
    assert.equal(createPrefs(storageOf({ "other.app": "1" })).used(), false);
  });
});

describe("the Preview the mix button (owner 2026-12-25)", () => {
  const preview = "transport.preview_mix";
  const sound = (prefs) => readLayout(prefs, known, "sound");

  test("comes last in an Äänet toolbar nobody changed, though that is stored as their own", () => {
    const prefs = createPrefs(
      storageOf({ "kuulas.theme": "dark", "kuulas.layout.defaults": "calm" }),
    );
    writeLayout(prefs, CLASSIC_TOOLBARS.sound, "sound");
    settleDefaults(prefs);
    assert.deepEqual(sound(prefs), [...CLASSIC_TOOLBARS.sound, preview]);
  });

  test("comes to somebody who skipped the versions in between, too", () => {
    const prefs = createPrefs(storageOf({ "kuulas.theme": "dark" }));
    settleDefaults(prefs);
    assert.deepEqual(sound(prefs), [...CLASSIC_TOOLBARS.sound, preview]);
  });

  test("is not put into a toolbar the user has arranged", () => {
    const prefs = createPrefs(storageOf({ "kuulas.theme": "dark" }));
    const mine = [...CLASSIC_TOOLBARS.sound].reverse();
    writeLayout(prefs, mine, "sound");
    settleDefaults(prefs);
    assert.deepEqual(sound(prefs), mine);
  });

  test("stays away once removed, for a new user and an old one", () => {
    for (const entries of [{}, { "kuulas.theme": "dark" }]) {
      const prefs = createPrefs(storageOf(entries));
      settleDefaults(prefs);
      assert.ok(sound(prefs).includes(preview));
      writeLayout(prefs, CLASSIC_TOOLBARS.sound, "sound");
      settleDefaults(prefs);
      assert.deepEqual(sound(prefs), CLASSIC_TOOLBARS.sound);
      assert.notEqual(prefs.get(PREVIEW_BUTTON_KEY), null);
    }
  });
});

describe("someone who used Kuulas before", () => {
  test("keeps the old buttons and the open side panel, though nothing of them was stored", () => {
    const prefs = createPrefs(storageOf({ "kuulas.theme": "dark" }));
    settleDefaults(prefs);
    for (const name of ["material", "edit"])
      assert.deepEqual(readLayout(prefs, known, name), CLASSIC_TOOLBARS[name], name);
    assert.equal(layoutsOf(prefs).edit.sidebarShown, true);
    assert.equal(prefs.get(SELECTION_BAR_KEY), "off");
  });

  test("keeps what they arranged, and a panel they had hidden", () => {
    const prefs = createPrefs(
      storageOf({ "kuulas.sidebar": "hidden", "kuulas.dockHeight": "0.5" }),
    );
    writeLayout(prefs, ["clip.mute"], "edit");
    settleDefaults(prefs);
    assert.deepEqual(readLayout(prefs, known, "edit"), ["clip.mute"]);
    assert.equal(layoutsOf(prefs).edit.sidebarShown, false);
    assert.equal(layoutsOf(prefs).edit.dockHeight, 0.5);
  });

  test("a toolbar from before workspaces is theirs", () => {
    const prefs = createPrefs(storageOf({ "kuulas.toolbar.layout": '["edit.split"]' }));
    settleDefaults(prefs);
    assert.deepEqual(readLayout(prefs, known, "edit"), ["edit.split"]);
  });

  test("workspace layouts already stored are left as they are", () => {
    const prefs = createPrefs(storageOf());
    const mine = readLayouts({ edit: { sidebarShown: true, dockHeight: 0.6 } });
    prefs.setJson(WORKSPACE_LAYOUTS_KEY, mine);
    settleDefaults(prefs);
    assert.deepEqual(layoutsOf(prefs), mine);
    assert.notEqual(prefs.get(DEFAULTS_KEY), null);
  });

  test("the app's own store on the server knows them, too", async () => {
    const answer = (prefs) => async () => ({ ok: true, json: async () => ({ prefs }) });
    const load = (prefs) =>
      loadPrefs({ fetchFn: answer(prefs), storage: null, schedule: () => 1, target: {} });
    assert.equal((await load({})).used(), false);
    assert.equal((await load({ "kuulas.theme": "dark" })).used(), true);
  });
});
