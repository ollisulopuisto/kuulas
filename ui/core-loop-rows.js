// What the onboarding card teaches: only the content, so it can be changed without touching the
// card (owner, 2026-12-22). A row is { id, page } and what ticks it:
//   command   a command's id, ticked when it runs, or a gesture's own feed from app.js
//   steps     several ways or halves: the row ticks when one of each list has happened
// and what its key cell shows: the command's own key, else `chips` (a gesture), `combo` (another
// command's key), `extraKeys`, `example`, or with `icon` the toolbar button's icon.
// The words are in the locales: ui.coreloop.row.<id>, .hint, ui.coreloop.page.<n>, .intro.
// To add a row: one entry here and its two texts in English and Finnish. The tests check the rest.
// Pages in the order of the work, ten rows at most on one. Never reuse an id: a user's ticks
// are remembered by it.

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
  // Page 2: cut from the words (owner, 2026-12-22: the card taught keys, not how an episode is
  // made; the words, Auto-Silence, levels, the music role and fades belong in it).
  { id: "pickwords", command: "transcript.pick_words", chips: ["drag"], page: 2 },
  { id: "cutwords", command: "transcript.cut_words", page: 2 },
  { id: "deletewords", command: "transcript.delete_words", page: 2 },
  { id: "correctword", command: "transcript.correct", page: 2 },
  // Page 3: clips, select, move, mute and fade.
  { id: "marquee", command: "timeline.marquee_select", chips: ["Alt", "drag"], page: 3 },
  { id: "clickselect", command: "timeline.click_select", chips: ["click"], page: 3 },
  { id: "moveclip", command: "timeline.clip_move", chips: ["Mod", "drag"], page: 3 },
  { id: "mute", command: "clip.mute", page: 3 },
  { id: "altmute", command: "timeline.alt_mute", chips: ["Alt", "click"], page: 3 },
  {
    id: "fade",
    // The key, or the grip at a clip's upper corner dragged (editFeed).
    steps: [["clip.fade", "clip.faded"]],
    combo: "clip.fade",
    page: 3,
  },
  { id: "selecttrack", command: "edit.select_all_track", page: 3 },
  {
    id: "nudge",
    // One step holding both directions: either arrow ticks the row. The keys cell shows
    // the first command's combo plus the other arrow.
    steps: [["edit.nudge_left", "edit.nudge_right"]],
    combo: "edit.nudge_left",
    extraKeys: ["ArrowRight"],
    page: 3,
  },
  { id: "group", command: "edit.group", page: 3 },
  {
    id: "selfforward",
    // A click gesture (app.js, Hindenburg-style): Cmd+Alt+click a clip picks it and
    // everything after it on all tracks. Also in the clip context menu.
    command: "select.forward_all_tracks_from_clips",
    chips: ["Mod", "Alt", "click"],
    page: 3,
  },
  // Page 4: sound, in the order of the work: what is music, who is silent, who is loud.
  {
    id: "musicrole",
    // However the role is chosen: the key, the inspector or the menu (editFeed).
    steps: [["track.role_music", "track.is_music"]],
    combo: "track.cycle_kind",
    page: 4,
  },
  { id: "autosilence", command: "app.auto_silence", page: 4 },
  { id: "automix", command: "app.automix", page: 4 },
  { id: "duck", command: "app.duck_music", icon: true, page: 4 },
  { id: "loudness", command: "clip.match_loudness", icon: true, page: 4 },
  // Page 5: panels and views.
  {
    id: "panelkeys",
    steps: [PANEL_COMMANDS, NUMBER_COMMANDS],
    // The keys cell shows one example of the pattern: Cmd+3, then 3.
    example: { panel: "panel.show_markers", key: "3" },
    page: 5,
  },
  {
    id: "openpanel",
    // Any panel key ticks it (after panelkeys, which matches first); the keys cell shows
    // Cmd+1 ... 6.
    steps: [PANEL_COMMANDS],
    combo: "panel.show_inspector",
    extraKeys: ["...", "6"],
    page: 5,
  },
  { id: "fit", command: "view.fit_selection", page: 5 },
  { id: "fitall", command: "view.fit", page: 5 },
  { id: "zoomtoggle", command: "view.toggle", page: 5 },
  { id: "focus", command: "view.focus", page: 5 },
  // Page 6: clipboard, marks and listening.
  { id: "copy", command: "edit.copy", page: 6 },
  { id: "paste", command: "edit.paste", page: 6 },
  { id: "split", command: "edit.split", page: 6 },
  { id: "candidate", command: "candidate.mark", page: 6 },
  { id: "shortcuts", command: "help.keys", page: 6 },
]);
