// Playing a marked range (WP26/Transport): "Play selection" plays the range and stops; "Rehearse
// edit" (Hindenburg's Ctrl+Shift+Space, owner 2026-10-18) plays the join as if the range were
// already cut: from a few seconds before the in point, up to the in point, jumping to the out
// point and playing on. Nothing is edited. Pure: the engine's play-with-skip does the playing.

// The painted time area first, the In/Out marks when there is none (#352).
function rangeOf(state) {
  const a = state?.timeArea;
  if (a && a.end > a.start) return { start: a.start, end: a.end };
  const hasMarks =
    (state?.inPoint ?? null) !== null &&
    (state?.outPoint ?? null) !== null &&
    state.outPoint > state.inPoint;
  return hasMarks ? { start: state.inPoint, end: state.outPoint } : null;
}

/** { at, until, skip } for Transport.preview, or null without a range. */
export function rehearseRequest(state, rate, preRollSeconds = 3) {
  const range = rangeOf(state);
  if (!range) return null;
  return {
    at: Math.max(0, range.start - Math.round(preRollSeconds * rate)),
    until: null,
    skip: [[range.start, range.end]],
  };
}

/** The marked range, played once and stopped. */
export function playSelectionRequest(state) {
  const range = rangeOf(state);
  if (!range) return null;
  return { at: range.start, until: range.end, skip: null };
}
