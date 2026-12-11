// How much room the transcript dock and the side panel take, set by dragging their edges
// (owner 2026-12-11). The pure part: the remembered values and the drag limits. app.js applies
// them (state `dockHeight`, `sidebarWidth`; the editor's `data-dock` and its --dock-h /
// --sidebar-w); panel-splitters.js does the dragging.

/** Remembered-preference keys (ui/prefs.js). */
export const DOCK_HEIGHT_KEY = "dockHeight";
export const SIDEBAR_WIDTH_KEY = "sidebarWidth";

/** A remembered share of the window (0 to 1, exclusive), or null for the default. */
export function shareOf(pref) {
  if (pref === null || pref === undefined || pref === "") return null;
  const share = Number(pref);
  return Number.isFinite(share) && share > 0 && share < 1 ? share : null;
}

/** The smallest dock, the smallest timeline left above it, the side panel's limits (px). */
export const MIN_DOCK_PX = 120;
export const MIN_TIMELINE_PX = 180;
export const MIN_SIDEBAR_PX = 240;
export const MAX_SIDEBAR_SHARE = 0.6;

/**
 * The dock height for a drag: `room` is the timeline's and the dock's heights together, so the
 * timeline keeps MIN_TIMELINE_PX and the dock MIN_DOCK_PX (the dock wins in a tiny window).
 */
export function clampDockHeight(px, room) {
  const max = Math.max(MIN_DOCK_PX, room - MIN_TIMELINE_PX);
  return Math.round(Math.min(max, Math.max(MIN_DOCK_PX, px)));
}

/** The side panel width for a drag in an editor `editorWidth` wide. */
export function clampSidebarWidth(px, editorWidth) {
  const max = Math.max(MIN_SIDEBAR_PX, editorWidth * MAX_SIDEBAR_SHARE);
  return Math.round(Math.min(max, Math.max(MIN_SIDEBAR_PX, px)));
}

/**
 * What goes on the editor: `data-dock` ("custom" for a dragged height, which the stylesheet
 * keeps even in a low window, where the usual dock is squeezed to one row) and the CSS
 * variables (null: the stylesheet's own).
 */
export function panelStyle({ dockHeight, sidebarWidth }) {
  const height = shareOf(dockHeight);
  const width = shareOf(sidebarWidth);
  return {
    dock: height === null ? "normal" : "custom",
    dockH: height === null ? null : `${round3(height * 100)}vh`,
    sidebarW: width === null ? null : `${round3(width * 100)}vw`,
  };
}

const round3 = (value) => Math.round(value * 1000) / 1000;
