// Preview mix (owner, 2026-12-25): a short stretch through the automixer, heard at its place. The
// pure parts: which stretch, what is sent, what a press of the key does and what the bar says.
// The server's half is src/kuulas/mix_preview.py; mix-preview.js runs it, mix-preview-view.js draws.

import { validateAutomix } from "./automix-model.js";
import { runOptions } from "./automix-options-model.js";
import { formatClock } from "./i18n.js";

/** With nothing marked: this much from the playhead. */
export const DEFAULT_SECONDS = 30;

export const inside = (range, frame) => frame >= range[0] && frame < range[1];
const same = (a, b) => Boolean(a && b) && a[0] === b[0] && a[1] === b[1];

/** The In and Out marks as [in, out], or null. */
export function markedRange({ inPoint = null, outPoint = null } = {}) {
  return inPoint !== null && outPoint !== null && outPoint > inPoint ? [inPoint, outPoint] : null;
}

/**
 * The stretch to preview: `selected` (the marks, else the selected clips), or the stretch that was
 * previewed last while the playhead is on it (so the key opens it again at once), or half a minute
 * from the playhead; at the end of the edit its last half minute. Null when there is no edit.
 */
export function wantedRange({ selected, preview, playhead, length, rate }) {
  if (!(length > 0)) return null;
  if (selected) {
    const range = [Math.max(0, selected[0]), Math.min(length, selected[1])];
    if (range[1] > range[0]) return range;
  }
  const at = Math.round(playhead);
  if (preview?.available && inside(preview.range, at)) return preview.asked;
  const most = DEFAULT_SECONDS * rate;
  const start = Math.max(0, Math.min(at, length - most));
  return [start, Math.min(length, start + most)];
}

/** What is sent: the stretch, with the loudness and the options the Export mix dialog would use. */
export function previewBody(settings, form, range) {
  const target = validateAutomix(form).body?.target_lufs;
  const options = runOptions(settings);
  return {
    range,
    ...(target === undefined ? {} : { target_lufs: target }),
    ...(options ? { options } : {}),
  };
}

/** "mixing", "ready", or "stale" (the edit changed there, or the file is gone). */
export function barState(bar, preview) {
  if (bar.job !== null) return "mixing";
  return preview?.current && same(preview.range, bar.range) ? "ready" : "stale";
}

/**
 * What the key does. With the bar open it is the A/B switch: a clip selected for editing does not
 * change that, only In and Out marks somewhere else ask for another stretch.
 */
export function pressAction({ bar, preview, marks }) {
  if (!bar) return "make";
  const now = barState(bar, preview);
  if (now === "mixing") return "wait";
  if (marks && !same(marks, bar.asked)) return "make";
  return now === "ready" ? "flip" : "again";
}

/** What the bar shows: { state, text, note, mixed, title }, or null while it is closed. */
export function barView(bar, preview, rate, t) {
  if (!bar) return null;
  const state = barState(bar, preview);
  const [from, to] = bar.range.map((frame) => formatClock(Math.floor(frame / rate)));
  let note = "";
  if (state === "stale") {
    note = t(preview?.reason === "missing" ? "ui.preview.missing" : "ui.preview.stale");
  } else if (state === "mixing") {
    note = bar.note || t("ui.preview.mixing", { percent: bar.percent });
  }
  return {
    state,
    text: t("ui.preview.span", { span: `${from}–${to}` }),
    note,
    mixed: state === "ready" && preview.listening === true,
    title: t("ui.preview.title"),
  };
}
