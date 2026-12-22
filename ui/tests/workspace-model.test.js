// Workspaces: Materiaalit, Editointi, Äänet (owner 2026-12-11).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { COMMAND_ICONS } from "../command-icons.js";
import { ICONS } from "../icons.js";
import {
  DEFAULT_LAYOUTS,
  DEFAULT_WORKSPACE,
  readLayouts,
  resetLayout,
  WORKSPACE_COMMANDS,
  WORKSPACE_ICONS,
  WORKSPACES,
  withLayout,
  workspaceOf,
} from "../workspace-model.js";

describe("the workspaces", () => {
  test("three, in the order of the work, Editointi the default", () => {
    assert.deepEqual(WORKSPACES, ["material", "edit", "sound"]);
    assert.equal(DEFAULT_WORKSPACE, "edit");
    assert.equal(workspaceOf("sound"), "sound");
    assert.equal(workspaceOf("mixing"), null);
    assert.deepEqual(Object.keys(WORKSPACE_COMMANDS), WORKSPACES);
  });

  test("each starts with the screen its phase needs", () => {
    const layouts = readLayouts(null);
    assert.equal(layouts.material.sidebarTab, "material");
    assert.ok(layouts.edit.dockHeight > layouts.material.dockHeight, "editing reads");
    assert.equal(layouts.sound.dockShown, false, "sound needs no words");
    // Owner 2026-12-22: Editointi starts calm; the other two open their panel as before.
    assert.deepEqual(
      WORKSPACES.map((name) => layouts[name].sidebarShown),
      [true, false, true],
    );
  });

  test("each has an icon of its own, the same in the switch and the palette", () => {
    // Owner 2026-12-17: the switch is three icons with the current name as text.
    assert.deepEqual(Object.keys(WORKSPACE_ICONS), WORKSPACES);
    for (const name of WORKSPACES) {
      assert.ok(WORKSPACE_ICONS[name] in ICONS, name);
      assert.equal(COMMAND_ICONS[WORKSPACE_COMMANDS[name]], WORKSPACE_ICONS[name], name);
    }
    assert.equal(new Set(Object.values(WORKSPACE_ICONS)).size, 3);
  });
});

describe("the remembered layouts", () => {
  test("a round trip keeps every workspace's own values", () => {
    let layouts = readLayouts(null);
    layouts = withLayout(layouts, "edit", { dockHeight: 0.55, sidebarTab: "candidates" });
    layouts = withLayout(layouts, "sound", { sidebarShown: false });
    const again = readLayouts(JSON.parse(JSON.stringify(layouts)));
    assert.deepEqual(again, layouts);
    assert.equal(again.edit.dockHeight, 0.55);
    assert.equal(again.material.dockHeight, DEFAULT_LAYOUTS.material.dockHeight, "untouched");
  });

  test("a dragged size can go back to the stylesheet's (null) and stays so", () => {
    const layouts = withLayout(readLayouts(null), "edit", { dockHeight: null });
    assert.equal(readLayouts(JSON.parse(JSON.stringify(layouts))).edit.dockHeight, null);
  });

  test("junk is each workspace's default, never a crash", () => {
    const layouts = readLayouts({
      edit: { sidebarTab: "nope", dockHeight: 7, sidebarShown: "yes", dockShown: 1 },
      sound: "x",
      extra: {},
    });
    assert.deepEqual(layouts.sound, readLayouts(null).sound);
    assert.equal(layouts.edit.sidebarTab, DEFAULT_LAYOUTS.edit.sidebarTab);
    assert.equal(layouts.edit.dockHeight, null, "a stored odd value is the stylesheet's size");
    assert.equal(layouts.edit.sidebarShown, DEFAULT_LAYOUTS.edit.sidebarShown);
    assert.equal(layouts.edit.dockShown, true);
    assert.deepEqual(Object.keys(layouts), WORKSPACES);
  });

  test("what was remembered before workspaces becomes Editointi's start", () => {
    const layouts = readLayouts(null, {
      sidebarShown: false,
      dockHeight: "0.5",
      sidebarWidth: "0.3",
    });
    assert.equal(layouts.edit.sidebarShown, false);
    assert.equal(layouts.edit.dockHeight, 0.5);
    assert.equal(layouts.edit.sidebarWidth, 0.3);
    assert.equal(layouts.material.sidebarShown, true, "the other workspaces start fresh");
  });

  test("reset puts one workspace back, the others stay", () => {
    let layouts = withLayout(readLayouts(null), "edit", { dockHeight: 0.6 });
    layouts = withLayout(layouts, "sound", { dockShown: true });
    layouts = resetLayout(layouts, "edit");
    assert.deepEqual(layouts.edit, { ...DEFAULT_LAYOUTS.edit });
    assert.equal(layouts.sound.dockShown, true);
  });
});
