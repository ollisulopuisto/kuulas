// The onboarding card: ten essentials on the first page, then a page per step of the work for
// when it comes up (owner, 2026-12-22). Each row is a key or gesture the app ticks when it really
// happens, so a new user learns by doing. What the rows are is core-loop-rows.js. The model is
// pure: tried rows, half-done steps and the hidden flag go in and come out; the state lives in
// this browser only (core-loop prefs in app.js), like the use-hints counter (use-hints.js).

import { CORE_LOOP, PAGES } from "./core-loop-rows.js";

export { CORE_LOOP, PAGES };

export const rowsOf = (page) => CORE_LOOP.filter((row) => row.page === page);

/** How many rows the essentials are: what the chip counts, and all that is asked of anyone. */
export const TOTAL = rowsOf(1).length;

/** The page about a workspace's work, or null. */
export function pageOf(workspace) {
  const index = PAGES.findIndex((page) => page.workspace && page.workspace === workspace);
  return index < 0 ? null : index + 1;
}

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

/** Tried rows on a page; the essentials unless another is named. */
export const triedCount = (state, page = 1) =>
  rowsOf(page).filter((row) => state.tried.includes(row.id)).length;

/** The essentials are done. The other pages are there to look things up, never owed. */
export const complete = (state) => triedCount(state) === TOTAL;

/**
 * Shown on its own until the user hides it or has done the essentials; then it stays closed on
 * later launches. Help > A few keys for editing opens it again either way.
 */
export const showsOnLaunch = (state) => !state.hidden && !complete(state);
