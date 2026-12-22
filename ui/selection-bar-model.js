// The small bar beside a selection on the timeline (WP91 part B, docs/design/CALM-EDIT.md): which
// commands it offers and where it goes. The transcript has had its own over chosen words since
// WP24. Pure: no DOM, tested in node.
import { frameToX } from "./format.js";
import { editRange, editTarget, INTENT_CLIPS } from "./intent.js";
import { clipEnd, RULER_HEIGHT } from "./lanes.js";
import { resolveScope } from "./range-scope.js";
import { selectedClips } from "./selection.js";
import { selectionBounds } from "./transcript-model.js";

/** Three commands at most, the ones that act on exactly what is chosen. The rest is under More. */
export const RANGE_BUTTONS = Object.freeze(["transport.rehearse", "edit.remove", "edit.delete"]);
export const CLIP_BUTTONS = Object.freeze(["edit.remove", "clip.mute"]);

const GAP = 8;

/** A key of one or two signs fits on the button; a longer one is in the tip only. */
export const shortKey = (key) => (key.length <= 2 ? key : "");

/**
 * What the next edit acts on: { kind: "range" | "clip", start, end, tracks } with `tracks` null for
 * every track, or null when the bar has nothing to stand beside. Chosen words have their own bar.
 */
export function barTarget(state) {
  if (!state?.project) return null;
  if (state.panel === "transcript" && selectionBounds(state.transcriptSelection)) return null;
  const target = editTarget(state);
  if (target === null) return null;
  if (target === INTENT_CLIPS) {
    const chosen = selectedClips(state);
    return {
      kind: "clip",
      start: Math.min(...chosen.map((entry) => entry.clip.start)),
      end: Math.max(...chosen.map((entry) => clipEnd(entry.clip))),
      tracks: new Set(chosen.map((entry) => entry.trackId)),
    };
  }
  const range = editRange(state);
  if (range === null) return null;
  const scope = resolveScope(state); // the lanes the cut itself would take
  if (scope.none) return null;
  const tracks = scope.tracks ? new Set(scope.tracks) : null;
  return { kind: "range", start: range.start, end: range.end, tracks };
}

export const barButtons = (kind) => (kind === "range" ? RANGE_BUTTONS : CLIP_BUTTONS);

/**
 * The bar's { left, top } in the canvas's own pixels (0 is right of the track headers), or null when the selection is out of view.
 * In the free space under every lane when there is some, so no lane is covered; else under the
 * lowest chosen lane, else over the highest, else beside the
 * selection at the bottom: it does not cover what is chosen while there is free space.
 */
export function barPlace({ target, layout, view, size, bar }) {
  const { scroll, zoom, scrollY = 0 } = view;
  const x0 = frameToX(target.start, scroll, zoom);
  const x1 = frameToX(target.end, scroll, zoom);
  if (x1 <= 0 || x0 >= size.width) return null;
  const rows = layout.rows.filter(
    (row) => row.kind === "track" && (target.tracks === null || target.tracks.has(row.id)),
  );
  if (rows.length === 0) return null;
  const yOf = (y) => RULER_HEIGHT + y - scrollY;
  const top = yOf(Math.min(...rows.map((row) => row.top)));
  const bottom = yOf(Math.max(...rows.map((row) => row.top + row.height)));
  if (bottom <= RULER_HEIGHT || top >= size.height) return null;
  const clamp = (x) => Math.max(GAP, Math.min(x, size.width - bar.width - GAP));
  const end = yOf(Math.max(...layout.rows.map((row) => row.top + row.height)));
  if (end + GAP + bar.height <= size.height) return { left: clamp(x0), top: end + GAP };
  if (bottom + GAP + bar.height <= size.height) return { left: clamp(x0), top: bottom + GAP };
  if (top - GAP - bar.height >= RULER_HEIGHT)
    return { left: clamp(x0), top: top - GAP - bar.height };
  const low = Math.max(RULER_HEIGHT, size.height - bar.height - GAP);
  if (x1 + GAP + bar.width <= size.width) return { left: x1 + GAP, top: low };
  if (x0 - GAP - bar.width >= GAP) return { left: x0 - GAP - bar.width, top: low };
  return { left: clamp(x0), top: low };
}
