// A press in the track gutter at ruler height (the empty corner left of 0:00, above the track
// headers) puts the play cursor at 0:00, like a press at the start of the ruler (#346).
// `x`, `y`: the press in stack-local px (the stack's left edge is the gutter's left edge);
// `gutter`: its width; `ruler`: the ruler's height. Returns the frame to seek to, or null when
// the press is somewhere else (the canvas, a header, the empty gutter below the ruler).

export function gutterRulerSeek({ x, y, gutter, ruler }) {
  if (![x, y, gutter, ruler].every(Number.isFinite)) return null;
  if (gutter <= 0 || x < 0 || y < 0) return null;
  return x < gutter && y < ruler ? 0 : null;
}
