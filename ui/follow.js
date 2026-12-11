// Following the playhead while playing: page or continuous. `paused` is "Follow is off"
// (follow-model.js owns when it changes); it never clears here, not even when the playhead is
// back in view by the user's own scrolling.
import { clampScroll } from "./view.js";

const PAGE_MARGIN = 0.1;

/** The scroll that shows `playhead` with the page margin before it. */
export function scrollFor(playhead, zoom, width) {
  return Math.max(0, Math.round(playhead - PAGE_MARGIN * width * zoom));
}

/**
 * Returns { scroll, paused }. `paused` is passed through unchanged.
 * `moved`: the playhead changed in this update (a jump). `totalFrames` (optional): the view's
 * end; the scroll then stays inside what every other scroll setter allows (view.clampScroll),
 * which is no wall after the end: the timeline goes on past the last clip.
 */
export function followScroll({ totalFrames = null, ...input }) {
  const next = followRaw(input);
  if (totalFrames === null) return next;
  return { ...next, scroll: clampScroll(next.scroll, input.zoom, input.width, totalFrames) };
}

function followRaw({ mode, paused, playing, playhead, scroll, zoom, width, moved = false }) {
  const visible = width * zoom;
  const inView = playhead >= scroll && playhead < scroll + visible;
  if (!playing) {
    // A jump while stopped (Home, End, Tab, a marker) shows where the playhead went;
    // scrolling by hand does not move the playhead, so it is left alone.
    if (moved && !inView && !paused) {
      return { scroll: Math.max(0, Math.round(playhead - PAGE_MARGIN * visible)), paused };
    }
    return { scroll, paused };
  }
  if (paused) return { scroll, paused };
  if (mode === "continuous") {
    return { scroll: Math.max(0, Math.round(playhead - visible / 2)), paused: false };
  }
  if (inView) return { scroll, paused: false };
  return { scroll: Math.max(0, Math.round(playhead - PAGE_MARGIN * visible)), paused: false };
}
