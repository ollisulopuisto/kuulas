// The menu bar as data, and the pure functions that resolve it for a state.
// Items name command ids; labels, keys, enabled state and tooltips come from
// the registry and the keymap the user has, so a remapped key shows at once.
// Holding Alt or Shift swaps an item for its alternate (modifiers.js).

import { busOfFocus } from "./bus-collapse.js";
import { trackRoleChoice } from "./bus-role.js";
import { EXPORT_FORMAT_IDS } from "./export-commands.js";
import { comboForNative, formatCombo } from "./keymap-config.js";
import { modifierLayers, pickLayer } from "./modifiers.js";

const item = (id) => ({ kind: "item", id });
const SEP = { kind: "separator" };
// The search field of the Help menu (WP75). It names its command so the menu-coverage rule holds;
// the menu bar draws a text field for it instead of a button (menubar.js).
const search = (id) => ({ kind: "search", id });
const submenu = (labelKey, items) => ({ kind: "submenu", labelKey, items });

/**
 * Commands that the menu shows through another command (owner, WP74): the same action under
 * another key context, listed once. The menu-coverage test accepts a command that is a key here
 * when its value is in a menu; both commands keep working from keys and the palette.
 * Previous / Next stop: `nav.*` (the timeline's Tab) and `transcript.*` (the transcript's Tab).
 */
export const MENU_ALIASES = {
  "transcript.prev_stop": "nav.prev_stop",
  "transcript.next_stop": "nav.next_stop",
};

/**
 * The commands one per export format, which the menu does not list on purpose (owner, WP74):
 * "Export mix (options)…" and "Export all tracks (options)…" choose any format, so the menu
 * holds no format items. They stay in the command palette.
 */
export const PALETTE_ONLY = EXPORT_FORMAT_IDS.flatMap((format) => [
  `export.mix_${format}`,
  `export.tracks_${format}`,
]);

/**
 * Menu items that are switches: base command id -> whether it is on in a state. The menu
 * shows them checked (aria-checked); other items carry no `checked` at all.
 */
const focusedTrackChoice = (state) => {
  const track = state?.project?.tracks?.find((item) => item.id === state.focusTrack);
  return track ? trackRoleChoice(state.project, track) : null;
};

const focusedBusRole = (state) =>
  state?.project?.buses?.find((bus) => bus.id === busOfFocus(state))?.kind ?? null;

export const CHECKED = {
  "track.match_role": (state) => focusedTrackChoice(state) === "match",
  "track.role_speech": (state) => focusedTrackChoice(state) === "speech",
  "track.role_music": (state) => focusedTrackChoice(state) === "music",
  "bus.role_speech": (state) => focusedBusRole(state) === "speech",
  "bus.role_music": (state) => focusedBusRole(state) === "music",
  "bus.role_none": (state) => focusedBusRole(state) === null,
  "view.clip_words": (state) => state?.showClipWords !== false,
  "view.show_mic_leak": (state) => state?.showMicLeak === true,
  "view.follow": (state) => state?.followPaused !== true,
  "view.focus": (state) => Boolean(state?.focusMode),
  "view.focus_shrink": (state) => state?.focusShrink !== false,
  "view.focus_hide_others": (state) => state?.focusHideOthers === true,
  "view.clipboard_limit": (state) => state?.clipboardLimit !== false,
  "view.toggle_sidebar": (state) => state?.sidebarShown !== false,
  "view.selection_bar": (state) => state?.selectionBar !== false,
  "view.toggle_transcript": (state) => state?.transcriptShown !== false,
  "view.workspace_material": (state) => state?.workspace === "material",
  "view.workspace_edit": (state) => (state?.workspace ?? "edit") === "edit",
  "view.workspace_sound": (state) => state?.workspace === "sound",
  "view.toolbar": (state) => state?.toolbarVisible !== false,
  "view.toolbar_labels": (state) => (state?.toolbarMode ?? "labels") === "labels",
  "sync.confirm": (state) => state?.confirmSync !== false,
  "sync.show_drift": (state) => state?.showSyncDrift === true,
  "transport.slow_speed_025": (state) => (state?.slowSpeed ?? 0.5) === 0.25,
  "transport.slow_speed_050": (state) => (state?.slowSpeed ?? 0.5) === 0.5,
  "transport.slow_speed_075": (state) => (state?.slowSpeed ?? 0.5) === 0.75,
  "range.scope_toggle": (state) => state?.rangeMode === "selected",
  "transport.render_listen": (state) => state?.render?.listening === true,
  "transport.preview_mix": (state) => Boolean(state?.previewBar),
  "view.inactive_both": (state) => (state?.inactiveStyle ?? "both") === "both",
  "view.inactive_desaturate": (state) => state?.inactiveStyle === "desaturate",
  "view.inactive_dim": (state) => state?.inactiveStyle === "dim",
  "view.language_auto": (state) => (state?.languageChoice ?? "auto") === "auto",
  "view.language_fi": (state) => state?.languageChoice === "fi",
  "view.language_en": (state) => state?.languageChoice === "en",
  "app.test_updates": (state) => state?.testUpdates === true,
  "help.log_debug": (state) => state?.logLevel === "DEBUG",
  "help.log_info": (state) => (state?.logLevel ?? "INFO") === "INFO",
  "help.log_warning": (state) => state?.logLevel === "WARNING",
};

// Submenus are defined once, so moving one to another menu is a one-line change. A submenu holds
// items and separators only: the menu bar draws one level of submenu.
const GO = submenu("menu.go", [
  item("nav.home"),
  item("nav.start"),
  item("nav.end"),
  item("nav.to_in"),
  item("nav.to_out"),
  item("nav.to_resume"),
  SEP,
  item("nav.back"),
  item("nav.forward"),
  item("nav.back_far"),
  item("nav.forward_far"),
  item("nav.back_fine"),
  item("nav.forward_fine"),
  SEP,
  item("nav.prev_stop"),
  item("nav.next_stop"),
  item("nav.prev_stop_silence"),
  item("nav.next_stop_silence"),
  item("nav.tab_target_cycle"),
  SEP,
  item("track.prev"),
  item("track.next"),
  item("panel.previous"),
  item("panel.next"),
]);
// History is a view of the project's past, not a way to move around it, so it sits in View
// (owner, 2026-10-24; docs/design/MENUS.md).
const HISTORY = submenu("menu.history", [
  item("history.open"),
  item("history.restore"),
  item("history.goto_restore_point"),
  item("history.expand_all"),
  item("history.saved_only"),
  item("history.open_saved"),
  item("history.rename_version"),
]);
const MARKERS = submenu("menu.markers", [
  item("marker.add"),
  item("region.from_selection"),
  SEP,
  item("mark.in"),
  item("mark.out"),
  item("mark.clear"),
  item("mark.clear_in"),
  item("mark.clear_out"),
  SEP,
  item("marker.next"),
  item("marker.prev"),
  item("marker.delete"),
  ...Array.from({ length: 9 }, (_, i) => item(`marker.jump_${i + 1}`)),
]);
const TRANSCRIBE_LOCAL = submenu("menu.transcribe.local", [
  item("app.transcribe"),
  item("app.transcribe_all"),
  item("app.transcribe_orukeet"),
  item("app.transcribe_all_orukeet"),
  item("app.transcribe_tinyasr"),
  item("app.transcribe_all_tinyasr"),
  SEP,
  item("app.orukeet_setup"),
  item("app.transcribe_restart"),
]);
const TRANSCRIBE_COLAB = submenu("menu.transcribe.colab", [
  item("app.transcribe_colab"),
  item("app.transcribe_all_colab"),
  SEP,
  item("app.colab_signin"),
  item("app.colab_settings"),
]);
const CANDIDATES = submenu("menu.candidates", [
  item("candidate.find"),
  item("candidate.find_heard"),
  item("candidate.mark"),
  item("candidate.mark_range"),
  SEP,
  item("candidate.next"),
  item("candidate.previous"),
  item("candidate.preview"),
  item("candidate.filter"),
  SEP,
  item("candidate.apply"),
  item("candidate.apply_ripple"),
  item("candidate.reject"),
]);

const TRIM_NUDGE = submenu("menu.trim_nudge", [
  item("edit.trim_start"),
  item("edit.trim_end"),
  SEP,
  item("edit.nudge_left"),
  item("edit.nudge_right"),
  SEP,
  item("edit.move_up"),
  item("edit.move_down"),
]);
const LEVEL_PAN = submenu("menu.level_pan", [
  item("clip.gain_up"),
  item("clip.gain_down"),
  SEP,
  item("clip.pan_left"),
  item("clip.pan_right"),
]);
// The per-clip sync commands. The ones that put things back (re-sync, free, send home) are under
// Edit > Sync back, next to Undo and Redo (owner, 2026-10-19).
const SYNC = submenu("menu.sync", [
  item("sync.automatic"),
  item("sync.mark"),
  item("sync.set_anchor"),
  item("sync.point1"),
  item("sync.resync_end"),
  SEP,
  item("sync.drift_next"),
  item("sync.drift_previous"),
]);
const SYNC_BACK = submenu("menu.sync_back", [
  item("sync.resync"),
  item("sync.resync_all"),
  item("sync.resync_range"),
  item("sync.free"),
  item("sync.free_all"),
  item("sync.accept_range"),
  item("sync.send_home"),
]);

// File > Open Recent: the projects come from the state (state.recentProjects, recent-menu-model.js)
// when the menu is resolved; the static items after them are Clear menu.
const OPEN_RECENT = {
  kind: "submenu",
  labelKey: "menu.open_recent",
  source: "recent",
  items: [item("app.remove_missing_recents"), item("app.clear_recent")],
};

export const MENU = [
  {
    id: "file",
    labelKey: "menu.file",
    items: [
      item("app.new"),
      item("app.open"),
      OPEN_RECENT,
      item("app.close_project"),
      item("app.import"),
      item("app.import_nhsx"),
      item("app.locate_media"),
      SEP,
      item("app.save"),
      item("app.save_named"),
      submenu("menu.versions", [
        item("app.open_earlier_version"),
        item("app.backup_now"),
        item("app.send_copy"),
      ]),
      SEP,
      item("app.export"),
      item("export.mix_options"),
      item("export.automix"),
      submenu("menu.more_exports", [
        item("export.range"),
        item("export.tracks_quick"),
        item("export.tracks"),
        item("export.automix_log"),
        item("export.earshot"),
        SEP,
        item("export.subtitles_srt"),
        item("export.subtitles_vtt"),
        item("export.transcript_txt"),
        item("export.transcript_md"),
        SEP,
        item("export.chapters_text"),
        item("export.chapters_json"),
        item("export.regions"),
        SEP,
        item("export.narration_script_txt"),
        item("export.narration_script_md"),
        SEP,
        item("export.music_report"),
        item("export.cut_list"),
      ]),
      SEP,
      submenu("menu.series", [
        item("series.dialog"),
        item("series.save"),
        item("series.apply"),
        item("series.new_episode"),
        SEP,
        item("series.music_add"),
        item("series.music_place"),
        item("series.music_clipboard"),
      ]),
      item("app.statistics"),
      SEP,
      item("app.preferences"),
    ],
  },
  {
    id: "edit",
    labelKey: "menu.edit",
    items: [
      item("edit.undo"),
      item("edit.redo"),
      item("history.part_versions"),
      SYNC_BACK,
      SEP,
      item("edit.cut"),
      item("edit.copy"),
      item("edit.paste"),
      submenu("menu.paste_variants", [
        item("edit.paste_insert"),
        item("edit.paste_track"),
        item("edit.paste_same"),
        item("edit.paste_insert_track"),
        item("edit.paste_insert_same"),
      ]),
      submenu("menu.delete_cut", [
        item("edit.delete"),
        item("edit.remove_clips"),
        item("edit.remove"),
        item("edit.remove_track"),
        SEP,
        item("edit.cut_track"),
        item("edit.lift_cut"),
        item("edit.close_gap_all"),
      ]),
      item("range.scope_toggle"),
      submenu("menu.clipboard", [
        item("panel.show_clipboard"),
        item("edit.preview_clipboard"),
        item("edit.clear_old_clipboard"),
        SEP,
        item("edit.share_clipboard"),
        item("edit.series_shelf_clipboard"),
        item("clipboard.move_up"),
        item("clipboard.move_down"),
        SEP,
        item("clipboard.view_project"),
        item("clipboard.view_series"),
        item("clipboard.view_shared"),
        item("clipboard.view_others"),
        item("clipboard.open_project"),
        SEP,
        item("clipboard.send_to_window"),
      ]),
      item("time.copy"),
      SEP,
      item("edit.select_all"),
      submenu("menu.select", [
        item("edit.select_all_track"),
        SEP,
        item("select.range_all_tracks"),
        item("select.clips_in_range"),
        item("select.range_from_clips"),
        SEP,
        item("select.forward"),
        item("select.forward_from_clips"),
        item("select.forward_all_tracks_from_clips"),
        SEP,
        item("select.to_start"),
        item("select.to_end"),
        item("select.to_start_all"),
        item("select.to_end_all"),
        SEP,
        item("select.invert"),
        item("select.none"),
      ]),
      item("transcript.find"),
    ],
  },
  {
    id: "view",
    labelKey: "menu.view",
    items: [
      submenu("menu.zoom_fit", [
        item("view.zoom_in"),
        item("view.zoom_out"),
        item("view.toggle"),
        item("view.fit"),
        item("view.fit_selection"),
        item("view.fit_tracks"),
        item("view.auto_fit_tracks"),
        item("view.lanes_up"),
        item("view.lanes_down"),
        item("view.back"),
        item("view.forward"),
      ]),
      // The workspaces (workspace-model.js): the phase of the work, each with its own layout.
      submenu("menu.workspace", [
        item("view.workspace_material"),
        item("view.workspace_edit"),
        item("view.workspace_sound"),
        item("view.next_workspace"),
      ]),
      item("view.toggle_transcript"),
      submenu("menu.side_panels", [
        item("panel.show_inspector"),
        item("panel.show_history"),
        item("panel.show_markers"),
        item("panel.show_clipboard"),
        item("panel.show_material"),
        item("panel.show_candidates"),
      ]),
      item("view.toggle_sidebar"),
      item("view.selection_bar"),
      // The toolbar rail (WP86, docs/design/TOOLBAR.md).
      submenu("menu.toolbar", [
        item("view.toolbar"),
        item("view.toolbar_labels"),
        item("view.toolbar_add"),
        item("view.toolbar_reset"),
      ]),
      // Focus mode (WP28, docs/design/FOCUS-MODE.md).
      submenu("menu.focus", [
        item("view.focus"),
        item("view.focus_solo"),
        item("view.focus_shrink"),
        item("view.focus_hide_others"),
      ]),
      submenu("menu.buses", [item("view.collapse_all_buses"), item("view.expand_all_buses")]),
      HISTORY,
      item("view.clip_words"),
      item("view.show_mic_leak"),
      item("view.follow"),
      item("view.show_playhead"),
      SEP,
      // The preferences that are switches, set once (owner, 2026-10-24): the mouse, how lanes
      // outside the current operation look (docs/design/SILENCE-VISUALS.md), where paragraphs
      // break, the clipboard's loudness limit and the sync question.
      submenu("menu.options", [
        item("view.drag_mode"),
        item("view.wheel_mode"),
        SEP,
        item("view.inactive_both"),
        item("view.inactive_desaturate"),
        item("view.inactive_dim"),
        SEP,
        item("view.pause_1_5"),
        item("view.pause_3"),
        item("view.pause_6"),
        item("view.pause_never"),
        SEP,
        item("view.clipboard_limit"),
        item("sync.confirm"),
        item("sync.show_drift"),
        SEP,
        item("view.reset_remembered"),
      ]),
      submenu("menu.language", [
        item("view.language_auto"),
        item("view.language_fi"),
        item("view.language_en"),
      ]),
      SEP,
      item("palette.open"),
      SEP,
      item("app.minimise"),
    ],
  },
  {
    id: "clip",
    labelKey: "menu.clip",
    items: [
      item("edit.split"),
      item("edit.split_all"),
      item("edit.merge"),
      TRIM_NUDGE,
      SEP,
      item("edit.group"),
      item("edit.ungroup"),
      SEP,
      item("clip.processed"),
      item("clip.mute"),
      item("clip.quick_mute"),
      item("clip.fade"),
      item("clip.match_loudness"),
      item("clip.envelope_delete_point"),
      item("clip.envelope_reset"),
      LEVEL_PAN,
      SEP,
      SYNC,
      SEP,
      item("clip.relink_media"),
    ],
  },
  {
    id: "track",
    labelKey: "menu.track",
    items: [
      item("track.add"),
      item("track.add_music"),
      item("track.delete_empty"),
      item("track.reset_gains"),
      item("rename"),
      SEP,
      item("track.mute"),
      item("track.solo"),
      item("track.solo_add"),
      SEP,
      item("track.move_up"),
      item("track.move_down"),
      SEP,
      // What a track is (speech or music) and which bus it is on: needed once, then rarely.
      submenu("menu.role", [
        item("track.cycle_kind"),
        item("track.match_role"),
        item("track.role_speech"),
        item("track.role_music"),
      ]),
      submenu("menu.bus", [
        item("track.group_into_bus"),
        item("track.new_bus"),
        item("track.remove_from_bus"),
        SEP,
        item("bus.collapse"),
        item("bus.expand"),
        item("bus.mute"),
        item("bus.solo"),
        item("bus.solo_add"),
        item("bus.ungroup"),
        SEP,
        item("bus.role_speech"),
        item("bus.role_music"),
        item("bus.role_none"),
        item("bus.reapply_role"),
      ]),
      SEP,
      submenu("menu.auto", [
        item("app.automix"),
        item("app.auto_silence"),
        item("app.auto_silence_options"),
        item("app.silence_learn"),
        item("app.music_level"),
        item("app.block_level"),
        item("app.duck_music"),
        item("track.automation_delete_point"),
        item("track.automation_clear"),
        item("gate.open_stretch"),
        item("gate.open_under_clips"),
        item("gate.open_all"),
      ]),
    ],
  },
  {
    id: "text",
    labelKey: "menu.text",
    items: [
      TRANSCRIBE_LOCAL,
      TRANSCRIBE_COLAB,
      item("transcript.delete_words"),
      item("transcript.mute_words"),
      item("transcript.remove_words"),
      item("transcript.cut_words"),
      item("transcript.correct"),
      SEP,
      item("transcript.find_removed"),
      item("transcript.mark_candidate"),
      SEP,
      submenu("menu.placeholders", [
        item("placeholder.add"),
        item("placeholder.edit"),
        item("placeholder.take"),
        item("placeholder.delete"),
      ]),
      CANDIDATES,
    ],
  },
  {
    id: "playback",
    labelKey: "menu.playback",
    items: [
      item("transport.play"),
      item("transport.play_before"),
      item("transport.play_selection"),
      item("transport.rehearse"),
      SEP,
      item("transport.record"),
      submenu("menu.record_settings", [
        item("record.stop_mode"),
        item("record.preroll"),
        item("record.live_transcript"),
      ]),
      SEP,
      item("transport.loop_selection"),
      item("transport.loop"),
      item("transport.preview_mix"),
      item("transport.render_listen"),
      // Fast, slow and shuttle listening in one place (owner, 2026-10-24).
      submenu("menu.speed", [
        item("transport.speed"),
        item("transport.speed_down"),
        item("transport.speed_up"),
        item("transport.speed_reset"),
        SEP,
        item("transport.slow_info"),
        item("transport.slow_speed_025"),
        item("transport.slow_speed_050"),
        item("transport.slow_speed_075"),
        item("transport.slow_back"),
        item("transport.slow_forward"),
        SEP,
        item("transport.shuttle_back"),
        item("transport.shuttle_forward"),
        item("transport.shuttle_stop"),
      ]),
      SEP,
      GO,
      item("spot"),
      // Markers are mostly navigation (owner, 2026-10-19), so they sit here. To move them to Edit
      // later, move this one line.
      MARKERS,
      // The cart plays clips (also while recording), so it sits with playback, not inside
      // Edit > Clipboard: the bar draws one level of submenus and the cart is a submenu.
      submenu("menu.cart", [
        ...[1, 2, 3, 4, 5, 6, 7].map((n) => item(`clipboard.play_slot_${n}`)),
        SEP,
        ...[1, 2, 3, 4, 5, 6, 7].map((n) => item(`clipboard.cart_assign_${n}`)),
      ]),
    ],
  },
  {
    id: "help",
    labelKey: "menu.help",
    items: [
      search("help.search"),
      SEP,
      // The first hour: the few commands a new user needs, each the real command with its key.
      submenu("menu.getting_started", [
        item("app.import"),
        item("transport.play"),
        item("edit.split"),
        item("app.transcribe"),
        item("app.export"),
        item("palette.open"),
      ]),
      item("help.open"),
      item("help.keys"),
      item("help.core_loop"),
      item("help.core_loop_restart"),
      item("help.whats_new"),
      item("app.check_updates"),
      item("app.test_updates"),
      {
        kind: "submenu",
        labelKey: "menu.keymap",
        items: [item("keymap.import"), item("keymap.export"), item("keymap.reset")],
      },
      SEP,
      item("help.performance_report"),
      submenu("menu.log_level", [
        item("help.log_debug"),
        item("help.log_info"),
        item("help.log_warning"),
      ]),
    ],
  },
];

/** Every command id the menu names. */
export function menuTargets(menu) {
  const ids = [];
  const walk = (items) => {
    for (const entry of items) {
      if (entry.kind === "item" || entry.kind === "search") ids.push(entry.id);
      else if (entry.kind === "submenu") walk(entry.items);
    }
  };
  for (const top of menu) walk(top.items);
  return ids;
}

/**
 * -> [{ id, label, items: [{ kind: "item", id, baseId, label, keys, enabled, planned,
 *    alternate, hint, tooltip } | { kind: "separator" } | { kind: "submenu", label, items }] }]
 * `keys` is the first key of the command ("" when it has none), `held` the modifiers down.
 */
// Commands a pointer gesture also fires: the menu shows the gesture next to the key (or
// alone when the command has no key) so it can be discovered (owner, 2026-11-30, #353).
const CLICK_GESTURES = {
  "clip.mute": { mac: "⌥-click", other: "Alt-click" },
  "select.forward_from_clips": { mac: "⇧⌘-click", other: "Ctrl+Shift-click" },
  "select.forward_all_tracks_from_clips": { mac: "⌥⌘-click", other: "Ctrl+Alt-click" },
};

export function resolveMenu({ menu, entries, registry, state, label, platform, held }) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const layers = modifierLayers(entries, platform);
  const none = { alt: false, shift: false, mod: false };

  function resolveItem(baseId) {
    const alternateEntry = pickLayer(layers, baseId, held ?? none);
    const entry = alternateEntry ?? byId.get(baseId);
    const id = entry?.id ?? baseId;
    const name = entry ? label(entry.labelKey) : baseId;
    const planned = registry.status(id) !== "ready";
    let keys = entry?.raw.length ? formatCombo(entry.raw[0], platform) : "";
    const gesture = CLICK_GESTURES[baseId]?.[platform === "mac" ? "mac" : "other"];
    if (gesture) keys = keys ? `${keys}, ${gesture}` : gesture;
    // The native macOS menu draws the key itself when it gets a real equivalent (#330).
    const combo = entry?.raw.length ? comboForNative(entry.raw[0], platform) : null;
    const hintKey = registry.hintKey(id);
    const hint = hintKey ? label(hintKey) : name;
    return {
      kind: "item",
      id,
      baseId,
      label: name,
      keys,
      ...(combo ? { combo } : {}),
      enabled: !planned && registry.can(id, state),
      checked: CHECKED[baseId] ? CHECKED[baseId](state) : undefined,
      planned,
      alternate: Boolean(alternateEntry),
      hint,
      tooltip: keys ? `${hint} · ${keys}` : hint,
    };
  }

  // The projects of Open Recent, each carrying its path as `arg` for the command.
  function recentItems() {
    const projects = Array.isArray(state?.recentProjects) ? state.recentProjects : [];
    if (projects.length === 0) {
      const name = label("menu.recent_none");
      return [
        {
          kind: "item",
          id: "app.open",
          baseId: "app.open",
          label: name,
          keys: "",
          enabled: false,
          planned: false,
          alternate: false,
          hint: name,
          tooltip: name,
        },
        SEP,
      ];
    }
    const hint = registry.hintKey("app.open");
    return [
      ...projects.map((project) => ({
        kind: "item",
        id: "app.open",
        baseId: "app.open",
        arg: project.path,
        label: project.label,
        keys: "",
        enabled: !project.missing && registry.can("app.open", state),
        planned: false,
        alternate: false,
        hint: hint ? label(hint) : project.label,
        tooltip: [project.path, project.detail].filter(Boolean).join(" · "),
      })),
      SEP,
    ];
  }

  function resolveItems(items) {
    return items.map((entry) => {
      if (entry.kind === "separator") return entry;
      if (entry.kind === "submenu") {
        const own = resolveItems(entry.items);
        return {
          kind: "submenu",
          label: label(entry.labelKey),
          items: entry.source === "recent" ? [...recentItems(), ...own] : own,
        };
      }
      if (entry.kind === "search") return { ...resolveItem(entry.id), kind: "search" };
      return resolveItem(entry.id);
    });
  }

  return menu.map((top) => ({
    id: top.id,
    label: label(top.labelKey),
    items: resolveItems(top.items),
  }));
}

/**
 * Where a command sits in the menus as drawn (resolved, possibly with the "…" overflow menu):
 * { top, item, sub } with sub -1 for an item that is not inside a submenu, else null.
 */
export function findItem(menus, id) {
  const is = (entry) => entry.kind === "item" && (entry.baseId === id || entry.id === id);
  for (let top = 0; top < menus.length; top++) {
    const items = menus[top].items;
    for (let item = 0; item < items.length; item++) {
      const entry = items[item];
      if (is(entry)) return { top, item, sub: -1 };
      if (entry.kind === "submenu") {
        const sub = entry.items.findIndex(is);
        if (sub >= 0) return { top, item, sub };
      }
    }
  }
  return null;
}

/** Up/Down: the next item that is not a separator, wrapping. From -1 (nothing) Down is first. */
export function moveItem(items, index, direction) {
  const usable = items
    .map((entry, i) => (entry.kind === "separator" ? -1 : i))
    .filter((i) => i >= 0);
  if (usable.length === 0) return -1;
  if (index < 0) return direction > 0 ? usable[0] : usable[usable.length - 1];
  const at = usable.indexOf(index);
  const next = (at + direction + usable.length) % usable.length;
  return usable[next];
}

/** Left/Right between the top-level menus, wrapping. */
export function moveMenu(count, index, direction) {
  return (index + direction + count) % count;
}

/**
 * How many top-level menus fit in `available` px. Everything fits -> all of them;
 * otherwise as many as leave room for the "…" overflow button after them.
 * widths: each title's width; gap: space between two; overflowWidth: the "…" button.
 */
export function fitMenus(widths, available, { gap, overflowWidth }) {
  const used = (count) =>
    widths.slice(0, count).reduce((sum, w) => sum + w, 0) + Math.max(0, count - 1) * gap;
  if (used(widths.length) <= available) return widths.length;
  for (let count = widths.length - 1; count > 0; count--) {
    if (used(count) + gap + overflowWidth <= available) return count;
  }
  return 0;
}

/**
 * The "…" menu: the hidden menus' items one after another, each group under a
 * caption (a separator that carries its menu's name). Submenus stay submenus.
 */
export function overflowMenu(hidden, label) {
  const items = hidden.flatMap((menu) => [
    { kind: "separator", caption: menu.label },
    ...menu.items.filter((item) => item.kind !== "separator"),
  ]);
  return { id: "overflow", label, items };
}
