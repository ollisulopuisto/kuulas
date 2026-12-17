// WP63 part 2 (owner, 2026-10-18): aligning by eye while a clip is dragged. The owner lines up
// the change from speaker A to speaker B by where A's waveform dies down and B's starts, so:
//   - the edges of speech on the other tracks are snap targets (beside clip edges and marks),
//   - a guide line through the lanes fades in only as a moved edge comes within 40 px of one,
//     and is full strength within the 8 px snap distance,
//   - a badge measures the pause from the last speech before the moved clip's first word
//     ("0,42 s"), and says so when the moved speech sits exactly between its neighbours.
// Speech is a clip on a speech track minus its Auto-Silence stretches and its track's gate (WP44).
// Display only:
// nothing here is stored. Pure; timeline.js draws it.
import { implicitSilenceRanges } from "./clip-silence.js";
import { SNAP_PX } from "./move-snap.js";
import { snapToPoints } from "./snap.js";

export const GUIDE_PX = 40;
export const GAP_MAX_SECONDS = 10;

/** Where one clip sounds, as [start, end] timeline frames: the clip minus its closed stretches. */
export function activitySpans(clip, gate = []) {
  const start = clip.start;
  const end = clip.start + clip.length;
  if (clip.muted) return [];
  if (clip.ungated) return [[start, end]];
  const closed = [...implicitSilenceRanges(clip), ...(gate ?? [])]
    .map(([a, b]) => [Math.max(start, a), Math.min(end, b)])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const spans = [];
  let at = start;
  for (const [a, b] of closed) {
    if (a > at) spans.push([at, a]);
    at = Math.max(at, b);
  }
  if (end > at) spans.push([at, end]);
  return spans;
}

// Speakers only: a music bed or a mastered clip under everything is not a pause's edge.
const isSpeech = (track) => (track.kind ?? "speech") === "speech";

function spansOf(project, keep) {
  const spans = [];
  for (const track of project?.tracks ?? []) {
    if (!isSpeech(track)) continue;
    for (const clip of track.clips ?? []) {
      if (keep(clip)) spans.push(...activitySpans(clip, track.gate));
    }
  }
  return spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** The speech of every clip that is not moved. */
export function otherActivity(project, movedIds) {
  const skip = new Set(movedIds);
  return spansOf(project, (clip) => !skip.has(clip.id));
}

/** The moved clips' own speech, before the move (add the drag's delta to place it). */
export function movedActivity(project, movedIds) {
  const wanted = new Set(movedIds);
  return spansOf(project, (clip) => wanted.has(clip.id));
}

/** Every start and end of these spans, sorted, each frame once. */
export function activityEdges(spans) {
  const frames = new Set();
  for (const [a, b] of spans) {
    frames.add(a);
    frames.add(b);
  }
  return [...frames].sort((a, b) => a - b);
}

/**
 * Like move-snap.js snapMove, but any of the moved `edges` (frames before the move: the block's
 * ends and its speech edges) may snap; the one nearest a target wins. -> { delta, at }.
 */
export function snapEdges({ edges, delta, targets, zoom, radiusPx = SNAP_PX }) {
  if (!edges?.length || !targets?.length) return { delta, at: null };
  const radius = radiusPx * zoom;
  let best = null;
  for (const edge of edges) {
    const moved = edge + delta;
    const target = snapToPoints(moved, targets, radius);
    if (target === null) continue;
    const shift = target - moved;
    if (best === null || Math.abs(shift) < Math.abs(best.shift)) best = { shift, at: target };
  }
  return best === null ? { delta, at: null } : { delta: delta + best.shift, at: best.at };
}

/** At most this many guide lines at once (owner 2026-12-17: a dozen was too much). */
export const MAX_GUIDES = 2;

/**
 * The guide lines to draw: for each moved edge (frames after the move) only the nearest speech
 * edge within `nearPx`, the `MAX_GUIDES` nearest of those, with a strength from 0.15 (far) to 1
 * (within the snap distance), and `snapped` when they meet.
 */
export function guideLines({ moving, edges, zoom, nearPx = GUIDE_PX, snapPx = SNAP_PX }) {
  const best = new Map(); // edge frame -> its distance in px to the nearest moved edge
  for (const frame of moving ?? []) {
    let nearest = null;
    let px = Number.POSITIVE_INFINITY;
    for (const edge of edges ?? []) {
      const d = Math.abs(edge - frame) / zoom;
      if (d < px) {
        px = d;
        nearest = edge;
      }
    }
    if (nearest === null || px > nearPx) continue;
    if (!best.has(nearest) || px < best.get(nearest)) best.set(nearest, px);
  }
  return [...best]
    .sort((a, b) => a[1] - b[1])
    .slice(0, MAX_GUIDES)
    .map(([frame, px]) => ({
      frame,
      strength: px <= snapPx ? 1 : 0.15 + (0.85 * (nearPx - px)) / (nearPx - snapPx),
      snapped: px < 0.5,
    }));
}

const gap = (from, to, rate) => ({
  from,
  to,
  seconds: Math.round(((to - from) / rate) * 100) / 100,
});

/**
 * The pause before the moved speech (`moved`: its spans after the move): from the last other
 * speech that ends at or before its first word. Null when nothing ends before it, when other
 * speech overlaps that first word, or when the pause is over 10 s. `equal` when the gap after
 * its last word to the next other speech is the same within `tolerance` frames.
 */
export function gapBadge({ moved, others, rate, tolerance = 0, maxSeconds = GAP_MAX_SECONDS }) {
  if (!moved?.length || !rate) return null;
  const first = Math.min(...moved.map(([a]) => a));
  const last = Math.max(...moved.map(([, b]) => b));
  let before = null;
  let after = null;
  for (const [a, b] of others ?? []) {
    if (a < first && b > first) return null;
    if (b <= first && (before === null || b > before)) before = b;
    if (a >= last && (after === null || a < after)) after = a;
  }
  if (before === null || first - before > maxSeconds * rate) return null;
  const badge = { before: gap(before, first, rate), equal: false };
  if (after !== null && after - last <= maxSeconds * rate) {
    badge.after = gap(last, after, rate);
    badge.equal = Math.abs(after - last - (first - before)) <= tolerance;
  }
  return badge;
}
