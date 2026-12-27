// What the overview strip draws: per track, only the stretches that sound. A gap means
// "nobody is heard here" and it does not matter why (no clip, a muted clip or track, a
// stretch closed by Auto-Silence, or one the Auto-Silence preview would close). Pure
// functions on merged frame ranges, so a 60 minute edit with ~1200 clips costs a sort and
// a few linear passes, never a per-pixel read.

/** Sorted [start, end) pairs merged where they touch or overlap. */
function merge(ranges) {
  const sorted = ranges.filter((r) => r[1] > r[0]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [start, end] of sorted) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

/** `keep` (merged) minus `cut` (merged). */
function subtract(keep, cut) {
  if (cut.length === 0) return keep;
  const out = [];
  let j = 0;
  for (const [start, end] of keep) {
    let from = start;
    while (j < cut.length && cut[j][1] <= from) j += 1;
    for (let k = j; k < cut.length && cut[k][0] < end; k += 1) {
      if (cut[k][0] > from) out.push([from, cut[k][0]]);
      from = Math.max(from, cut[k][1]);
    }
    if (from < end) out.push([from, end]);
  }
  return out;
}

// The strip is redrawn with every step of the playhead and the scroll, the tracks change only
// with an edit (which makes new track objects): the last answer is kept with its track.
const known = new WeakMap(); // track -> { preview, segments }

/**
 * The merged [start, end) frame ranges of `track` that sound: clip present, clip not muted,
 * track not muted, not inside a gate range or a preview range (a clip that keeps the mic
 * open ignores both). Shared between callers: do not change it.
 */
export function audibleSegments(track, preview = null) {
  const last = known.get(track);
  if (last?.preview === preview) return last.segments;
  const segments = findAudible(track, preview);
  known.set(track, { preview, segments });
  return segments;
}

function findAudible(track, preview) {
  if (track.mute) return [];
  const audible = [];
  const trackClosed = merge([...(track.gate ?? []), ...(preview ?? [])]);
  for (const clip of track.clips ?? []) {
    if (clip.muted) continue;
    const span = [[clip.start, clip.start + clip.length]];
    if (clip.ungated) {
      audible.push(...span);
      continue;
    }
    const sourceStart = clip.offset ?? 0;
    const sourceEnd = sourceStart + clip.length;
    const clipClosed = merge(
      (clip.auto_silence ?? []).map(([start, end]) => {
        const from = Math.max(start, sourceStart);
        const to = Math.min(end, sourceEnd);
        return [clip.start + from - sourceStart, clip.start + to - sourceStart];
      }),
    );
    audible.push(...subtract(subtract(span, trackClosed), clipClosed));
  }
  return merge(audible);
}

/**
 * Pixel runs [x0, x1, ...] for `segments` over a strip `width` px wide showing `total`
 * frames. A run is at least one pixel wide so short speech still shows, and runs less than
 * one pixel apart become one.
 */
export function overviewRuns(segments, total, width) {
  const out = [];
  if (total <= 0) return out;
  const scale = width / total;
  for (const [start, end] of segments) {
    const x0 = start * scale;
    const x1 = Math.max(x0 + 1, end * scale);
    const n = out.length;
    if (n && x0 - out[n - 1] < 1) out[n - 1] = Math.max(out[n - 1], x1);
    else out.push(x0, x1);
  }
  return out;
}

/** The map shows cut candidates only while they are gone through: their tab open (owner,
 *  2026-12-27). At rest it says who speaks when, and where you are. */
export const showsCandidates = (state) =>
  state.sidebarTab === "candidates" && state.sidebarShown !== false;

// Narrower than this a crosshatch is only a line, and a line is the playhead.
const CANDIDATE_MIN_PX = 7;

/** The open candidates as pixel runs [x0, x1, x0, x1...], as wide as they are but at least
 *  CANDIDATE_MIN_PX; the ones that meet are one run. */
export function overviewCandidateRuns(rows, total, width) {
  if (!(total > 0 && width > 0) || !Number.isFinite(total) || !Number.isFinite(width)) return [];
  const boxes = [];
  for (const row of rows ?? []) {
    if (row.state !== "open") continue;
    for (const [start, end] of row.spans ?? []) {
      if (!(end > start) || end <= 0 || start >= total) continue;
      const from = (Math.max(0, start) / total) * width;
      const to = (Math.min(total, end) / total) * width;
      if (to - from >= CANDIDATE_MIN_PX) {
        boxes.push([from, to]);
        continue;
      }
      // Too narrow: widened around its middle (to half a pixel) and kept on the map.
      const middle = Math.floor(from + to + 0.5) / 2;
      const x = Math.max(0, Math.min(width, middle + CANDIDATE_MIN_PX / 2) - CANDIDATE_MIN_PX);
      boxes.push([x, x + CANDIDATE_MIN_PX]);
    }
  }
  boxes.sort((a, b) => a[0] - b[0]);
  const runs = [];
  for (const [x0, x1] of boxes) {
    if (runs.length && x0 <= runs.at(-1)) runs[runs.length - 1] = Math.max(runs.at(-1), x1);
    else runs.push(x0, x1);
  }
  return runs;
}

// Round seconds for short edits, then the owner's minute scales: 1, 5, 10,
// 15, 20, 30 and 60. Longer projects extend the scale by whole hours.
const OVERVIEW_STEPS = [1, 5, 10, 15, 20, 30, 60, 300, 600, 900, 1200, 1800, 3600];

/** Interior round ruler marks: at most four, with room for text in narrow strips. */
export function overviewMarks(total, width, rate, formatTime) {
  if (!(total > 0 && width > 0 && rate > 0) || !Number.isFinite(total / rate)) return [];
  const duration = total / rate;
  const limit = Math.min(4, Math.max(1, Math.floor(width / 80)));
  const count = (step) => Math.ceil(duration / step) - 1;
  const step =
    OVERVIEW_STEPS.find((value) => count(value) <= limit) ??
    3600 * Math.ceil(duration / (3600 * (limit + 1)));
  return Array.from({ length: Math.max(0, count(step)) }, (_, index) => {
    const seconds = (index + 1) * step;
    return { x: Math.round((seconds / duration) * width), label: formatTime(seconds) };
  });
}
