// The core-loop onboarding: a paged card (owner, 2026-11-30: one page of the most
// important stuff, then a few pages per aspect of the app). Each row is a key or gesture
// the app ticks when it really happens, so a new user learns by doing. Page 1 is the
// editing loop; page 2 cuts from the words; page 3 is clips; page 4 sound; page 5 panels and
// views; page 6 the clipboard, marks and listening. Gesture rows (drag, click, marquee) are not registry
// commands: app.js feeds their ids when the pointer work really happens.
// What the rows are is core-loop-rows.js. The model is pure: tried rows, half-done steps and the hidden flag go in and come out; the counter
// lives in this browser only (core-loop prefs in app.js), like the use-hints counter
// (use-hints.js).

import { CORE_LOOP } from "./core-loop-rows.js";

export { CORE_LOOP };

export const PAGE_COUNT = Math.max(...CORE_LOOP.map((row) => row.page));

export const TOTAL = CORE_LOOP.length;

/**
 * The row feed of an edit that has more than one way in, or null: a track made music and a clip
 * faded count however they were done.
 */
export function editFeed({ op, args }) {
  if (op === "set_track" && args?.kind === "music") return "track.is_music";
  if (op === "set_clip" && (args?.fade_in > 0 || args?.fade_out > 0)) return "clip.faded";
  return null;
}

const KEY = "core.loop";

export const emptyCoreLoop = () => ({ tried: [], hidden: false, chipHidden: false, steps: {} });

/** The remembered panel; anything that is not the expected shape is a fresh one. */
export function readCoreLoop(prefs) {
  const stored = prefs.getJson(KEY, null);
  const known = new Set(CORE_LOOP.map((row) => row.id));
  const tried = Array.isArray(stored?.tried)
    ? [...new Set(stored.tried.filter((id) => known.has(id)))]
    : [];
  const steps = {};
  for (const row of CORE_LOOP.filter((entry) => entry.steps)) {
    if (tried.includes(row.id)) continue;
    const kept = Array.isArray(stored?.steps?.[row.id])
      ? [
          ...new Set(
            stored.steps[row.id].filter(
              (index) => Number.isInteger(index) && index >= 0 && index < row.steps.length,
            ),
          ),
        ]
      : [];
    if (kept.length > 0) steps[row.id] = kept;
  }
  return { tried, hidden: stored?.hidden === true, chipHidden: stored?.chipHidden === true, steps };
}

export const writeCoreLoop = (prefs, state) => prefs.setJson(KEY, state);

/**
 * `state`: { tried: [rowId], hidden, steps: { rowId: [stepIndex] } }; `command`: the command
 * that just ran. Returns { state, ticked }: `ticked` is the row that turned done now, or
 * null. A steps row turns done when every step ran at least once, in any order; until then
 * the done step indexes are remembered. The same state object comes back when the command is
 * none of the rows' business or the row was done.
 */
export function noteRun(state, command) {
  // An untried row wins: panelkeys (earlier) shares its panel commands with openpanel, and
  // once panelkeys has ticked, those commands must reach openpanel instead.
  const matches = (entry) =>
    entry.steps ? entry.steps.some((step) => step.includes(command)) : entry.command === command;
  const row = CORE_LOOP.find((entry) => matches(entry) && !state.tried.includes(entry.id));
  if (!row) return { state, ticked: null };
  if (!row.steps) return { state: { ...state, tried: [...state.tried, row.id] }, ticked: row.id };
  const done = new Set(state.steps?.[row.id] ?? []);
  row.steps.forEach((step, index) => {
    if (step.includes(command)) done.add(index);
  });
  if (done.size < row.steps.length)
    return {
      state: { ...state, steps: { ...state.steps, [row.id]: [...done].sort((a, b) => a - b) } },
      ticked: null,
    };
  const steps = { ...state.steps };
  delete steps[row.id];
  return { state: { ...state, tried: [...state.tried, row.id], steps }, ticked: row.id };
}

export const triedCount = (state) => CORE_LOOP.filter((row) => state.tried.includes(row.id)).length;

export const complete = (state) => triedCount(state) === TOTAL;

/**
 * Shown on its own until the user hides it or finishes the loop; a finished loop stays
 * closed on later launches. Help > A few keys for editing opens it again either way.
 */
export const showsOnLaunch = (state) => !state.hidden && !complete(state);
