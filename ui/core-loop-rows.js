// What the onboarding card teaches: only the content, so it can be changed without touching the
// card (owner, 2026-12-22). A row is { id, page } and what ticks it:
//   command   a command's id, ticked when it runs, or a gesture's own feed from app.js
//   steps     several ways or halves: the row ticks when one of each list has happened
// and what its key cell shows: the command's own key, else `chips` (a gesture), `combo` (another
// command's key), `extraKeys`, `example`, or with `icon` the icon of that command's button.
// The words are in the locales: ui.coreloop.row.<id>, .hint, ui.coreloop.page.<n>, .intro, .tab.
// To add a row: one entry here and its texts in English and Finnish. The tests check the rest.
// Page 1 is what someone who reads nothing else must know, from import to export. The others are
// for when that step of the work comes up (owner, 2026-12-22): a page with `workspace` opens with
// it. Ten rows at most on a page. Never reuse an id: a user's ticks are remembered by it.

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

/** The pages in order. `workspace`: the one whose work the page is about. */
export const PAGES = Object.freeze([
  { id: "essentials" },
  { id: "material", workspace: "material" },
  { id: "edit", workspace: "edit" },
  { id: "clips" },
  { id: "sound", workspace: "sound" },
  { id: "views" },
]);

export const CORE_LOOP = Object.freeze([
  // Page 1: the essentials, one whole episode.
  { id: "import", command: "media.imported", combo: "app.import", page: 1 },
  {
    id: "transcribe",
    // Whichever way: one track or all, on this machine or in Colab.
    steps: [
      [
        "app.transcribe_all",
        "app.transcribe",
        "app.transcribe_orukeet",
        "app.transcribe_all_orukeet",
        "app.transcribe_tinyasr",
        "app.transcribe_all_tinyasr",
        "app.transcribe_colab",
        "app.transcribe_all_colab",
      ],
    ],
    icon: "app.transcribe_all",
    page: 1,
  },
  { id: "space", command: "transport.play", page: 1 },
  { id: "areadrag", command: "timeline.range_paint", chips: ["drag"], page: 1 },
  { id: "cut", command: "edit.remove", page: 1 },
  { id: "undo", command: "edit.undo", page: 1 },
  { id: "cutwords", command: "transcript.cut_words", page: 1 },
  { id: "autosilence", command: "app.auto_silence", page: 1 },
  {
    id: "export",
    steps: [["app.export", "export.mix_options", "export.range", "export.automix"]],
    combo: "app.export",
    page: 1,
  },
  { id: "palette", command: "palette.open", page: 1 },
  // Page 2: material, from recording to knowing who is where.
  { id: "record", command: "transport.record", icon: "transport.record", page: 2 },
  {
    id: "musicrole",
    // However the role is chosen: the key, the inspector or the menu (editFeed).
    steps: [["track.role_music", "track.is_music"]],
    combo: "track.cycle_kind",
    page: 2,
  },
  { id: "correctword", command: "transcript.correct", page: 2 },
  { id: "candidate", command: "candidate.mark", page: 2 },
  // Page 3: editing.
  { id: "in", command: "mark.in", page: 3 },
  { id: "out", command: "mark.out", page: 3 },
  { id: "preview", command: "transport.rehearse", page: 3 },
  { id: "play", command: "transport.play_before", page: 3 },
  { id: "delete", command: "edit.delete", page: 3 },
  { id: "deletewords", command: "transcript.delete_words", page: 3 },
  { id: "split", command: "edit.split", page: 3 },
  { id: "copy", command: "edit.copy", page: 3 },
  { id: "paste", command: "edit.paste", page: 3 },
  // Page 4: clips.
  { id: "clickselect", command: "timeline.click_select", chips: ["click"], page: 4 },
  { id: "marquee", command: "timeline.marquee_select", chips: ["Alt", "drag"], page: 4 },
  { id: "moveclip", command: "timeline.clip_move", chips: ["Mod", "drag"], page: 4 },
  { id: "mute", command: "clip.mute", page: 4 },
  { id: "altmute", command: "timeline.alt_mute", chips: ["Alt", "click"], page: 4 },
  {
    id: "fade",
    // The key, or the grip at a clip's upper corner dragged (editFeed).
    steps: [["clip.fade", "clip.faded"]],
    combo: "clip.fade",
    page: 4,
  },
  { id: "selecttrack", command: "edit.select_all_track", page: 4 },
  {
    id: "nudge",
    // One step holding both directions: either arrow ticks the row. The keys cell shows
    // the first command's combo plus the other arrow.
    steps: [["edit.nudge_left", "edit.nudge_right"]],
    combo: "edit.nudge_left",
    extraKeys: ["ArrowRight"],
    page: 4,
  },
  { id: "group", command: "edit.group", page: 4 },
  {
    id: "selfforward",
    // A click gesture (app.js, Hindenburg-style): Cmd+Alt+click a clip picks it and
    // everything after it on all tracks. Also in the clip context menu.
    command: "select.forward_all_tracks_from_clips",
    chips: ["Mod", "Alt", "click"],
    page: 4,
  },
  // Page 5: sound.
  { id: "automix", command: "app.automix", page: 5 },
  { id: "duck", command: "app.duck_music", icon: "app.duck_music", page: 5 },
  { id: "loudness", command: "clip.match_loudness", icon: "clip.match_loudness", page: 5 },
  { id: "mixdown", command: "export.automix", page: 5 },
  // Page 6: panels and views, at any time.
  { id: "fit", command: "view.fit_selection", page: 6 },
  { id: "fitall", command: "view.fit", page: 6 },
  { id: "zoomtoggle", command: "view.toggle", page: 6 },
  { id: "focus", command: "view.focus", page: 6 },
  {
    id: "panelkeys",
    steps: [PANEL_COMMANDS, NUMBER_COMMANDS],
    // The keys cell shows one example of the pattern: Cmd+3, then 3.
    example: { panel: "panel.show_markers", key: "3" },
    page: 6,
  },
  {
    id: "openpanel",
    // Any panel key ticks it (after panelkeys, which matches first); the keys cell shows
    // Cmd+1 ... 6.
    steps: [PANEL_COMMANDS],
    combo: "panel.show_inspector",
    extraKeys: ["...", "6"],
    page: 6,
  },
  { id: "shortcuts", command: "help.keys", page: 6 },
]);
