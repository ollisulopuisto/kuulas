// The WP5 shortcut audit (docs/KEYS-AUDIT.md, scripts/make_keys_audit.mjs). The flags are computed
// by code so the owner's one-sitting review starts from facts, not from a hand-made list.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  auditRows,
  collisionsById,
  finnishProblems,
  frequencyClass,
  isEditingCommand,
  menuless,
  modOnlyEditing,
  openItems,
} from "../../scripts/make_keys_audit.mjs";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { MENU } from "../menu-model.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const entry = (id, mac, other = mac, context = "global") => ({
  id,
  keys: { mac, other },
  context,
  labelKey: `cmd.${id}`,
});

describe("Finnish layout (owner, 2026-10-19 and 2026-10-21)", () => {
  test("plain letters, digits, named keys and Alt/Mod combos are fine", () => {
    for (const combo of ["B", "Mod+B", "Alt+0", "Space", "Shift+ArrowLeft", "F7", ".", ",", "-"]) {
      assert.deepEqual(finnishProblems(combo, "mac"), [], combo);
    }
  });

  test("the owner's unusable characters [ ] / = \\ are flagged", () => {
    for (const combo of ["[", "]", "/", "=", "\\", "Mod+="]) {
      assert.ok(finnishProblems(combo, "mac").includes("unusable"), combo);
    }
  });

  test("characters that need AltGr are flagged", () => {
    assert.ok(finnishProblems("[", "mac").includes("altgr"));
    assert.ok(finnishProblems("\\", "other").includes("altgr"));
    assert.ok(!finnishProblems("=", "mac").includes("altgr"));
  });

  test("Shift+digit: a character typed with it (= /) or a Shift+digit combo", () => {
    assert.ok(finnishProblems("=", "mac").includes("shift-digit"));
    assert.ok(finnishProblems("/", "mac").includes("shift-digit"));
    assert.ok(finnishProblems("Shift+3", "mac").includes("shift-digit"));
    assert.ok(finnishProblems("Alt+Shift+Mod+1", "other").includes("shift-digit"));
    assert.ok(!finnishProblems("Alt+1", "mac").includes("shift-digit"));
    // ? is Shift and the + key on a Finnish board, not a digit.
    assert.deepEqual(finnishProblems("?", "mac"), []);
  });

  test("Ctrl+Alt is AltGr on Windows: flagged off the Mac where AltGr types a character", () => {
    assert.ok(finnishProblems("Alt+Mod+E", "other").includes("ctrl-alt"));
    assert.ok(finnishProblems("Alt+Mod+2", "other").includes("ctrl-alt"));
    assert.deepEqual(finnishProblems("Alt+Mod+E", "mac"), []);
    assert.deepEqual(finnishProblems("Alt+Mod+S", "other"), []);
    assert.deepEqual(finnishProblems("Alt+E", "other"), []);
  });
});

describe("collisions (same key, overlapping scope)", () => {
  test("two commands on one key in overlapping contexts collide; disjoint contexts do not", () => {
    const keymap = [
      entry("a.one", "B"),
      entry("a.two", "B", "B", "timeline"),
      entry("a.three", "K", "K", "candidates"),
      entry("a.four", "K", "K", "timeline"),
    ];
    const found = collisionsById(keymap);
    assert.deepEqual(found.get("a.one"), [
      { platform: "mac", combo: "B", with: ["a.two"] },
      { platform: "other", combo: "B", with: ["a.two"] },
    ]);
    assert.ok(found.has("a.two"));
    assert.ok(!found.has("a.three"));
    assert.ok(!found.has("a.four"));
  });

  test("the default keymap has none (the WP5 collision test agrees)", () => {
    assert.equal(collisionsById(DEFAULT_KEYMAP).size, 0);
  });
});

describe("single keys first: an editing command with only a Mod key", () => {
  test("editing commands are the edit, clip, sync, candidate, transcript and placeholder ones", () => {
    assert.ok(isEditingCommand("edit.split"));
    assert.ok(isEditingCommand("clip.fade"));
    assert.ok(isEditingCommand("sync.resync"));
    assert.ok(!isEditingCommand("app.save"));
    assert.ok(!isEditingCommand("view.toggle"));
  });

  test("the Mod keys WP5 keeps for app and clipboard actions are not editing", () => {
    for (const id of [
      "edit.undo",
      "edit.redo",
      "edit.copy",
      "edit.cut",
      "edit.paste",
      "edit.select_all",
    ]) {
      assert.ok(!isEditingCommand(id), id);
    }
  });

  test("flags an editing command whose every key has Mod (or Ctrl), on either platform", () => {
    assert.ok(modOnlyEditing(entry("edit.merge", "Shift+Mod+M")));
    assert.ok(modOnlyEditing(entry("clip.x", "Ctrl+K", "Mod+K")));
    assert.ok(!modOnlyEditing(entry("edit.split", ["B", "Mod+B"])));
    assert.ok(!modOnlyEditing(entry("edit.lift_cut", "Alt+X")));
    assert.ok(!modOnlyEditing(entry("edit.nokey", null)));
    assert.ok(!modOnlyEditing(entry("app.save", "Mod+S")));
  });
});

describe("every command in a menu", () => {
  test("a command with no key and no menu item is flagged; the documented allowances are not", () => {
    const targets = new Set(["in.menu"]);
    assert.ok(menuless(entry("lost", null), targets));
    assert.ok(!menuless(entry("in.menu", null), targets));
    assert.ok(!menuless(entry("keyed", "B"), targets));
    assert.ok(!menuless(entry("export.mix_wav", null), targets));
  });

  test("the default keymap has none (menu-coverage agrees)", () => {
    const rows = auditRows(DEFAULT_KEYMAP, MENU);
    assert.deepEqual(
      rows.filter((row) => row.flags.some((f) => f.code === "no-menu")),
      [],
    );
  });
});

describe("frequency class (a suggestion for the owner)", () => {
  test("the owner's examples: frequent editing on a plain key, rare modes on a modifier", () => {
    assert.equal(frequencyClass(entry("view.fit_selection", "F")).use, "frequent");
    assert.equal(frequencyClass(entry("view.focus", "Shift+F")).use, "rare");
    assert.equal(frequencyClass(entry("view.toolbar_reset", null)).use, "rare");
  });

  test("a mismatch is pointed out, never changed", () => {
    assert.match(frequencyClass(entry("edit.split", "Mod+B")).hint, /plain key/);
    assert.equal(frequencyClass(entry("edit.split", ["B", "Mod+B"])).hint, "");
    assert.match(frequencyClass(entry("view.focus", "F")).hint, /modifier/);
    assert.equal(frequencyClass(entry("edit.undo", "Mod+Z")).hint, "");
    assert.equal(frequencyClass(entry("app.save", "Mod+S")).hint, "");
  });

  test("a Shift pair of a plain key (Shift+Space, Shift+Tab) is not asked to become plain", () => {
    assert.equal(frequencyClass(entry("transport.play_selection", "Shift+Space")).hint, "");
    assert.equal(frequencyClass(entry("nav.prev_stop", "Shift+Tab")).hint, "");
    assert.match(frequencyClass(entry("edit.lift_cut", "Alt+X")).hint, /plain key/);
  });
});

describe("the rows", () => {
  test("one row per command in the default keymap, each with its menu and label key", () => {
    const rows = auditRows(DEFAULT_KEYMAP, MENU);
    assert.equal(rows.length, DEFAULT_KEYMAP.length);
    const split = rows.find((row) => row.id === "edit.split");
    assert.equal(split.group, "menu.clip");
    assert.equal(split.hindenburg, "Mod+B");
  });

  test("a Hindenburg equivalent is left blank where none is written down", () => {
    const rows = auditRows(DEFAULT_KEYMAP, MENU);
    assert.equal(rows.find((row) => row.id === "view.toolbar_reset").hindenburg, "");
  });
});

describe("open items from the 2026-10-21 audit", () => {
  test("each P1 item has a status and file:line evidence", () => {
    const items = openItems(root);
    assert.equal(items.length, 5);
    for (const item of items) {
      assert.match(item.status, /^(done|not done|partly done|decided otherwise)/, item.title);
      assert.ok(item.evidence.length > 0, item.title);
      for (const line of item.evidence) assert.match(line, /^`[\w./-]+:\d+`/, item.title);
    }
  });

  test("the status follows the keymap: Alt+B is open while split-all is on Shift+B", () => {
    const keymap = DEFAULT_KEYMAP.map((e) =>
      e.id === "edit.split_all" ? { ...e, keys: { mac: "Alt+B", other: "Alt+B" } } : e,
    );
    const status = (map) =>
      openItems(root, map).find((item) => item.title.includes("Alt+B")).status;
    assert.match(status(DEFAULT_KEYMAP), /^not done/);
    assert.match(status(keymap), /^done/);
  });
});

test("docs/KEYS-AUDIT.md is up to date with scripts/make_keys_audit.mjs", () => {
  const out = join(mkdtempSync(join(tmpdir(), "keys-audit-")), "KEYS-AUDIT.md");
  execFileSync(process.execPath, [join(root, "scripts/make_keys_audit.mjs"), out]);
  assert.equal(
    readFileSync(out, "utf8"),
    readFileSync(join(root, "docs/KEYS-AUDIT.md"), "utf8"),
    "run: node scripts/make_keys_audit.mjs",
  );
});
