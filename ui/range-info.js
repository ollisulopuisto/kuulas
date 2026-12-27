// What the status bar says about the marked or selected section: where it starts, where
// it ends and how long it is. Pure (frames in, text out), so `node --test` covers it.
import { selectionSpan } from "./view.js";

/** The target used by Paste when both marks are set. */
export function pasteRangeNotice(state, rate, format, t) {
  const { project, clipboard, inPoint, outPoint } = state;
  if (
    !project ||
    !clipboard?.length ||
    !Number.isFinite(inPoint) ||
    !Number.isFinite(outPoint) ||
    inPoint >= outPoint
  )
    return null;
  return t("ui.edit.paste_marked", {
    start: format(inPoint, rate),
    end: format(outPoint, rate),
  });
}

/**
 * The section to report, in frames, or null when there is nothing to show.
 * Complete in/out marks (out after in) win over a selection, as for Shift+Z; a lone
 * mark is reported by itself unless a selection can say more.
 */
export function rangeInfo({ inPoint, outPoint, selection, project }) {
  const hasIn = inPoint != null;
  const hasOut = outPoint != null;
  if (hasIn && hasOut && outPoint > inPoint) {
    return { source: "marks", start: inPoint, end: outPoint, length: outPoint - inPoint };
  }
  const span = selectionSpan(project, selection);
  if (span) {
    return { source: "selection", start: span.start, end: span.end, length: span.end - span.start };
  }
  if (!hasIn && !hasOut) return null;
  // A lone mark, or marks in the wrong order: show them, but no length.
  return { source: "marks", start: inPoint ?? null, end: outPoint ?? null, length: null };
}

/** The selected clips: how many, and their own lengths added up (a hole between is not length). */
function selected(project, selection) {
  let count = 0;
  let total = 0;
  for (const track of project?.tracks ?? []) {
    for (const c of track.clips) {
      if (!selection.has(c.id)) continue;
      count += 1;
      total += c.length;
    }
  }
  return { count, total };
}

const countText = (count, t) =>
  count === 1 ? t("ui.range.clips_one") : t("ui.range.clips_many", { count });

/** "7,0 s" under a minute, then "1:40" and "1:02:05". */
function shortLength(seconds, formatNumber, t) {
  if (seconds < 59.95) return t("ui.zoom.s", { value: formatNumber(seconds, { digits: 1 }) });
  const whole = Math.round(seconds);
  const pad = (n) => String(n).padStart(2, "0");
  const h = Math.floor(whole / 3600);
  const m = Math.floor(whole / 60) % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(whole % 60)}` : `${m}:${pad(whole % 60)}`;
}

/** The status bar text for the selection, "3 clips · 5:38", or null. rangeLine is its tooltip. */
export function rangeShort({ project, selection }, rate, formatNumber, t) {
  const { count, total } = selected(project, selection);
  if (count === 0) return null;
  return `${countText(count, t)} · ${shortLength(total / rate, formatNumber, t)}`;
}

/**
 * The selection with its times. The in and out marks and their length live in the transport corner
 * (marks-readout.js) and are not repeated here. Selected clips read "3 clips · 4:12-9:50 ·
 * Length 5:38" (count, span, the clips' lengths added up); when the span is exactly the marked range, only the count is
 * said. `format(frame, rate)` writes a timecode, `t(key, values)` translates. Null: nothing
 * is selected.
 */
export function rangeLine(state, rate, format, t) {
  const { inPoint, outPoint, selection, project } = state;
  const span = selectionSpan(project, selection);
  if (!span) return null;
  const { count, total } = selected(project, selection);
  const clips = countText(count, t);
  const marks = rangeInfo({ inPoint, outPoint, selection: new Set(), project });
  const same = marks?.start === span.start && marks?.end === span.end;
  if (same) return clips;
  const spanText = `${format(span.start, rate)}-${format(span.end, rate)}`;
  return [clips, spanText, `${t("ui.range.length")} ${format(total, rate)}`].join(" · ");
}
