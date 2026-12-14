// Selection arithmetic (WP54): which clips a range, a frame or a selection implies, and
// the other way round. Pure (project in, Set of clip ids out) so `node --test` covers it.
// Muted clips are clips like any other and are included. `tracks` is a list of track
// ids, or null/undefined for every track; an empty list means no track.
import { selectionSpan } from "./view.js";

const end = (clip) => clip.start + clip.length;

function tracksIn(project, tracks) {
  const all = project?.tracks ?? [];
  if (tracks == null) return all;
  const wanted = new Set(tracks);
  return all.filter((track) => wanted.has(track.id));
}

/** The clips that overlap [start, end) on the given tracks (touching edges do not count). */
export function clipsInRange(project, range, tracks = null) {
  const found = new Set();
  if (!range) return found;
  for (const track of tracksIn(project, tracks)) {
    for (const clip of track.clips ?? []) {
      if (clip.start < range.end && end(clip) > range.start) found.add(clip.id);
    }
  }
  return found;
}

/** First start to last end of the selected clips, or null (the same span Shift+Z fits). */
export function rangeFromClips(project, selection) {
  return selectionSpan(project, selection);
}

/** Every clip whose end is after `frame`: the one holding it and all later ones. */
export function forwardFromFrame(project, frame, tracks = null) {
  const found = new Set();
  for (const track of tracksIn(project, tracks)) {
    for (const clip of track.clips ?? []) if (end(clip) > frame) found.add(clip.id);
  }
  return found;
}

/** Every clip whose start is before `frame`: the one holding it and all earlier ones. */
export function untilFrame(project, frame, tracks = null) {
  const found = new Set();
  for (const track of tracksIn(project, tracks)) {
    for (const clip of track.clips ?? []) if (clip.start < frame) found.add(clip.id);
  }
  return found;
}

/**
 * Per track holding a selected clip: its earliest selected clip and every clip after it.
 * With `allTracks`: the selected clips and every clip on every track that starts at or after the
 * earliest selected start (a long clip that began earlier, such as a music bed, is not swept in).
 */
export function forwardFromClips(project, selection, { allTracks = false } = {}) {
  const found = new Set();
  if (!selection || selection.size === 0) return found;
  const all = project?.tracks ?? [];
  if (allTracks) {
    const span = selectionSpan(project, selection);
    if (!span) return found;
    for (const track of all) {
      for (const clip of track.clips ?? []) {
        if (clip.start >= span.start || selection.has(clip.id)) found.add(clip.id);
      }
    }
    return found;
  }
  for (const track of all) {
    const starts = (track.clips ?? []).filter((c) => selection.has(c.id)).map((c) => c.start);
    if (starts.length === 0) continue;
    const from = Math.min(...starts);
    for (const clip of track.clips) if (clip.start >= from) found.add(clip.id);
  }
  return found;
}

/**
 * Cmd+Alt+click (Hindenburg's way): the clicked clip and every clip on every track that
 * starts at or after it.
 */
export function forwardFromClip(project, clipId) {
  const known = (project?.tracks ?? []).some((track) =>
    (track.clips ?? []).some((clip) => clip.id === clipId),
  );
  return known ? forwardFromClips(project, new Set([clipId]), { allTracks: true }) : new Set();
}

/**
 * Cmd+Alt+click inside an Auto-Silence portion (owner, 2026-11-29: "if the cursor is inside an
 * auto-silenced clip, use the nearest auto-silence borders"): the border of the portion
 * `range` ([start, end) frames) nearest to `frame`; a tie takes the start.
 */
export function nearestBorder(range, frame) {
  const [a, b] = range;
  return Math.abs(frame - a) <= Math.abs(b - frame) ? a : b;
}

/**
 * The clips with the frame strictly inside them: what splitting there cuts. Only speech tracks:
 * Auto-Silence measures nothing else (analysis.py), so a music bed or narration track has no
 * borders and a long clip over the border is left whole (owner, 2026-11-29). With `track`, only
 * that track's clips: Cmd+Alt+click cuts the clicked track only, never the others (owner
 * 2026-12-14: a cut on every track defeated the purpose).
 */
export function clipsCrossing(project, frame, { track: only = null } = {}) {
  const found = [];
  for (const track of project?.tracks ?? []) {
    if ((track.kind ?? "speech") !== "speech") continue;
    if (only !== null && track.id !== only) continue;
    for (const clip of track.clips ?? []) {
      if (clip.start < frame && frame < end(clip)) found.push(clip.id);
    }
  }
  return found;
}

/** Every clip on every track that starts at or after `frame` (after the split, the right pieces). */
export function startingFrom(project, frame) {
  const found = new Set();
  for (const track of project?.tracks ?? []) {
    for (const clip of track.clips ?? []) if (clip.start >= frame) found.add(clip.id);
  }
  return found;
}

/** The clips on the given tracks that are not selected. */
export function invert(project, selection, tracks = null) {
  const found = new Set();
  for (const track of tracksIn(project, tracks)) {
    for (const clip of track.clips ?? []) if (!selection?.has(clip.id)) found.add(clip.id);
  }
  return found;
}
