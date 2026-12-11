// The core-loop onboarding: a paged card (owner, 2026-11-30: one page of the most
// important stuff, then a few pages per aspect of the app). Each row is a key or gesture
// the app ticks when it really happens, so a new user learns by doing. Page 1 is the
// editing loop; page 2 selects and moves clips; page 3 is panels and views; page 4 is the
// clipboard, marks and listening. Gesture rows (drag, click, marquee) are not registry
// commands: app.js feeds their ids when the pointer work really happens.
// The model is pure: tried rows, half-done steps and the hidden flag go in and come out; the counter
// lives in this browser only (core-loop prefs in app.js), like the use-hints counter
// (use-hints.js).

export const PAGE_COUNT = 4;

// The two halves of the panelkeys row: any side panel opened by its command, then any bare
// number that acts in one (1-9 jump in Markers, 1-7 play in Clipboard).
export const PANEL_COMMANDS = Object.freeze([
  "panel.show_inspector",
  "panel.show_history",
  "panel.show_markers",
  "panel.show_clipboard",
  "panel.show_material",
  "panel.show_candidates",
]);
export const NUMBER_COMMANDS = Object.freeze([
  ...Array.from({ length: 9 }, (_, i) => `marker.jump_${i + 1}`),
  ...Array.from({ length: 7 }, (_, i) => `clipboard.play_slot_${i + 1}`),
]);

export const CORE_LOOP = Object.freeze([
  // Page 1: the editing loop.
  { id: "space", command: "transport.play", page: 1 },
  { id: "areadrag", command: "timeline.range_paint", chips: ["drag"], page: 1 },
  { id: "in", command: "mark.in", page: 1 },
  { id: "out", command: "mark.out", page: 1 },
  { id: "preview", command: "transport.rehearse", page: 1 },
  { id: "cut", command: "edit.remove", page: 1 },
  { id: "delete", command: "edit.delete", page: 1 },
  { id: "play", command: "transport.play_before", page: 1 },
  { id: "undo", command: "edit.undo", page: 1 },
  { id: "palette", command: "palette.open", page: 1 },
  // Page 2: clips, select and move.
  { id: "marquee", command: "timeline.marquee_select", chips: ["Alt", "drag"], page: 2 },
  { id: "clickselect", command: "timeline.click_select", chips: ["click"], page: 2 },
  { id: "moveclip", command: "timeline.clip_move", chips: ["Mod", "drag"], page: 2 },
  { id: "selecttrack", command: "edit.select_all_track", page: 2 },
  {
    id: "nudge",
    // One step holding both directions: either arrow ticks the row. The keys cell shows
    // the first command's combo plus the other arrow.
    steps: [["edit.nudge_left", "edit.nudge_right"]],
    combo: "edit.nudge_left",
    extraKeys: ["ArrowRight"],
    page: 2,
  },
  { id: "group", command: "edit.group", page: 2 },
  {
    id: "selfforward",
    // A click gesture (app.js, Hindenburg-style): Cmd+Alt+click a clip picks it and
    // everything after it on all tracks. Also in the clip context menu.
    command: "select.forward_all_tracks_from_clips",
    chips: ["Mod", "Alt", "click"],
    page: 2,
  },
  // Page 3: panels and views.
  {
    id: "panelkeys",
    steps: [PANEL_COMMANDS, NUMBER_COMMANDS],
    // The keys cell shows one example of the pattern: Cmd+3, then 3.
    example: { panel: "panel.show_markers", key: "3" },
    page: 3,
  },
  {
    id: "openpanel",
    // Any panel key ticks it (after panelkeys, which matches first); the keys cell shows
    // Cmd+1 ... 6.
    steps: [PANEL_COMMANDS],
    combo: "panel.show_inspector",
    extraKeys: ["...", "6"],
    page: 3,
  },
  { id: "fit", command: "view.fit_selection", page: 3 },
  { id: "fitall", command: "view.fit", page: 3 },
  { id: "zoomtoggle", command: "view.toggle", page: 3 },
  { id: "focus", command: "view.focus", page: 3 },
  // Page 4: clipboard, marks and listening.
  { id: "copy", command: "edit.copy", page: 4 },
  { id: "paste", command: "edit.paste", page: 4 },
  { id: "split", command: "edit.split", page: 4 },
  { id: "mute", command: "clip.mute", page: 4 },
  { id: "candidate", command: "candidate.mark", page: 4 },
  { id: "shortcuts", command: "help.keys", page: 4 },
]);

export const TOTAL = CORE_LOOP.length;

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
