// New defaults are for new users (owner 2026-12-22, docs/design/CALM-EDIT.md). What nobody changed
// is not stored, so a new default would also change the screen of somebody who has used Kuulas for
// months. Once per user, before the layouts are read: whoever has any setting remembered gets the
// old defaults written down as their own. View > Toolbar > Reset toolbar gives the new buttons.
import { DOCK_HEIGHT_KEY, SIDEBAR_WIDTH_KEY } from "./panel-sizes.js";
import { SIDEBAR_KEY, sidebarShown } from "./sidebar-model.js";
import { CLASSIC_TOOLBARS } from "./toolbar-model.js";
import { hasLayout, layoutKey, writeLayout } from "./toolbar-prefs.js";
import { readLayouts, WORKSPACE_LAYOUTS_KEY } from "./workspace-model.js";

export const DEFAULTS_KEY = "layout.defaults";
/** The bar beside a selection (selection-bar.js): on for a new user, off for the others. */
export const SELECTION_BAR_KEY = "selectionBar";
const CURRENT = "calm";
/** Set once the Preview the mix button has been offered, so that a removed one stays away. */
export const PREVIEW_BUTTON_KEY = "layout.previewButton";

/** What was remembered before workspaces, for readLayouts; a missing value stays the default. */
export function legacyLayout(prefs) {
  const sidebar = prefs.get(SIDEBAR_KEY);
  return {
    sidebarShown: sidebar === null ? null : sidebarShown(sidebar),
    dockHeight: prefs.get(DOCK_HEIGHT_KEY),
    sidebarWidth: prefs.get(SIDEBAR_WIDTH_KEY),
  };
}

/**
 * The Preview the mix button (owner 2026-12-25), once per user. It goes last in Äänet, so no other
 * button moves. An older user's toolbar is stored, which would hide the new default from them: one
 * that is still the old default gets the button, one the user has arranged is left alone.
 */
function addPreviewButton(prefs) {
  if (prefs.get(PREVIEW_BUTTON_KEY) !== null) return;
  const before = CLASSIC_TOOLBARS.sound;
  const stored = prefs.getJson(layoutKey("sound"), null);
  if (JSON.stringify(stored) === JSON.stringify(before))
    writeLayout(prefs, [...before, "transport.preview_mix"], "sound");
  prefs.set(PREVIEW_BUTTON_KEY, "offered");
}

export function settleDefaults(prefs) {
  settleCalm(prefs);
  addPreviewButton(prefs);
}

function settleCalm(prefs) {
  const used = prefs.used(); // before the first write below
  if (prefs.get(SELECTION_BAR_KEY) === null) prefs.set(SELECTION_BAR_KEY, used ? "off" : "on");
  if (prefs.get(DEFAULTS_KEY) !== null) return;
  if (used) {
    for (const [workspace, layout] of Object.entries(CLASSIC_TOOLBARS))
      if (!hasLayout(prefs, workspace)) writeLayout(prefs, layout, workspace);
    if (prefs.getJson(WORKSPACE_LAYOUTS_KEY, null) === null) {
      const legacy = legacyLayout(prefs);
      const shown = legacy.sidebarShown ?? true;
      prefs.setJson(WORKSPACE_LAYOUTS_KEY, readLayouts(null, { ...legacy, sidebarShown: shown }));
    }
  }
  prefs.set(DEFAULTS_KEY, CURRENT);
}
