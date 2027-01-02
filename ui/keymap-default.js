// The default keymap, as data. One entry per command id:
// Modifier rule (owner, 2026-12-20): Shift is the bigger version (a longer step, the whole track,
// the reverse), Alt the finer or alternative one (10 ms, lift-cut that keeps the gap, loop, free
// from sync), Shift+Alt the all-tracks one (split all B, close gap X, select to the end). Mod is
// for app and file commands and aliases. Keys with Mod only that stay (owner, 2026-12-23): moving
// and grouping clips, cut on this track, remove clips, the processed version.
//   keys     the combos per platform (a string, a list of aliases, or null for no key).
//            "Mod" is Cmd on a Mac and Ctrl elsewhere; see keys.js for the grammar.
//   context  where it works: "global" (any panel, not while typing), "timeline",
//            "transcript", "side" (inspector and history), or "text-field" (also
//            while typing: Esc, F6, the palette).
//            The editing keys (B, X, Backspace, H, M, Alt+X, Mod+C, Q, W ...) are "global": they work
//            from the timeline and the transcript, not in text fields or behind a modal dialog, and
//            from the side panel only copy and select (owner 2026-12-20; keys.js), and a key that
//            cannot act says why (edit-reasons.js). Only a key a panel owns leaves that panel out:
//            X and Mod+X ("not-transcript": words there), Backspace ("not-transcript-candidates":
//            words, and the candidate's apply). G fades but is History's go-to-restore-point: timeline.
//   labelKey the command's name in the catalogs (also what the palette searches).
//   repeat   a held key fires again.
// Users override single commands in localStorage (keymap-config.js); this file is
// not edited at run time. The collision test (tests/keymap-default.test.js) must
// pass for it on both platforms.
//
// Zoom keys (owner, 2026-10-18): Z toggles close and wide, 0 shows the whole edit, F fits the
// selection or in-out; no view command lives on a modified Z (Cmd+Z and Cmd+Shift+Z are undo and redo).
// Mod+1 to Mod+6 show the side-panel tabs in their row order (owner, 2026-10-23; the tab
// convention, it was Alt+1..5). Mod+1/Mod+2 no longer also set the marks: I and O do that.
// Owner decisions (18.10.2026) kept here: Backspace is a real delete (gap kept; Shift+Backspace mutes in the transcript only),
// X is Cut (ripple, to the clipboard), Mod+C copies; Spot is Mod+J, find is Mod+F,
// fade is G, import is Mod+I (Mod+T in the desktop wrapper), K keeps a candidate (in the Candidates tab),
// No default is on [ or ] (owner, 2026-10-19: they need AltGr/Option+8/9 on a Finnish keyboard):
// Alt+Down/Up step candidates, Alt+Mod+Shift+Left/Right the views (Alt+Shift+Arrow is pan),
// F7 / Shift+F7 the drift list (not N: it sits between B split and M mute, owner 2026-10-19). keys.js still parses "[" and "]" so a user's own override works. F2 renames. Alt+X is lift-cut
// (copy, then soft delete, gap kept), Shift+Alt+X closes the gap on all tracks (ripple, no
// clipboard). Parked and so not bound: Clean up cuts, Compare. The clipboard (WP46): X cuts to it,
// Mod+C copies only, Backspace never touches it; Mod+V pastes (insert), Alt+Mod+V
// overwrites, Shift+Mod+V inserts on the current track.
// I and O (and Shift+I/O) set and clear the marks from every panel, not only the timeline
// (owner 2026-12-10: "I and O work only intermittently" - they did nothing while the
// transcript or a side panel had the focus). No panel gives I or O a meaning of its own.
// J/K/L (WP26): J, K and L are the shuttle keys in every panel. In the Candidates tab Enter
// keeps the candidate and Backspace/Delete deletes it (owner, 2026-10-18).

import { EXPORT_FORMAT_IDS } from "./export-commands.js";

export const CONTEXTS = [
  "global",
  "not-candidates",
  "not-transcript",
  "not-markers",
  "not-transcript-candidates",
  "timeline",
  "transcript",
  "side",
  "candidates",
  "markers",
  "clipboard",
  "text-field",
];

export const DEFAULT_KEYMAP = [
  {
    id: "sync.automatic",
    keys: { mac: ["Alt+R", "Alt+Mod+Shift+F7"], other: ["Alt+R", "Alt+Mod+Shift+F7"] },
    context: "global",
    labelKey: "cmd.sync.automatic",
  },
  {
    id: "history.part_versions",
    keys: { mac: "Shift+Mod+H", other: "Alt+Mod+H" },
    context: "global",
    labelKey: "cmd.history.part_versions",
  },
  {
    id: "transport.play",
    keys: { mac: "Space", other: "Space" },
    context: "global",
    labelKey: "cmd.transport.play",
  },
  {
    id: "transport.play_before",
    keys: { mac: "P", other: "P" },
    context: "global",
    labelKey: "cmd.transport.play_before",
  },
  {
    id: "transport.play_selection",
    keys: { mac: "Shift+Space", other: "Shift+Space" },
    context: "timeline",
    labelKey: "cmd.transport.play_selection",
  },
  // Follow playhead (follow-model.js): Shift+P toggles it, Alt+P shows the playhead (P: playhead).
  {
    id: "view.follow",
    keys: { mac: "Shift+P", other: "Shift+P" },
    context: "global",
    labelKey: "cmd.view.follow",
  },
  {
    id: "view.show_playhead",
    keys: { mac: "Alt+P", other: "Alt+P" },
    context: "global",
    labelKey: "cmd.view.show_playhead",
  },
  {
    id: "view.clip_words",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.clip_words",
  },
  {
    id: "view.show_mic_leak",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.show_mic_leak",
  },
  ...["both", "desaturate", "dim"].map((style) => ({
    id: `view.inactive_${style}`,
    keys: { mac: null, other: null },
    context: "global",
    labelKey: `cmd.view.inactive_${style}`,
  })),
  {
    id: "clip.relink_media",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.clip.relink_media",
  },
  {
    id: "view.clipboard_limit",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.clipboard_limit",
  },
  // Hide or show the whole side panel (owner, 2026-10-21). No default key: the Finnish layout
  // leaves no free one that is not AltGr or Shift+digit; View menu, the x buttons, the palette.
  {
    id: "view.toggle_sidebar",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.toggle_sidebar",
  },
  {
    id: "view.toolbar",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.toolbar",
  },
  {
    id: "view.toolbar_labels",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.toolbar_labels",
  },
  {
    id: "view.toolbar_add",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.toolbar_add",
  },
  {
    id: "view.toolbar_reset",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.toolbar_reset",
  },
  {
    id: "view.wheel_mode",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.wheel_mode",
  },
  {
    id: "view.drag_mode",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.drag_mode",
  },
  {
    id: "transport.rehearse",
    keys: { mac: "Shift+Mod+Space", other: "Shift+Mod+Space" },
    context: "timeline",
    labelKey: "cmd.transport.rehearse",
  },

  {
    id: "transport.speed",
    keys: { mac: ".", other: "." },
    context: "global",
    labelKey: "cmd.transport.speed",
  },
  {
    // Fast listening's speed is stepless, 1.0x to 2.0x in 0.05x steps (owner, 2026-10-18).
    // Shift+. and Shift+, cannot be told from . and , (shift is part of the character), so
    // the nudges are , (slower) and Alt+. (faster, matched by key position: Option+. types
    // another character on a Mac); Alt+0 puts it back to 1.0x. Shift+J / Shift+L are slow
    // hold-to-play listening now (owner, 2026-10-19).
    id: "transport.speed_down",
    keys: { mac: ",", other: "," },
    context: "global",
    labelKey: "cmd.transport.speed_down",
    repeat: true,
  },
  {
    id: "transport.speed_up",
    keys: { mac: "Alt+.", other: "Alt+." },
    context: "global",
    labelKey: "cmd.transport.speed_up",
    repeat: true,
  },
  {
    // Slow listening (WP26): plays slowed down only while the key is held; release stops. The
    // key is handled on keydown and keyup (app.js), so auto-repeat is ignored. Shift+K is unused.
    id: "transport.slow_back",
    keys: { mac: "Shift+J", other: "Shift+J" },
    context: "global",
    labelKey: "cmd.transport.slow_back",
  },
  {
    id: "transport.slow_forward",
    keys: { mac: "Shift+L", other: "Shift+L" },
    context: "global",
    labelKey: "cmd.transport.slow_forward",
  },
  {
    // The slow speed is a remembered preference; no keys (Finnish layout), menu and palette.
    id: "transport.slow_speed_025",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.transport.slow_speed_025",
  },
  {
    id: "transport.slow_speed_050",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.transport.slow_speed_050",
  },
  {
    id: "transport.slow_speed_075",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.transport.slow_speed_075",
  },
  {
    // Menu hint: says how slow listening works (it is a held key, so a menu cannot hold it).
    id: "transport.slow_info",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.transport.slow_info",
  },
  {
    id: "transport.speed_reset",
    keys: { mac: "Alt+0", other: "Alt+0" },
    context: "global",
    labelKey: "cmd.transport.speed_reset",
  },
  {
    // Hindenburg's Shift+Space plays the range once; Alt+Space is ours: loop it (owner 2026-10-21).
    id: "transport.loop_selection",
    keys: { mac: "Alt+Space", other: "Alt+Space" },
    context: "timeline",
    labelKey: "cmd.transport.loop_selection",
  },
  {
    // Mod+L is Automix; Alt or Shift variants of a taken key would show up as menu alternates.
    id: "transport.loop",
    keys: { mac: "Mod+U", other: "Mod+U" },
    context: "global",
    labelKey: "cmd.transport.loop",
  },
  {
    // Play the mix, or back to the edit (render-listen-model.js mixButton). No default key: none
    // free that the Finnish layout reaches without AltGr (docs/KEYS.md); menu and palette.
    id: "transport.render_listen",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.transport.render_listen",
  },
  {
    // The marked stretch (or half a minute) through the automixer, heard in place; again: the edit.
    // With Shift (owner 2026-12-25): it stops playback and starts heavy work, so not by a slip.
    id: "transport.preview_mix",
    keys: { mac: "Shift+E", other: "Shift+E" },
    context: "global",
    labelKey: "cmd.transport.preview_mix",
  },
  {
    id: "transport.shuttle_back",
    keys: { mac: "J", other: "J" },
    context: "global",
    labelKey: "cmd.transport.shuttle_back",
  },
  {
    id: "transport.shuttle_forward",
    keys: { mac: "L", other: "L" },
    context: "global",
    labelKey: "cmd.transport.shuttle_forward",
  },
  {
    id: "transport.shuttle_stop",
    keys: { mac: "K", other: "K" },
    context: "global",
    labelKey: "cmd.transport.shuttle_stop",
  },
  {
    id: "nav.home",
    keys: { mac: "Escape", other: "Escape" },
    context: "text-field",
    labelKey: "cmd.nav.home",
  },
  {
    id: "nav.start",
    keys: { mac: "Home", other: "Home" },
    context: "timeline",
    labelKey: "cmd.nav.start",
  },
  {
    id: "nav.end",
    keys: { mac: "End", other: "End" },
    context: "timeline",
    labelKey: "cmd.nav.end",
  },
  {
    // The automatic "left off" marker (left-off.js). No chord: every sensible one is taken,
    // and it is a command for the Go menu and the palette that is used once per session.
    id: "nav.to_resume",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.nav.to_resume",
  },
  {
    id: "nav.back",
    keys: { mac: "ArrowLeft", other: "ArrowLeft" },
    context: "timeline",
    labelKey: "cmd.nav.back",
    repeat: true,
  },
  {
    id: "nav.forward",
    keys: { mac: "ArrowRight", other: "ArrowRight" },
    context: "timeline",
    labelKey: "cmd.nav.forward",
    repeat: true,
  },
  {
    id: "nav.back_far",
    keys: { mac: "Shift+ArrowLeft", other: "Shift+ArrowLeft" },
    context: "timeline",
    labelKey: "cmd.nav.back_far",
    repeat: true,
  },
  {
    id: "nav.forward_far",
    keys: { mac: "Shift+ArrowRight", other: "Shift+ArrowRight" },
    context: "timeline",
    labelKey: "cmd.nav.forward_far",
    repeat: true,
  },
  {
    id: "nav.back_fine",
    keys: { mac: "Alt+ArrowLeft", other: "Alt+ArrowLeft" },
    context: "timeline",
    labelKey: "cmd.nav.back_fine",
    repeat: true,
  },
  {
    id: "nav.forward_fine",
    keys: { mac: "Alt+ArrowRight", other: "Alt+ArrowRight" },
    context: "timeline",
    labelKey: "cmd.nav.forward_fine",
    repeat: true,
  },
  // Tab to the next word or transient (WP19i). Tab keeps its focus move in the side
  // panels and in text fields: it is bound in the timeline and the transcript only (one
  // entry each, a keymap entry has one context). Alt+Tab (Shift+T off the Mac) cycles the level.
  {
    id: "nav.prev_stop",
    keys: { mac: "Shift+Tab", other: "Shift+Tab" },
    context: "timeline",
    labelKey: "cmd.nav.prev_stop",
  },
  {
    id: "nav.next_stop",
    keys: { mac: "Tab", other: "Tab" },
    context: "timeline",
    labelKey: "cmd.nav.next_stop",
  },
  {
    id: "transcript.prev_stop",
    keys: { mac: "Shift+Tab", other: "Shift+Tab" },
    context: "transcript",
    labelKey: "cmd.transcript.prev_stop",
  },
  {
    id: "transcript.next_stop",
    keys: { mac: "Tab", other: "Tab" },
    context: "transcript",
    labelKey: "cmd.transcript.next_stop",
  },
  // Ctrl+Tab (Mac only: elsewhere Ctrl is Mod and browsers keep Ctrl+Tab): the same stops
  // and also the borders of silent stretches (Auto-Silence gate edges, muted clips).
  {
    id: "nav.prev_stop_silence",
    keys: { mac: "Ctrl+Shift+Tab", other: null },
    context: "global",
    labelKey: "cmd.nav.prev_stop_silence",
  },
  {
    id: "nav.next_stop_silence",
    keys: { mac: "Ctrl+Tab", other: null },
    context: "global",
    labelKey: "cmd.nav.next_stop_silence",
  },
  {
    id: "nav.tab_target_cycle",
    keys: { mac: "Alt+Tab", other: "Shift+T" },
    context: "global",
    labelKey: "cmd.nav.tab_target_cycle",
  },
  {
    id: "track.prev",
    keys: { mac: "ArrowUp", other: "ArrowUp" },
    context: "timeline",
    labelKey: "cmd.track.prev",
    repeat: true,
  },
  {
    id: "track.next",
    keys: { mac: "ArrowDown", other: "ArrowDown" },
    context: "timeline",
    labelKey: "cmd.track.next",
    repeat: true,
  },
  {
    id: "history.restore",
    keys: { mac: "Enter", other: "Enter" },
    context: "side",
    labelKey: "cmd.history.restore",
  },
  {
    // No key of its own: F2 ("rename") renames the picked saved version while History has the
    // focus (owner, 2026-12-14: renaming was only in the menu).
    id: "history.rename_version",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.history.rename_version",
  },
  {
    // G only in the side panels, and only while the pick is a restore step (the command is
    // disabled otherwise, so the key does nothing there). Not AltGr, not Shift+digit.
    id: "history.goto_restore_point",
    keys: { mac: "G", other: "G" },
    context: "side",
    labelKey: "cmd.history.goto_restore_point",
  },
  {
    // What File > Open earlier version... calls; no default key.
    id: "history.open_saved",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.history.open_saved",
  },
  {
    id: "history.expand_all",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.history.expand_all",
  },
  {
    id: "history.saved_only",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.history.saved_only",
  },
  {
    id: "history.open",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.history.open",
  },
  {
    id: "panel.next",
    keys: { mac: "F6", other: "F6" },
    context: "text-field",
    labelKey: "cmd.panel.next",
  },
  {
    id: "panel.previous",
    keys: { mac: "Shift+F6", other: "Shift+F6" },
    context: "text-field",
    labelKey: "cmd.panel.previous",
  },
  {
    id: "panel.show_inspector",
    keys: { mac: "Mod+1", other: "Mod+1" },
    context: "global",
    labelKey: "cmd.panel.show_inspector",
  },
  {
    id: "panel.show_candidates",
    keys: { mac: "Mod+6", other: "Mod+6" },
    context: "global",
    labelKey: "cmd.panel.show_candidates",
  },
  // The workspaces (owner 2026-12-11, workspace-model.js): the three phases of the work, after
  // the side panel's Mod+1..6. A workspace changes only what is shown, never what a key does.
  {
    id: "view.workspace_material",
    keys: { mac: "Mod+7", other: "Mod+7" },
    context: "global",
    labelKey: "cmd.view.workspace_material",
  },
  {
    id: "view.workspace_edit",
    keys: { mac: "Mod+8", other: "Mod+8" },
    context: "global",
    labelKey: "cmd.view.workspace_edit",
  },
  {
    id: "view.workspace_sound",
    keys: { mac: "Mod+9", other: "Mod+9" },
    context: "global",
    labelKey: "cmd.view.workspace_sound",
  },
  // Round the three with one key (owner 2026-12-26).
  {
    id: "view.next_workspace",
    keys: { mac: "Mod+D", other: "Mod+D" },
    context: "global",
    labelKey: "cmd.view.next_workspace",
  },
  // Hide or show the transcript in the current workspace (Äänet starts without it).
  {
    id: "view.toggle_transcript",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.toggle_transcript",
  },
  {
    id: "view.selection_bar",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.selection_bar",
  },
  {
    id: "panel.show_clipboard",
    keys: { mac: "Mod+4", other: "Mod+4" },
    context: "global",
    labelKey: "cmd.panel.show_clipboard",
  },
  {
    id: "panel.show_markers",
    keys: { mac: "Mod+3", other: "Mod+3" },
    context: "global",
    labelKey: "cmd.panel.show_markers",
  },
  {
    id: "panel.show_history",
    keys: { mac: "Mod+2", other: "Mod+2" },
    context: "global",
    labelKey: "cmd.panel.show_history",
  },
  {
    id: "panel.show_material",
    keys: { mac: "Mod+5", other: "Mod+5" },
    context: "global",
    labelKey: "cmd.panel.show_material",
  },
  {
    id: "mark.in",
    keys: { mac: "I", other: "I" },
    context: "global",
    labelKey: "cmd.mark.in",
  },
  {
    id: "mark.out",
    keys: { mac: "O", other: "O" },
    context: "global",
    labelKey: "cmd.mark.out",
  },
  {
    id: "nav.to_in",
    keys: { mac: "1", other: "1" },
    context: "timeline",
    labelKey: "cmd.nav.to_in",
  },
  {
    id: "nav.to_out",
    keys: { mac: "2", other: "2" },
    context: "timeline",
    labelKey: "cmd.nav.to_out",
  },
  {
    id: "mark.clear_in",
    keys: { mac: "Shift+I", other: "Shift+I" },
    context: "global",
    labelKey: "cmd.mark.clear_in",
  },
  {
    id: "mark.clear_out",
    keys: { mac: "Shift+O", other: "Shift+O" },
    context: "global",
    labelKey: "cmd.mark.clear_out",
  },
  {
    id: "mark.clear",
    keys: { mac: "Shift+Alt+I", other: "Shift+Alt+I" },
    context: "timeline",
    labelKey: "cmd.mark.clear",
  },
  {
    id: "view.toggle",
    keys: { mac: "Z", other: "Z" },
    context: "global",
    labelKey: "cmd.view.toggle",
  },
  {
    id: "view.fit",
    keys: { mac: "0", other: "0" },
    context: "global",
    labelKey: "cmd.view.fit",
  },
  {
    id: "view.fit_selection",
    keys: { mac: "F", other: "F" },
    context: "global",
    labelKey: "cmd.view.fit_selection",
  },
  // Focus mode (WP28): what you SEE. F is Fit selection (owner, 2026-10-18; confirmed 2026-10-21: zooming is used far more often than toggling a mode), so focus is Shift+F;
  // focus and solo (WP28's Shift+F) moves to Alt+Shift+F. Alt+F hides other speakers' words.
  {
    id: "view.focus",
    keys: { mac: "Shift+F", other: "Shift+F" },
    context: "global",
    labelKey: "cmd.view.focus",
  },
  {
    id: "view.focus_solo",
    keys: { mac: "Alt+Shift+F", other: "Alt+Shift+F" },
    context: "global",
    labelKey: "cmd.view.focus_solo",
  },
  {
    id: "view.focus_hide_others",
    keys: { mac: "Alt+F", other: "Alt+F" },
    context: "global",
    labelKey: "cmd.view.focus_hide_others",
  },
  {
    id: "view.focus_shrink",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.focus_shrink",
  },
  {
    id: "view.back",
    keys: { mac: "Alt+Mod+Shift+ArrowLeft", other: "Alt+Mod+Shift+ArrowLeft" },
    context: "global",
    labelKey: "cmd.view.back",
  },
  {
    id: "view.forward",
    keys: { mac: "Alt+Mod+Shift+ArrowRight", other: "Alt+Mod+Shift+ArrowRight" },
    context: "global",
    labelKey: "cmd.view.forward",
  },
  {
    id: "view.zoom_in",
    keys: { mac: ["=", "+"], other: ["=", "+"] },
    context: "global",
    labelKey: "cmd.view.zoom_in",
    repeat: true,
  },
  {
    id: "view.zoom_out",
    keys: { mac: "-", other: "-" },
    context: "global",
    labelKey: "cmd.view.zoom_out",
    repeat: true,
  },
  {
    id: "edit.undo",
    keys: { mac: "Mod+Z", other: "Mod+Z" },
    context: "global",
    labelKey: "cmd.edit.undo",
  },
  {
    id: "edit.redo",
    keys: { mac: "Shift+Mod+Z", other: ["Shift+Mod+Z", "Mod+Y"] },
    context: "global",
    labelKey: "cmd.edit.redo",
  },
  {
    id: "edit.copy",
    keys: { mac: "Mod+C", other: "Mod+C" },
    context: "global",
    labelKey: "cmd.edit.copy",
  },
  {
    id: "edit.paste",
    keys: { mac: "Mod+V", other: "Mod+V" },
    context: "global",
    labelKey: "cmd.edit.paste",
  },
  {
    id: "edit.paste_insert",
    keys: { mac: "Alt+Mod+V", other: "Alt+Mod+V" },
    context: "global",
    labelKey: "cmd.edit.paste_insert",
  },
  {
    id: "edit.paste_track",
    keys: { mac: "Shift+Mod+V", other: "Shift+Mod+V" },
    context: "global",
    labelKey: "cmd.edit.paste_track",
  },
  // Fixed forms of the other paste choices: unbound, in the Edit menu and the palette.
  {
    id: "edit.paste_same",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.paste_same",
  },
  {
    id: "edit.paste_insert_track",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.paste_insert_track",
  },
  {
    id: "edit.paste_insert_same",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.paste_insert_same",
  },
  {
    id: "edit.preview_clipboard",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.preview_clipboard",
  },
  {
    id: "edit.clear_old_clipboard",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.clear_old_clipboard",
  },
  {
    id: "edit.share_clipboard",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.share_clipboard",
  },
  {
    id: "clipboard.view_project",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.view_project",
  },
  {
    id: "edit.series_shelf_clipboard",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.edit.series_shelf_clipboard",
  },
  {
    id: "clipboard.view_series",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.view_series",
  },
  {
    id: "clipboard.view_shared",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.view_shared",
  },
  {
    id: "clipboard.view_others",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.view_others",
  },
  {
    id: "clipboard.send_to_window",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.send_to_window",
  },
  // Plain digits only act while their own panel has focus.
  ...Array.from({ length: 9 }, (_, i) => ({
    id: `marker.jump_${i + 1}`,
    keys: { mac: `${i + 1}`, other: `${i + 1}` },
    context: "markers",
    labelKey: `cmd.marker.jump_${i + 1}`,
  })),
  ...Array.from({ length: 7 }, (_, i) => ({
    id: `clipboard.play_slot_${i + 1}`,
    keys: { mac: `${i + 1}`, other: `${i + 1}` },
    context: "clipboard",
    labelKey: `cmd.clipboard.play_slot_${i + 1}`,
  })),
  // The cart's numbers come from the entry's chip in the Clipboard tab or Playback > Cart
  // (owner, 2026-11-17: no global number keys but the timeline's 1/2 for In/Out - Alt+1..7
  // played over whatever the user was doing). The assign commands keep no default key but
  // stay in the keymap, so a user's own binding still works. Seven slots: Option+8 and
  // Option+9 are the bracket keys of a Finnish Mac keyboard.
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({
    id: `clipboard.cart_assign_${n}`,
    keys: { mac: null, other: null },
    context: "global",
    labelKey: `cmd.clipboard.cart_assign_${n}`,
  })),
  {
    id: "clipboard.move_up",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.move_up",
  },
  {
    id: "clipboard.move_down",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.move_down",
  },
  {
    id: "clipboard.open_project",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.clipboard.open_project",
  },
  {
    id: "edit.split",
    keys: { mac: ["B", "Mod+B"], other: ["B", "Mod+B"] },
    context: "global",
    labelKey: "cmd.edit.split",
  },
  {
    id: "edit.group",
    keys: { mac: ["Mod+G", "Alt+Mod+G"], other: ["Mod+G", "Alt+Mod+G"] },
    context: "global",
    labelKey: "cmd.edit.group",
  },
  {
    id: "edit.ungroup",
    keys: { mac: ["Shift+Mod+G", "Shift+Alt+Mod+G"], other: ["Shift+Mod+G", "Shift+Alt+Mod+G"] },
    context: "global",
    labelKey: "cmd.edit.ungroup",
  },
  {
    id: "edit.merge",
    keys: { mac: ["Shift+B", "Shift+Mod+M"], other: ["Shift+B", "Shift+Mod+M"] },
    context: "global",
    labelKey: "cmd.edit.merge",
  },
  {
    id: "edit.split_all",
    keys: { mac: "Shift+Alt+B", other: "Shift+Alt+B" },
    context: "global",
    labelKey: "cmd.edit.split_all",
  },
  {
    id: "edit.remove_clips",
    keys: { mac: "Mod+Backspace", other: "Mod+Backspace" },
    context: "global",
    labelKey: "cmd.edit.remove_clips",
  },
  {
    id: "edit.remove",
    keys: { mac: "X", other: "X" },
    context: "not-transcript",
    labelKey: "cmd.edit.remove",
  },
  {
    // No default key (owner, 2026-10-22: Shift+X stays free); the menu and the palette have it.
    id: "edit.remove_track",
    keys: { mac: null, other: null },
    context: "not-transcript",
    labelKey: "cmd.edit.remove_track",
  },
  {
    id: "edit.cut",
    keys: { mac: "Mod+X", other: "Mod+X" },
    context: "not-transcript",
    labelKey: "cmd.edit.cut",
  },
  {
    id: "edit.cut_track",
    keys: { mac: "Shift+Mod+X", other: "Shift+Mod+X" },
    context: "global",
    labelKey: "cmd.edit.cut_track",
  },
  {
    id: "edit.lift_cut",
    keys: { mac: "Alt+X", other: "Alt+X" },
    context: "global",
    labelKey: "cmd.edit.lift_cut",
  },
  {
    id: "edit.close_gap_all",
    keys: { mac: "Shift+Alt+X", other: "Shift+Alt+X" },
    context: "global",
    labelKey: "cmd.edit.close_gap_all",
  },
  {
    id: "edit.delete",
    keys: { mac: ["Backspace", "Delete"], other: ["Backspace", "Delete"] },
    context: "not-transcript-candidates",
    labelKey: "cmd.edit.delete",
  },
  {
    id: "edit.trim_start",
    keys: { mac: "Q", other: "Q" },
    context: "global",
    labelKey: "cmd.edit.trim_start",
  },
  {
    id: "edit.trim_end",
    keys: { mac: "W", other: "W" },
    context: "global",
    labelKey: "cmd.edit.trim_end",
  },
  {
    id: "edit.nudge_left",
    keys: { mac: "Mod+ArrowLeft", other: "Mod+ArrowLeft" },
    context: "global",
    labelKey: "cmd.edit.nudge_left",
    repeat: true,
  },
  {
    id: "edit.nudge_right",
    keys: { mac: "Mod+ArrowRight", other: "Mod+ArrowRight" },
    context: "global",
    labelKey: "cmd.edit.nudge_right",
    repeat: true,
  },
  {
    id: "edit.move_up",
    keys: { mac: "Mod+ArrowUp", other: "Mod+ArrowUp" },
    context: "global",
    labelKey: "cmd.edit.move_up",
  },
  {
    id: "edit.move_down",
    keys: { mac: "Mod+ArrowDown", other: "Mod+ArrowDown" },
    context: "global",
    labelKey: "cmd.edit.move_down",
  },
  {
    id: "edit.select_all_track",
    keys: { mac: "Mod+A", other: "Mod+A" },
    context: "global",
    labelKey: "cmd.edit.select_all_track",
  },
  {
    id: "edit.select_all",
    keys: { mac: "Alt+Mod+A", other: "Alt+Mod+A" },
    context: "global",
    labelKey: "cmd.edit.select_all",
  },
  {
    id: "select.to_end",
    keys: { mac: "Shift+End", other: "Shift+End" },
    context: "timeline",
    labelKey: "cmd.select.to_end",
  },
  {
    id: "select.to_start",
    keys: { mac: "Shift+Home", other: "Shift+Home" },
    context: "timeline",
    labelKey: "cmd.select.to_start",
  },
  {
    id: "select.to_end_all",
    keys: { mac: "Shift+Alt+End", other: "Shift+Alt+End" },
    context: "timeline",
    labelKey: "cmd.select.to_end_all",
  },
  {
    id: "select.to_start_all",
    keys: { mac: "Shift+Alt+Home", other: "Shift+Alt+Home" },
    context: "timeline",
    labelKey: "cmd.select.to_start_all",
  },
  // WP54. Unbound: no free key worth taking; they are in the Edit > Select menu and the palette.
  {
    id: "select.range_all_tracks",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.range_all_tracks",
  },
  {
    id: "select.clips_in_range",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.clips_in_range",
  },
  {
    id: "select.range_from_clips",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.range_from_clips",
  },
  {
    id: "select.forward",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.forward",
  },
  {
    id: "select.forward_from_clips",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.forward_from_clips",
  },
  {
    id: "select.forward_all_tracks_from_clips",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.forward_all_tracks_from_clips",
  },
  {
    id: "select.invert",
    keys: { mac: "Shift+Mod+A", other: "Shift+Mod+A" },
    context: "timeline",
    labelKey: "cmd.select.invert",
  },
  {
    id: "select.none",
    // Escape (nav.home) clears the selection; Mod+D went to the next workspace (owner 2026-12-26).
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.select.none",
  },
  {
    id: "clip.gain_up",
    keys: {
      mac: ["Shift+ArrowUp", "Shift+Mod+ArrowUp"],
      other: ["Shift+ArrowUp", "Shift+Mod+ArrowUp"],
    },
    context: "global",
    labelKey: "cmd.clip.gain_up",
    repeat: true,
  },
  {
    id: "clip.gain_down",
    keys: {
      mac: ["Shift+ArrowDown", "Shift+Mod+ArrowDown"],
      other: ["Shift+ArrowDown", "Shift+Mod+ArrowDown"],
    },
    context: "global",
    labelKey: "cmd.clip.gain_down",
    repeat: true,
  },
  {
    id: "clip.pan_left",
    keys: { mac: "Shift+Alt+ArrowLeft", other: "Shift+Alt+ArrowLeft" },
    context: "timeline",
    labelKey: "cmd.clip.pan_left",
    repeat: true,
  },
  {
    id: "clip.pan_right",
    keys: { mac: "Shift+Alt+ArrowRight", other: "Shift+Alt+ArrowRight" },
    context: "timeline",
    labelKey: "cmd.clip.pan_right",
    repeat: true,
  },
  {
    id: "clip.mute",
    keys: { mac: ["M"], other: ["M", "Alt+Mod+M"] },
    context: "global",
    labelKey: "cmd.clip.mute",
  },
  // Quick mute (owner, 2026-10-20): H ("hush") mutes a short stretch around the cursor, for lip
  // smacks while listening. Every M combination (M, Shift+, Alt+, Shift+Alt+, Mod+, Alt+Mod+) is
  // taken, and a letter you press mid-playback should be one unmodified key; H is free, is not
  // AltGr or Shift+digit on a Finnish keyboard, and N stays free.
  {
    id: "clip.quick_mute",
    keys: { mac: "H", other: "H" },
    context: "global",
    labelKey: "cmd.clip.quick_mute",
  },
  {
    id: "clip.fade",
    keys: { mac: "G", other: "G" },
    context: "timeline",
    labelKey: "cmd.clip.fade",
  },
  {
    id: "clip.envelope_delete_point",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.clip.envelope_delete_point",
  },
  {
    id: "clip.envelope_reset",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.clip.envelope_reset",
  },
  {
    id: "track.automation_delete_point",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.automation_delete_point",
  },
  {
    id: "track.automation_clear",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.automation_clear",
  },
  {
    id: "clip.match_loudness",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.clip.match_loudness",
  },
  {
    id: "track.mute",
    keys: { mac: "Shift+M", other: "Shift+M" },
    context: "global",
    labelKey: "cmd.track.mute",
  },
  {
    id: "track.move_up",
    keys: { mac: "Alt+Mod+ArrowUp", other: "Alt+Mod+ArrowUp" },
    context: "global",
    labelKey: "cmd.track.move_up",
  },
  {
    id: "track.move_down",
    keys: { mac: "Alt+Mod+ArrowDown", other: "Alt+Mod+ArrowDown" },
    context: "global",
    labelKey: "cmd.track.move_down",
  },
  {
    id: "track.solo",
    keys: { mac: "Shift+S", other: "Shift+S" },
    context: "global",
    labelKey: "cmd.track.solo",
  },
  {
    id: "track.solo_add",
    keys: { mac: "Shift+Alt+S", other: "Shift+Alt+S" },
    context: "global",
    labelKey: "cmd.track.solo_add",
  },
  {
    id: "track.add",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.track.add",
  },
  {
    id: "track.add_music",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.track.add_music",
  },
  {
    id: "track.delete_empty",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.track.delete_empty",
  },
  {
    id: "track.reset_gains",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.track.reset_gains",
  },
  {
    id: "track.cycle_kind",
    keys: { mac: "Alt+Mod+K", other: "Alt+Mod+K" },
    context: "timeline",
    labelKey: "cmd.track.cycle_kind",
  },
  {
    id: "track.group_into_bus",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.group_into_bus",
  },
  {
    id: "track.new_bus",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.new_bus",
  },
  {
    id: "range.scope_toggle",
    keys: { mac: "A", other: "A" },
    context: "timeline",
    labelKey: "cmd.range.scope_toggle",
  },
  {
    id: "bus.collapse",
    keys: { mac: "Alt+Mod+ArrowLeft", other: "Alt+Mod+ArrowLeft" },
    context: "timeline",
    labelKey: "cmd.bus.collapse",
  },
  {
    id: "bus.expand",
    keys: { mac: "Alt+Mod+ArrowRight", other: "Alt+Mod+ArrowRight" },
    context: "timeline",
    labelKey: "cmd.bus.expand",
  },
  {
    id: "bus.solo",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.bus.solo",
  },
  {
    id: "bus.solo_add",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.bus.solo_add",
  },
  {
    id: "bus.mute",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.bus.mute",
  },
  {
    id: "bus.ungroup",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.bus.ungroup",
  },
  {
    id: "bus.role_speech",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.bus.role_speech",
  },
  {
    id: "bus.role_music",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.bus.role_music",
  },
  {
    id: "bus.role_none",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.bus.role_none",
  },
  {
    id: "bus.reapply_role",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.bus.reapply_role",
  },
  {
    id: "track.match_role",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.match_role",
  },
  {
    id: "track.role_speech",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.role_speech",
  },
  {
    id: "track.role_music",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.role_music",
  },
  {
    id: "track.remove_from_bus",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.track.remove_from_bus",
  },
  // "Confirm before re-syncing": the preference that switches the confirm dialog off (View menu).
  {
    id: "sync.confirm",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.sync.confirm",
  },
  {
    id: "sync.show_drift",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.sync.show_drift",
  },
  {
    id: "sync.mark",
    keys: { mac: ["Y", "Alt+Mod+S"], other: ["Y", "Alt+Mod+S"] },
    context: "timeline",
    labelKey: "cmd.sync.mark",
  },
  {
    id: "sync.resync",
    keys: { mac: ["R", "Alt+Mod+R"], other: ["R", "Alt+Mod+R"] },
    context: "timeline",
    labelKey: "cmd.sync.resync",
  },
  {
    id: "sync.point1",
    keys: { mac: ["Alt+Y", "Alt+Mod+1"], other: ["Alt+Y", "Alt+Mod+1"] },
    context: "timeline",
    labelKey: "cmd.sync.point1",
  },
  {
    id: "sync.resync_end",
    keys: { mac: ["Shift+Alt+R", "Shift+Alt+Mod+R"], other: ["Shift+Alt+R", "Shift+Alt+Mod+R"] },
    context: "timeline",
    labelKey: "cmd.sync.resync_end",
  },
  // Free or drifting (R51, WP19a). U frees the selected clips from sync on purpose; the drift list
  // lives in the Markers tab, where ] and [ step through it (the Candidates' ] and [ work
  // everywhere else). Resync all and Free all are that list's buttons: menu and palette too.
  {
    id: "sync.accept_range",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.sync.accept_range",
  },
  {
    id: "sync.resync_range",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.sync.resync_range",
  },
  {
    id: "sync.free",
    // Alt+U, not U (owner 2026-12-20): Alt is the "let go" variant; plain U stays free.
    keys: { mac: "Alt+U", other: "Alt+U" },
    context: "timeline",
    labelKey: "cmd.sync.free",
  },
  // The anchor is what sync is measured against; Shift+Y picks it, Shift+U undoes a track change.
  {
    id: "sync.set_anchor",
    keys: { mac: "Shift+Y", other: "Shift+Y" },
    context: "timeline",
    labelKey: "cmd.sync.set_anchor",
  },
  {
    id: "sync.send_home",
    keys: { mac: "Shift+U", other: "Shift+U" },
    context: "timeline",
    labelKey: "cmd.sync.send_home",
  },
  {
    id: "sync.resync_all",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.sync.resync_all",
  },
  {
    id: "sync.free_all",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.sync.free_all",
  },
  {
    id: "sync.drift_next",
    keys: { mac: "F7", other: "F7" },
    context: "markers",
    labelKey: "cmd.sync.drift_next",
  },
  {
    id: "sync.drift_previous",
    keys: { mac: "Shift+F7", other: "Shift+F7" },
    context: "markers",
    labelKey: "cmd.sync.drift_previous",
  },
  // Candidates (WP18). Alt+Down/Up, D and Shift+Mod+D work from every panel (none is a typing key);
  // Enter, K and Shift+Space only while the Candidates tab has the keyboard.
  {
    id: "candidate.mark",
    keys: { mac: "D", other: "D" },
    context: "global",
    labelKey: "cmd.candidate.mark",
  },
  {
    id: "candidate.mark_range",
    keys: { mac: "Alt+D", other: "Alt+D" },
    context: "timeline",
    labelKey: "cmd.candidate.mark_range",
  },
  {
    id: "candidate.next",
    keys: { mac: "Alt+ArrowDown", other: "Alt+ArrowDown" },
    context: "not-markers",
    labelKey: "cmd.candidate.next",
  },
  {
    id: "candidate.previous",
    keys: { mac: "Alt+ArrowUp", other: "Alt+ArrowUp" },
    context: "not-markers",
    labelKey: "cmd.candidate.previous",
  },
  {
    id: "candidate.apply",
    keys: { mac: ["Backspace", "Delete"], other: ["Backspace", "Delete"] },
    context: "candidates",
    labelKey: "cmd.candidate.apply",
  },
  {
    id: "candidate.apply_ripple",
    keys: { mac: null, other: null },
    context: "candidates",
    labelKey: "cmd.candidate.apply_ripple",
  },
  {
    id: "candidate.reject",
    keys: { mac: "Enter", other: "Enter" },
    context: "candidates",
    labelKey: "cmd.candidate.reject",
  },
  {
    id: "candidate.preview",
    keys: { mac: "Shift+Space", other: "Shift+Space" },
    context: "candidates",
    labelKey: "cmd.candidate.preview",
  },
  {
    id: "candidate.filter",
    keys: { mac: "Shift+Mod+D", other: "Shift+Mod+D" },
    context: "global",
    labelKey: "cmd.candidate.filter",
  },
  {
    id: "candidate.find",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.candidate.find",
  },
  {
    id: "candidate.find_heard",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.candidate.find_heard",
  },
  {
    id: "transcript.delete_words",
    keys: { mac: ["Backspace", "Delete"], other: ["Backspace", "Delete"] },
    context: "transcript",
    labelKey: "cmd.transcript.delete_words",
  },
  {
    id: "transcript.mute_words",
    keys: { mac: "Shift+Backspace", other: "Shift+Backspace" },
    context: "transcript",
    labelKey: "cmd.transcript.mute_words",
  },
  {
    id: "transcript.remove_words",
    keys: { mac: "X", other: "X" },
    context: "transcript",
    labelKey: "cmd.transcript.remove_words",
  },
  {
    id: "transcript.cut_words",
    keys: { mac: "Mod+X", other: "Mod+X" },
    context: "transcript",
    labelKey: "cmd.transcript.cut_words",
  },
  {
    id: "transcript.correct",
    keys: { mac: "Enter", other: "Enter" },
    context: "transcript",
    labelKey: "cmd.transcript.correct",
  },
  {
    id: "transcript.mark_candidate",
    keys: { mac: "Alt+D", other: "Alt+D" },
    context: "transcript",
    labelKey: "cmd.transcript.mark_candidate",
  },
  {
    id: "transcript.find",
    keys: { mac: "Mod+F", other: "Mod+F" },
    context: "global",
    labelKey: "cmd.transcript.find",
  },
  // Find words the edit does not play (cut, muted, gated, unused): the find bar with its
  // "Not in this edit" list open.
  {
    id: "transcript.find_removed",
    keys: { mac: "Shift+Mod+F", other: "Shift+Mod+F" },
    context: "global",
    labelKey: "cmd.transcript.find_removed",
  },
  { id: "spot", keys: { mac: "Mod+J", other: "Mod+J" }, context: "global", labelKey: "cmd.spot" },
  // Copy the time shown in the corner (WP76); clicking the clock does the same. No key by default.
  {
    id: "time.copy",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.time.copy",
  },
  { id: "rename", keys: { mac: "F2", other: "F2" }, context: "global", labelKey: "cmd.rename" },
  {
    id: "app.import",
    keys: { mac: "Mod+I", other: "Mod+I" },
    context: "global",
    labelKey: "cmd.app.import",
  },
  {
    // Alt+Mod+I: a layer of Mod+I (import). Shift+Mod+I is transcribe. Also the start
    // page's Hindenburg button key (launcher-model.js BUTTON_KEYS mirrors this).
    id: "app.import_nhsx",
    keys: { mac: "Alt+Mod+I", other: "Alt+Mod+I" },
    context: "global",
    labelKey: "cmd.app.import_nhsx",
  },
  // File: New / Open project (no keys: Cmd+N and Cmd+O belong to the browser).
  {
    id: "app.new",
    keys: { mac: "Mod+N", other: "Mod+N" },
    context: "global",
    labelKey: "cmd.app.new",
  },
  {
    id: "app.open",
    keys: { mac: "Mod+O", other: "Mod+O" },
    context: "global",
    labelKey: "cmd.app.open",
  },
  // The standard Mac keys: Close project (back to the start page), Preferences, Minimise. Open
  // Recent's entries and Clear menu have no key. Mod+Comma is matched by position (keys.js).
  {
    id: "app.close_project",
    keys: { mac: "Mod+W", other: "Mod+W" },
    context: "global",
    labelKey: "cmd.app.close_project",
  },
  {
    id: "app.preferences",
    keys: { mac: "Mod+Comma", other: "Mod+Comma" },
    context: "global",
    labelKey: "cmd.app.preferences",
  },
  {
    id: "app.minimise",
    keys: { mac: "Mod+M", other: "Mod+M" },
    context: "global",
    labelKey: "cmd.app.minimise",
  },
  {
    id: "app.check_updates",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.check_updates",
  },
  {
    id: "app.test_updates",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.test_updates",
  },
  {
    id: "app.remove_missing_recents",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.remove_missing_recents",
  },
  {
    id: "app.clear_recent",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.clear_recent",
  },
  // The export keys are layers of Mod+E (modifiers.js): Mod+E exports the mix as it is, Shift
  // adds the options dialog. Alt+Mod+E exports all tracks as they are, Shift+Alt+Mod+E asks.
  {
    id: "app.export",
    keys: { mac: "Mod+E", other: "Mod+E" },
    context: "global",
    labelKey: "cmd.app.export",
  },
  {
    id: "export.mix_options",
    keys: { mac: "Alt+Mod+E", other: "Alt+Mod+E" },
    context: "global",
    labelKey: "cmd.export.mix_options",
  },
  // No key: every free chord is a layer of Mod+E or needs Shift or AltGr on a Finnish keyboard.
  // The menu and the palette have it; Mod+E repeats the range once it is the remembered scope.
  {
    id: "export.range",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.range",
  },
  {
    id: "marker.add",
    keys: { mac: "Mod+Enter", other: "Mod+Enter" },
    context: "global",
    labelKey: "cmd.marker.add",
  },
  {
    id: "region.from_selection",
    keys: { mac: "Alt+M", other: "Alt+M" },
    context: "global",
    labelKey: "cmd.region.from_selection",
  },
  {
    id: "marker.next",
    keys: { mac: "Shift+Mod+ArrowRight", other: "Shift+Mod+ArrowRight" },
    context: "global",
    labelKey: "cmd.marker.next",
  },
  {
    id: "marker.prev",
    keys: { mac: "Shift+Mod+ArrowLeft", other: "Shift+Mod+ArrowLeft" },
    context: "global",
    labelKey: "cmd.marker.prev",
  },
  {
    id: "marker.delete",
    keys: { mac: "Shift+Alt+M", other: "Shift+Alt+M" },
    context: "global",
    labelKey: "cmd.marker.delete",
  },
  // Narration placeholders (WP43): T adds script text at the play cursor, Enter edits the
  // selected one on the timeline, Shift+Alt+T deletes it; Take and the script export are
  // in the menu and the palette.
  {
    id: "placeholder.add",
    keys: { mac: "T", other: "T" },
    context: "global",
    labelKey: "cmd.placeholder.add",
  },
  {
    id: "placeholder.edit",
    keys: { mac: "Enter", other: "Enter" },
    context: "timeline",
    labelKey: "cmd.placeholder.edit",
  },
  {
    id: "placeholder.take",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.placeholder.take",
  },
  {
    id: "placeholder.delete",
    keys: { mac: "Shift+Alt+T", other: "Shift+Alt+T" },
    context: "global",
    labelKey: "cmd.placeholder.delete",
  },
  {
    id: "export.narration_script_txt",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.narration_script_txt",
  },
  {
    id: "export.narration_script_md",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.narration_script_md",
  },
  {
    id: "export.subtitles_srt",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.subtitles_srt",
  },
  {
    id: "export.subtitles_vtt",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.subtitles_vtt",
  },
  {
    id: "export.transcript_txt",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.transcript_txt",
  },
  {
    id: "export.transcript_md",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.transcript_md",
  },
  {
    id: "export.cut_list",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.cut_list",
  },
  {
    id: "export.chapters_text",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.chapters_text",
  },
  {
    id: "export.chapters_json",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.chapters_json",
  },
  // The plan's Tracks key (WP11); now the options version of the all-tracks export.
  {
    id: "export.tracks",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.tracks",
  },
  // The same export without the folder question: the default one, on Alt+Mod+E.
  {
    id: "export.tracks_quick",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.tracks_quick",
  },
  // One mix and one all-tracks command per export format: palette only (not in the menus), no keys.
  ...EXPORT_FORMAT_IDS.flatMap((format) =>
    ["mix", "tracks"].map((what) => ({
      id: `export.${what}_${format}`,
      keys: { mac: null, other: null },
      context: "global",
      labelKey: `cmd.export.${what}_${format}`,
    })),
  ),
  {
    id: "export.automix",
    keys: { mac: "Shift+Mod+E", other: "Shift+Mod+E" },
    context: "global",
    labelKey: "cmd.export.automix",
  },
  {
    // No default key: the Finnish layout leaves none free (docs/KEYS.md); it is in the File menu.
    id: "export.automix_log",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.automix_log",
  },
  {
    id: "export.earshot",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.earshot",
  },
  {
    // No key yet (WP12a): Hindenburg's Mod+Space waits until the record view has been tried.
    id: "transport.record",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.transport.record",
  },
  {
    id: "record.stop_mode",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.record.stop_mode",
  },
  {
    // No key: a setting, reached from the Transport menu and the palette (Finnish layout:
    // nothing that needs AltGr or Shift+digit).
    id: "record.preroll",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.record.preroll",
  },
  {
    // No key: a setting, like the two above (the Finnish layout leaves none free); reached
    // from Playback > Recording settings and the palette.
    id: "record.live_transcript",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.record.live_transcript",
  },
  {
    id: "app.statistics",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.statistics",
  },
  {
    id: "app.locate_media",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.locate_media",
  },
  {
    id: "app.send_copy",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.send_copy",
  },
  // File > Series (docs/design/SERIES.md): no default keys (the Finnish layout leaves no free
  // one without AltGr or Shift+digit); all are in the File > Series menu and the palette.
  {
    id: "series.dialog",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.dialog",
  },
  {
    id: "series.save",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.save",
  },
  {
    id: "series.apply",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.apply",
  },
  {
    id: "series.new_episode",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.new_episode",
  },
  {
    id: "series.music_add",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.music_add",
  },
  {
    id: "series.music_place",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.music_place",
  },
  {
    id: "series.music_clipboard",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.series.music_clipboard",
  },
  {
    // No default key: the Finnish layout leaves none free (docs/KEYS.md); it is in the File menu.
    id: "export.music_report",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.music_report",
  },
  {
    id: "export.regions",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.export.regions",
  },
  {
    id: "app.save",
    keys: { mac: "Mod+S", other: "Mod+S" },
    context: "global",
    labelKey: "cmd.app.save",
  },
  {
    id: "app.save_named",
    keys: { mac: "Shift+Mod+S", other: "Shift+Mod+S" },
    context: "global",
    labelKey: "cmd.app.save_named",
  },
  {
    // File > Open earlier version…: History at the saved versions. No default key.
    id: "app.open_earlier_version",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.open_earlier_version",
  },
  {
    // File > Back up now: the backup copy Mod+S used to make. No default key.
    id: "app.backup_now",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.backup_now",
  },
  {
    id: "app.transcribe",
    keys: { mac: "Shift+Mod+I", other: "Shift+Mod+I" },
    context: "global",
    labelKey: "cmd.app.transcribe",
  },
  // Transcribe every recording on this computer: no key, it is the toolbar button and a menu
  // choice; Colab uploads the audio, so it stays separate and noticed.
  {
    id: "app.transcribe_all",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_all",
  },
  {
    id: "app.transcribe_orukeet",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_orukeet",
  },
  {
    id: "app.transcribe_all_orukeet",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_all_orukeet",
  },
  {
    id: "app.transcribe_tinyasr",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_tinyasr",
  },
  {
    id: "app.transcribe_all_tinyasr",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_all_tinyasr",
  },
  {
    id: "app.transcribe_all_colab",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_all_colab",
  },
  // Transcribe on Colab (WP78): the audio is uploaded to Google, so no key: a menu or palette
  // choice, after the upload notice.
  {
    id: "app.transcribe_colab",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_colab",
  },
  // WP79: transcription runs in a background process; one that a restart of the computer
  // interrupted is started again from here.
  {
    id: "app.transcribe_restart",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.transcribe_restart",
  },
  {
    id: "app.orukeet_setup",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.orukeet_setup",
  },
  {
    id: "app.colab_settings",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.colab_settings",
  },
  {
    id: "app.colab_signin",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.colab_signin",
  },
  {
    id: "app.automix",
    keys: { mac: "Mod+L", other: "Mod+L" },
    context: "global",
    labelKey: "cmd.app.automix",
  },
  {
    id: "gate.open_stretch",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.gate.open_stretch",
  },
  {
    id: "gate.open_under_clips",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.gate.open_under_clips",
  },
  {
    id: "clip.processed",
    keys: { mac: "Alt+Mod+Y", other: "Alt+Mod+Y" },
    context: "timeline",
    labelKey: "cmd.clip.processed",
  },
  {
    id: "app.auto_silence",
    keys: { mac: "Alt+Mod+P", other: "Alt+Mod+P" },
    context: "global",
    labelKey: "cmd.app.auto_silence",
  },
  {
    id: "app.auto_silence_options",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.auto_silence_options",
  },
  // No default key: the Finnish layout leaves none free without AltGr or Shift+digit.
  {
    id: "app.silence_learn",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.silence_learn",
  },
  // Set music level… (Auto-mix in Kuulas, phase 1): no default key, the Finnish layout leaves
  // no free one that is not AltGr or Shift+digit; Track > Auto and the palette.
  {
    id: "app.music_level",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.music_level",
  },
  // Level blocks… (Auto-mix in Kuulas, phase 2): no default key either; Track > Auto and the palette.
  {
    id: "app.block_level",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.block_level",
  },
  // Duck music under speech: no default key; Track > Auto and the palette.
  {
    id: "app.duck_music",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.app.duck_music",
  },
  {
    id: "gate.open_all",
    keys: { mac: null, other: null },
    context: "timeline",
    labelKey: "cmd.gate.open_all",
  },
  {
    id: "palette.open",
    keys: { mac: "Mod+K", other: "Mod+K" },
    context: "text-field",
    labelKey: "cmd.palette.open",
  },
  {
    id: "help.open",
    keys: { mac: "F1", other: "F1" },
    context: "text-field",
    labelKey: "cmd.help.open",
  },
  {
    // WP75. Shift+Mod+K, next to Mod+K (the palette): Mod+/ is Cmd+Shift+7 on a Finnish keyboard (owner, 2026-10-19).
    id: "help.search",
    keys: { mac: "Shift+Mod+K", other: "Shift+Mod+K" },
    context: "text-field",
    labelKey: "cmd.help.search",
  },
  { id: "help.keys", keys: { mac: "?", other: "?" }, context: "global", labelKey: "cmd.help.keys" },
  {
    // The core-loop onboarding card (core-loop-panel.js): no key of its own; the Help menu
    // and the palette reopen it.
    id: "help.core_loop",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.core_loop",
  },
  {
    // Start over: clears the card's ticks and shows it from page 1 (Help menu, palette).
    id: "help.core_loop_restart",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.core_loop_restart",
  },
  {
    id: "help.whats_new",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.whats_new",
  },
  {
    id: "keymap.import",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.keymap.import",
  },
  {
    id: "keymap.export",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.keymap.export",
  },
  // Page Up / Page Down (Fn+Up / Fn+Down on a Mac keyboard) scroll the lanes when they do not
  // fit (owner 2026-12-14: the trackpad's vertical swipe zooms). The transcript keeps its own.
  {
    id: "view.lanes_up",
    keys: { mac: "PageUp", other: "PageUp" },
    context: "not-transcript",
    labelKey: "cmd.view.lanes_up",
  },
  {
    id: "view.lanes_down",
    keys: { mac: "PageDown", other: "PageDown" },
    context: "not-transcript",
    labelKey: "cmd.view.lanes_down",
  },
  {
    id: "view.fit_tracks",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.fit_tracks",
  },
  {
    id: "view.auto_fit_tracks",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.auto_fit_tracks",
  },
  {
    id: "view.collapse_all_buses",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.collapse_all_buses",
  },
  {
    id: "view.expand_all_buses",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.expand_all_buses",
  },
  {
    id: "view.reset_remembered",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.reset_remembered",
  },
  {
    id: "view.pause_1_5",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.pause_1_5",
  },
  {
    id: "view.pause_3",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.pause_3",
  },
  {
    id: "view.pause_6",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.pause_6",
  },
  {
    id: "view.pause_never",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.pause_never",
  },
  {
    id: "view.language_auto",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.language_auto",
  },
  {
    id: "view.language_fi",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.language_fi",
  },
  {
    id: "view.language_en",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.view.language_en",
  },
  {
    id: "help.performance_report",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.performance_report",
  },
  {
    id: "help.log_debug",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.log_debug",
  },
  {
    id: "help.log_info",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.log_info",
  },
  {
    id: "help.log_warning",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.help.log_warning",
  },
  {
    id: "keymap.reset",
    keys: { mac: null, other: null },
    context: "global",
    labelKey: "cmd.keymap.reset",
  },
];

// The status bar shows at most three hints for the focused panel: the first three
// of these whose command exists (a planned command is not hinted until it lands).
// `hintKey` is the short word shown beside the key. Markers and Clipboard lead with
// their bare-number action, the second half of the two-step pattern (owner, 2026-11-17).
export const STATUS_HINTS = {
  timeline: [
    { id: "view.toggle", hintKey: "ui.hint.view" },
    // Its label says what Tab stops at now: ui.hint.stop.word, .edge or .sound.
    { id: "nav.next_stop", hintKey: "ui.hint.stop", scoped: true },
    { id: "panel.next", hintKey: "ui.hint.panels" },
  ],
  timeline_selection: [
    { id: "view.fit_selection", hintKey: "ui.hint.fit_selection" },
    { id: "edit.delete", hintKey: "ui.hint.candidate_delete" },
    { id: "clip.mute", hintKey: "ui.hint.mute" },
  ],
  transcript: [
    { id: "transcript.delete_words", hintKey: "ui.hint.delete_words" },
    { id: "transcript.remove_words", hintKey: "ui.hint.cut_words" },
    { id: "transcript.find", hintKey: "ui.hint.find" },
    { id: "panel.next", hintKey: "ui.hint.panels" },
    { id: "nav.home", hintKey: "ui.hint.home" },
  ],
  candidates: [
    { id: "candidate.apply", hintKey: "ui.hint.candidate_delete" },
    { id: "candidate.reject", hintKey: "ui.hint.candidate_keep" },
    { id: "candidate.next", hintKey: "ui.hint.candidate_next" },
    { id: "candidate.preview", hintKey: "ui.hint.candidate_preview" },
    { id: "panel.next", hintKey: "ui.hint.panels" },
  ],
  side: [
    { id: "panel.next", hintKey: "ui.hint.panels" },
    { id: "nav.home", hintKey: "ui.hint.home" },
  ],
  markers: [
    { id: "marker.jump_1", hintKey: "ui.hint.marker_jump" },
    { id: "panel.next", hintKey: "ui.hint.panels" },
  ],
  clipboard: [
    { id: "clipboard.play_slot_1", hintKey: "ui.hint.cart_play" },
    { id: "panel.next", hintKey: "ui.hint.panels" },
  ],
};
