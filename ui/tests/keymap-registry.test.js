// The keymap and the command registry must match (owner, 2026-11-29, after
// Shift+End beeped: the key was bound in the keymap but no command was ever
// registered for it). Two directions:
//   - a key bound to a command that does not exist beeps instead of acting
//     (keys.js leaves a planned command's key to the browser), so every bound
//     keymap entry must resolve to a registered, ready command;
//   - a command that is registered but missing from the keymap is invisible to
//     the menus, the palette and the cheat sheet, so every registered command
//     must be a keymap entry.
// The registration list mirrors shell-keys.js; keep the two in step.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { registerAppCommands } from "../app-commands.js";
import { registerCandidateCommands } from "../candidate-commands.js";
import { createRegistry } from "../commands.js";
import { registerEditCommands } from "../edit-commands.js";
import { registerExportCommands } from "../export-commands.js";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { registerLoudnessCommands } from "../loudness-commands.js";
import { registerMarkerCommands } from "../marker-commands.js";
import { MENU, menuTargets } from "../menu-model.js";
import { registerPlaceholderCommands } from "../placeholder-commands.js";
import { registerSaveCommands } from "../save-commands.js";
import { registerSelectCommands } from "../select-commands.js";
import { registerSyncCommands } from "../sync-commands.js";
import { registerTranscriptCommands } from "../transcript-commands.js";

// Parked commands: their keys are reserved in the keymap while their work
// package has not landed, and keys.js leaves a parked key to the browser.
// Adding to this list is a visible decision; empty it as the commands land.
// select.to_end / to_start and their _all twins ship in #303.
const PARKED = [
  "clip.pan_left",
  "clip.pan_right",
  "select.to_end",
  "select.to_end_all",
  "select.to_start",
  "select.to_start_all",
  "transcript.mark_candidate",
];

const stub = new Proxy({}, { get: () => () => {} });
const t = (key) => key;

function appRegistry() {
  const registry = createRegistry();
  registerAppCommands(registry, { actions: stub, app: stub });
  registerEditCommands(registry, { app: stub, t, formatSeconds: String });
  registerSelectCommands(registry, { app: stub });
  registerTranscriptCommands(registry, { app: stub, t });
  registerLoudnessCommands(registry, { app: stub, t });
  registerExportCommands(registry, { app: stub, t });
  registerSaveCommands(registry, { app: stub, t });
  registerMarkerCommands(registry, { app: stub, t });
  registerSyncCommands(registry, { app: stub, t });
  registerPlaceholderCommands(registry, { app: stub, t });
  registerCandidateCommands(registry, { app: stub, t });
  return registry;
}

const boundKeys = (entry) => [entry.keys.mac, entry.keys.other].flat().filter((key) => key != null);

describe("the keymap and the command registry match", () => {
  test("every bound key resolves to a registered command, bar the parked list", () => {
    const registry = appRegistry();
    const missing = DEFAULT_KEYMAP.filter(
      (entry) => boundKeys(entry).length > 0 && registry.status(entry.id) !== "ready",
    ).map((entry) => entry.id);
    assert.deepEqual(missing.sort(), [...PARKED].sort());
  });

  test("the parked list is exact: each entry is bound and still unregistered", () => {
    const registry = appRegistry();
    for (const id of PARKED) {
      const entry = DEFAULT_KEYMAP.find((e) => e.id === id);
      assert.ok(entry, `${id} is not in the keymap`);
      assert.ok(boundKeys(entry).length > 0, `${id} has no key to reserve`);
      assert.notEqual(registry.status(id), "ready", `${id} is registered: drop it from PARKED`);
    }
  });

  test("every registered command is a keymap entry", () => {
    const registry = appRegistry();
    const keymapIds = new Set(DEFAULT_KEYMAP.map((entry) => entry.id));
    const orphans = registry
      .ids()
      .filter((id) => registry.status(id) === "ready" && !keymapIds.has(id));
    assert.deepEqual(orphans, []);
  });

  test("every menu target resolves to a keymap entry, so to a command", () => {
    const keymapIds = new Set(DEFAULT_KEYMAP.map((entry) => entry.id));
    const unknown = menuTargets(MENU).filter((id) => !keymapIds.has(id));
    assert.deepEqual(unknown, []);
  });
});
