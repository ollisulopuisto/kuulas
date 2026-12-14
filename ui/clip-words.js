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

/** The sparsest thinning of the zoom ladder: every word, every 2nd, every 3rd, then hidden. */
export const WORD_STRIDE_MAX = 3;

/**
 * The word stride for the zoom (the D2 ladder): 1 = every word (the average word is at
 * least WORD_MIN_AVG_PX wide), 2 or 3 = every 2nd/3rd word drawn full length with a marker
 * at each skipped word, 0 = too far out to show anything. Thinning by N gives each drawn
 * word N times the room, so the words stay whole instead of truncating.
 */
export function wordStride(avgFrames, zoom, minPx = WORD_MIN_AVG_PX, maxStride = WORD_STRIDE_MAX) {
  if (!(avgFrames > 0) || !(zoom > 0)) return 0;
  const avgPx = avgFrames / zoom;
  for (let stride = 1; stride <= maxStride; stride++) {
    if (avgPx * stride >= minPx) return stride;
  }
  return 0;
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
 * already fitted, `mark` "plain" or "selected" (inside `selected` = [first, last] word index, or null).
 * The lane is static: the word under the play cursor is not marked.
 * A word is drawn from its own start to its own end, so two never overlap.
 *
 * `stride` (from wordStride) thins the words when the zoom is tight: every `stride`-th word
 * of the clip is drawn whole, reaching into the skipped words' room up to the next drawn
 * word, and each skipped word leaves an ellipsis marker ({ marker: true }) in its own slot
 * so the position information survives. The marker slides right of whatever came before but
 * never into the next drawn word; it is dropped only when its slot has no room left (long
 * words eat the skipped slots). A skipped selected word marks its marker instead.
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
  selected = null,
  stride = 1,
}) {
  const indices = clipWordIndices(words, {
    trackId,
    clip,
    from: scroll,
    to: scroll + viewWidth * zoom,
    lookback,
  });
  const clipEnd = clip.start + clip.length;
  const markOf = (index) => {
    if (selected && index >= selected[0] && index <= selected[1]) return "selected";
    return "plain";
  };
  if (stride <= 1) {
    const items = [];
    for (const index of indices) {
      const word = words[index];
      const x = frameToX(Math.max(word.s, clip.start), scroll, zoom);
      const w = frameToX(Math.min(word.e, clipEnd), scroll, zoom) - x;
      const text = fitWord(word.w, w - WORD_GAP_PX, measure);
      if (!text) continue;
      items.push({ index, text, x, w: w - WORD_GAP_PX, mark: markOf(index) });
    }
    return items;
  }
  // The ordinal counts the clip's own words from the clip start, so the thinning pattern
  // holds still while the view scrolls. The scan from the clip start counts the words the
  // visible-stretch filter skipped (words that end at the view edge, or another track's).
  let ordinal = 0;
  if (indices.length > 0) {
    const own = (word) => word.track === trackId && word.clip === clip.id;
    for (let i = firstStartingAt(words, Math.max(clip.start - lookback, 0)); i < indices[0]; i++)
      if (own(words[i]) && words[i].s < clipEnd && words[i].e > clip.start) ordinal++;
  }
  const entries = indices.map((index, i) => ({ index, ordinal: ordinal + i, word: words[index] }));
  const shown = entries.filter((entry) => entry.ordinal % stride === 0);
  const xOf = (word) => frameToX(Math.max(word.s, clip.start), scroll, zoom);
  const rightOf = (i) => {
    const next = shown[i + 1];
    return next ? xOf(next.word) : frameToX(clipEnd, scroll, zoom);
  };
  const items = [];
  let contentRight = Number.NEGATIVE_INFINITY;
  let nextShown = 0;
  for (const entry of entries) {
    const x = xOf(entry.word);
    if (entry.ordinal % stride === 0) {
      const room = rightOf(nextShown) - x - WORD_GAP_PX;
      nextShown++;
      const text = fitWord(entry.word.w, room, measure);
      if (!text) continue;
      const w = measure(text);
      items.push({ index: entry.index, text, x, w, mark: markOf(entry.index) });
      contentRight = x + w;
    } else {
      const nextX =
        nextShown < shown.length ? xOf(shown[nextShown].word) : Number.POSITIVE_INFINITY;
      const w = measure(ELLIPSIS);
      // The marker keeps the skipped word's slot: it slides right of whatever came before
      // but never into the next drawn word, and is dropped only when no room is left.
      const mx = Math.max(x, contentRight + WORD_GAP_PX);
      if (mx + w + WORD_GAP_PX > nextX) continue;
      items.push({
        index: entry.index,
        text: ELLIPSIS,
        x: mx,
        w,
        mark: markOf(entry.index),
        marker: true,
      });
      contentRight = mx + w;
    }
  }
  return items;
}

/** Space between the words row and the clip's bottom edge (px). */
export const WORDS_BOTTOM_PAD = 2;

/**
 * Where the words row starts (px) in a clip box from y, h tall: along the bottom edge (owner
 * 2026-12-14: under the name it sat over the peaks). `below` is the lowest y the row may
 * start at (under the name strip), so a short clip never puts words over its name.
 */
export function wordsRowTop({ y, h, row, below = Number.NEGATIVE_INFINITY }) {
  return Math.max(y + h - row - WORDS_BOTTOM_PAD, below);
}
