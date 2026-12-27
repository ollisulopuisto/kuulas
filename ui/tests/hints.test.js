import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createRegistry } from "../commands.js";
import { hintList, resolveHints } from "../hints.js";
import { resolveKeymap } from "../keymap-config.js";
import { DEFAULT_KEYMAP, STATUS_HINTS } from "../keymap-default.js";

const label = (k) => k;
const fmt = (combo) => `<${combo}>`;
function hints(
  panel,
  { held = {}, ready = [], overrides = {}, list = STATUS_HINTS, tabScope = "edge" } = {},
) {
  const registry = createRegistry();
  for (const id of ready) registry.register(id, () => {});
  registry.planMissing(DEFAULT_KEYMAP.map((e) => e.id));
  return resolveHints({
    panel,
    hints: list,
    tabScope,
    entries: resolveKeymap(DEFAULT_KEYMAP, overrides, "other"),
    registry,
    state: {},
    held: { alt: false, shift: false, mod: false, ...held },
    label,
    format: fmt,
    platform: "other",
  });
}

describe("status-bar hints", () => {
  test("at most three, only for commands that exist, with the user's keys", () => {
    const rows = hints("timeline", {
      ready: ["transport.play", "view.toggle", "nav.next_stop", "panel.next", "nav.home"],
    });
    assert.deepEqual(
      rows.map((r) => r.id),
      ["view.toggle", "nav.next_stop", "panel.next"],
    );
    assert.equal(rows[0].keys, "<Z>");
  });

  test("a planned command is not hinted until it lands", () => {
    const planned = hints("timeline", { ready: ["panel.next"] });
    assert.equal(
      planned.some((r) => r.id === "view.toggle"),
      false,
    );
    const landed = hints("timeline", { ready: ["view.toggle", "panel.next"] });
    assert.equal(
      landed.some((r) => r.id === "view.toggle"),
      true,
    );
  });

  test("a remapped key shows at once", () => {
    const rows = hints("timeline", {
      ready: ["view.toggle"],
      overrides: { "view.toggle": "F8" },
    });
    assert.equal(rows[0].keys, "<F8>");
  });

  test("with Shift+Alt held the hints show the all-tracks commands", () => {
    const rows = hints("timeline", {
      held: { shift: true, alt: true },
      ready: ["edit.split", "edit.split_all"],
      list: { timeline: [{ id: "edit.split", hintKey: "ui.hint.cut" }] },
    });
    assert.equal(rows[0].id, "edit.split_all");
    assert.equal(rows[0].alternate, true);
    assert.equal(rows[0].keys, "<Shift+Alt+B>");
  });

  test("no hint repeats Play, which is a button in the toolbar", () => {
    for (const list of Object.values(STATUS_HINTS))
      assert.equal(
        list.some((hint) => hint.id === "transport.play"),
        false,
      );
  });

  test("with clips selected the timeline's hints are about those clips", () => {
    assert.equal(hintList("timeline", { selection: new Set() }), "timeline");
    assert.equal(hintList("timeline", {}), "timeline");
    assert.equal(hintList("timeline", { selection: new Set(["a"]) }), "timeline_selection");
    assert.equal(hintList("transcript", { selection: new Set(["a"]) }), "transcript");
    const rows = hints("timeline_selection", {
      ready: ["view.fit_selection", "edit.delete", "clip.mute"],
    });
    assert.deepEqual(
      rows.map((r) => r.id),
      ["view.fit_selection", "edit.delete", "clip.mute"],
    );
  });

  test("the Tab hint says what Tab stops at now", () => {
    const ready = ["nav.next_stop"];
    for (const scope of ["word", "edge", "sound"])
      assert.equal(hints("timeline", { ready, tabScope: scope })[0].label, `ui.hint.stop.${scope}`);
  });

  test("an unknown panel has no hints", () => {
    assert.deepEqual(hints("nowhere"), []);
  });
});
