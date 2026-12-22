// What the toolbar remembers per user (WP86): each workspace's layout (workspace-model.js), icons
// with or without text, and whether it is shown. `prefs` is the app's guarded store (prefs.js), so a blocked storage only means
// "not remembered".
import { normalizeLayout } from "./toolbar-model.js";

/** The one layout from before workspaces: it becomes Editointi's. */
const LEGACY_LAYOUT_KEY = "toolbar.layout";
export const layoutKey = (workspace) => `toolbar.layout.${workspace}`;
const MODE_KEY = "toolbar.mode";
const VISIBLE_KEY = "toolbar.visible";

/** "labels" = icon and text, "icons" = icon only. Text is the default: it is what helps discovery. */
export const MODES = ["labels", "icons"];
export const DEFAULT_MODE = "labels";

/** The mode View > "Show text on toolbar buttons" switches to; anything unknown counts as the default. */
export const otherMode = (mode) => (mode === "icons" ? "labels" : "icons");

function storedLayout(prefs, workspace) {
  const own = prefs.getJson(layoutKey(workspace), null);
  return own === null && workspace === "edit" ? prefs.getJson(LEGACY_LAYOUT_KEY, null) : own;
}

/** The workspace's own layout; else, for Editointi, the one from before workspaces; else the default. */
export const readLayout = (prefs, known, workspace = "edit") =>
  normalizeLayout(storedLayout(prefs, workspace), known, workspace);

/** Whether the user has a toolbar of their own in this workspace. */
export const hasLayout = (prefs, workspace) => storedLayout(prefs, workspace) !== null;

export const writeLayout = (prefs, layout, workspace = "edit") =>
  prefs.setJson(layoutKey(workspace), layout);

export function readMode(prefs) {
  const stored = prefs.get(MODE_KEY);
  return MODES.includes(stored) ? stored : DEFAULT_MODE;
}

export const writeMode = (prefs, mode) =>
  MODES.includes(mode) ? prefs.set(MODE_KEY, mode) : false;

export const readVisible = (prefs) => prefs.get(VISIBLE_KEY) !== "false";

export const writeVisible = (prefs, visible) => prefs.set(VISIBLE_KEY, visible ? "true" : "false");
