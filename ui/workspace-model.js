// Workspaces (owner 2026-12-11): the three phases of making an episode, each with the screen it
// needs. Materiaalit: record, import, place and sync clips, trim the ends. Editointi: cut and mute
// inside, read the transcript. Äänet: levels, automix, loudness, export. A workspace changes what
// is shown and how big, never what a key or a command does. Each one remembers its own layout
// per user (this file's `layouts`); which one a project was left in is part of the project's
// view memory (view-memory.js). The pure part: the names, the defaults, reading and changing the
// remembered layouts. app.js applies them.

import { shareOf } from "./panel-sizes.js";
import { SIDEBAR_TABS } from "./sidebar-model.js";

export const WORKSPACES = Object.freeze(["material", "edit", "sound"]);
export const DEFAULT_WORKSPACE = "edit";

/** The remembered-preference key (ui/prefs.js): every workspace's layout, as one JSON value. */
export const WORKSPACE_LAYOUTS_KEY = "workspaceLayouts";

/** The command that switches to each workspace (keymap-default.js). */
export const WORKSPACE_COMMANDS = Object.freeze({
  material: "view.workspace_material",
  edit: "view.workspace_edit",
  sound: "view.workspace_sound",
});

/**
 * Each workspace's icon in the switch under Play (owner 2026-12-17: three icons, the current
 * one named in text) and on its command (command-icons.js): the material's folder, the
 * editor's scissors, the mixer's faders.
 */
export const WORKSPACE_ICONS = Object.freeze({
  material: "folder",
  edit: "cut",
  sound: "automix",
});

/**
 * What each workspace shows before the user changes it. `dockHeight` and `sidebarWidth` are
 * shares of the window (null: the stylesheet's size, panel-sizes.js).
 */
export const DEFAULT_LAYOUTS = Object.freeze({
  // Bringing material in: the material list beside the lanes, the transcript a strip that
  // shows how far transcription has got.
  material: Object.freeze({
    sidebarShown: true,
    sidebarTab: "material",
    sidebarWidth: null,
    dockShown: true,
    dockHeight: 0.16,
  }),
  // Editing reads: the transcript gets more room, and the side panel is closed until it is asked
  // for (owner 2026-12-22; the status bar's button, a panel's key or View opens it).
  edit: Object.freeze({
    sidebarShown: false,
    sidebarTab: "inspector",
    sidebarWidth: null,
    dockShown: true,
    dockHeight: 0.4,
  }),
  // Sound: the lanes and the inspector's levels; the words are not needed.
  sound: Object.freeze({
    sidebarShown: true,
    sidebarTab: "inspector",
    sidebarWidth: null,
    dockShown: false,
    dockHeight: null,
  }),
});

export const workspaceOf = (value) => (WORKSPACES.includes(value) ? value : null);

/** The workspace after this one, round from the last to the first. */
export const nextWorkspace = (value) =>
  WORKSPACES[(WORKSPACES.indexOf(workspaceOf(value) ?? DEFAULT_WORKSPACE) + 1) % WORKSPACES.length];

/** One layout with every value checked; anything odd is the workspace's default. */
function cleanLayout(stored, fallback) {
  const s = stored && typeof stored === "object" ? stored : {};
  const has = (key) => Object.hasOwn(s, key);
  return {
    sidebarShown: typeof s.sidebarShown === "boolean" ? s.sidebarShown : fallback.sidebarShown,
    sidebarTab: SIDEBAR_TABS.includes(s.sidebarTab) ? s.sidebarTab : fallback.sidebarTab,
    sidebarWidth: has("sidebarWidth") ? shareOf(s.sidebarWidth) : fallback.sidebarWidth,
    dockShown: typeof s.dockShown === "boolean" ? s.dockShown : fallback.dockShown,
    dockHeight: has("dockHeight") ? shareOf(s.dockHeight) : fallback.dockHeight,
  };
}

/**
 * Every workspace's layout from the stored value. `legacy` carries what was remembered before
 * workspaces (the dragged sizes, the side panel hidden): it becomes Editointi's start, the
 * screen the user had.
 */
export function readLayouts(stored, legacy = {}) {
  const edit = { ...DEFAULT_LAYOUTS.edit };
  if (typeof legacy.sidebarShown === "boolean") edit.sidebarShown = legacy.sidebarShown;
  if (shareOf(legacy.dockHeight) !== null) edit.dockHeight = shareOf(legacy.dockHeight);
  if (shareOf(legacy.sidebarWidth) !== null) edit.sidebarWidth = shareOf(legacy.sidebarWidth);
  const defaults = { ...DEFAULT_LAYOUTS, edit };
  const source = stored && typeof stored === "object" ? stored : {};
  return Object.fromEntries(
    WORKSPACES.map((name) => [name, cleanLayout(source[name], defaults[name])]),
  );
}

/** `layouts` with `patch` merged into one workspace's layout (checked like a stored one). */
export function withLayout(layouts, workspace, patch) {
  const name = workspaceOf(workspace) ?? DEFAULT_WORKSPACE;
  const current = layouts[name] ?? DEFAULT_LAYOUTS[name];
  return { ...layouts, [name]: cleanLayout({ ...current, ...patch }, DEFAULT_LAYOUTS[name]) };
}
