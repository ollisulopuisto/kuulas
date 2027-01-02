// The commands the editor can do today, registered by id (ids from keymap-default.js).
// Everything else in the keymap is "planned" until its work package lands.

import { busOfFocus, collapseAllChange, collapseChange } from "./bus-collapse.js";
import { stepFocusMode } from "./focus-layout.js";
import { clearGhost } from "./ghost-marker.js";
import { canGoToRestorePoint, canRenameVersion, canRestore } from "./history-model.js";
import { processedEdit } from "./inspector.js";
import { rangeAvailable } from "./loop-range.js";
import { placeMark } from "./marks.js";
import { partRange } from "./part-versions-model.js";
import { focusTrack } from "./range-scope.js";
import { playSelectionRequest, rehearseRequest } from "./rehearse.js";
import { opensSidebar } from "./sidebar-model.js";
import { PAUSE_CHOICES } from "./transcript-model.js";
import { nextWorkspace } from "./workspace-model.js";

/** Mod+1 to Mod+6: command id -> side-panel tab, in the tab row's order. */
export const SIDE_TAB_COMMANDS = {
  "panel.show_inspector": "inspector",
  "panel.show_candidates": "candidates",
  "panel.show_clipboard": "clipboard",
  "panel.show_markers": "markers",
  "panel.show_history": "history",
  "panel.show_material": "material",
};

/** The tab a panel.show_* command shows; null for any other id. */
export const sideTabFor = (id) => SIDE_TAB_COMMANDS[id] ?? null;

/** The next or previous track's id; stops at the ends; null without a project. */
export function stepTrack(project, current, direction) {
  const tracks = project?.tracks ?? [];
  if (tracks.length === 0) return null;
  const at = tracks.findIndex((track) => track.id === current);
  if (at < 0) return direction > 0 ? tracks[0].id : tracks[tracks.length - 1].id;
  return tracks[Math.min(tracks.length - 1, Math.max(0, at + direction))].id;
}

/** Screen pixels one plain Left/Right press moves the play cursor (Hindenburg-style fine nudge). */
export const NUDGE_PIXELS = 4;

/**
 * Playhead steps in frames: `nudge` is 4 screen pixels at the current zoom (`zoom` is frames
 * per pixel; at least 1 frame), `near` 1 s (Shift) and `fine` 10 ms (Alt).
 */
export function seekOffsets(rate, zoom = 1) {
  const perPixel = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return {
    nudge: Math.max(1, Math.round(perPixel * NUDGE_PIXELS)),
    near: rate,
    fine: Math.round(rate / 100),
  };
}

/** P (Hindenburg): how many seconds before the playhead it starts playing. */
export const PREROLL_SECONDS = 3;

/** The frame P starts from: `seconds` before the playhead, never before the start. */
export function prerollStart(playhead, rate, seconds = PREROLL_SECONDS) {
  return Math.max(0, Math.round(playhead - rate * seconds));
}

const hasProject = (state) => Boolean(state?.project);
// Every command has a one-line description, cmd.<id>.hint in the catalogs (help.test.js
// fails for a ready command without one).
const hint = (id) => ({ hintKey: `cmd.${id}.hint` });

/**
 * `actions` is app.js's action table; `app` the few things the keymap needs from it:
 * undo, redo, chooseMedia, focusName, seek(frame), jump(frame), totalFrames(), patch(statePatch),
 * getState(), openPalette(), openKeys(), openHelp(), importKeys(), exportKeys(), resetKeys().
 */
export function registerAppCommands(registry, { actions, app }) {
  // A command that needs the side panel shows it first, if it was hidden (sidebar-model.js).
  const def = (id, run, can = null) =>
    registry.register(
      id,
      opensSidebar(id)
        ? (...args) => {
            app.revealSidebar?.();
            return run(...args);
          }
        : run,
      { can, ...hint(id) },
    );
  const rate = () => app.getState().project?.rate ?? 48000;
  const moveBy = (frames) => () => {
    const { playhead = 0 } = app.getState();
    app.seek(Math.min(app.totalFrames(), Math.max(0, playhead + frames)));
  };
  const offsets = () => seekOffsets(rate(), app.getState().zoom);

  def("sync.automatic", () => actions.automaticSync(), hasProject);
  def("transport.play", () => actions.togglePlay());
  // What a drag does: paint a range, or move the clip (a preference, drag-mode.js).
  def("view.drag_mode", () => actions.toggleDragMode());
  // What a two-finger trackpad scroll does: zoom, or scroll (a preference, wheel.js).
  def("view.wheel_mode", () => actions.toggleWheelMode());
  // The transcript words along the top of each clip when zoomed in (WP69, clip-words.js).
  // Hide or show the side panel so the timeline gets the width.
  def("view.toggle_sidebar", () => actions.toggleSidebar());
  // The workspaces (workspace-model.js) and the transcript's own switch.
  def("view.workspace_material", () => actions.switchWorkspace("material"));
  def("view.workspace_edit", () => actions.switchWorkspace("edit"));
  def("view.workspace_sound", () => actions.switchWorkspace("sound"));
  def("view.next_workspace", () =>
    actions.switchWorkspace(nextWorkspace(app.getState().workspace)),
  );
  def("view.toggle_transcript", () => actions.toggleTranscript());
  def("view.selection_bar", () => actions.toggleSelectionBar());
  // The toolbar rail (WP86): shown or hidden, with or without text, back to its default buttons.
  def("view.toolbar", () => actions.toggleToolbar());
  def("view.toolbar_labels", () => actions.toggleToolbarLabels());
  def("view.toolbar_reset", () => actions.resetToolbar());
  def("view.toolbar_add", () => actions.addToolbarButton());
  def("view.clip_words", () => actions.toggleClipWords());
  def("view.show_mic_leak", () => actions.toggleMicLeak());
  def("view.follow", () => actions.toggleFollow(), hasProject);
  def("view.show_playhead", () => actions.showPlayhead(), hasProject);
  // Focus mode (WP28): what you see; Alt+Shift+F also solos. The two switches are preferences.
  def("view.focus", () => actions.toggleFocus({ solo: false }), hasProject);
  def("view.focus_solo", () => actions.toggleFocus({ solo: true }), hasProject);
  def("view.focus_shrink", () => actions.toggleFocusShrink());
  def("view.focus_hide_others", () => actions.toggleFocusHideOthers());
  // Whether the clipboard preview is turned down to the project's level (WP82).
  def("view.clipboard_limit", () => actions.toggleClipboardLimit());
  def(
    "transport.play_before",
    () =>
      actions.playFrom(
        prerollStart(
          app.getState().playhead ?? 0,
          rate(),
          app.getState()?.playBeforeS ?? PREROLL_SECONDS,
        ),
      ),
    hasProject,
  );
  // The marked range: played once (Shift+Space), or rehearsed as if cut (Mod+Shift+Space).
  def(
    "transport.play_selection",
    () => actions.playRequest(playSelectionRequest(app.getState())),
    (state) => hasProject(state) && playSelectionRequest(state) !== null,
  );
  def(
    "transport.rehearse",
    () => actions.playRequest(rehearseRequest(app.getState(), rate())),
    (state) => hasProject(state) && rehearseRequest(state, 48000) !== null,
  );
  // Alt+Space: play the marked range (or the selected clips) in a loop; pressing it again stops.
  def(
    "transport.loop_selection",
    () => actions.loopSelection(),
    (state) =>
      Boolean(state?.project) && (state.playing === true || rangeAvailable(state) !== null),
  );
  // On needs a range to loop; off is always possible.
  def(
    "transport.loop",
    () => actions.toggleLoop(),
    (state) => Boolean(state?.project) && (state.loop === true || rangeAvailable(state) !== null),
  );
  // Play the mix, or back to the edit: on while the render still matches the edit; off is always possible.
  def(
    "transport.render_listen",
    () => actions.toggleRenderListen(),
    (state) =>
      Boolean(state?.render?.available) &&
      (state.render.listening === true || state.render.current === true),
  );
  // A stretch through the automixer, heard in place (mix-preview.js); with its bar open: A/B.
  def(
    "transport.preview_mix",
    () => actions.previewMix(),
    (state) => hasProject(state) && app.recordingFrame?.() == null,
  );
  def("transport.shuttle_forward", () => actions.shuttle("l"), hasProject);
  def("transport.shuttle_back", () => actions.shuttle("j"), hasProject);
  def("transport.shuttle_stop", () => actions.shuttle("k"), hasProject);
  def("transport.speed", () => actions.fastListening(), hasProject);
  def("transport.speed_down", () => actions.fastNudge(-1), hasProject);
  def("transport.speed_up", () => actions.fastNudge(1), hasProject);
  // Slow listening plays only while Shift+J / Shift+L is held; from a menu it listens for 1 s.
  def("transport.slow_back", (event) => actions.slowListen("j", event), hasProject);
  def("transport.slow_forward", (event) => actions.slowListen("l", event), hasProject);
  def("transport.slow_speed_025", () => actions.setSlowSpeed(0.25));
  def("transport.slow_speed_050", () => actions.setSlowSpeed(0.5));
  def("transport.slow_speed_075", () => actions.setSlowSpeed(0.75));
  def("transport.slow_info", () => actions.slowInfo());
  def("transport.speed_reset", () => actions.fastReset(), hasProject);
  def("nav.home", () => actions.goHome());
  for (const [id, tab] of Object.entries(SIDE_TAB_COMMANDS))
    def(id, () => actions.showSideTab(tab));
  def("panel.next", () => actions.cyclePanel(1));
  def("panel.previous", () => actions.cyclePanel(-1));
  def("view.toggle", () => actions.toggleView(), hasProject);
  def("view.fit", () => actions.fitView(), hasProject);
  def("view.fit_selection", () => actions.fitSelection(), hasProject);
  def("view.fit_tracks", () => actions.fitTracks(), hasProject);
  def("view.lanes_up", () => actions.pageLanes(-1), hasProject);
  def("view.lanes_down", () => actions.pageLanes(1), hasProject);
  def("view.auto_fit_tracks", () => actions.toggleAutoFitTracks(), hasProject);
  def("view.back", () => actions.viewBack(), hasProject);
  // Collapsed buses (view state, no history step). The commands act on the bus in focus
  // (the focused bus, or the bus of the focused track) and fold the focus onto the bus
  // header, since the track it was on is hidden afterwards.
  const collapseBus = (collapse) => () => {
    const state = app.getState();
    const next = collapseChange(state, collapse);
    if (!next) return;
    const patch = { collapsedBuses: next };
    if (collapse) Object.assign(patch, { focusBus: busOfFocus(state), focusTrack: null });
    app.patch(patch);
  };
  def("bus.collapse", collapseBus(true), (state) => collapseChange(state, true) !== null);
  def("bus.expand", collapseBus(false), (state) => collapseChange(state, false) !== null);
  const collapseAll = (collapse) => () => {
    const next = collapseAllChange(app.getState(), collapse);
    if (next) app.patch({ collapsedBuses: next });
  };
  def(
    "view.collapse_all_buses",
    collapseAll(true),
    (state) => collapseAllChange(state, true) !== null,
  );
  def(
    "view.expand_all_buses",
    collapseAll(false),
    (state) => collapseAllChange(state, false) !== null,
  );
  def("view.reset_remembered", () => actions.resetRememberedView(), hasProject);
  // View > Break paragraphs at pauses over: one command per choice (no project needed;
  // it is a user preference, remembered with the other view settings).
  for (const choice of PAUSE_CHOICES) {
    def(`view.pause_${choice.id}`, () => actions.setPauseBreak(choice.id));
  }
  // View > Inactive lanes: dim, desaturate or both (a per-user preference, no project needed).
  for (const style of ["both", "desaturate", "dim"]) {
    def(`view.inactive_${style}`, () => actions.setInactiveStyle(style));
  }
  // View > Language: a user preference (no project needed), kept on the server.
  for (const choice of ["auto", "fi", "en"]) {
    def(`view.language_${choice}`, () => actions.setLanguageChoice(choice));
  }
  def("view.forward", () => actions.viewForward(), hasProject);
  def("view.zoom_in", () => actions.zoomStep(1), hasProject);
  def("view.zoom_out", () => actions.zoomStep(-1), hasProject);
  def(
    "edit.undo",
    () => app.undo(),
    (state) => Boolean(state?.canUndo),
  );
  def(
    "edit.redo",
    () => app.redo(),
    (state) => Boolean(state?.canRedo),
  );
  def(
    "history.restore",
    () => app.restoreStep(),
    (state) => canRestore(state),
  );
  def("history.open", () => app.openHistory());
  def(
    "history.rename_version",
    () => app.renameVersion(),
    (state) => canRenameVersion(state),
  );
  def("history.saved_only", () => app.toggleSavedVersions(), hasProject);
  def(
    "history.goto_restore_point",
    () => void app.goToRestorePoint(),
    (state) => canGoToRestorePoint(state),
  );
  def("history.expand_all", () => app.expandHistoryGroups(), hasProject);
  def(
    "history.part_versions",
    () => app.openPartVersions(),
    (state) => Boolean(partRange(state)),
  );
  def("history.open_saved", () => app.openHistorySaved(), hasProject);
  def("app.import", () => app.chooseMedia());
  def("app.import_nhsx", () => app.importSession(), hasProject);
  // File > New project… / Open project… (WP74): a window of its own; no project needed.
  def("app.new", () => app.newProject());
  def("app.open", (path) =>
    typeof path === "string" && path !== "" ? app.openRecent(path) : app.openProject(),
  );
  // The standard Mac commands (owner, 2026-10-19). Close project goes back to the start page
  // (desktop window only; the app says so in a browser); Preferences gathers the user settings;
  // Minimise is the window's. An Open Recent entry runs Open project with its path as the
  // argument (a key press passes the event, which is not a path).
  def("app.close_project", () => app.closeProject(), hasProject);
  def("app.preferences", () => app.openPreferences());
  def("app.minimise", () => app.minimise());
  // Help > Check for Updates… (WP90): Sparkle in the packaged Mac app; elsewhere a notice.
  def("app.check_updates", () => app.checkUpdates());
  def("app.test_updates", () => actions.setTestUpdates(!app.getState().testUpdates));
  def(
    "app.clear_recent",
    () => app.clearRecent(),
    (state) => (state?.recentProjects?.length ?? 0) > 0,
  );
  // Only the list changes; asks once (a notice with a button). Needs an entry whose folder is gone.
  def(
    "app.remove_missing_recents",
    () => app.removeMissingRecents(),
    (state) => (state?.recentProjects ?? []).some((p) => p.missing),
  );
  // File > Statistics… (WP70): runtime, counts, talk, work and sizes of this session.
  def("app.statistics", () => app.openStatistics(), hasProject);
  // File > Locate media… (WP39) and Send a copy… (WP32): no default key (the Finnish layout
  // leaves no free one that is not AltGr or Shift+digit); both are in the File menu.
  def("app.locate_media", () => app.openLocateMedia(), hasProject);
  // One clip selected (the right press selects it): relink its recording to another file.
  def(
    "clip.relink_media",
    () => app.relinkClipMedia(),
    (state) => state?.selection?.size === 1,
  );
  def("app.send_copy", () => app.openSendCopy(), hasProject);
  // File > Series (docs/design/SERIES.md): settings shared by the episodes of a show. Applied
  // only by these commands, never on open.
  const inSeries = (state) => Boolean(state?.project?.series?.id);
  def("series.dialog", () => app.openSeries(), hasProject);
  def("series.save", () => app.seriesSave(), hasProject);
  def("series.apply", () => app.seriesApply(), inSeries);
  def("series.new_episode", () => app.newEpisode(), hasProject);
  def(
    "series.music_add",
    () => app.seriesMusicAdd(),
    (state) => inSeries(state) && (state?.selection?.size ?? 0) > 0,
  );
  def("series.music_place", () => app.seriesMusicPlace(), inSeries);
  def("series.music_clipboard", () => app.seriesMusicClipboard(), inSeries);
  // Transport > Record… (WP12a) and how a take is stopped (a preference: two steps by default).
  def("transport.record", () => app.openRecord(), hasProject);
  def("record.stop_mode", () => app.cycleStopMode());
  // Pre-roll before Record (WP12c): off / 10 / 30 / 60 (default) / 120 s.
  def("record.preroll", () => app.cyclePreroll());
  // Live transcription of the take (off by default): the running take's, or the next one's.
  def("record.live_transcript", () => app.toggleLiveTranscript(), hasProject);
  def("gate.open_stretch", () => app.openGateStretch(), hasProject);
  // Open the closed stretches under the selected clips (one clip or several), one undo step.
  def(
    "gate.open_under_clips",
    () => app.openGateUnderClips(),
    (state) => (state?.selection?.size ?? 0) > 0 && hasProject(state),
  );
  // The one selected clip switches between its source and its voice-chain variant (a toggle).
  def(
    "clip.processed",
    () => app.toggleProcessed(),
    (state) => hasProject(state) && processedEdit(state, (key) => key) !== null,
  );
  // Track > Auto: these three had a menu item and a key but no handler (greyed out).
  def("app.auto_silence", () => app.autoSilence(), hasProject);
  def("app.auto_silence_options", () => app.openSilenceOptions(), hasProject);
  // The selected clips (muted = silence, the rest = speech) teach the panel its values.
  def(
    "app.silence_learn",
    () => app.learnSilence(),
    (state) => (state?.selection?.size ?? 0) > 0 && hasProject(state),
  );
  def("gate.open_all", () => app.openAllGates(), hasProject);
  def("app.automix", () => app.duckMicrophones(), hasProject);
  // Set music level…: measure the speech and the beds, set the music tracks' gain (one step).
  def("app.music_level", () => app.openMusicLevel(), hasProject);
  // Level blocks…: measure each speaker's blocks, add the gains to the clips (one step).
  def("app.block_level", () => app.openBlockLevel(), hasProject);
  def("app.duck_music", () => app.duckMusic(), hasProject);
  def("app.transcribe", () => app.transcribeTrack("local"), hasProject);
  def("app.transcribe_orukeet", () => app.transcribeOrukeet(), hasProject);
  def("app.transcribe_tinyasr", () => app.transcribeTinyasr(), hasProject);
  // Transcribe every recording on any track (music-only ones stay untouched).
  def("app.transcribe_all", () => app.transcribeAll(), hasProject);
  def("app.transcribe_all_orukeet", () => app.transcribeAllOrukeet(), hasProject);
  def("app.transcribe_all_tinyasr", () => app.transcribeAllTinyasr(), hasProject);
  // Transcribe on Colab (WP78): after a notice that the audio is uploaded to Google.
  def("app.transcribe_colab", () => app.transcribeTrack("colab"), hasProject);
  def("app.transcribe_all_colab", () => app.transcribeAll("colab"), hasProject);
  def("app.transcribe_restart", () => app.restartTranscriptions(), hasProject);
  def("app.orukeet_setup", () => app.openOrukeetSetup());
  def("app.colab_settings", () => app.openColabSettings());
  def("app.colab_signin", () => app.openColabSignin());
  def(
    "rename",
    // In History, F2 is the picked saved version's name; elsewhere the track's or clip's.
    () => (canRenameVersion(app.getState()) ? app.renameVersion() : app.focusName()),
    (state) =>
      canRenameVersion(state) ||
      Boolean(state?.focusTrack || state?.focusBus || state?.selection?.size === 1),
  );
  // Spot (Cmd+J) types a time into the clock; "+100" / "-30" are relative to the play cursor (WP76).
  def("spot", () => app.editTime(), hasProject);
  def("time.copy", () => app.copyTime(), hasProject);
  def("nav.start", () => app.jump(0), hasProject);
  def("nav.end", () => app.jump(app.totalFrames()), hasProject);
  // The automatic "left off" marker (left-off.js): where the project was last saved or closed.
  def(
    "nav.to_resume",
    () => {
      const { leftOff } = app.getState();
      if (leftOff) app.jump(leftOff.frame);
    },
    (state) => hasProject(state) && Boolean(state.leftOff),
  );
  // Left/Right: a few pixels; Shift: 1 s (the ids "_far" are kept so user keymaps still match).
  def("nav.back", () => moveBy(-offsets().nudge)(), hasProject);
  def("nav.forward", () => moveBy(offsets().nudge)(), hasProject);
  def("nav.back_far", () => moveBy(-offsets().near)(), hasProject);
  def("nav.forward_far", () => moveBy(offsets().near)(), hasProject);
  def("nav.back_fine", () => moveBy(-offsets().fine)(), hasProject);
  def("nav.forward_fine", () => moveBy(offsets().fine)(), hasProject);
  // Tab / Shift+Tab (WP19i): the same action from the timeline's and the transcript's keys.
  for (const prefix of ["nav", "transcript"]) {
    def(`${prefix}.next_stop`, () => actions.tabStop(1), hasProject);
    def(`${prefix}.prev_stop`, () => actions.tabStop(-1), hasProject);
  }
  // Ctrl+Tab / Ctrl+Shift+Tab: the same, and also at the borders of silent stretches.
  def("nav.next_stop_silence", () => actions.tabStop(1, { silence: true }), hasProject);
  def("nav.prev_stop_silence", () => actions.tabStop(-1, { silence: true }), hasProject);
  def("nav.tab_target_cycle", () => actions.cycleTabScope(), hasProject);
  const stepFocus = (direction) => () => {
    const state = app.getState();
    // In focus mode (WP28) Up/Down walk the focus by speaker; the first focused track is current.
    if (state.focusMode) {
      const next = stepFocusMode(state.project?.tracks ?? [], state.focusMode, direction);
      if (next !== state.focusMode) actions.setFocus(next, next.ids[0]);
      return;
    }
    const id = stepTrack(state.project, state.focusTrack, direction);
    if (id) app.patch({ ...focusTrack(state, id), rangeTracks: new Set() });
  };
  def("track.prev", stepFocus(-1), hasProject);
  def("track.next", stepFocus(1), hasProject);
  def(
    "nav.to_in",
    () => app.jump(app.getState().inPoint),
    (state) => hasProject(state) && (state.inPoint ?? null) !== null,
  );
  def(
    "nav.to_out",
    () => app.jump(app.getState().outPoint),
    (state) => hasProject(state) && (state.outPoint ?? null) !== null,
  );
  // While a take records, "now" is where the take is on the timeline (app.recordingFrame,
  // from the record view; null when nothing records), not the parked playhead. The same
  // rule as marker.add (marker-commands.js), so I and O work during a take.
  const nowFrame = (state) => app.recordingFrame?.() ?? app.playheadFrame?.() ?? state.playhead;
  // I and O mark the playhead (or the take being recorded). The one exception: a time area,
  // while stopped, gives its start to I and its end to O. Owner 2026-12-10 allowed only an
  // area across every track; 2026-12-14 widened it to any area, because an area on some
  // tracks made I and O mark the playhead at the area's start, so In and Out landed on the
  // same frame and nothing seemed to happen. The range still covers every track (callers
  // clear rangeTracks). A clip selection, which every click on a clip makes, never moves
  // the marks. While playing the playhead always wins: you mark what you hear.
  const markFrame = (state, kind) => {
    if (app.recordingFrame?.() == null && !state.playing) {
      const a = state.timeArea;
      if (a && a.end > a.start) return kind === "in" ? a.start : a.end;
    }
    return nowFrame(state);
  };
  def(
    "mark.in",
    () => {
      const state = app.getState();
      app.patch({ ...placeMark(state, "in", markFrame(state, "in")), rangeTracks: new Set() });
    },
    hasProject,
  );
  def(
    "mark.out",
    () => {
      const state = app.getState();
      app.patch({ ...placeMark(state, "out", markFrame(state, "out")), rangeTracks: new Set() });
    },
    hasProject,
  );
  def("mark.clear_in", () => app.patch({ inPoint: null, rangeTracks: new Set() }), hasProject);
  def("mark.clear_out", () => app.patch({ outPoint: null, rangeTracks: new Set() }), hasProject);
  def(
    "mark.clear",
    // Clearing the marks also forgets the ghost of the last cut (Shift+Alt+I).
    () =>
      app.patch({
        inPoint: null,
        outPoint: null,
        timeArea: null,
        ghost: clearGhost(),
        guessedMarks: { in: null, out: null },
        rangeTracks: new Set(),
      }),
    hasProject,
  );
  def("palette.open", () => app.openPalette());
  def("help.keys", () => app.openKeys());
  def("help.open", () => app.openHelp());
  def("help.whats_new", () => app.openWhatsNew(null));
  // The core-loop onboarding card: opens even while hidden or finished (core-loop-panel.js).
  def("help.core_loop", () => app.openCoreLoop());
  def("help.core_loop_restart", () => app.restartCoreLoop());
  def("help.search", () => app.openSearch());
  // Help > Record a performance report… and Help > Log level (no project needed: they are
  // about the app, and a slow app is exactly when someone needs them).
  def("help.performance_report", () => app.openPerformanceReport());
  for (const level of ["debug", "info", "warning"]) {
    def(`help.log_${level}`, () => actions.setLogLevel(level.toUpperCase()));
  }
  def("keymap.import", () => app.importKeys());
  def("keymap.export", () => app.exportKeys());
  def("keymap.reset", () => app.resetKeys());
}
