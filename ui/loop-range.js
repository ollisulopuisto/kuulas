import { selectionSpan } from "./view.js";

/** The loop range to preview, in priority order: marks, selection, clip. */
export function loopRange({ inPoint, outPoint, selection, clip }) {
  if (typeof inPoint === "number" && typeof outPoint === "number" && outPoint > inPoint) {
    return { start: inPoint, end: outPoint, source: "marks" };
  }
  if (
    selection &&
    typeof selection.start === "number" &&
    typeof selection.end === "number" &&
    selection.end > selection.start
  ) {
    return { start: selection.start, end: selection.end, source: "selection" };
  }
  if (
    clip &&
    typeof clip.start === "number" &&
    typeof clip.length === "number" &&
    clip.length > 0
  ) {
    return { start: clip.start, end: clip.start + clip.length, source: "clip" };
  }
  return null;
}

/** The range the loop toggle could loop now (marks, else selected clips), switch aside. */
export function rangeAvailable(state) {
  if (!state?.project) return null;
  return loopRange({
    inPoint: state.inPoint,
    outPoint: state.outPoint,
    selection: selectionSpan(state.project, state.selection ?? new Set()),
  });
}

/**
 * [start, end] in frames to send with a play from `at`: null while the loop is off or has no
 * range. While the Preview mix bar is open its stretch loops, but only for a play inside it:
 * the engine pulls a play that starts past a loop's end back into it, and the user goes on
 * editing elsewhere with the bar open.
 */
export function activeLoop(state, at = state?.playhead) {
  const preview = state?.previewBar?.range;
  if (preview && at >= preview[0] && at < preview[1]) return [...preview];
  if (!state?.loop) return null;
  const range = rangeAvailable(state);
  return range ? [range.start, range.end] : null;
}

/** The range the ruler's band shows: the preview's stretch, else the loop's. */
export const loopBand = (state) => state?.previewBar?.range ?? activeLoop(state);
