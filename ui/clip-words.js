// Words inside the clips on the timeline (WP69), like Hindenburg's transcript along the top
// of a clip. Pure: which words belong to a clip, whether the zoom is wide enough to read
// them, and how each word is fitted into its own pixel width. timeline.js draws the result.
//
// `words` is state.words (GET /api/words): sorted by start, in timeline frames, each with
// the track and clip that plays it, so a trimmed or moved clip already owns only its words.
// The clip bounds are checked again here because the list can be one edit behind.

import { frameToX } from "./format.js";

/**
 * Words are drawn when the average word is at least this wide on screen (px). About three
 * letters of the 10 px row font plus the gap; tune on a real session.
 */
export const WORD_MIN_AVG_PX = 28;
/** Space left between two neighbouring words (px). */
export const WORD_GAP_PX = 2;
export const ELLIPSIS = "…";

/** Mean length of a word in frames; 0 for no words. Computed once per words list. */
export function averageWordFrames(words) {
  if (!words?.length) return 0;
  let total = 0;
  for (const word of words) total += word.e - word.s;
  return total / words.length;
}

/** Whether the zoom (frames per px) shows the average word wide enough to read. */
export function wordsWideEnough(avgFrames, zoom, minPx = WORD_MIN_AVG_PX) {
  return avgFrames > 0 && zoom > 0 && avgFrames / zoom >= minPx;
}

/**
 * `text` shortened to fit `widthPx` using `measure(text) -> px`: whole when it fits, else the
 * longest start plus an ellipsis, else "" (not even an ellipsis fits: the word is skipped).
 */
export function fitWord(text, widthPx, measure) {
  if (!text || !(widthPx > 0)) return "";
  if (measure(text) <= widthPx) return text;
  if (measure(ELLIPSIS) > widthPx) return "";
  // Longest prefix whose prefix + ellipsis fits (width grows with length).
  let lo = 0;
  let hi = text.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(text.slice(0, mid) + ELLIPSIS) <= widthPx) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + ELLIPSIS;
}

/** The first index whose word starts at or after `frame` (binary search; words sorted by s). */
function firstStartingAt(words, frame) {
  let lo = 0;
  let hi = words.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].s < frame) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Indices (ascending) of the words of this clip that show between frames `from` and `to`.
 * `lookback`: how far before `from` a word may start and still reach into the view (the
 * longest word, in frames). Only the visible stretch is looked at.
 */
export function clipWordIndices(words, { trackId, clip, from, to, lookback = 0 }) {
  if (!words?.length) return [];
  const clipEnd = clip.start + clip.length;
  const lo = Math.max(from, clip.start);
  const hi = Math.min(to, clipEnd);
  if (hi <= lo) return [];
  const out = [];
  for (let i = firstStartingAt(words, lo - lookback); i < words.length; i++) {
    const word = words[i];
    if (word.s >= hi) break;
    if (word.e <= lo || word.track !== trackId || word.clip !== clip.id) continue;
    out.push(i);
  }
  return out;
}

/**
 * The words to draw in one clip: [{ index, text, x, w, mark }] with x and w in px, `text`
 * already fitted, `mark` "plain", "current" (the word under the play cursor, index
 * `current`) or "selected" (inside `selected` = [first, last] word index, or null).
 * A word is drawn from its own start to its own end, so two never overlap.
 */
export function layoutClipWords({
  words,
  trackId,
  clip,
  scroll,
  zoom,
  viewWidth,
  lookback,
  measure,
  current = -1,
  selected = null,
}) {
  const indices = clipWordIndices(words, {
    trackId,
    clip,
    from: scroll,
    to: scroll + viewWidth * zoom,
    lookback,
  });
  const clipEnd = clip.start + clip.length;
  const items = [];
  for (const index of indices) {
    const word = words[index];
    const x = frameToX(Math.max(word.s, clip.start), scroll, zoom);
    const w = frameToX(Math.min(word.e, clipEnd), scroll, zoom) - x;
    const text = fitWord(word.w, w - WORD_GAP_PX, measure);
    if (!text) continue;
    let mark = "plain";
    if (index === current) mark = "current";
    else if (selected && index >= selected[0] && index <= selected[1]) mark = "selected";
    items.push({ index, text, x, w: w - WORD_GAP_PX, mark });
  }
  return items;
}

/** A caption line holds on after its last word for this long (seconds), then the band hides. */
export const CAPTION_HOLD_S = 1.2;
/** A pause longer than this (seconds) between two words of one speaker starts a new line. */
export const CAPTION_BREAK_S = 0.7;
const CAPTION_SCAN = 400;
const SENTENCE_END = /[.?!…]$/u;

/**
 * The fixed caption of one speaker's lane at `frame`: a line of that track's words that stays
 * put while it is spoken, the word under the cursor marked "current". Lines are cut from the
 * start of a phrase (a pause, or a sentence end) greedily to `widthPx`, so the text does not
 * slide as the cursor moves; the next line replaces it when the cursor reaches it.
 * Returns [{ index, text, x, w, mark }] (x from 0, in px), or [] when this track has no word at
 * the cursor (nothing is spoken there, or the last word ended more than CAPTION_HOLD_S ago).
 * `words` is state.words (sorted by start, `track` set); `measure(text) -> px`.
 */
export function captionLine({ words, trackId, frame, rate, widthPx, measure }) {
  if (!words?.length || !(widthPx > 0)) return [];
  const own = (word) => word.track === trackId;
  // The latest word of this track that has started.
  let cur = firstStartingAt(words, frame + 1) - 1;
  for (let n = 0; cur >= 0 && n < CAPTION_SCAN && !own(words[cur]); n++) cur--;
  if (cur < 0 || !own(words[cur])) return [];
  if (frame > words[cur].e + CAPTION_HOLD_S * rate) return [];
  const breaks = (previous, word) =>
    word.s - previous.e > CAPTION_BREAK_S * rate || SENTENCE_END.test(previous.w);
  // Back to the start of the phrase.
  let start = cur;
  let last = words[cur];
  for (let i = cur - 1, n = 0; i >= 0 && n < CAPTION_SCAN; i--, n++) {
    if (!own(words[i])) continue;
    if (breaks(words[i], last)) break;
    start = i;
    last = words[i];
  }
  // Forward from there, line by line, until the line holding the cursor is complete.
  const space = measure(" ");
  let line = [];
  let x = 0;
  let previous = null;
  const finished = () => line.some((item) => item.index === cur);
  for (let i = start, n = 0; i < words.length && n < CAPTION_SCAN; i++, n++) {
    const word = words[i];
    if (!own(word)) continue;
    const w = measure(word.w);
    const wrap = line.length > 0 && x + space + w > widthPx;
    if (line.length > 0 && (wrap || (previous && breaks(previous, word)))) {
      if (finished()) break;
      line = [];
      x = 0;
    }
    if (line.length > 0) x += space;
    line.push({ index: i, text: word.w, x, w, mark: i === cur ? "current" : "plain" });
    x += w;
    previous = word;
  }
  return finished() ? line : [];
}

/** A lane is audible when it is not muted and, if any track is soloed, it is one of them. */
export function trackAudible(project, track) {
  if (track.mute) return false;
  const tracks = project?.tracks ?? [];
  return !tracks.some((t) => t.solo) || Boolean(track.solo);
}
