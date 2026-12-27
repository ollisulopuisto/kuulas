// What an undo or redo changed on the timeline, so that place can flash once (motion.js
// "undo-flash", PLAN.md WP8). Pure: two project states in, stretches of tracks out.
//
// A long recording is one clip an hour long, so "the clip changed" would light up the whole
// window. What flashes is the sound that came back or went away: a cut that is undone flashes
// where the cut was. The clips that only slid along with it say nothing. When no sound came or
// went, the clips that changed in some other way flash whole: gain, fades, mute, a move, a split.

const keyOf = (track, clip) => `${track.id} ${clip.media}`;
const clipsOf = (project) =>
  (project?.tracks ?? []).flatMap((track) => track.clips.map((clip) => ({ track, clip })));

/** Every track's recording -> the stretches of it that are in use: Map key -> [[from, to]]. */
function usedSound(placed) {
  const used = new Map();
  for (const { track, clip } of placed) {
    const key = keyOf(track, clip);
    if (!used.has(key)) used.set(key, []);
    used.get(key).push([clip.offset, clip.offset + clip.length]);
  }
  for (const spans of used.values()) spans.sort((a, b) => a[0] - b[0]);
  return used;
}

/** [from, to] without the parts that `spans` (sorted by start) cover. */
function minus([from, to], spans = []) {
  const left = [];
  let at = from;
  for (const [a, b] of spans) {
    if (a >= to) break;
    if (b <= at) continue;
    if (a > at) left.push([at, a]);
    at = Math.max(at, b);
  }
  if (at < to) left.push([at, to]);
  return left;
}

/** The parts of the clips in `placed` whose sound `used` does not hold. */
function onlyHere(placed, used) {
  const found = [];
  for (const { track, clip } of placed) {
    for (const [a, b] of minus(
      [clip.offset, clip.offset + clip.length],
      used.get(keyOf(track, clip)),
    )) {
      const start = clip.start + a - clip.offset;
      found.push({ track, media: clip.media, from: a, to: b, start, end: start + b - a });
    }
  }
  return found;
}

/**
 * Where sound that is gone used to be, as the timeline is now: the gap it left, or the seam
 * (start = end) when the rest closed over it. null when its track is gone too.
 */
function placeOfGone(gone, after) {
  const track = after.tracks.find((item) => item.id === gone.track.id);
  if (!track) return null;
  const same = track.clips.filter((clip) => clip.media === gone.media);
  const before = same.find((clip) => clip.offset + clip.length === gone.from);
  const next = same.find((clip) => clip.offset === gone.to);
  const start = before ? before.start + before.length : next ? next.start : gone.start;
  const end = start + gone.to - gone.from;
  const covered = track.clips.some((clip) => clip.start < end && clip.start + clip.length > start);
  return { track: track.id, start, end: covered ? start : end };
}

const LEVELS = ["gain_db", "pan", "fade_in", "fade_out", "muted", "name", "envelope"];
const differs = (a, b, keys) =>
  keys.some((key) => JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null));

/** The stretches to flash: [{ track, start, end }] in timeline frames, by time. */
export function changedSpans(before, after) {
  if (!before || !after || before === after) return [];
  const was = clipsOf(before);
  const is = clipsOf(after);
  const old = new Map(was.map((item) => [item.clip.id, item]));
  const now = new Set(is.map((item) => item.clip.id));
  const whole = ({ track, clip }) => ({
    track: track.id,
    start: clip.start,
    end: clip.start + clip.length,
  });
  const spans = onlyHere(is, usedSound(was)).map(({ track, start, end }) => ({
    track: track.id,
    start,
    end,
  }));
  for (const gone of onlyHere(was, usedSound(is))) {
    const place = placeOfGone(gone, after);
    if (place) spans.push(place);
  }
  for (const item of is) {
    const then = old.get(item.clip.id)?.clip;
    if (!then || differs(then, item.clip, ["offset", "length"])) continue;
    if (differs(then, item.clip, LEVELS)) spans.push(whole(item));
  }
  if (spans.length === 0) {
    const shape = ["start", "offset", "length", "xfade_in", "xfade_out"];
    for (const item of is) {
      const then = old.get(item.clip.id);
      if (!then || then.track.id !== item.track.id || differs(then.clip, item.clip, shape))
        spans.push(whole(item));
    }
    const tracks = new Set(after.tracks.map((track) => track.id));
    for (const item of was)
      if (!now.has(item.clip.id) && tracks.has(item.track.id)) spans.push(whole(item));
  }
  return spans.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** The first frame to scroll to, or null when some of the change already shows (or none is). */
export function hiddenChange(spans, { scroll, zoom, width }) {
  if (spans.length === 0) return null;
  const end = scroll + width * zoom;
  return spans.some((span) => span.start < end && span.end >= scroll) ? null : spans[0].start;
}

const SEAM_PX = 8;
/** A span in pixels; a seam, and a stretch too short to see, is SEAM_PX wide. */
export function flashBox(span, { scroll, zoom }) {
  const x0 = (span.start - scroll) / zoom;
  const x1 = (span.end - scroll) / zoom;
  if (x1 - x0 >= SEAM_PX) return { x: x0, w: x1 - x0 };
  return { x: (x0 + x1 - SEAM_PX) / 2, w: SEAM_PX };
}
