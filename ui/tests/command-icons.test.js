// Every command has an icon (owner 2026-12-12): its own, or its menu group's. One map, used by
// the toolbar rail and the command palette alike, so a command looks the same in both.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { COMMAND_ICONS, commandIcon, GROUP_ICONS } from "../command-icons.js";
import { ICONS } from "../icons.js";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { WORKSPACE_TOOLBARS } from "../toolbar-model.js";

const IDS = DEFAULT_KEYMAP.map((entry) => entry.id);

describe("command icons", () => {
  test("every command has an icon that exists", () => {
    for (const id of IDS) {
      const { icon } = commandIcon(id);
      assert.ok(icon in ICONS, `${id}: ${icon}`);
    }
  });

  test("every named icon exists, and names only real commands", () => {
    const known = new Set(IDS);
    for (const [id, icon] of Object.entries(COMMAND_ICONS)) {
      assert.ok(known.has(id), `${id} is a command`);
      assert.ok(icon in ICONS, `${id}: ${icon}`);
    }
    for (const icon of Object.values(GROUP_ICONS)) assert.ok(icon in ICONS, icon);
  });

  test("every group of commands has an icon of its own", () => {
    for (const id of IDS) assert.ok(id.split(".")[0] in GROUP_ICONS, id);
  });

  test("a command's own icon is marked own, a group's is not", () => {
    assert.deepEqual(commandIcon("edit.undo"), { icon: "undo", own: true });
    assert.deepEqual(commandIcon("export.mix_flac"), { icon: "export", own: false });
  });

  test("the common commands have one of their own", () => {
    const common = [
      ...Object.values(WORKSPACE_TOOLBARS).flat(),
      "transport.play",
      "transport.loop",
      "mark.in",
      "mark.out",
      "view.zoom_in",
      "view.zoom_out",
      "view.fit",
      "edit.copy",
      "edit.paste",
      "edit.cut",
      "edit.delete",
      "marker.add",
      "app.save",
      "app.open",
      "app.new",
      "help.search",
      "track.add",
      "track.solo",
    ];
    assert.ok(Object.keys(COMMAND_ICONS).length >= 60);
    for (const id of common) assert.equal(commandIcon(id).own, true, id);
  });

  test("an unknown command still gets an icon", () => {
    assert.ok(commandIcon("nothing.here").icon in ICONS);
  });
});
