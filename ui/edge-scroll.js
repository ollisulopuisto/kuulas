// Scrolling the timeline while a drag nears its left or right edge (owner 2026-12-11): select
// an area past what is on screen by holding the pointer at the edge, as in any audio editor.
// The speed grows with how deep into the edge zone (or past the edge) the pointer is.

/** How wide the zone at each edge is, in CSS pixels. */
export const EDGE_ZONE_PX = 32;
/** The fastest scroll, in CSS pixels per animation frame (about 1400 px a second at 60 Hz). */
export const MAX_SPEED_PX = 24;

/**
 * Pixels to scroll this animation frame for a pointer at `x` in a view `width` wide: negative
 * at the left edge, positive at the right, 0 in between. A view too narrow for two zones
 * never scrolls.
 */
export function edgeSpeed(x, width, zone = EDGE_ZONE_PX, max = MAX_SPEED_PX) {
  if (!Number.isFinite(x) || !(width > 2 * zone)) return 0;
  const depth = x < zone ? zone - x : x > width - zone ? x - (width - zone) : 0;
  if (depth <= 0) return 0;
  const speed = Math.min(max, Math.max(1, Math.round((depth / zone) * max)));
  return x < zone ? -speed : speed;
}

/**
 * The running part: `update(x)` with each pointer move, `stop()` when the drag ends.
 * `scrollBy(px)` moves the view; `onScroll()` runs after each step, so the drag can re-read
 * the frame under a pointer that has not moved while the timeline did.
 */
export function createEdgeScroll({
  width,
  scrollBy,
  onScroll,
  frame = globalThis.requestAnimationFrame?.bind(globalThis),
  cancel = globalThis.cancelAnimationFrame?.bind(globalThis),
}) {
  let speed = 0;
  let pending = null;
  const tick = () => {
    pending = null;
    if (speed === 0) return;
    scrollBy(speed);
    onScroll?.();
    pending = frame(tick);
  };
  return {
    update(x) {
      speed = edgeSpeed(x, width());
      if (speed !== 0 && pending === null && frame) pending = frame(tick);
    },
    stop() {
      speed = 0;
      if (pending !== null) cancel?.(pending);
      pending = null;
    },
    active: () => speed !== 0,
  };
}
