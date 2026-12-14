// Lane sizing: fit the lanes to the window, drag one lane's height, decide when
// auto-fit runs. Pure (no DOM); app.js and tracks.js do the pointer and layout work.
import { fitLaneHeights } from "./lane-fit.js";
import { clampLaneHeight, layoutRows, MAX_LANE, MIN_LANE } from "./lanes.js";

const hasOwn = (heights, id) => Number.isFinite(heights?.[id]);

/**
 * The global lane height at which every lane fits `available` px (the lane area
 * below the ruler), or null when there is nothing to fit: no project or tracks,
 * no measured room, or every lane has a height of its own. Bus rows and group
 * gaps are fixed and come off first, and so do lanes sized by hand; the rest
 * share what is left (fitLaneHeights), rounded down so nothing overflows.
 * Collapsed buses (`collapsed`, a Set of bus ids) have no member lanes: only their
 * row counts.
 */
export function fitHeight({
  project,
  available,
  busHeight,
  groupGap,
  laneHeights = {},
  collapsed,
}) {
  if (!project || !(available > 0)) return null;
  const layout = layoutRows(project, MIN_LANE, {
    busHeight,
    groupGap,
    mergeSingle: false,
    laneHeights,
    collapsed,
  });
  const free = layout.rows.filter((row) => row.kind === "track" && !hasOwn(laneHeights, row.id));
  if (free.length === 0) return null;
  const fixed = layout.height - free.reduce((sum, row) => sum + row.height, 0);
  const { heights } = fitLaneHeights({
    available: available - fixed,
    tracks: free.map((row) => ({ id: row.id })),
    min: MIN_LANE,
    max: MAX_LANE,
  });
  return clampLaneHeight(Math.min(...Object.values(heights)));
}

/** A lane's height while its border is dragged: where it began, plus the pointer's travel. */
export function dragLaneHeight({ startHeight, startY, y }) {
  const travel = y - startY;
  if (!Number.isFinite(travel)) return clampLaneHeight(startHeight);
  return clampLaneHeight(startHeight + travel);
}

/** A copy of the per-lane heights with one lane set (clamped) or, with null, reset. */
export function withLaneHeight(heights, id, height) {
  const next = { ...heights };
  if (height === null) delete next[id];
  else next[id] = clampLaneHeight(height);
  return next;
}

/** The heights of tracks that still exist. */
export function pruneLaneHeights(heights, project) {
  const ids = new Set((project?.tracks ?? []).map((track) => track.id));
  return Object.fromEntries(Object.entries(heights ?? {}).filter(([id]) => ids.has(id)));
}

/**
 * Everything that moves the lanes, as a string: the lane area, which tracks are on
 * which bus, the bus and gap sizes, the lanes sized by hand. "" when there is
 * nothing to fit (no project, no measured room). Clips, names and levels are not in
 * it, so editing audio never refits.
 */
export function autoFitKey({ project, available, busHeight, groupGap, laneHeights, collapsed }) {
  if (!project || !(available > 0)) return "";
  return JSON.stringify([
    available,
    project.tracks.map((track) => [track.id, track.bus ?? ""]),
    (project.buses ?? []).map((bus) => bus.id),
    busHeight,
    groupGap,
    laneHeights ?? {},
    [...(collapsed ?? [])],
  ]);
}

/** Auto-fit runs when it is on and the key differs from the one it last fitted for. */
export function shouldAutoFit({ on, key, last }) {
  return Boolean(on) && key !== "" && key !== last;
}

/** Pointer travel (px) before a border press becomes a drag: a click or a slip sizes nothing. */
export const DRAG_THRESHOLD = 4;

/** Has the pointer moved far enough from where it went down to count as a drag? */
export function dragStarted({ startY, y }) {
  return Math.abs(y - startY) >= DRAG_THRESHOLD;
}

/**
 * View > Fit tracks to window: an explicit fit means every track, so the lanes sized by
 * hand are cleared first. { laneHeight, laneHeights: {} }, or null when there is nothing
 * to fit. (Auto-fit keeps hand-sized lanes: fitHeight.)
 */
export function explicitFit(input) {
  const laneHeight = fitHeight({ ...input, laneHeights: {} });
  return laneHeight === null ? null : { laneHeight, laneHeights: {} };
}

const MIN_THUMB = 24;

/**
 * The scroll indicator for the lanes area: where the thumb sits (px from the top of the
 * area) and how tall it is, or null when all lanes are visible. The headers column
 * scrolls natively, but a thin overlay scrollbar is invisible on a Mac.
 */
export function scrollThumb({ contentHeight, viewHeight, scrollY }) {
  if (!(viewHeight > 0) || !(contentHeight > viewHeight)) return null;
  const height = Math.max(MIN_THUMB, Math.round((viewHeight * viewHeight) / contentHeight));
  const room = viewHeight - height;
  const share = Math.min(1, Math.max(0, scrollY / (contentHeight - viewHeight)));
  return { top: Math.round(room * share), height };
}

/**
 * Where the lanes scroll to when the indicator is pressed or dragged at y (px from the
 * top of the area). grab is how far down the thumb the press landed; a press beside the
 * thumb leaves it out, so the thumb centres on the pointer, as a click on a Mac
 * scroll bar does with "jump to the spot". Clamped to the content.
 */
export function scrollFromRail({ contentHeight, viewHeight, y, grab }) {
  const thumb = scrollThumb({ contentHeight, viewHeight, scrollY: 0 });
  if (thumb === null) return 0;
  const room = viewHeight - thumb.height;
  const top = y - (grab ?? thumb.height / 2);
  const share = room > 0 ? Math.min(1, Math.max(0, top / room)) : 0;
  return Math.round(share * (contentHeight - viewHeight));
}

/** Share of the lanes view one Page Up or Page Down moves: the rest stays in sight. */
export const PAGE_SHARE = 0.8;

/**
 * Where the lanes scroll to on Page Up (dir -1) or Page Down (dir 1): most of a view, so a
 * strip of the old view stays in sight, clamped to the content. Owner 2026-12-14: with the
 * trackpad's vertical swipe zooming, the lanes had no key of their own.
 */
export function pageLanes({ contentHeight, viewHeight, scrollY, dir }) {
  const max = Math.max(0, contentHeight - viewHeight);
  const next = scrollY + dir * Math.round(viewHeight * PAGE_SHARE);
  return Math.min(max, Math.max(0, next));
}
