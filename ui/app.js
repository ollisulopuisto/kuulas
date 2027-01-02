// The editor's entry point: wires the store, the API, the live channel, the
// canvases and the keyboard together. The decisions live in small pure modules
// (view.js, lanes.js, keys.js, ...); this file only applies their answers.

import { createAlwaysBar } from "./always-bar.js";
import * as api from "./api.js";
import { SIDE_TAB_COMMANDS } from "./app-commands.js";
import { createAutomixDialog, loadForm } from "./automix-dialog.js";
import { createAutomixLiveDialog } from "./automix-live-dialog.js";
import { createAutomixToast } from "./automix-toast.js";
import { automixToast } from "./automix-toast-model.js";
import { createBlockLevelActions } from "./block-level-actions.js";
import { createBlockLevelPanel } from "./block-level-panel.js";
import { memberClipsAt, toggleChange } from "./bus-collapse.js";
import { trackRoleChoice } from "./bus-role.js";
import { listedRows, scrollToShow, stepTarget } from "./candidates-model.js";
import { createCandidatesPanel } from "./candidates-panel.js";
import { previewRequest } from "./candidates-preview.js";
import { cartSlots, cartTrim, createCartQueue } from "./cart-model.js";
import { clipDragChange } from "./clip-drag.js";
import { expandGroups, toggleGroupSelection } from "./clip-groups.js";
import { implicitPortionTarget } from "./clip-silence.js";
import { entryTitle } from "./clipboard.js";
import { createClipboardDrag } from "./clipboard-drag.js";
import { createClipboardPanel } from "./clipboard-panel.js";
import { previewDue, previewFraction, previewPlaying, previewStop } from "./clipboard-preview.js";
import { createClock } from "./clock.js";
import { createColabDialogs } from "./colab-dialog.js";
import {
  colabNotice,
  consentNeeded,
  rememberConsent,
  rememberedConsent,
  resumableJob,
} from "./colab-model.js";
import { applyCommandShortcuts } from "./command-shortcuts.js";
import { createConfirmDialog } from "./confirm-dialog.js";
import { openContextMenu } from "./context-menu.js";
import { contextMenuItems } from "./context-menu-model.js";
import {
  noteRun as coreLoopNoteRun,
  editFeed,
  emptyCoreLoop,
  readCoreLoop,
  showsOnLaunch,
  writeCoreLoop,
} from "./core-loop-model.js";
import { createCoreLoopPanel } from "./core-loop-panel.js";
import { installDialogKeys } from "./dialog-keys.js";
import { dragModeChoice, nextDragMode } from "./drag-mode.js";
import { createDuckMusicDialog } from "./duck-music-dialog.js";
import {
  DEFAULTS as DUCK_MUSIC_DEFAULTS,
  normaliseSettings as normaliseDuckMusic,
} from "./duck-sidechain-model.js";
import { createEarshotSetup } from "./earshot-setup.js";
import { edgeChange, edgePressKeepsSelection } from "./edge-drag.js";
import { clipToggleMutePlan, dropPastePlan, openedRegionClip } from "./edit-plans.js";
import { createEditor } from "./edits.js";
import { createNewEpisodeDialog } from "./episode-dialog.js";
import { runEscape } from "./escape.js";
import { exportNotice, exportRequest, filenameFromDisposition } from "./export-commands.js";
import { createExportDialog } from "./export-dialog.js";
import { quickPlan } from "./export-dialog-model.js";
import {
  resolveExportSelection,
  selectionBody,
  selectionNotice,
} from "./export-selection-model.js";
import {
  STEP as FAST_STEP,
  stepDown as fastDown,
  stepUp as fastUp,
  fromStored,
  MAX_FAST,
  MIN_FAST,
  reset as resetFast,
  setFast,
  toggle as toggleFast,
} from "./fast-speed.js";
import { nextPanel } from "./focus.js";
import {
  focusHeights,
  focusResizeMs,
  followCurrent,
  soloSteps,
  startFocus,
  stopFocus,
  tweenHeights,
} from "./focus-layout.js";
import { followScroll, scrollFor } from "./follow.js";
import { arrowOf, followStep, onHandle, inView as playheadInView } from "./follow-model.js";
import { frameToTime, RATE, xToFrame } from "./format.js";
import { envelopeChange, fadeChange, gainChange } from "./gain-drag.js";
import { GATE_OPEN_COMMAND, openStretchEdit, stretchAt, underClipsEdit } from "./gate.js";
import { HELP_COMMAND, shortcutsFor } from "./help.js";
import { createHelpPanel } from "./help-panel.js";
import { undoNotice } from "./history-model.js";
import { createHistoryPanel } from "./history-panel.js";
import {
  detectLanguage,
  ensureCatalog,
  formatAbsoluteTime,
  formatClock,
  formatNumber,
  getLanguage,
  initI18n,
  onLanguageChange,
  setLanguage,
  setTracer,
  t,
} from "./i18n.js";
import { installIcons } from "./icons.js";
import {
  collectDroppedFiles,
  createDropMemory,
  importOptionsFor,
  pickerPlacement,
} from "./import-drop.js";
import { createImportPanel, panelModel } from "./import-panel.js";
import { importedMarks, importResult } from "./import-session.js";
import { createImportSessionDialog } from "./import-session-dialog.js";
import { dragHasFiles, nativeBridge, summariseImport } from "./importing.js";
import { createInspector, processedEdit } from "./inspector.js";
import { formatCombo } from "./keymap-config.js";
import { detectPlatform, isTextField } from "./keys.js";
import {
  autoFitKey,
  explicitFit,
  fitHeight,
  pageLanes,
  scrollFromRail,
  scrollThumb,
  shouldAutoFit,
  withLaneHeight,
} from "./lane-sizing.js";
import { clampLaneHeight, layoutFor, pointerIntent, projectEnd, RULER_HEIGHT } from "./lanes.js";
import { legacyLayout, SELECTION_BAR_KEY, settleDefaults } from "./layout-defaults.js";
import { leftOffHere, leftOffOf, leftOffText } from "./left-off.js";
import { createLevelMeter } from "./level-meter.js";
import { connectLive } from "./live.js";
import { headInView, liveFollowScroll } from "./live-follow.js";
import { createLocateDialog } from "./locate-dialog.js";
import { activeLoop, rangeAvailable } from "./loop-range.js";
import { createLoudnessLoader, levelKey } from "./loudness-readout.js";
import { regionCount } from "./markers-model.js";
import { createMarkersPanel } from "./markers-panel.js";
import { implicitMarkPlan } from "./marks.js";
import { createMarksCorner } from "./marks-corner.js";
import { createMaterialPanel } from "./material-panel.js";
import { missingNotice } from "./media-copy-model.js";
import { MENU, menuTargets } from "./menu-model.js";
import { createMixPreview } from "./mix-preview.js";
import { createMixPreviewView } from "./mix-preview-view.js";
import { heldFromEvent } from "./modifiers.js";
import { monoDecision, monoEdits } from "./mono-ask.js";
import { cueFor, motionMode } from "./motion.js";
import { createMusicLevelDialog } from "./music-level-dialog.js";
import { MUSIC_UNDER_KEY, normaliseMusicUnder } from "./music-level-model.js";
import { createMusicReportDialog } from "./music-report-dialog.js";
import { reportQuery } from "./music-report-model.js";
import { createNameDialog } from "./name-dialog.js";
import { chipText, createNoticeHold, noticeMs, toastStaysOpen } from "./notice-hold.js";
import { oneAtATime } from "./one-at-a-time.js";
import { createOrukeetDialog } from "./orukeet-dialog.js";
import { createOverview } from "./overview.js";
import { panelStyle, shareOf } from "./panel-sizes.js";
import { createPanelSplitters } from "./panel-splitters.js";
import { createPartVersionsDialog } from "./part-versions-dialog.js";
import { partRange } from "./part-versions-model.js";
import { createPerfDialog } from "./perf-dialog.js";
import { createPlaceholderEditor } from "./placeholder-editor.js";
import { normalisePlayBefore, PLAY_BEFORE_KEY } from "./play-before.js";
import { createPlayheadClock } from "./playhead-clock.js";
import { loadPrefs } from "./prefs.js";
import { nextPreroll, prerollLabel } from "./preroll.js";
import { createProjectDialog } from "./project-dialog.js";
import { patchClip, splitClipsProvisional } from "./provisional.js";
import { normaliseQuickMute, QUICK_MUTE_KEY } from "./quick-mute.js";
import { pasteRangeNotice, rangeLine, rangeShort } from "./range-info.js";
import { rememberRange, stepRangeMemory } from "./range-memory.js";
import {
  clearTrackSelection,
  focusTrack as focusTrackPatch,
  laneClickFocus,
  resolveScope,
  scopeChip,
  toggleScopeMode,
} from "./range-scope.js";
import { readOnlyBanner } from "./read-only-model.js";
import { recentMenuItems } from "./recent-menu-model.js";
import { createRecordView } from "./record-view.js";
import { createRelinkConfirm, relinkPlan } from "./relink-media.js";
import { mixButton, mixStart, renderWhen, selectionChoice } from "./render-listen-model.js";
import { createRenderListenView } from "./render-listen-view.js";
import { createSelectionBar } from "./selection-bar.js";
import {
  clipsCrossing,
  forwardFromClip,
  forwardFromClips,
  nearestBorder,
  startingFrom,
} from "./selection-ops.js";
import { createSendCopyDialog } from "./send-copy-dialog.js";
import { arrivedValues, windowChoice } from "./send-window-model.js";
import { createSeriesDialog } from "./series-dialog.js";
import { seriesChip } from "./series-model.js";
import { adoptRequest, createSeriesShelf } from "./series-shelf.js";
import { createSettingsWindow } from "./settings-window.js";
import { setupKeyboard } from "./shell-keys.js";
import { chipSpeed } from "./shuttle.js";
import { tabAccessibleName, tabHint, tabTitle } from "./side-tabs-model.js";
import { toggleSidebar } from "./sidebar-model.js";
import { normaliseSilence } from "./silence-model.js";
import { createSilencePanel } from "./silence-panel.js";
import { inactiveStyleChoice } from "./silence-visuals.js";
import { createSlowHold, normaliseSlow, slowSpeed } from "./slow-hold.js";
import { spotPlan } from "./spot.js";
import { startupError } from "./startup-error.js";
import { createStatsDialog } from "./stats-dialog.js";
import { nextStopMode } from "./stop-mode.js";
import { anchorPatch, getState, reduceLive, serverPatch, setState, subscribe } from "./store.js";
import { createSyncConfirm } from "./sync-confirm.js";
import { createSyncReview } from "./sync-review.js";
import { driftingAmong } from "./sync-state.js";
import { syncSystemAccent } from "./system-accent.js";
import {
  cycleScope,
  headerFocusPatch,
  nextStop,
  prevStopOrStart,
  SCOPE_MODE,
  SILENCE_MODE,
  scopeChoice,
  stopsForScope,
  wordsAreCurrent,
} from "./tab-stops.js";
import { densityAttribute, nextTheme, themeAttribute } from "./theme.js";
import { createTimeline } from "./timeline.js";
import { contextPress, menuFromSections, timelineMenuItems } from "./timeline-menu.js";
import {
  ALWAYS_BUTTONS,
  applyToolbarMenu,
  moveButton,
  pinButton,
  resetLayout,
  toolbarMenuItems,
} from "./toolbar-model.js";
import { createToolbarPicker, toolbarChoices } from "./toolbar-picker.js";
import {
  otherMode,
  readLayout,
  readMode,
  readVisible,
  writeLayout,
  writeMode,
  writeVisible,
} from "./toolbar-prefs.js";
import { createToolbarRail } from "./toolbar-rail.js";
import { installTooltips } from "./tooltip.js";
import { createTrackHeaders } from "./tracks.js";
import { withoutMusic } from "./transcribable.js";
import { createTranscript } from "./transcript.js";
import { mutedInputsKey, pauseChoiceId } from "./transcript-model.js";
import { DEFAULT_ENGINE } from "./transcript-offer.js";
import { createTranscriptRerunConfirm } from "./transcript-rerun-confirm.js";
import { dispatchTranscription } from "./transcription-route.js";
import { createTransport } from "./transport.js";
import { createUhmSearch } from "./uhm-search.js";
import { changedSpans, hiddenChange } from "./undo-flash.js";
import { noteUse, readUse, writeUse } from "./use-hints.js";
import * as View from "./view.js";
import { changeKey, createSaver, recordOf, restoreFrom } from "./view-memory.js";
import { createWhatsNewDialog } from "./whatsnew-dialog.js";
import { nextWheelMode, wheelModeChoice } from "./wheel.js";
import {
  DEFAULT_WORKSPACE,
  readLayouts,
  WORKSPACE_COMMANDS,
  WORKSPACE_ICONS,
  WORKSPACE_LAYOUTS_KEY,
  WORKSPACES,
  withLayout,
  workspaceOf,
} from "./workspace-model.js";

const $ = (id) => document.getElementById(id);
installIcons();
// The Auto-Silence live preview panel (openSilenceOptions): made on first use; declared here
// because render() asks it about every project change from the first render on.
let silencePanel = null;
// The server round trips the page needs before its first render, started together here,
// before the first await, so the server answers them side by side. Awaited one after
// another (prefs, language, log level, catalog, state, view, clipboard) they took 220 ms
// after the last module arrived (median of 7 cold loads, headless Chrome, 2026-10-21).
// Each is awaited where its answer is used, in the start section at the end of this file.
const started = (promise) => {
  promise.catch(() => {}); // awaited later: a refusal must not count as unhandled meanwhile
  return promise;
};
const booting = {
  language: api.getLanguage().catch(() => null),
  logLevel: api.getLogLevel().catch(() => null),
  updateChannel: api.getUpdateChannel().catch(() => null),
  state: started(api.getState()),
  words: started(api.getWords(false)),
  view: started(api.getViewMemory()),
  clipboard: started(api.getClipboard()),
};
// The catalogs, before the server's language choice is known: English is always needed,
// and the browser's language is the choice in all but the explicit case (View > Language),
// where the extra catalog serves the Help search anyway (it looks up both names).
void ensureCatalog("en");
void ensureCatalog(detectLanguage());
const prefs = await loadPrefs(); // server-side store, read once before the first prefs.get
let selectionBar; // the bar beside a selection (selection-bar.js)
let coreLoopPanel = null; // the tips card; a workspace switch and a keys refresh come before it
let alwaysBar; // the buttons of every workspace (always-bar.js); declared here like the rail
let toolbarRail; // the toolbar rail (WP86); declared here because the keymap refresh can run first
const WAVEFORM_GAIN = { min: 1 / 8, max: 32, snap: 0.04 };
const LANE_STEP = 8;
const SETTLE_MS = 160;
const GAIN_DIGITS = (value) => (Number.isInteger(value) ? 0 : 1);

// -- text -------------------------------------------------------------------

// Each side tab is an icon of one fixed size (owner, 2026-12-15): tooltip "Name (Mod+n)",
// aria-keyshortcuts and the name as its accessible name. The open tab's name and key show beside
// the icons (applySideTitle), so nothing in the strip moves when the selection does.
let tabKeyEntries = null;
// The candidates tab's open-count badge, mirrored into its accessible name (screen readers
// otherwise miss the count; the badge is aria-hidden by being hidden at zero only).
let candidatesOpen = 0;
function applyTabs() {
  const platform = detectPlatform();
  for (const [id, tab] of Object.entries(SIDE_TAB_COMMANDS)) {
    const button = $(`tab-${tab}`);
    if (!button) continue;
    const name = t(`ui.tabs.${tab}`);
    const combos = tabKeyEntries ? shortcutsFor(id, tabKeyEntries) : [];
    const shown = combos.map((combo) => formatCombo(combo, platform));
    button.title = tabTitle(name, shown);
    button.setAttribute(
      "aria-label",
      tab === "candidates" ? tabAccessibleName(name, candidatesOpen) : name,
    );
    button.setAttribute(
      "aria-keyshortcuts",
      combos.map((c) => c.replace(/\bMod\b/, platform === "mac" ? "Meta" : "Control")).join(" "),
    );
  }
  applySideTitle();
}

/** The open tab's name and whole key beside the icons ("Tarkastin ⌘1"). */
function applySideTitle() {
  const tab = getState().sidebarTab;
  const entry = Object.entries(SIDE_TAB_COMMANDS).find(([, name]) => name === tab);
  if (!entry) return;
  const combos = tabKeyEntries ? shortcutsFor(entry[0], tabKeyEntries) : [];
  const title = $("side-title");
  title.querySelector(".side-title-name").textContent = t(`ui.tabs.${tab}`);
  title.querySelector(".side-title-key").textContent = tabHint(
    combos.map((combo) => formatCombo(combo, detectPlatform())),
  );
}

function translate() {
  for (const node of document.querySelectorAll("[data-i18n]"))
    node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-title]"))
    node.title = t(node.dataset.i18nTitle);
  for (const node of document.querySelectorAll("[data-i18n-aria-label]")) {
    node.setAttribute("aria-label", t(node.dataset.i18nAriaLabel));
  }
  document.title = t("ui.app.title");
  applyTabs();
  // Translation writes native titles. Generated hints must be the final owner.
  if (tabKeyEntries) applyCommandShortcuts(document, tabKeyEntries, detectPlatform(), { t });
}

let noticeTimer = null;
// `undo`: the message offers an Undo button (the edit keys' toast).
// `sticky`: it stays until replaced or closed (a running export). `action`: { label, run }
// shows one more button (Cancel, Show in Finder); `action2` a second one (Show log).
let noticeAction = null;
let noticeAction2 = null;
const noticeHold = createNoticeHold();
// The status bar's button for held messages: a dot and the latest text; hidden when none.
function paintNoticeChip() {
  const chip = $("notice-chip");
  const latest = noticeHold.pending() ? noticeHold.latest() : null;
  chip.hidden = latest === null;
  if (latest === null) return;
  chip.dataset.kind = latest.kind;
  chip.textContent = `● ${chipText(latest.text)}`;
  chip.setAttribute("aria-label", chip.title);
}
// `rich`: the running automixer's structured view (automix-toast-model.js); `text` stays
// the plain line under it.
const richToast = createAutomixToast();
function showNotice(text, kind = "error", options = {}) {
  // After the user closed a toast with its X, new messages wait on the status bar's button.
  if (!noticeHold.offer({ text, kind, options })) {
    paintNoticeChip();
    return;
  }
  paintNoticeChip();
  const { undo = false, sticky = false, action = null, action2 = null, rich = null } = options;
  const notice = $("notice");
  $("notice-text").textContent = text;
  if (rich) richToast.show(rich);
  else richToast.reset();
  $("notice-undo").hidden = !undo;
  noticeAction = action;
  $("notice-action").hidden = !action;
  if (action) $("notice-action").textContent = action.label;
  noticeAction2 = action2;
  $("notice-action2").hidden = !action2;
  if (action2) $("notice-action2").textContent = action2.label;
  notice.dataset.kind = kind;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  if (sticky) return;
  const expire = () => {
    const selection = window.getSelection?.();
    const selected = Boolean(
      selection && !selection.isCollapsed && notice.contains(selection.anchorNode),
    );
    if (toastStaysOpen({ hovered: notice.matches(":hover"), selected })) {
      noticeTimer = setTimeout(expire, NOTICE_RECHECK_MS);
      return;
    }
    notice.hidden = true;
  };
  noticeTimer = setTimeout(expire, noticeMs(kind));
}
const NOTICE_RECHECK_MS = 1500;
$("notice-action").addEventListener("click", () => noticeAction?.run());
$("notice-action2").addEventListener("click", () => noticeAction2?.run());
const showError = (error) => showNotice(error?.message || t("ui.error.title"));
// A startup failure names its stage (ui.error.startup); the raw engine message
// alone ("The string did not match the expected pattern.") gave no clue what failed.
const showStartupFailure = (stage, error) => {
  console.error(`startup: ${stage} failed`, error);
  showNotice(t("ui.error.startup", startupError(stage, error)), "error");
};
$("notice-close").addEventListener("click", () => {
  $("notice").hidden = true;
  noticeHold.hold();
});
$("notice-chip").addEventListener("click", () => {
  const latest = noticeHold.release();
  paintNoticeChip();
  if (latest) showNotice(latest.text, latest.kind, latest.options);
});
$("notice-undo").addEventListener("click", () => {
  $("notice").hidden = true;
  undo();
});

// -- server state -----------------------------------------------------------

let fitWhole = true; // the view shows the whole edit and keeps doing so on resize/import
let fitLive = false; // only an explicit fit during a take keeps the growing take in view
let views = View.initialViews();
let history = View.createViewHistory();
let settleTimer = null;
let wheelAnchor = 0;
let exportFormatIds = null; // the export formats the server offers; null until fetched
let exportFormatList = null; // the same as [{ id, label, ... }], for the export dialog

const rate = () => getState().project?.rate ?? RATE;
const totalFrames = () => projectEnd(getState().project);
const viewEnd = () => View.viewEnd(getState().project, recordView.liveFrame(), getState());
// What every export honours (owner, 2026-10-21): the In/Out range or the selected clips'
// tracks and span; null is the whole mix (export-selection-model.js).
const exportSelection = () => resolveExportSelection(getState(), { length: totalFrames() });
const width = () => Math.max(1, timeline?.size().width ?? 1);
const viewLevels = () => View.zoomLevels({ width: width(), rate: rate(), totalFrames: viewEnd() });
const bounds = () => ({ width: width(), totalFrames: viewEnd() });

function apply(response) {
  const patch = serverPatch(response, getState());
  patch.automaticSync = response.automatic_sync ?? [];
  // What the server's mute/solo state is, for the transcript's struck-through words; the
  // project on screen may hold a provisional toggle the server has not answered yet.
  if (response.project) patch.serverMutedKey = mutedInputsKey(response.project);
  setState(patch);
  if (fitWhole) fitWholeEdit();
  // An export that left unrecorded narration silent says so (WP43): a warning, not a refusal.
  const skipped = response.export?.placeholders_skipped ?? 0;
  if (skipped > 0) showNotice(t("ui.export.placeholders_skipped", { count: skipped }), "ok");
}

async function refresh() {
  apply(await api.getState());
}

// -- sync states (R51, WP19a) -----------------------------------------------------
// The server decides which clips are drifting or free; the page asks after every edit (the answer
// is memoized there) and again for the partners of a new selection. Nothing resyncs by itself.

const refreshSync = oneAtATime(async () => {
  try {
    const answer = await api.getSync();
    setState({ syncClips: answer.clips, syncAnchors: answer.anchors ?? [] });
  } catch {
    // The badges are a help: a failed look leaves the last ones, the next edit looks again.
  }
});

/** A server command that resyncs: apply the answer and say how many clips moved and how many were free. */
async function syncCommand(name, args) {
  try {
    const response = await api.command(name, args);
    apply(response);
    // Undo only when something moved: a resync that did nothing made no step.
    if (response.resync?.message)
      showNotice(response.resync.message, "ok", { undo: response.resync.resynced > 0 });
    return response;
  } catch (error) {
    showError(error);
    return null;
  }
}

// Sync asks first (owner, 2026-10-19): "Confirm before re-syncing" is on until switched off in the
// View menu; remembered per user.
const CONFIRM_SYNC_KEY = "confirmSync";
setState({ confirmSync: prefs.get(CONFIRM_SYNC_KEY) !== "off" });
function toggleConfirmSync() {
  const on = getState().confirmSync === false;
  setState({ confirmSync: on });
  prefs.set(CONFIRM_SYNC_KEY, on ? "on" : "off");
  showNotice(t(on ? "ui.sync.confirm.on" : "ui.sync.confirm.off"), "ok");
}
const SHOW_SYNC_DRIFT_KEY = "showSyncDrift";
setState({ showSyncDrift: prefs.get(SHOW_SYNC_DRIFT_KEY) === "on" });
function toggleShowSyncDrift() {
  const on = getState().showSyncDrift !== true;
  setState({ showSyncDrift: on });
  prefs.set(SHOW_SYNC_DRIFT_KEY, on ? "on" : "off");
  showNotice(t(on ? "ui.sync.show_drift.on" : "ui.sync.show_drift.off"), "ok");
}
let syncConfirm = null;
const confirmSync = (preview) => {
  syncConfirm ??= createSyncConfirm({ t, format: (value) => formatNumber(value, { digits: 2 }) });
  return syncConfirm.ask(preview);
};
async function syncPreview(name, args) {
  try {
    return await api.syncPreview(name, args);
  } catch (error) {
    showError(error);
    return null;
  }
}

/**
 * After a clip was moved alone (Alt held) the clips that now drift get one question, nothing more:
 * "Keep this clip free from sync?" with Free it; closing the message says No. Nothing changes
 * unless it is answered.
 */
async function askToFree(ids) {
  await refreshSync();
  const drifting = driftingAmong(getState().syncClips, ids);
  if (drifting.length === 0) return;
  showNotice(t("ui.sync.prompt"), "ok", {
    sticky: true,
    action: {
      label: t("ui.sync.prompt_yes"),
      run: () => {
        $("notice").hidden = true;
        editor.change({
          op: "set_free",
          args: { clip_ids: drifting, free: true },
          label: t("ui.sync.history.free"),
        });
      },
    },
  });
}

const editor = createEditor({
  // Every edit passes here, whichever key, menu or drag made it: the onboarding card's feed for
  // what can be done in several ways. Only after the server took it.
  send: async (request) => {
    const response = await api.edit(request);
    const fed = editFeed(request);
    if (fed) noteCoreLoop(fed);
    return response;
  },
  getProject: () => getState().project,
  setProject: (project) => setState({ project }),
  acceptServer: apply,
  // The screen showed a result the server refused: go back to what it has.
  onError: (error) => {
    showError(error);
    void refresh().catch(showError);
  },
});

// The playhead between the engine's anchors (playhead-clock.js): drawn every animation
// frame while playing, so the cursor moves with the screen and with the sound.
const playheadClock = createPlayheadClock();
/** The playhead to draw now: extrapolated while playing, the state's when stopped. */
const playheadNow = (state = getState()) =>
  state.playing && playheadClock.playing()
    ? playheadClock.frameAt(performance.now())
    : state.playhead;

const transport = createTransport({
  post: async (action, at, until, ...rest) => {
    if (action !== "stop") await mixPreview.beforePlay(at, until);
    return api.transport(action, at, until, ...rest);
  },
  getState,
  setState,
  onError: showError,
  freeze: () => playheadClock.stop(performance.now()),
  settle: (status) => playheadClock.settle(status.position),
  jump: (frame) => playheadClock.jump(frame, performance.now()),
  here: () => playheadNow(),
});

// While playing: the cursor has its own cheap canvas and follows the clock every animation frame;
// the state's playhead (transcript, follow) follows at most ~30 times a second.
const PLAYHEAD_STATE_MS = 33;
let ticking = false;
let lastPlayheadPush = 0;
function tickPlayhead(now) {
  const state = getState();
  if (!state.playing || !playheadClock.playing()) {
    ticking = false;
    return;
  }
  timeline.redrawPlayhead();
  const frame = playheadClock.frameAt(now);
  if (frame !== state.playhead && now - lastPlayheadPush >= PLAYHEAD_STATE_MS) {
    lastPlayheadPush = now;
    setState({ playhead: frame });
  }
  requestAnimationFrame(tickPlayhead);
}
function startPlayheadTicker() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(tickPlayhead);
}

// The clipboard preview (WP46) has a clock of its own: its anchors ("preview" on the live
// channel) fill the playing chip's progress meter and never move the timeline's playhead.
// With animation off the meter steps once a second instead of every frame (1 fps or 60, nothing between).
const cartQueue = createCartQueue();
let previewClock = createPlayheadClock();
let previewEnd = null;
let previewEndedSeq = null; // the newest "no preview plays" heard
let previewTicking = false;
let previewDrawn = 0;
function startClipboardPreview(id, seq) {
  previewClock = createPlayheadClock();
  previewClock.setOffset(playheadClock.offset());
  previewEnd = null;
  let next = previewPlaying(getState().clipboardPlaying, { type: "start", id, seq });
  // A short excerpt can end before the answer that started it arrives.
  if (previewEndedSeq !== null && seq !== null) {
    next = previewPlaying(next, { type: "ended", seq: previewEndedSeq });
  }
  setState({ clipboardPlaying: next });
  if (next) startPreviewTicker();
}
function previewAnchor(message) {
  const current = getState().clipboardPlaying;
  if (!message.playing) {
    if (message.seq !== null && message.seq !== undefined) previewEndedSeq = message.seq;
    const next = previewPlaying(current, { type: "ended", seq: message.seq ?? null });
    if (next !== current) setState({ clipboardPlaying: next });
    return;
  }
  // An anchor from before this chip's preview started is the previous one's.
  if (!current || (current.seq !== null && (message.seq ?? 0) < current.seq)) return;
  if (previewClock.accept(message, performance.now())) previewEnd = message.end ?? null;
  startPreviewTicker();
}
function tickPreview(now) {
  if (!getState().clipboardPlaying) {
    previewTicking = false;
    return;
  }
  const stepped = document.documentElement.dataset.motion === "off";
  if (previewDue(now, previewDrawn, stepped)) {
    previewDrawn = now;
    const frame = previewClock.playing() ? previewClock.frameAt(now) : 0;
    clipboardPanel.progress(previewFraction(frame, previewEnd));
  }
  requestAnimationFrame(tickPreview);
}
function startPreviewTicker() {
  if (previewTicking) return;
  previewTicking = true;
  requestAnimationFrame(tickPreview);
}

// -- the view: zoom, scroll, Z, history ---------------------------------------

function setView({ zoom, scroll }, { record = true, whole = false } = {}) {
  const next = Math.max(View.SAMPLE_ZOOM, zoom);
  const at = View.clampScroll(scroll, next, width(), viewEnd());
  fitWhole = whole;
  fitLive = whole && recordView.liveFrame() !== null;
  setState({ zoom: next, scroll: at });
  views = View.rememberView(views, { zoom: next, scroll: at });
  if (record) history = View.visitView(history, { zoom: next, scroll: at });
}

function fitWholeEdit() {
  setView({ zoom: viewLevels()[0].zoom, scroll: 0 }, { record: false, whole: true });
}

function anchorFrame() {
  const state = getState();
  return View.pickAnchor({
    lastEdit: state.lastEditPoint,
    pointerFrame: timeline.pointerFrame(),
    playhead: state.playhead,
  }).frame;
}

// Follow is a state (follow-model.js): `followPaused` is "Follow off". Every event goes through
// the model; the view moves to the playhead (or to `frame`) when it says so.
function followEvent(event) {
  const state = getState();
  const at = event.frame ?? playheadNow(state);
  const view = { playhead: at, scroll: state.scroll, zoom: state.zoom, width: width() };
  const out = followStep(
    { follow: !state.followPaused },
    { ...event, playing: state.playing, inView: playheadInView(view) },
  );
  const patch = {};
  if (out.follow === state.followPaused) patch.followPaused = !out.follow;
  if (out.shouldScroll) {
    patch.scroll = View.clampScroll(
      scrollFor(at, state.zoom, width()),
      state.zoom,
      width(),
      viewEnd(),
    );
  }
  if (Object.keys(patch).length > 0) setState(patch);
}
// An explicit jump to a time (follow-model.js JUMP_SOURCES): re-engages Follow, shows the target.
function jumpTo(frame) {
  followEvent({ type: "jump", frame });
  void transport.seek(frame);
}
// A manual view operation (scroll, overview drag or click, zoom, fit) detaches Follow.
function markPaused() {
  fitLive = false;
  followEvent({ type: "view-op" });
}

// Fast listening (WP26): a toggle plus a stepless chosen speed, remembered per user. The state
// changes first, then the engine is told (a switch restarts the run, a nudge retunes it).
// What a mouse drag does (drag-mode.js): a per-user preference; the default paints a range.
const DRAG_MODE_KEY = "dragMode";
setState({ dragMode: dragModeChoice(prefs.get(DRAG_MODE_KEY)) });
function toggleDragMode() {
  const mode = nextDragMode(getState().dragMode);
  setState({ dragMode: mode });
  prefs.set(DRAG_MODE_KEY, mode);
  showNotice(t(`ui.drag_mode.now_${mode}`), "ok");
}

// What a two-finger trackpad scroll does (wheel.js): a per-user preference; the default zooms.
const WHEEL_MODE_KEY = "wheelMode";
setState({ wheelMode: wheelModeChoice(prefs.get(WHEEL_MODE_KEY)) });
function toggleWheelMode() {
  const mode = nextWheelMode(getState().wheelMode);
  setState({ wheelMode: mode });
  prefs.set(WHEEL_MODE_KEY, mode);
  showNotice(t(`ui.wheel_mode.now_${mode}`), "ok");
}

// Words in the clips on the timeline (clip-words.js, WP69): on by default, remembered per user.
const CLIP_WORDS_KEY = "clipWords";
setState({ showClipWords: prefs.get(CLIP_WORDS_KEY) !== "off" });
function toggleClipWords() {
  const on = getState().showClipWords === false;
  setState({ showClipWords: on });
  prefs.set(CLIP_WORDS_KEY, on ? "on" : "off");
  showNotice(t(on ? "ui.clip_words.on" : "ui.clip_words.off"), "ok");
}

// View > Show mic leak (WP89): the words other mics picked up stay in the transcript, dimmed.
// Off by default, remembered per user; the words are fetched again when it changes.
const MIC_LEAK_KEY = "showMicLeak";
setState({ showMicLeak: prefs.get(MIC_LEAK_KEY) === "on" });
api.setWordLeaks(getState().showMicLeak === true);
function toggleMicLeak() {
  const on = getState().showMicLeak !== true;
  api.setWordLeaks(on);
  setState({
    showMicLeak: on,
    transcriptSelection: { cursor: -1, anchor: null },
    cutPreview: null,
    collateral: null,
  });
  prefs.set(MIC_LEAK_KEY, on ? "on" : "off");
  showNotice(t(on ? "ui.mic_leak.on" : "ui.mic_leak.off"), "ok");
}

// Workspaces (workspace-model.js): Materiaalit, Editointi, Äänet. Each remembers its own layout
// per user: the side panel shown or hidden and its tab and width, the transcript shown or hidden
// and its height. The workspace a project was left in comes back with its view memory. Before
// workspaces the side panel and the dragged sizes were remembered on their own: they become
// Editointi's start.
settleDefaults(prefs); // new defaults are for new users (layout-defaults.js)
let workspaceLayouts = readLayouts(prefs.getJson(WORKSPACE_LAYOUTS_KEY, null), legacyLayout(prefs));
const currentWorkspace = () => getState().workspace ?? DEFAULT_WORKSPACE;
const currentLayout = () => workspaceLayouts[currentWorkspace()];
function rememberLayout(patch) {
  workspaceLayouts = withLayout(workspaceLayouts, currentWorkspace(), patch);
  prefs.setJson(WORKSPACE_LAYOUTS_KEY, workspaceLayouts);
}

// The side panel can be hidden so the timeline gets the width (sidebar-model.js), applied to the
// editor's data-sidebar in render(). Hiding it while the focus is inside sends the focus to the
// timeline; the commands that need it show it again (app-commands.js).
function setSidebar(shown) {
  rememberLayout({ sidebarShown: shown });
  if (shown === (getState().sidebarShown !== false)) return;
  if (!shown && document.querySelector(".sidebar")?.contains(document.activeElement)) {
    focusPanel("timeline");
  }
  setState({ sidebarShown: shown });
}

// The transcript's height and the side panel's width, dragged by their edges (panel-sizes.js,
// panel-splitters.js), and the transcript shown or hidden: the current workspace's layout.
function applyPanelSizes() {
  const editor = document.querySelector(".editor");
  const layout = currentLayout();
  const style = panelStyle(layout);
  editor.dataset.dock = style.dock;
  editor.dataset.transcript = layout.dockShown ? "shown" : "hidden";
  if (style.dockH) editor.style.setProperty("--dock-h", style.dockH);
  else editor.style.removeProperty("--dock-h");
  for (const name of ["--sidebar-w", "--sidebar-w-min"]) {
    if (style.sidebarW) editor.style.setProperty(name, style.sidebarW);
    else editor.style.removeProperty(name);
  }
}
function setPanelSize(key, share) {
  rememberLayout({ [key]: shareOf(share) });
  applyPanelSizes();
}
function setTranscriptShown(shown) {
  if (!shown && $("panel-transcript").contains(document.activeElement)) focusPanel("timeline");
  rememberLayout({ dockShown: shown });
  setState({ transcriptShown: shown });
  applyPanelSizes();
}

/** Changes only what is shown: the layout the workspace remembers. */
function switchWorkspace(name, { notice = true } = {}) {
  const workspace = workspaceOf(name) ?? DEFAULT_WORKSPACE;
  setState({ workspace });
  const layout = currentLayout();
  setSidebar(layout.sidebarShown);
  setState({ sidebarTab: layout.sidebarTab, transcriptShown: layout.dockShown });
  if (!layout.dockShown && $("panel-transcript").contains(document.activeElement)) {
    focusPanel("timeline");
  }
  applyPanelSizes();
  // Each workspace has its own toolbar (toolbar-prefs.js); the rail exists after the boot's first
  // switch, which takes its layout when it is made.
  toolbarRail?.setLayout(readLayout(prefs, new Set(menuTargets(MENU)), workspace));
  coreLoopPanel?.follow(workspace);
  if (notice) {
    const label = t(`cmd.${WORKSPACE_COMMANDS[workspace]}.short`);
    showNotice(t("ui.workspace.now", { name: label }), "ok");
  }
}
switchWorkspace(DEFAULT_WORKSPACE, { notice: false });
const panelSplitters = createPanelSplitters({
  editor: document.querySelector(".editor"),
  timeline: document.querySelector(".tl-column"),
  dock: $("panel-transcript"),
  sidebar: document.querySelector(".sidebar"),
  t,
  onDock: (share) => setPanelSize("dockHeight", share),
  onSidebar: (share) => setPanelSize("sidebarWidth", share),
});
onLanguageChange(() => panelSplitters.translate());

// The workspace switch under Play: one icon per workspace, the current one named in the caption
// above them ("Työtila: Editointi"; owner 2026-12-17: two rows, not one per workspace).
const workspaceSwitch = $("workspace-switch");
function renderWorkspaceSwitch() {
  workspaceSwitch.setAttribute("aria-label", t("ui.workspace.label"));
  workspaceSwitch.replaceChildren(
    ...WORKSPACES.map((name) => {
      const id = WORKSPACE_COMMANDS[name];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "workspace-option";
      button.dataset.workspace = name;
      button.setAttribute("role", "radio");
      button.setAttribute("aria-label", t(`cmd.${id}.short`));
      const icon = document.createElement("span");
      icon.className = "tab-icon";
      icon.dataset.icon = WORKSPACE_ICONS[name];
      button.append(icon);
      button.title = t(`cmd.${id}.hint`);
      button.addEventListener("click", () => keyboard.registry.run(id));
      return button;
    }),
  );
  markWorkspaceSwitch();
}
function markWorkspaceSwitch() {
  workspaceSwitch.dataset.current = t(`cmd.${WORKSPACE_COMMANDS[currentWorkspace()]}.short`);
  for (const button of workspaceSwitch.querySelectorAll(".workspace-option")) {
    const on = button.dataset.workspace === currentWorkspace();
    button.setAttribute("aria-checked", String(on));
    button.tabIndex = on ? 0 : -1;
  }
}
onLanguageChange(renderWorkspaceSwitch);
// How lanes outside the current operation look (silence-visuals.js): dim, desaturate or both;
// remembered per user. <html data-inactive> lets the track headers follow (style.css).
const INACTIVE_KEY = "inactiveStyle";
function setInactiveStyle(style) {
  const choice = inactiveStyleChoice(style);
  setState({ inactiveStyle: choice });
  document.documentElement.dataset.inactive = choice;
  prefs.set(INACTIVE_KEY, choice);
}
setInactiveStyle(prefs.get(INACTIVE_KEY));

// -- focus mode (WP28, docs/design/FOCUS-MODE.md) ------------------------------------------------
// Shift+F: the current speaker's lanes take the room, the others become 16 px strips drawn
// inactive (focus-layout.js). `focusHeights` is a view layer over the lane heights (lanes.js
// layoutFor), never laneHeights, history or the project. The two switches are remembered per user.
const FOCUS_SHRINK_KEY = "focusShrink";
const FOCUS_HIDE_KEY = "focusHideOthers";
setState({
  focusMode: null,
  focusHeights: null,
  focusShrink: prefs.get(FOCUS_SHRINK_KEY) !== "off",
  focusHideOthers: prefs.get(FOCUS_HIDE_KEY) === "on",
});
let focusFrame = 0;
// A lane must not move under a drag (FOCUS-MODE.md "Drags in progress"): heights wait for release.
let pointerHeld = false;
let focusWaiting = null;
document.addEventListener(
  "pointerdown",
  () => {
    pointerHeld = true;
  },
  true,
);
for (const type of ["pointerup", "pointercancel"]) {
  document.addEventListener(
    type,
    () => {
      pointerHeld = false;
      // After the drag's own pointerup has dropped, so the drop sees the lanes it was over.
      if (focusWaiting) setTimeout(() => focusWaiting && resizeFocus(focusWaiting), 0);
    },
    true,
  );
}
const trackRowHeights = (state) =>
  Object.fromEntries(
    layoutFor(state)
      .rows.filter((row) => row.kind === "track")
      .map((row) => [row.id, row.height]),
  );
function focusTarget(state) {
  if (!state.focusMode || state.focusShrink === false) return null;
  return focusHeights({
    project: state.project,
    focusIds: state.focusMode.ids,
    available: laneArea(),
    busHeight: state.busHeight,
    groupGap: state.groupGap,
    collapsed: state.collapsedBuses,
  });
}
// Ease the lanes to their focus heights (or back): 120 ms, instant while playing or with
// Animation off or reduced motion (focusResizeMs). One rAF loop, so headers and canvas agree.
function resizeFocus({ animate = true } = {}) {
  if (pointerHeld) {
    focusWaiting = { animate };
    return;
  }
  focusWaiting = null;
  cancelAnimationFrame(focusFrame);
  const state = getState();
  const target = focusTarget(state);
  if (JSON.stringify(target) === JSON.stringify(state.focusHeights ?? null)) return;
  const mode = currentMotion();
  const ms = animate ? focusResizeMs(mode, { playing: state.playing }) : 0;
  if (ms === 0) {
    setState({ focusHeights: target });
    return;
  }
  const from = trackRowHeights(state);
  const to = target ?? trackRowHeights({ ...state, focusHeights: null });
  const began = performance.now();
  const step = (now) => {
    const at = (now - began) / ms;
    setState({ focusHeights: at >= 1 ? target : tweenHeights(from, to, at) });
    if (at < 1) focusFrame = requestAnimationFrame(step);
  };
  focusFrame = requestAnimationFrame(step);
}
// Solo follows a focus entered with Alt+Shift+F; leaving puts the old solo set back. Additive
// solo toggles, which the server merges into one undo step.
function soloTo(target) {
  for (const id of soloSteps(getState().project?.tracks ?? [], target)) {
    editor.change({
      op: "solo",
      args: { track_id: id, exclusive: false },
      label: t("ui.edit.label.solo"),
    });
  }
}
function focusNames(state, ids) {
  const wanted = new Set(ids);
  return (state.project?.tracks ?? [])
    .filter((track) => wanted.has(track.id))
    .map((track) => track.name)
    .join(", ");
}
function setFocus(mode, current = null) {
  const state = getState();
  setState({
    focusMode: mode,
    ...(current ? { ...focusTrackPatch(state, current), rangeTracks: new Set() } : {}),
  });
  if (mode.soloBefore !== null) soloTo(mode.ids);
  resizeFocus();
}
function leaveFocus() {
  const { restoreSolo } = stopFocus(getState().focusMode);
  setState({ focusMode: null });
  if (restoreSolo !== null) soloTo(restoreSolo);
  resizeFocus();
  showNotice(t("ui.focus.off"), "ok");
}
function toggleFocus({ solo = false } = {}) {
  const state = getState();
  if (state.focusMode) {
    leaveFocus();
    return;
  }
  const mode = startFocus(state.project?.tracks ?? [], state.focusTrack, { solo });
  if (!mode) {
    showNotice(t("ui.focus.no_track"), "warn");
    return;
  }
  setFocus(mode);
  showNotice(t("ui.focus.on", { names: focusNames(state, mode.ids) }), "ok");
}
// Called from render: the focus follows a track made current elsewhere (a click on a strip),
// and the heights follow the project, the window and the switches. Deferred, so the other
// listeners of this change see the same state.
function focusChanged(state, touched) {
  if (!state.focusMode) {
    if (state.focusHeights && touched("project")) queueMicrotask(() => resizeFocus());
    return;
  }
  const tracks = state.project?.tracks ?? [];
  if (!tracks.some((track) => state.focusMode.ids.includes(track.id))) {
    queueMicrotask(leaveFocus);
    return;
  }
  if (touched("focusTrack")) {
    const ids = followCurrent(tracks, state.focusMode.ids, state.focusTrack);
    if (ids !== state.focusMode.ids) {
      queueMicrotask(() => setFocus({ ...getState().focusMode, ids }));
      return;
    }
  }
  if (touched("project", "collapsedBuses", "busHeight", "groupGap"))
    queueMicrotask(() => resizeFocus({ animate: false }));
  if (touched("focusShrink")) queueMicrotask(() => resizeFocus());
}

// The clipboard preview is turned down to the project's level (WP82): on by default, remembered
// per user. The server does the measuring; this is only the switch.
const CART_TRIM_KEY = "cartTrim";
setState({ cartTrim: cartTrim(prefs.get(CART_TRIM_KEY) ?? 0) });
const CLIPBOARD_LIMIT_KEY = "clipboardLimit";
setState({ clipboardLimit: prefs.get(CLIPBOARD_LIMIT_KEY) !== "off" });
setState({ selectionBar: prefs.get(SELECTION_BAR_KEY) !== "off" });
function toggleClipboardLimit() {
  const on = getState().clipboardLimit === false;
  setState({ clipboardLimit: on });
  prefs.set(CLIPBOARD_LIMIT_KEY, on ? "on" : "off");
  showNotice(t(on ? "ui.clipboard.limit.on" : "ui.clipboard.limit.off"), "ok");
}

// Quick mute length (seconds, Preferences); read by quickMutePlan from the state.
setState({ quickMuteS: normaliseQuickMute(prefs.get(QUICK_MUTE_KEY)) });
function setQuickMuteLength(seconds) {
  const value = normaliseQuickMute(seconds);
  setState({ quickMuteS: value });
  prefs.set(QUICK_MUTE_KEY, value);
}

// Jump back and play (P) length (seconds, Preferences).
setState({ playBeforeS: normalisePlayBefore(prefs.get(PLAY_BEFORE_KEY)) });
function setPlayBeforeLength(seconds) {
  const value = normalisePlayBefore(seconds);
  setState({ playBeforeS: value });
  prefs.set(PLAY_BEFORE_KEY, value);
}

// Set music level: how far under the speech the music's loudest moment goes (dB, Preferences).
setState({ musicUnderDb: normaliseMusicUnder(prefs.get(MUSIC_UNDER_KEY)) });
function setMusicUnder(db) {
  const value = normaliseMusicUnder(db);
  setState({ musicUnderDb: value });
  prefs.set(MUSIC_UNDER_KEY, value);
}

// Preferences > Audio buffer: the choice is remembered here and told to the engine at start.
const BUFFER_KEY = "bufferMode";
const normaliseBuffer = (value) => (["low", "auto", "safe"].includes(value) ? value : "auto");
setState({ bufferMode: normaliseBuffer(prefs.get(BUFFER_KEY)) });
if (getState().bufferMode !== "auto") api.putBuffer(getState().bufferMode).catch(() => {});
function setBufferMode(mode) {
  const value = normaliseBuffer(mode);
  setState({ bufferMode: value });
  prefs.set(BUFFER_KEY, value);
  api.putBuffer(value).catch((error) => showNotice(error.message));
}

const FAST_KEY = "fast";
setState({ fast: fromStored(prefs.getJson(FAST_KEY, null)) });
function changeFast(change) {
  const before = getState().fast;
  const after = change(before);
  if (after.fast === before.fast && after.active === before.active) return;
  setState({ fast: after });
  prefs.setJson(FAST_KEY, after);
  void transport.fastChanged(before, after);
}

// Slow listening (WP26): Shift+J / Shift+L play slowed down while the key is held. Ignored while
// anything is playing (it never disturbs a run). Tape-style: the pitch follows the speed.
const SLOW_KEY = "slowSpeed";
setState({ slowSpeed: normaliseSlow(prefs.get(SLOW_KEY)) });
const slowHold = createSlowHold({
  canStart: () => Boolean(getState().project) && !getState().playing,
  start: (direction) => void transport.slowStart(slowSpeed(direction, getState().slowSpeed)),
  stop: () => void transport.slowStop(),
});
let slowTimer = null;
function slowListen(direction, event) {
  if (event?.type === "keydown") {
    slowHold.press(direction, event.code);
    return;
  }
  // From a menu or the palette there is no key to hold: listen for one second.
  clearTimeout(slowTimer);
  slowHold.press(direction, "menu");
  slowTimer = setTimeout(() => slowHold.cancel(), 1000);
}
function setSlowSpeed(speed) {
  setState({ slowSpeed: speed });
  prefs.set(SLOW_KEY, speed);
  const id = String(Math.round(speed * 100)).padStart(3, "0");
  showNotice(t("ui.slow.now", { speed: t(`cmd.transport.slow_speed_${id}`) }), "ok");
}

const syncReview = createSyncReview({
  t,
  getState,
  refresh,
  notice: (message, options) => showNotice(message, "ok", options),
});

const actions = {
  automaticSync: () => void syncReview.open(),
  slowListen,
  slowRelease: (code) => slowHold.release(code),
  slowCancel: () => slowHold.cancel(),
  setSlowSpeed,
  slowInfo: () => showNotice(t("ui.slow.info"), "ok"),
  togglePlay: () => void transport.toggle(),
  playFrom: (frame) => void transport.play(frame),
  playRequest: (request) => {
    if (request) void transport.preview(request.at, request.until, request.skip);
  },
  shuttle: (key) => void transport.press(key),
  toggleLoop: () => setState({ loop: !getState().loop }),
  // Alt+Space: loop the marked range (else the selected clips) from its start; again stops.
  loopSelection: () => {
    const state = getState();
    if (state.playing) return void transport.toggle();
    const range = rangeAvailable(state);
    if (!range) return;
    setState({ loop: true });
    void transport.play(range.start);
  },
  toggleRenderListen: () =>
    void (getState().render?.listening === true ? setRenderListen(false) : playMix()),
  previewMix: () => void mixPreview.press(),
  toggleDragMode: () => toggleDragMode(),
  toggleWheelMode: () => toggleWheelMode(),
  toggleClipWords: () => toggleClipWords(),
  toggleMicLeak: () => toggleMicLeak(),
  toggleFollow: () => followEvent({ type: "toggle" }),
  showPlayhead: () => followEvent({ type: "show" }),
  toggleFocus: (options) => toggleFocus(options),
  setFocus: (mode, current) => setFocus(mode, current),
  toggleFocusShrink() {
    const on = getState().focusShrink === false;
    setState({ focusShrink: on });
    prefs.set(FOCUS_SHRINK_KEY, on ? "on" : "off");
    showNotice(t(on ? "ui.focus.shrink_on" : "ui.focus.shrink_off"), "ok");
  },
  toggleFocusHideOthers() {
    const on = getState().focusHideOthers !== true;
    setState({ focusHideOthers: on });
    prefs.set(FOCUS_HIDE_KEY, on ? "on" : "off");
    showNotice(t(on ? "ui.focus.hide_on" : "ui.focus.hide_off"), "ok");
  },
  switchWorkspace: (name) => switchWorkspace(name),
  toggleSelectionBar() {
    const on = getState().selectionBar === false;
    prefs.set(SELECTION_BAR_KEY, on ? "on" : "off");
    setState({ selectionBar: on });
    showNotice(t(on ? "ui.selbar.on" : "ui.selbar.off"), "ok");
  },
  toggleTranscript() {
    const shown = getState().transcriptShown === false;
    setTranscriptShown(shown);
    if (shown) focusPanel("transcript");
    showNotice(t(shown ? "ui.transcript.on" : "ui.transcript.off"), "ok");
  },
  toggleSidebar() {
    const shown = toggleSidebar(getState().sidebarShown !== false);
    setSidebar(shown);
    showNotice(t(shown ? "ui.sidebar.on" : "ui.sidebar.off"), "ok");
  },
  // The toolbar rail (WP86): the user's own choices, remembered; none of them moves a button.
  toggleToolbar() {
    const visible = getState().toolbarVisible === false;
    writeVisible(prefs, visible);
    toolbarRail.setVisible(visible);
    setState({ toolbarVisible: visible });
  },
  toggleToolbarLabels() {
    const mode = otherMode(getState().toolbarMode);
    writeMode(prefs, mode);
    toolbarRail.setMode(mode);
    setState({ toolbarMode: mode });
  },
  addToolbarButton() {
    toolbarPicker.open();
  },
  async resetToolbar() {
    // The buttons are the user's own arrangement: ask before putting the default ones back.
    const sure = await confirmDialog.ask({
      title: t("ui.toolbar.reset_title"),
      body: t("ui.toolbar.reset_body"),
      confirm: t("ui.toolbar.reset_confirm"),
      cancel: t("ui.toolbar.reset_cancel"),
    });
    if (!sure) return;
    writeLayout(prefs, resetLayout(currentWorkspace()), currentWorkspace());
    toolbarRail.setLayout(resetLayout(currentWorkspace()));
    showNotice(t("ui.toolbar.reset_done"), "ok");
  },
  setInactiveStyle: (style) => setInactiveStyle(style),
  toggleClipboardLimit: () => toggleClipboardLimit(),
  fastListening: () => changeFast(toggleFast),
  fastNudge: (direction) => changeFast(direction > 0 ? fastUp : fastDown),
  fastReset: () => changeFast(resetFast),
  fastSet: (value) => changeFast((state) => setFast(state, value)),
  goHome() {
    const active = document.activeElement;
    const state = getState();
    // One layer per press (escape.js); the timeline has the focus afterwards, whatever the layer.
    runEscape(
      {
        inTextField: isTextField(active),
        selection: state.selection,
        rangeTracks: state.rangeTracks,
        inPoint: state.inPoint,
        outPoint: state.outPoint,
        timeArea: state.timeArea,
        trackSelection: state.trackSelection,
        rangeMode: state.rangeMode,
        focusMode: state.focusMode,
        // The Auto-Silence preview goes first, from any panel (owner, 2026-10-22); no question asked.
        silencePreview: Boolean(silencePanel?.isOpen()),
        previewBar: Boolean(state.previewBar),
      },
      {
        closePreview: () => void mixPreview.close(),
        blur: () => active.blur(),
        discardPreview: () => silencePanel.close(),
        clearTracks: () => setState(clearTrackSelection()),
        // Clear the clip selection, the range and the in and out marks (owner, 2026-10-18).
        clearMarks: () =>
          setState({
            selection: new Set(),
            rangeTracks: new Set(),
            inPoint: null,
            outPoint: null,
            timeArea: null,
          }),
        leaveFocus: () => leaveFocus(),
        focusTimeline: () => focusPanel("timeline"),
      },
    );
  },
  showSideTab: (name) => focusPanel(name),
  cyclePanel: (direction) => focusPanel(nextPanel(getState().panel, direction)),
  zoomStep(direction) {
    const state = getState();
    const levels = viewLevels();
    const next = View.stepZoom(state.zoom, levels, direction);
    if (next === state.zoom) return;
    markPaused();
    setView(View.zoomAt(state, anchorFrame(), next, bounds()), { whole: next === levels[0].zoom });
  },
  toggleView() {
    const state = getState();
    const levels = viewLevels();
    const result = View.toggleView(
      views,
      { zoom: state.zoom, scroll: state.scroll },
      {
        anchorFrame: anchorFrame(),
        width: width(),
        levels,
        totalFrames: viewEnd(),
      },
    );
    views = result.views;
    markPaused();
    setView(result, { whole: result.views.current === "wide" && result.zoom === levels[0].zoom });
  },
  fitView() {
    if (!getState().project) return;
    markPaused();
    fitWholeEdit();
    history = View.visitView(history, { zoom: getState().zoom, scroll: getState().scroll });
  },
  fitSelection() {
    const state = getState();
    if (!state.project) return;
    const target = View.fitTarget(state);
    if (target.end <= target.start) return;
    markPaused();
    if (target.start === 0 && target.end === totalFrames()) fitWholeEdit();
    else setView(View.fitRange({ ...target, width: width() }));
    history = View.visitView(history, { zoom: getState().zoom, scroll: getState().scroll });
  },
  /** View > Break paragraphs at pauses over: remembered per user, applied at once. */
  /** View > Language: stored on the server (its messages follow), applied here at once. */
  async setLanguageChoice(choice) {
    try {
      await api.putLanguage(choice);
    } catch (error) {
      showNotice(t("ui.language.failed", { error: error.message }));
      return;
    }
    setState({ languageChoice: choice });
    try {
      await setLanguage(choice === "auto" ? detectLanguage() : choice);
    } catch (error) {
      showError(error);
    }
  },
  /** Help > Offer test versions too: kept on the server, read by Sparkle at its next check. */
  async setTestUpdates(on) {
    if (typeof globalThis.pywebview?.api?.check_updates !== "function") {
      showNotice(t("ui.update.desktop_only"));
      return;
    }
    setState({ testUpdates: on }); // at once: Preferences reads it back before the answer
    try {
      await api.putUpdateChannel(on);
      showNotice(t(on ? "ui.update.test.on" : "ui.update.test.off"), "ok");
    } catch (error) {
      setState({ testUpdates: !on });
      showError(error);
    }
  },
  /** Help > Log level: kept on the server (applies at once, and next start). */
  async setLogLevel(level) {
    try {
      const answer = await api.putLogLevel(level);
      setState({ logLevel: answer.level });
      showNotice(t("ui.loglevel.now", { level: answer.level }), "ok");
    } catch (error) {
      showError(error);
    }
  },
  setPauseBreak(choice) {
    const id = pauseChoiceId(choice);
    prefs.set(PAUSE_BREAK_KEY, id);
    setState({ pauseBreak: id });
  },
  tabStop: (direction, options) => void tabStop(direction, options),
  /** Alt+Tab (Shift+T): word, edge or sound scope, remembered per user, named in a notice. */
  cycleTabScope() {
    const scope = cycleScope(tabScope());
    prefs.set(TAB_SCOPE_KEY, scope);
    showNotice(t(`ui.tab_scope.${scope}`), "ok");
    keyboard.refresh();
  },
  fitTracks: () => fitAllTracks(),
  // Through the headers column, whose scroll event sets scrollY (as the scroll bar does).
  pageLanes(dir) {
    $("track-headers").scrollTop = pageLanes({
      contentHeight: layoutFor(getState()).height,
      viewHeight: laneArea(),
      scrollY: getState().scrollY,
      dir,
    });
  },
  toggleAutoFitTracks() {
    const on = !getState().autoFitTracks;
    lastFitKey = "";
    setState({ autoFitTracks: on });
    showNotice(t(on ? "ui.view.auto_fit_on" : "ui.view.auto_fit_off"), "ok");
  },
  viewBack: () => stepHistory(View.backView),
  resetRememberedView() {
    fitWholeEdit();
    setState({
      laneHeight: clampLaneHeight(tokenPx("--lane-h")),
      laneHeights: {},
      autoFitTracks: false,
      collapsedBuses: new Set(),
      waveformMode: "half",
      followMode: "continuous",
      sidebarTab: currentLayout().sidebarTab,
      inPoint: null,
      outPoint: null,
    });
    viewSaver.touch(currentRecord);
    viewSaver.flush();
    showNotice(t("ui.view.reset_remembered_done"), "ok");
  },
  viewForward: () => stepHistory(View.forwardView),
};

function stepHistory(step) {
  const result = step(history);
  if (!result.view) return;
  history = result.history;
  markPaused();
  setView(result.view, { record: false });
}

// Mod + wheel and pinch zoom continuously, then settle on a level when released
// within 8 % of one.
function settle() {
  const state = getState();
  const levels = viewLevels();
  const snapped = View.snapZoom(state.zoom, levels);
  if (snapped !== state.zoom) {
    setView(View.zoomAt(state, wheelAnchor, snapped, bounds()), {
      whole: snapped === levels[0].zoom,
    });
  } else {
    history = View.visitView(history, { zoom: state.zoom, scroll: state.scroll });
  }
}

function onWheel(intent, x) {
  const state = getState();
  if (intent.kind === "scroll") {
    if (intent.dx) {
      const scroll = View.clampScroll(
        state.scroll + intent.dx * state.zoom,
        state.zoom,
        width(),
        viewEnd(),
      );
      // Detach Follow first: the scroll below would otherwise be pulled back to the playhead.
      markPaused();
      setState({ scroll });
    }
    if (intent.dy) $("track-headers").scrollTop += intent.dy;
  } else if (intent.kind === "zoom") {
    const levels = viewLevels();
    const next = Math.min(levels[0].zoom, Math.max(View.SAMPLE_ZOOM, state.zoom * intent.factor));
    wheelAnchor = xToFrame(x, state.scroll, state.zoom);
    markPaused();
    setView(View.zoomAt(state, wheelAnchor, next, bounds()), { record: false });
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  } else if (intent.kind === "waveform") {
    let gain = Math.min(
      WAVEFORM_GAIN.max,
      Math.max(WAVEFORM_GAIN.min, state.waveformGain * intent.factor),
    );
    if (Math.abs(gain - 1) < WAVEFORM_GAIN.snap) gain = 1;
    setState({ waveformGain: gain });
  }
}

// -- the gate (WP44) ------------------------------------------------------------------

// "Open this stretch": one remove_gate_range edit, one undo step. `gate` is a
// hit ({ trackId, range }); without one, the closed stretch under the play
// cursor on the current track. The keymap binds GATE_OPEN_COMMAND to this.
function openGateStretch(gate) {
  const state = getState();
  const target =
    gate ??
    implicitPortionTarget(state.project, state.focusTrack, state.playhead) ??
    stretchAt(state.project, state.focusTrack, state.playhead, state.zoom);
  if (!target || target.closed === false) return;
  const at = target.implicit ? Math.floor((target.range[0] + target.range[1]) / 2) : null;
  const sourceClip = target.implicit
    ? state.project?.tracks
        ?.find((item) => item.id === target.trackId)
        ?.clips.find((item) => item.id === target.clipId)
    : null;
  editor.change({
    ...openStretchEdit(target, target.range),
    label: t("ui.gate.open_stretch"),
    done: (response) => {
      if (at === null) {
        if (target.implicit) setState({ implicitRangeTarget: null });
        return;
      }
      const id = openedRegionClip(
        response.project,
        target.trackId,
        at,
        sourceClip,
        state.project?.tracks?.find((item) => item.id === target.trackId)?.gate,
      );
      setState({ ...(id ? { selection: new Set([id]) } : {}), implicitRangeTarget: null });
    },
  });
}
// "Keep the mic open under the selected clips": a clip property (Clip.ungated), one edit. It
// toggles: when every selected clip is already open it lets them be gated again.
function openGateUnderClips() {
  const state = getState();
  if (state.selection.size === 0) return;
  editor.change(underClipsEdit(state.project, [...state.selection], t));
}
// "Use the processed version": the one selected clip switches between its source and its
// voice-chain variant (inspector.js processedEdit, shared with the Inspector checkbox).
function toggleProcessed() {
  const edit = processedEdit(getState(), t);
  if (edit) editor.change(edit);
}
// Command registry for the keyboard layer: id -> function.
export const commands = { [GATE_OPEN_COMMAND]: () => openGateStretch() };

// The marks a cut used up come back on Undo (range-memory.js).
let rangeMemory = null;

// -- pointer on the timeline ------------------------------------------------------

function onPointerDown(hit, event, { noSeek = false } = {}) {
  // The click rule lives in lanes.js pointerIntent (tested): anywhere in the
  // lane area sets the play cursor, a clip is also selected, Shift only toggles.
  const mod = heldFromEvent(event, detectPlatform()).mod;
  const additive = event.shiftKey || mod;
  const intent = pointerIntent(hit, { shift: event.shiftKey, mod, alt: event.altKey });
  if (!intent) return;
  const state = getState();
  // Cmd/Ctrl on a clip edge starts "trim only this clip", not an additive pick: the press
  // leaves the selection and the play cursor as they are (the least surprising: nothing
  // changes until the drag does). Cmd+Alt on an edge keeps its "select from here" meaning.
  if (
    hit.clip &&
    hit.edge &&
    hit.row?.kind === "track" &&
    edgePressKeepsSelection({ mod, alt: event.altKey })
  ) {
    setState({ panel: "timeline" });
    return;
  }
  const patch = {
    panel: "timeline",
    rangeTracks: new Set(),
    // A click on a lane or clip ends the painted time area (#352); Shift/Cmd picks keep it.
    ...(additive ? {} : { timeArea: null }),
    implicitRangeTarget: hit.gate?.implicit
      ? {
          trackId: hit.gate.trackId,
          clipId: hit.gate.clipId,
          range: hit.gate.range,
          implicit: true,
        }
      : null,
  };
  if (hit.row?.kind === "track" && !additive) {
    // A lane or clip click makes the track current but leaves the range scope on all tracks
    // (range-scope.js laneClickFocus); only a header click narrows it.
    Object.assign(patch, laneClickFocus(state, hit.row.id));
    // The range's tracks (Select > Range on all tracks) end with a click elsewhere.
    patch.rangeTracks = new Set();
  } else if (hit.row?.kind === "bus" && !additive) patch.focusBus = hit.row.id;
  // A narration placeholder is picked like a clip (WP43): one at a time, never with a clip.
  if (!additive)
    patch.placeholderSelected = hit.placeholder && !hit.clip ? hit.placeholder.id : null;
  if (mod && event.altKey && hit.clip && hit.row?.kind === "track" && hit.gate?.range) {
    // Cmd+Alt+click inside an Auto-Silence portion: its nearest border counts as a clip border.
    // The clicked track's clip is split there (one undo step), then everything that starts from
    // there on is selected, on all tracks (owner, 2026-11-29). Owner 2026-12-14: the other
    // tracks are never cut; a clip of theirs that crosses the border stays whole and unselected.
    const at = nearestBorder(hit.gate.range, hit.frame);
    const crossing = clipsCrossing(state.project, at, { track: hit.row.id });
    const pick = () => expandGroups(getState().project, startingFrom(getState().project, at));
    if (crossing.length === 0) patch.selection = pick();
    else {
      editor.change({
        op: "split_clips",
        args: { at, clip_ids: crossing },
        label: t("ui.edit.label.split"),
        provisional: (project) => splitClipsProvisional(project, at, crossing),
        // The server's answer carries its own ids: pick again from the project it sent.
        done: () => setState({ selection: pick() }),
      });
      // The split shows at once (provisional): select from the screen's project now.
      patch.selection = pick();
    }
    noteCoreLoop("select.forward_all_tracks_from_clips");
  } else if (mod && event.altKey && hit.clip && hit.row?.kind === "track") {
    // Cmd+Alt+click (Hindenburg): this clip and every clip after it, on all tracks.
    patch.selection = expandGroups(state.project, forwardFromClip(state.project, hit.clip.id));
    noteCoreLoop("select.forward_all_tracks_from_clips");
  } else if (mod && event.shiftKey && !event.altKey && hit.clip && hit.row?.kind === "track") {
    // Shift+Cmd+click (owner, 2026-11-30): this clip and every clip after it on its own track.
    patch.selection = expandGroups(
      state.project,
      forwardFromClips(state.project, new Set([hit.clip.id])),
    );
  } else if (event.shiftKey && hit.row?.kind === "bus" && hit.row.collapsed) {
    // Shift+click on a folded bus: add the member clips under the pointer to the selection.
    const selection = new Set(state.selection);
    for (const id of memberClipsAt(state.project, hit.row.id, hit.frame)) selection.add(id);
    patch.selection = expandGroups(state.project, selection);
  } else if (intent.selection === "replace")
    patch.selection = expandGroups(state.project, [intent.clip.id]);
  else if (intent.selection === "clear") patch.selection = new Set();
  else if (intent.selection === "toggle")
    patch.selection = toggleGroupSelection(state.project, state.selection, intent.clip.id);
  // A click that picked clips ticks the onboarding card's click-select row.
  if (patch.selection?.size) noteCoreLoop("timeline.click_select");
  setState(patch);
  // A click on the playhead handle or line puts Follow back on; it is in view, so the view
  // does not move. A click merely near its time does not (follow-model.js).
  if (
    state.followPaused &&
    hit.frame != null &&
    onHandle({ playhead: playheadNow(state), frame: hit.frame, zoom: state.zoom })
  )
    followEvent({ type: "handle" });
  if (intent.seek !== null && !noSeek) void transport.seek(intent.seek);
}

// A dragged range (WP6) is the in and out marks, so every edit that acts on marks acts on
// it. The edit plans take one track (the focus track), so the lanes covered are kept in
// `rangeTracks` for when they take a set. Released with Alt held it is the clips the drag
// touched (`selection`), the marks at their span and their tracks.
function onRangeDragged({ start, end, tracks, trackId, selection }) {
  // Released with Alt held the drag was a marquee: the onboarding card's marquee row ticks.
  // Otherwise it painted the range (empty-space or Shift drag): the page-1 range row ticks.
  if (selection) noteCoreLoop("timeline.marquee_select");
  else noteCoreLoop("timeline.range_paint");
  // A drag never sets In/Out (#352): the marquee selects clips, anything else paints a time area.
  setState({
    ...(selection
      ? { selection, timeArea: null }
      : { timeArea: { start, end, tracks: new Set(tracks) } }),
    rangeTracks: new Set(tracks),
    focusTrack: trackId,
    focusBus: null,
  });
}

// -- keyboard focus ------------------------------------------------------------------

const panelElements = {
  timeline: $("timeline"),
  transcript: $("panel-transcript"),
  inspector: $("panel-inspector"),
  candidates: $("panel-candidates"),
  clipboard: $("panel-clipboard"),
  markers: $("panel-markers"),
  history: $("panel-history"),
  material: $("panel-material"),
};
const SIDEBAR_TABS = ["inspector", "history", "markers", "clipboard", "material", "candidates"];

function focusPanel(name) {
  // A sidebar tab that is not showing must show before it can take the focus.
  if (SIDEBAR_TABS.includes(name)) {
    setSidebar(true);
    setState({ sidebarTab: name });
    rememberLayout({ sidebarTab: name });
    $(`tab-${name}`).scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  // The transcript hidden in this workspace shows again when something needs it.
  if (name === "transcript" && getState().transcriptShown === false) setTranscriptShown(true);
  panelElements[name].focus();
  setState({ panel: name });
}

document.addEventListener("focusin", (event) => {
  const panel = event.target.closest?.("[data-panel]")?.dataset.panel;
  if (panel && panel !== getState().panel) setState({ panel });
});

$("side-close").addEventListener("click", () => actions.toggleSidebar());
$("side-toggle").addEventListener("click", () => actions.toggleSidebar());
for (const tab of document.querySelectorAll(".side-tab")) {
  tab.addEventListener("click", () => focusPanel(tab.dataset.tab));
  tab.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next =
      SIDEBAR_TABS[
        (SIDEBAR_TABS.indexOf(tab.dataset.tab) + step + SIDEBAR_TABS.length) % SIDEBAR_TABS.length
      ];
    setState({ sidebarTab: next });
    rememberLayout({ sidebarTab: next });
    $(`tab-${next}`).focus();
  });
}

/** Download a file the server builds (subtitles, transcript text); -> its name, or null. */
async function downloadFile(path, fallback) {
  try {
    const { blob, disposition } = await api.download(path);
    const name = filenameFromDisposition(disposition, fallback);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return name;
  } catch (error) {
    showError(error);
    return null;
  }
}

// The transcript dock (WP7): paragraphs per speaker turn, following the playback.
const transcriptRerunConfirm = createTranscriptRerunConfirm({ t });
const confirmDialog = createConfirmDialog({ t });
const transcript = createTranscript({
  root: $("panel-transcript"),
  getState,
  setState,
  api,
  actions: {
    seek: (frame) => void transport.seek(frame),
    jump: jumpTo,
    showError,
    notice: (text, kind) => showNotice(text, kind),
    applyResponse: apply,
    run: (id) => keyboard.registry.run(id, null, getState()),
    contextMenu: (event) => showPanelMenu("transcript", event),
    transcribeColab: (ids, options) => transcribeOnColab(ids, options),
    transcribeLocal: (ids, options) => transcribeLocalOrColab(ids, options),
    colabAuthStatus: () => api.colabSignin(),
    confirmRerun: (name) => transcriptRerunConfirm.ask(name),
    ensureLocalModel: () => orukeetDialogFor().ensure(),
    openTranscriptionJobs:
      typeof globalThis.pywebview?.api?.open_transcription_jobs === "function"
        ? async () => {
            const opened = await globalThis.pywebview.api.open_transcription_jobs();
            if (!opened) showNotice(t("ui.transcript.job_files_unavailable"), "warn");
          }
        : null,
    // The tracks a range edit acts on (all, the painted lanes, or the selected ones); null
    // with a notice when "selected tracks" is on and none is selected, as for X.
    scopeTracks: () => {
      const scope = resolveScope(getState());
      if (scope.none) {
        showNotice(t("ui.scope.none_selected"), "warn");
        return null;
      }
      return scope.tracks;
    },
  },
});

// Tab and Shift+Tab (WP19i): what the playhead jumps to. The scope (word, edge, sound) is
// remembered per user; until the user picks one it follows the project: words when there is
// a transcript, else clip borders. An old remembered "transient" or "both" is migrated.
// A new key: the old one may hold a "word" chosen before edges became the default.
const TAB_SCOPE_KEY = "tabScope";
const tabScope = () => scopeChoice(prefs.get(TAB_SCOPE_KEY), getState().words.length > 0);

// The whole keyboard layer: keymap, palette, cheat sheet, menu bar, hints (shell-keys.js).
// Esc and Enter in modal dialogs (dialog-keys.js): before the keymap sees the key.

installDialogKeys(window);

let nameDialog = null;
const keyboard = setupKeyboard({
  actions,
  getCoreLoop: () => coreLoop,
  getTabScope: () => tabScope(),
  prefs,
  t,
  notify: showNotice,
  onLanguageChange,
  // Help search (WP75) lists matching help topics and opens one on a click; `help` is made below.
  help: {
    topics: () => help.topics(),
    load: () => help.load(),
    open: (id) => void help.openTopic(id),
  },
  // The Help button shows the key help has now, F1 or the user's own.
  onRefresh(entries) {
    alwaysBar?.update();
    selectionBar?.update();
    toolbarRail?.update();
    const button = $("help-button");
    const platform = detectPlatform();
    const keys = shortcutsFor(HELP_COMMAND, entries);
    const aria = (combo) => combo.replace(/\bMod\b/, platform === "mac" ? "Meta" : "Control");
    button.setAttribute("aria-keyshortcuts", keys.map(aria).join(" "));
    button.title = keys.map((combo) => formatCombo(combo, platform)).join(" ");
    tabKeyEntries = entries;
    translate();
    // A keymap import or reset repaints the core-loop card's key chips while it is open.
    refreshCoreLoopPanel();
  },
  app: {
    getState,
    patch: setState,
    openHelp: () => void help.open(),
    openWhatsNew: (after) => openWhatsNew(after),
    openCoreLoop: () => openCoreLoop(),
    restartCoreLoop: () => restartCoreLoop(),
    revealSidebar: () => setSidebar(true),
    undo: () => undo(),
    redo: () => redo(),
    restoreStep: () => restoreStep(getState().historySelected),
    renameVersion() {
      focusPanel("history");
      if (!historyPanel.startRename()) showNotice(t("ui.history.rename_none"), "ok");
    },
    toggleSavedVersions() {
      focusPanel("history");
      historyPanel.toggleSavedOnly();
    },
    async goToRestorePoint() {
      focusPanel("history");
      if (!(await historyPanel.goToRestorePoint())) showNotice(t("ui.history.goto_none"), "ok");
    },
    openHistorySaved() {
      focusPanel("history");
      historyPanel.showSavedVersions();
    },
    expandHistoryGroups() {
      focusPanel("history");
      historyPanel.expandAll();
    },
    openPartVersions: () => {
      const range = partRange(getState());
      if (range) void partVersionsDialog.open(range, getState().project.rate);
    },
    openHistory: () => focusPanel("history"),
    edit: (change) => editor.change(change),
    toast: (text, options) => showNotice(text, "ok", options),
    focusTimeline: () => focusPanel("timeline"),
    copy: (body) => copyToClipboard(body),
    sendToWindow: (entry) => sendToOtherWindow(entry),
    refreshClipboard: () => void refreshClipboard(),
    clearOldClipboard: (keep) => clearOldClipboard(keep),
    shareClipboard: (id, on) => shareClipboardEntry(id, on),
    setCartSlot: (id, slot) => clipboardAction(() => api.setClipboardCart(id, slot))(),
    moveClipboard: (id, before) => clipboardAction(() => api.moveClipboardEntry(id, before))(),
    seriesShelf: (id, on) => seriesShelfEntry(id, on),
    showClipboard: (view) => showClipboard(view),
    openClipboardProject: () => void openClipboardProject(),
    rememberRange: () => {
      const { head, inPoint, outPoint, rangeTracks } = getState();
      rangeMemory = rememberRange(head, { inPoint, outPoint, rangeTracks });
    },
    previewClipboard: (id) =>
      cartQueue(() => {
        if (getState().clipboardPlaying?.id === id) {
          return api
            .stopClipboardPreview()
            .then(() => {
              setState({ clipboardPlaying: null });
              return null;
            })
            .catch(showError);
        }
        return api
          .previewClipboardEntry(id, getState().clipboardLimit !== false, getState().cartTrim ?? 0)
          .then((answer) => {
            // Played during a take: it is put on the timeline where it was played (cart track).
            if (answer?.cart) {
              activeCartIds = answer.cart.clip_ids;
              apply(answer);
            }
            // How far the preview was turned down, for the hint beside the entry.
            setState({ clipboardLevel: { id, db: answer?.attenuation_db ?? 0 } });
            if (answer?.started) {
              startClipboardPreview(id, answer.seq ?? null);
              if (!getState().clipboardPlaying) finishCartPlay();
            }
            return answer;
          })
          .catch((error) => {
            showError(error);
            return null;
          });
      }),
    now: () => performance.now(),
    chooseMedia: () => chooseMedia(),
    importSession: () => void importSession(),
    // The transcript's X: cut the words' stretch on every track.
    cutWords: (indices) => {
      const scope = resolveScope(getState());
      if (scope.none) {
        showNotice(t("ui.scope.none_selected"), "warn");
        return Promise.resolve(false);
      }
      // The positions count the mic-leak copies while they are shown.
      const leaks = getState().wordsShowMicLeak === true;
      return api
        .command("cut_words", { indices, track_ids: scope.tracks, leaks })
        .then((response) => {
          apply(response);
          return true;
        })
        .catch((error) => {
          showError(error);
          return false;
        });
    },
    correct: () => transcript.startCorrect(),
    openFind: (options) => {
      focusPanel("transcript");
      transcript.openFind(options);
    },
    // Match loudness measures for seconds; the answer carries the report.
    matchLoudness: (clipIds, target) =>
      api
        .command("match_loudness", { clip_ids: clipIds, target_lufs: target })
        .then((response) => {
          apply(response);
          return response.match_report;
        })
        .catch((error) => {
          showError(error);
          return null;
        }),
    // A plain server command (save_backup, save_checkpoint): the answer, or null after
    // showing the error (a read-only project says who has it open).
    command: (name, args) =>
      api.command(name, args).catch((error) => {
        showError(error);
        return null;
      }),
    syncCommand: (name, args) => syncCommand(name, args),
    syncPreview: (name, args) => syncPreview(name, args),
    confirmSync: (preview) => confirmSync(preview),
    confirmEnabled: () => getState().confirmSync !== false,
    toggleConfirmSync: () => toggleConfirmSync(),
    showDriftEnabled: () => getState().showSyncDrift === true,
    toggleShowSyncDrift: () => toggleShowSyncDrift(),
    notice: (text) => showNotice(text, "ok"),
    clock: () => new Date(),
    // Shift+Mod+S: the dialog for a saved version's name; null when cancelled.
    askName: (suggestion) => {
      nameDialog ??= createNameDialog({ t });
      return nameDialog.ask(suggestion);
    },
    // A version saved on the step on screen moves no head: the History list is fetched again.
    refreshHistory: () => historyPanel.refresh(),
    // The toast's Rename button: History shows the version with its name field open.
    renameSaved(node) {
      focusPanel("history");
      historyPanel.startRename(node);
    },
    openEarlierVersion: () => actions.openHistorySaved(),
    // A save is also where the user left off: the flag moves here and resume.json is
    // written at once (flushView sends the record marked "now").
    markLeftOff() {
      setState({ leftOff: leftOffHere(getState().playhead, new Date()) });
      flushView();
    },
    download: (path, fallback) => downloadFile(path, fallback),
    promptText: (request) => placeholderEditor.prompt(request),
    takeFor: (id) => void takeForPlaceholder(id),
    exportRegions: () => exportRegions(),
    automix: () => void openAutomix(),
    automixLog: () => void openAutomixLog(),
    setUpEarshot: () => void earshotSetup.run(),
    openStatistics: () => void openStatistics(),
    openMusicReport: () => void openMusicReport(),
    openPerformanceReport: () => void openPerformanceReport(),
    openLocateMedia: () => void openLocateMedia(),
    relinkClipMedia: () => void relinkClipMedia(),
    openSendCopy: () => void openSendCopy(),
    openSeries: () => void openSeries(),
    seriesSave: () => void seriesSave(),
    seriesApply: () => void seriesApply(),
    newEpisode: () => void openNewEpisode(),
    seriesMusicAdd: () => void seriesMusicAdd(),
    seriesMusicPlace: () => void seriesMusicPlace(),
    seriesMusicClipboard: () => void seriesMusicClipboard(),
    openRecord: () => void recordView.open(),
    recordingFrame: () => recordView.liveFrame(),
    playheadFrame: () => playheadNow(),
    cycleStopMode: () => cycleStopMode(),
    cyclePreroll: () => cyclePreroll(),
    toggleLiveTranscript: () => toggleLiveTranscript(),
    autoSilence: () => void autoSilence(),
    openSilenceOptions: () => openSilenceOptions(),
    // Calculate Auto-Silence values from the selection: the panel, learning first.
    learnSilence: () => openSilenceOptions({ clipIds: [...getState().selection] }),
    openMusicLevel: () => openMusicLevel(),
    openBlockLevel: () => openBlockLevel(),
    duckMusic: () => void duckMusic(),
    openAllGates: () => void openAllGates(),
    openGateUnderClips: () => openGateUnderClips(),
    toggleProcessed: () => toggleProcessed(),
    duckMicrophones: () => void duckMicrophones(),
    transcribeTrack: (backend) => void transcribeTrack(backend),
    transcribeOrukeet: () => void transcribeTrack("local", "orukeet"),
    // Transcribe every recording on any track (music-only ones stay untouched).
    transcribeAll: (backend = "local") => void transcribeAll(backend),
    transcribeAllOrukeet: () => void transcribeAll("local", "orukeet"),
    transcribeTinyasr: () => void transcribeTrack("local", "tinyasr"),
    transcribeAllTinyasr: () => void transcribeAll("local", "tinyasr"),
    restartTranscriptions: () => void restartTranscriptions(),
    openColabSettings: () => void colabDialogsFor().openSettings(),
    openOrukeetSetup: () => void orukeetDialogFor().open().catch(showError),
    openColabSignin: () => void colabDialogsFor().signIn(),
    exportTracks: (format, options) => exportTracks(format, options),
    exportMix: (format, options) => exportMix(format, options),
    exportQuick: (force) => exportQuick(force),
    exportFormats: () => exportFormatIds,
    openExportDialog: (what) => openExportDialog(what),
    newProject: () => void newProject(),
    openProject: () => void openProject(),
    closeProject: () => void closeProject(),
    openPreferences: () => openPreferences(),
    minimise: () => void minimise(),
    checkUpdates: () => void checkUpdates(),
    openRecent: (path) => void openRecent(path),
    clearRecent: () => void clearRecent(),
    removeMissingRecents: () => void removeMissingRecents(),
    focusName: () => {
      focusPanel("inspector");
      inspector.focusName();
    },
    editTime: () => clock.open(),
    copyTime: () => void clock.copy(),
    openGateStretch: () => openGateStretch(),
    selectCandidate: (row) => selectCandidate(row),
    findCandidates: () => void findCandidates(),
    findUhms: () => void uhmSearch.run(),
    applyCandidate: (id, mode) => void applyCandidate(id, mode),
    keepCandidate: (id) => void keepCandidate(id),
    markCandidate: (start, end, track) => void markCandidate(start, end, track),
    previewCandidate: (row) => void previewCandidate(row),
    seek: (frame) => void transport.seek(frame),
    // A transport jump (Home, End, a marker, in/out): re-engages Follow and shows the target.
    jump: jumpTo,
    totalFrames,
  },
});
// A focused button would otherwise also "click" on the key release.
document.addEventListener("keyup", (event) => {
  if (event.code === "Space" && !isTextField(event.target) && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
  }
});

// -- toolbar ------------------------------------------------------------------------------

$("play").addEventListener("click", () => actions.togglePlay());
// Record sits beside Play: the same command as Transport > Record… (no key of its own yet).
// While a take records the button is the red Stop (record-view.js): the click does not open
// the view, the pointer gesture on the button stops the take.
$("record").addEventListener("click", () => {
  if (recordView.isRecording()) return;
  keyboard.registry.run("transport.record", null, getState());
});
$("loop").addEventListener("click", () =>
  keyboard.registry.run("transport.loop", null, getState()),
);
// Undo and redo say so when they pass a session marker: "Undid a step from yesterday: ...".
// The place it changed flashes once, and comes into view when it was outside it.
const moveHistory = (call) => () => {
  const before = getState().project;
  void call()
    .then((response) => {
      apply(response);
      showChange(changedSpans(before, getState().project));
      const notice = undoNotice(response.moved, Date.now(), t);
      if (notice) showNotice(notice, "ok");
    })
    .catch(showError);
};
function showChange(spans) {
  const state = getState();
  const view = { scroll: state.scroll, zoom: state.zoom, width: width() };
  // While playing the view follows the play cursor, so it is left alone.
  const frame = state.playing ? null : hiddenChange(spans, view);
  if (frame !== null)
    setState({
      scroll: View.clampScroll(scrollToShow(frame, view), state.zoom, width(), totalFrames()),
    });
  timeline.flash(spans, cueFor("undo-flash", currentMotion(), { playing: state.playing }));
}
const undo = moveHistory(api.undo);
const redo = moveHistory(api.redo);
$("zoom-in").addEventListener("click", () => actions.zoomStep(1));
$("zoom-out").addEventListener("click", () => actions.zoomStep(-1));
$("view-toggle").addEventListener("click", () => actions.toggleView());
$("fit").addEventListener("click", () => actions.fitView());
$("waveform-mode").addEventListener("change", (event) =>
  setState({ waveformMode: event.target.value }),
);
$("waveform-gain").addEventListener("click", () => setState({ waveformGain: 1 }));
// The chip shows a shuttle speed while it plays; a click plays at normal speed. Fast listening
// shows its speed on its own button and is set with the slider (owner 2026-12-17: the speed
// was shown twice, and the chip spilled out of its pill in the 152 px column).
const speedChip = $("speed-chip");
speedChip.addEventListener("click", () => {
  void transport.play(getState().playhead);
});
$("fast-listen").addEventListener("click", () =>
  keyboard.registry.run("transport.speed", null, getState()),
);
const fastSlider = $("fast-speed");
fastSlider.min = String(MIN_FAST);
fastSlider.max = String(MAX_FAST);
fastSlider.step = String(FAST_STEP);
fastSlider.addEventListener("input", () => actions.fastSet(Number(fastSlider.value)));
$("scope-chip").addEventListener("click", () => setState(toggleScopeMode(getState())));
$("series-chip").addEventListener("click", () => void openSeries());
$("lane-taller").addEventListener("click", () => setLaneHeight(LANE_STEP));
$("lane-shorter").addEventListener("click", () => setLaneHeight(-LANE_STEP));
$("follow").addEventListener("click", () => {
  const state = getState();
  if (state.followPaused) followEvent({ type: "show" });
  else setState({ followMode: state.followMode === "page" ? "continuous" : "page" });
});
let settingsWindow = null; // Settings (openPreferences), made when first opened
// The theme: follow the OS unless the user picked light or dark. A per-viewer
// convenience until remembered settings (WP35) own it; storage may be blocked.
const THEME_KEY = "theme";
let themeChoice = prefs.get(THEME_KEY) ?? "system"; // no storage: the OS decides
function applyTheme() {
  const value = themeAttribute(themeChoice);
  if (value) document.documentElement.dataset.theme = value;
  else delete document.documentElement.dataset.theme;
  $("theme").textContent = t(
    `ui.theme.${themeChoice === "light" || themeChoice === "dark" ? themeChoice : "system"}`,
  );
  $("theme").title = t("ui.theme.title");
  $("theme").setAttribute("aria-label", $("theme").title);
  timeline?.refreshTheme();
  overview?.refreshTheme();
}
// The OS switching light/dark repaints the canvases too (the palette is resolved once per change).
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());
// The system's accent colour (Selkeä): the Mac app reports the one chosen in System
// Settings; a change there is picked up when the window comes back to the front.
function syncAccent() {
  void syncSystemAccent({
    getApi: () => window.pywebview?.api,
    root: document.documentElement,
    onChange: () => {
      timeline?.refreshTheme();
      overview?.refreshTheme();
    },
  });
}
window.addEventListener("pywebviewready", syncAccent);
window.addEventListener("focus", syncAccent);
syncAccent(); // the wrapper may be ready before this script ran
// Density: comfortable (default, roomy) or compact. The sizes the canvases
// and lanes.js need come from the tokens, so CSS stays the one source.
const DENSITY_KEY = "density";
let densityChoice = prefs.get(DENSITY_KEY) === "compact" ? "compact" : "comfortable";
const tokenPx = (name) =>
  Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
function applyDensity() {
  const value = densityAttribute(densityChoice);
  if (value) document.documentElement.dataset.density = value;
  else delete document.documentElement.dataset.density;
  $("density").value = densityChoice;
  setState({
    density: densityChoice,
    laneHeight: clampLaneHeight(tokenPx("--lane-h")),
    busHeight: tokenPx("--bus-h"),
    groupGap: tokenPx("--group-gap"),
  });
}
function setDensity(choice) {
  densityChoice = choice === "compact" ? "compact" : "comfortable";
  prefs.set(DENSITY_KEY, densityChoice); // not remembered if storage is blocked; it applies now
  applyDensity();
}
$("density").addEventListener("change", (event) => setDensity(event.target.value));

// Server stops (clip borders, transients) per head, mode and track, kept as promises so a
// held Tab asks once. A new head is a new key, so an edit never serves the old stops.
let editPointCache = { head: null, stops: new Map() };
function serverStops(mode, track) {
  const { head } = getState();
  if (editPointCache.head !== head) editPointCache = { head, stops: new Map() };
  const key = `${mode}|${track ?? ""}`;
  if (!editPointCache.stops.has(key)) {
    const asked = api
      .getEditPoints(mode, track)
      .then((body) => body.points)
      .catch((error) => {
        editPointCache.stops.delete(key);
        throw error;
      });
    editPointCache.stops.set(key, asked);
  }
  return editPointCache.stops.get(key);
}

// The words are derived from the edit. The transcript panel reloads them on a head change,
// but not before Tab can be pressed (or at all while it is not built): make sure the words
// in the state are the ones of the head now. One request at a time.
let wordsAsked = null; // { head, leaks, promise }
async function ensureWords() {
  while (!wordsAreCurrent(getState())) {
    const { head, showMicLeak } = getState();
    if (head === null || head === undefined) return;
    const leaks = showMicLeak === true;
    if (wordsAsked?.head !== head || wordsAsked.leaks !== leaks) {
      const asked = { head, leaks, promise: api.getWords(leaks) };
      wordsAsked = asked;
      const clear = () => {
        if (wordsAsked === asked) wordsAsked = null;
      };
      asked.promise.then(clear, clear);
    }
    const body = await wordsAsked.promise;
    // Only if the edit did not move on while it was in flight, else ask again.
    if (getState().head === head && (getState().showMicLeak === true) === leaks) {
      setState({
        words: body.words ?? [],
        transcribed: body.transcribed ?? [],
        people: body.people ?? {},
        wordsHead: head,
        wordsShowMicLeak: leaks,
      });
    }
  }
}

async function tabStop(direction, { silence = false } = {}) {
  const state = getState();
  if (!state.project) return;
  const scope = tabScope();
  const track = state.focusTrack ?? null;
  try {
    let stops;
    // Ctrl+Tab: the silent stretches' borders too, on every track.
    const silent = silence ? await serverStops(SILENCE_MODE, null) : [];
    if (scope === "word") {
      await ensureWords();
      stops = stopsForScope(scope, {
        words: getState().words,
        track,
        markers: state.project.markers,
        silence: silent,
      });
    } else {
      // Seams are on any track; sounds follow the focused track.
      const serverTrack = scope === "edge" ? null : track;
      stops = stopsForScope(scope, {
        server: await serverStops(SCOPE_MODE[scope], serverTrack),
        markers: state.project.markers,
        silence: silent,
      });
    }
    const from = getState().playhead ?? 0;
    const frame = direction > 0 ? nextStop(stops, from) : prevStopOrStart(stops, from);
    if (frame === null) showNotice(t("ui.tab_stop.none"), "ok");
    else jumpTo(frame);
  } catch (error) {
    showError(error);
  }
}

// Break paragraphs at pauses over (View menu): a view option remembered per user.
const PAUSE_BREAK_KEY = "pauseBreak";
setState({ pauseBreak: pauseChoiceId(prefs.get(PAUSE_BREAK_KEY)) });

// Show gates (WP44): a view option remembered per user; on by default.
const GATES_KEY = "gates";
setState({ showGates: prefs.get(GATES_KEY) !== "off" });
$("show-gates").addEventListener("change", (event) => {
  setState({ showGates: event.target.checked });
  prefs.set(GATES_KEY, event.target.checked ? "on" : "off");
});

// Animation: full / subtle / off (motion.js). Without a choice it follows
// the OS: reduced motion means off.
const MOTION_KEY = "motion";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let motionChoice = prefs.get(MOTION_KEY); // null: follow the OS
function currentMotion() {
  return motionMode(motionChoice, reducedMotion.matches);
}
function applyMotion() {
  const mode = currentMotion();
  document.documentElement.dataset.motion = mode;
  $("motion").value = mode;
}
function setMotion(choice) {
  motionChoice = choice;
  prefs.set(MOTION_KEY, motionChoice);
  applyMotion();
  settingsWindow?.refresh();
}
$("motion").addEventListener("change", (event) => setMotion(event.target.value));
reducedMotion.addEventListener("change", () => applyMotion());

function setTheme(choice) {
  themeChoice = choice;
  prefs.set(THEME_KEY, themeChoice);
  applyTheme();
  settingsWindow?.refresh();
}
$("theme").addEventListener("click", () => setTheme(nextTheme(themeChoice)));

$("track-headers").addEventListener("scroll", (event) =>
  setState({ scrollY: event.target.scrollTop }),
);

// The - and + buttons are a manual choice: they switch auto-fit off.
function setLaneHeight(delta) {
  setState({ laneHeight: clampLaneHeight(getState().laneHeight + delta), autoFitTracks: false });
}

// Fit the lanes to the window: the lane area is the timeline minus the ruler.
const laneArea = () => $("timeline-stack").clientHeight - RULER_HEIGHT;
const fitInput = (state) => ({
  project: state.project,
  available: laneArea(),
  busHeight: state.busHeight,
  groupGap: state.groupGap,
  laneHeights: state.laneHeights,
  collapsed: state.collapsedBuses,
});
function fitTracks() {
  const state = getState();
  const height = fitHeight(fitInput(state));
  if (height !== null && height !== state.laneHeight) setState({ laneHeight: height });
}
// View > Fit tracks to window is explicit, so it means every track: hand-sized lanes are cleared.
function fitAllTracks() {
  const fit = explicitFit(fitInput(getState()));
  if (fit) setState(fit);
}
// The lanes area scrolls when even the smallest lanes do not fit; a thumb shows where.
function updateLanesScroll(state) {
  const thumb = scrollThumb({
    contentHeight: layoutFor(state).height,
    viewHeight: laneArea(),
    scrollY: state.scrollY,
  });
  const bar = $("lanes-scroll");
  bar.hidden = thumb === null;
  if (thumb) {
    bar.firstElementChild.style.top = `${thumb.top}px`;
    bar.firstElementChild.style.height = `${thumb.height}px`;
  }
}

// The indicator is a real scroll bar: a press or drag on it scrolls the lanes, and the
// press stays on the bar, so clicking it no longer falls through to the timeline and
// moves the playhead (owner 2026-12-14). Scrolling goes through the headers column,
// whose scroll event already sets scrollY and clamps to the content.
{
  const bar = $("lanes-scroll");
  const headers = $("track-headers");
  let grab = null;
  const scrollTo = (event) => {
    const y = event.clientY - bar.getBoundingClientRect().top;
    headers.scrollTop = scrollFromRail({
      contentHeight: layoutFor(getState()).height,
      viewHeight: laneArea(),
      y,
      grab: grab ?? undefined,
    });
  };
  bar.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.button !== 0) return;
    const thumb = bar.firstElementChild.getBoundingClientRect();
    grab =
      event.clientY >= thumb.top && event.clientY <= thumb.bottom
        ? event.clientY - thumb.top
        : null;
    scrollTo(event);
    // After a press beside the thumb, a drag carries on from the centred thumb.
    if (grab === null) grab = bar.firstElementChild.offsetHeight / 2;
    try {
      bar.setPointerCapture(event.pointerId);
    } catch {
      // No capture (synthetic events): the drag still follows while over the bar.
    }
  });
  bar.addEventListener("pointermove", (event) => {
    if (grab !== null && event.buttons & 1) scrollTo(event);
  });
  const release = () => {
    grab = null;
  };
  bar.addEventListener("pointerup", release);
  bar.addEventListener("pointercancel", release);
  bar.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      headers.scrollTop += event.deltaY;
    },
    { passive: false },
  );
}

// Auto-fit: refit when what moves the lanes changes (lane-sizing.js decides). Called
// from render and from the resize hook; the fit itself runs after the current
// listeners, because setState inside a listener would leave the later ones with a
// stale state.
let lastFitKey = "";
function autoFit(state) {
  if (!state.autoFitTracks) {
    lastFitKey = "";
    return;
  }
  const key = autoFitKey(fitInput(state));
  if (!shouldAutoFit({ on: true, key, last: lastFitKey })) return;
  lastFitKey = key;
  queueMicrotask(fitTracks);
}

// -- narration placeholders (WP43) ---------------------------------------------------------------------

const placeholderEditor = createPlaceholderEditor({ root: $("placeholder-editor"), t });

// Record it in place: pick one file and it replaces the placeholder, later material moving by
// the difference in length, as one undo step. The desktop window links the file by path; a
// browser uploads it.
async function takeForPlaceholder(placeholderId) {
  const done = (response) => {
    apply(response);
    showNotice(t("ui.placeholders.take_done"), "ok", { undo: true });
  };
  try {
    const bridge = nativeBridge();
    if (bridge) {
      const [path] = await bridge.pick_media();
      if (path)
        done(await api.command("placeholder_take", { placeholder_id: placeholderId, path }));
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*,video/*";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        done(await api.uploadTake(placeholderId, file));
      } catch (error) {
        showError(error);
      }
    });
    input.click();
  } catch (error) {
    showError(error);
  }
}

// -- import: file picker and drag and drop ------------------------------------------------------

const importPanel = createImportPanel({
  root: $("import-panel"),
  t,
  actions: {
    undo: () => {
      importPanel.hide();
      undo();
    },
    sequence: () => void importSequentially(),
    mono: (tracks) => turnIntoMono(tracks),
    keepStereo: () => {},
  },
});
// Anything else that changes the project takes the panel down: Undo would undo that instead.
subscribe(() => importPanel.sync(getState().head));

let lastImport = null; // { job, options } of the import the panel is about

// One undoable step per track: the user can take back one voice and keep the other.
function turnIntoMono(tracks) {
  for (const edit of monoEdits(tracks)) {
    editor.change({ ...edit, label: t(edit.labelKey), labelKey: undefined });
  }
}

const dropMemory = createDropMemory();

async function importFiles(files, target = null) {
  if (files.length > 0) await runImport({ files }, target);
}

async function importPaths(paths, target = null) {
  if (paths.length > 0) await runImport({ paths }, target);
}

// `target`: where a drop landed (import-drop.js), null for the picker. `settled`: the
// exact options to send (the redo of an import), else the remembered choices apply.
async function runImport(job, target, settled = null) {
  let options = settled ?? importOptionsFor(target, importPanel.prefs());
  if (!settled && target === null) {
    // The picker: onto the selected track when there is one (import-drop.js pickerPlacement).
    const here = pickerPlacement(getState().project, getState().focusTrack, getState().playhead);
    if (here) options = { ...options, ...here };
  }
  try {
    const result = job.files
      ? await api.uploadFiles(job.files, options)
      : await api.importPaths(job.paths, options);
    if (result.project) apply(result);
    const summary = summariseImport(result.report);
    if (summary.imported === 0 && summary.failures.length === 0) {
      showNotice(t("ui.import.failed"));
      return;
    }
    if (summary.imported > 0) noteCoreLoop("media.imported");
    lastImport = { job, options };
    // New stereo speech tracks: turn into mono, keep, or ask (the remembered choice).
    const decision = monoDecision(importPanel.prefs().mono, result.stereo);
    if (decision.action === "mono") turnIntoMono(decision.tracks);
    const asking = decision.action === "ask" ? decision.tracks : [];
    importPanel.show(panelModel(summary, options, asking), getState().head);
  } catch (error) {
    showError(error);
  }
}

// "One after another instead": undo the import step, then bring the same files in again.
async function importSequentially() {
  const last = lastImport;
  if (!last) return;
  try {
    apply(await api.undo());
  } catch (error) {
    showError(error);
    return;
  }
  await runImport(last.job, null, { ...last.options, mode: "sequential" });
}

async function chooseMedia() {
  // The desktop window has a native dialog that gives paths to link in place;
  // a browser falls back to its own picker and uploads.
  const bridge = nativeBridge();
  if (!bridge) return $("file-input").click();
  try {
    await importPaths(await bridge.pick_media());
  } catch (error) {
    showError(error);
  }
}
$("file-input").addEventListener("change", (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  void importFiles(files);
});

let dragDepth = 0;
const setDrop = (on) => {
  $("drop").hidden = !on;
  if (!on) timeline.setDropPreview(null);
};
const draggedCount = (dataTransfer) =>
  Math.max(1, Array.from(dataTransfer.items ?? []).filter((item) => item.kind === "file").length);
// Over the timeline the ghost clips say what a drop does; elsewhere the plain drop card does.
function previewDrop(event) {
  const target = timeline.dropTarget(event, draggedCount(event.dataTransfer));
  timeline.setDropPreview(target);
  $("drop").hidden = target !== null;
  return target;
}
window.addEventListener("dragenter", (event) => {
  if (!dragHasFiles(event.dataTransfer)) return;
  event.preventDefault();
  dragDepth += 1;
  setDrop(true);
  previewDrop(event);
});
window.addEventListener("dragover", (event) => {
  if (!dragHasFiles(event.dataTransfer)) return;
  event.preventDefault();
  previewDrop(event);
});
window.addEventListener("dragleave", (event) => {
  if (!dragHasFiles(event.dataTransfer)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) setDrop(false);
});
window.addEventListener("drop", (event) => {
  if (!dragHasFiles(event.dataTransfer)) return;
  event.preventDefault();
  dragDepth = 0;
  const target = timeline.dropTarget(event, draggedCount(event.dataTransfer));
  setDrop(false);
  // In the desktop window Python gets the dropped paths and calls
  // kuulasNative.importPaths; uploading the bytes as well would import twice. The place of the
  // drop is remembered for those paths (they would otherwise go to the play cursor).
  if (nativeBridge()) {
    dropMemory.remember(target, Date.now());
    return;
  }
  // The entries must be taken inside the event: a folder is only readable through them.
  const entries = [...(event.dataTransfer.items ?? [])]
    .map((item) => item.webkitGetAsEntry?.())
    .filter(Boolean);
  const files = [...event.dataTransfer.files];
  void collectDroppedFiles(entries, files)
    .then((found) => importFiles(found, target))
    .catch(showError);
});

// Called by the desktop window (src/kuulas/desktop.py): dropped paths. The native menu bar holds
// no menus of ours; every command lives in the in-window bar.
window.kuulasNative = {
  importPaths: (paths) => void importPaths(paths, dropMemory.take(Date.now())),
};

// -- the canvases and panels -----------------------------------------------------------------------

let overview;
// "New bus…" (header pop-up or Track section): focus the bus and start renaming it.
const nameNewBus = (id) => {
  setState({ focusBus: id, focusTrack: null });
  inspector.focusName();
};
const trackHeaders = createTrackHeaders({
  root: $("track-headers"),
  editor,
  onBusCreated: nameNewBus,
  actions: {
    // A track header becomes current (range-scope.js focusTrack: the one rule that keeps the
    // header selection in step). mode: "select" (click), "add" (Cmd+click), "follow" (focus).
    currentTrack: (id, options) => {
      // A header is the timeline's keyboard context (Tab, arrows); the panel was left as it was.
      setState({ ...focusTrackPatch(getState(), id, options), ...headerFocusPatch(getState()) });
    },
    // The kind tag in a track header: focus the track, then the same command as Alt+Mod+K.
    cycleKind: (id) => {
      setState(focusTrackPatch(getState(), id));
      keyboard.registry.run("track.cycle_kind", null, getState());
    },
    // The role badge on a track header, and the "Reapply" button on a bus header.
    matchRole: (id) => {
      setState(focusTrackPatch(getState(), id));
      keyboard.registry.run("track.match_role", null, getState());
    },
    reapplyRole: (id) => {
      setState({ focusBus: id, focusTrack: null });
      keyboard.registry.run("bus.reapply_role", null, getState());
    },
    currentBus: (id) => {
      const patch = headerFocusPatch(getState());
      if (getState().focusBus !== id || patch) setState({ focusBus: id, ...patch });
    },
    // The chevron and a double-click on a bus header: fold or unfold it.
    toggleBus: (id) =>
      setState({
        collapsedBuses: toggleChange(getState(), id),
        focusBus: id,
        focusTrack: null,
      }),
    contextMenu: (kind, id, event) => showHeaderMenu(kind, id, event),
    // Drag a lane's bottom border (null resets it to the global height).
    setLaneHeight: (id, height) =>
      setState({ laneHeights: withLaneHeight(getState().laneHeights, id, height) }),
  },
});
// Right-click on a track or bus header: focus it, then offer its commands.
function showHeaderMenu(kind, id, event) {
  event.preventDefault();
  if (kind === "track") setState({ ...focusTrackPatch(getState(), id), selection: new Set() });
  else setState({ focusBus: id, focusTrack: null });
  const state = getState();
  const track = state.project.tracks.find((item) => item.id === id);
  const target =
    kind === "bus"
      ? {
          kind,
          collapsed: state.collapsedBuses.has(id),
          role: state.project.buses.find((bus) => bus.id === id)?.kind ?? null,
        }
      : {
          kind,
          choice: trackRoleChoice(state.project, track),
          busRole: state.project.buses.find((bus) => bus.id === track?.bus)?.kind ?? null,
          inBus: Boolean(track?.bus),
        };
  const items = withKeys(
    contextMenuItems(target, (command) => keyboard.registry.can(command, state)),
  );
  // From the keyboard (the menu key) the event has no pointer position: use the header.
  const box = event.currentTarget.getBoundingClientRect();
  const keyboardOpened = event.clientX === 0 && event.clientY === 0;
  openContextMenu({
    x: keyboardOpened ? box.left + 24 : event.clientX,
    y: keyboardOpened ? box.top + 12 : event.clientY,
    items,
    onPick: (command) => keyboard.registry.run(command, null, getState()),
    // What the item does goes in the status bar, as for the menu bar's items.
    onHint: (text) => {
      const hint = $("menu-hint");
      hint.textContent = text ?? "";
      hint.hidden = !text;
      $("keyhints").hidden = Boolean(text);
    },
  });
}
// Menu items that name a command get the keys the menu bar shows, so a right-click teaches
// the shortcut. Items with their own label or none (separators) stay as they are.
function withKeys(items) {
  const ids = items.filter((item) => item.id && !item.separator).map((item) => item.id);
  const resolved = keyboard.describe(ids);
  return items.map((item) => {
    const keys = item.id ? (resolved.get(item.id)?.keys ?? "") : "";
    return keys ? { ...item, keys } : item;
  });
}
// A right-click menu for a panel (transcript words, a Clipboard row): the sections of
// timeline-menu.js for `kind`, what is possible now, with the keys. Nothing moves first.
function showPanelMenu(kind, event) {
  const sections = timelineMenuItems(getState(), { kind }, (id, state) =>
    keyboard.registry.can(id, state),
  );
  if (sections.length === 0) return;
  event.preventDefault();
  const ids = sections.flatMap((section) => section.items.map((item) => item.id));
  openContextMenu({
    x: event.clientX,
    y: event.clientY,
    items: menuFromSections(sections, keyboard.describe(ids), t),
    onPick: (command) => keyboard.registry.run(command, null, getState()),
  });
}
// Right-click on the timeline: a clip outside the selection is selected first, empty lane
// and the ruler put the playhead there, then the menu offers what the target allows.
function showTimelineMenu(hit, event) {
  const plan = contextPress(hit, getState());
  const patch = { panel: "timeline" };
  if (plan.selection) {
    patch.selection = plan.selection;
    Object.assign(patch, focusTrackPatch(getState(), hit.row.id));
  }
  if (plan.focusTrack) Object.assign(patch, focusTrackPatch(getState(), plan.focusTrack));
  if (plan.marker) patch.markerSelected = plan.marker;
  patch.envelopePoint = plan.envelopePoint ?? null;
  patch.automationPoint = plan.automationPoint ?? null;
  setState(patch);
  if (plan.seek !== null) void transport.seek(plan.seek);
  const sections = timelineMenuItems(
    getState(),
    { kind: plan.kind, gate: Boolean(plan.gate) },
    (id, state) => keyboard.registry.can(id, state),
  );
  const ids = sections.flatMap((section) => section.items.map((item) => item.id));
  const items = menuFromSections(sections, keyboard.describe(ids), t);
  // From the keyboard (the menu key) the event has no pointer position: use the canvas corner.
  const box = event.currentTarget.getBoundingClientRect();
  const keyboardOpened = event.clientX === 0 && event.clientY === 0;
  openContextMenu({
    x: keyboardOpened ? box.left + 24 : event.clientX,
    y: keyboardOpened ? box.top + 24 : event.clientY,
    items,
    onPick: (command) => {
      // The stretch under the pointer is opened directly (the command's usual target is
      // the one under the play cursor).
      if (command === "gate.open_stretch" && plan.gate) openGateStretch(plan.gate);
      else keyboard.registry.run(command, null, getState());
    },
  });
}
const inspector = createInspector({
  root: $("panel-inspector"),
  editor,
  fetchMap: api.getSourceMap,
  onBusCreated: nameNewBus,
  // A row of the Source list: select that clip and move the play cursor to it.
  jump: (clip, track, frame) => {
    setState({
      ...focusTrackPatch(getState(), track),
      selection: new Set([clip]),
      panel: "timeline",
    });
    jumpTo(frame);
  },
});

const partVersionsDialog = createPartVersionsDialog({
  t,
  api,
  apply,
  notice: (text) => showNotice(text, "ok", { undo: true }),
});

// -- history (WP8) ------------------------------------------------------------------------------------

// Restore adds a step equal to an older one; the step left behind stays one Undo away.
async function restoreStep(node) {
  // A group or run row ("g:…", "r:…") is not a step: nothing to restore.
  if (!node || node === getState().historyCurrent || /^[gr]:/.test(node)) return;
  try {
    const response = await api.restore(node);
    apply(response);
    setState({ historySelected: response.head });
    showNotice(t("ui.history.restored"), "ok");
  } catch (error) {
    showError(error);
  }
}

const historyPanel = createHistoryPanel({
  root: $("panel-history"),
  api,
  getState,
  setState,
  actions: {
    restore: (node) => void restoreStep(node),
    undo: () => undo(),
    redo: () => redo(),
    // Rename a saved version; the panel fetches the list again when this resolves.
    renameVersion: async (node, name) => {
      await api.command("rename_checkpoint", { node, name }).catch(showError);
    },
    showError,
  },
});

// -- markers, regions, chapters (WP19h) ------------------------------------------------------------------

// "Export all tracks" (the toolbar button, File menu, palette): one background job; the
// notice follows it (progress with Cancel, then the folder with Show in Finder). Esc cancels.
let exportJob = null;
// "Exporting the selection only: tracks Anna, Ville, 12.00-18.30" while such an export runs.
let exportSelectionText = "";
const EXPORT_POLL_MS = 500;

async function followExportJob(id, what) {
  const bridge = globalThis.pywebview?.api;
  while (exportJob === id) {
    let job;
    try {
      job = (await api.getJobs()).jobs.find((item) => item.id === id);
    } catch (error) {
      exportJob = null;
      showError(error);
      return;
    }
    if (!job) break;
    let notice;
    let rich = null;
    if (what === "automix") {
      const view = automixToast(job, t);
      notice = view.notice;
      if (view.rich) rich = view;
    } else if (what === "colab") notice = colabNotice(job, t, colabNames);
    else notice = exportNotice(job, t, what, exportSelectionText);
    let action = null;
    if (notice.cancel) {
      action = { label: t("ui.export.cancel"), run: () => void cancelExportJob() };
    } else if (notice.reveal && typeof bridge?.reveal_export === "function") {
      action = { label: t("ui.export.show_in_finder"), run: () => void bridge.reveal_export() };
    }
    let action2 = null;
    // While the automixer runs, Show log opens the live viewer (Cancel keeps its place).
    if (what === "automix" && notice.cancel) {
      action2 = { label: t("ui.automix.show_log"), run: () => void openAutomixLog() };
    }
    if (notice.log && typeof bridge?.reveal_automix_log === "function") {
      action2 = {
        label: t("ui.automix.show_log"),
        run: () => void bridge.reveal_automix_log(),
      };
      action ??= action2;
      if (action === action2) action2 = null;
    }
    // The mix is done: hear it is the first thing to offer, the folder the second.
    if (what === "automix" && job.state === "completed") {
      action2 = action;
      action = { label: t("ui.render.play"), run: () => void playMix() };
    }
    // Done stays up (the owner reads the folder); failures and cancels time out as usual.
    showNotice(notice.text, notice.kind, { sticky: notice.sticky, action, action2, rich });
    if (job.state === "completed" || job.state === "failed" || job.state === "cancelled") {
      exportJob = null;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, EXPORT_POLL_MS));
  }
}

async function cancelExportJob() {
  if (!exportJob) return;
  try {
    await api.cancelJob(exportJob);
  } catch (error) {
    showError(error);
  }
}

// `what` "tracks" or "mix"; `format` is a format id, or none for WAV (tracks) / the remembered
// one (mix). One export at a time.
// `selection`: undefined takes the selection now on screen (so every export command honours it);
// null exports everything (the dialog's toggle is off, or Export in/out range).
async function startExport(
  what,
  format,
  { ask = true, extra = {}, selection = exportSelection() } = {},
) {
  if (exportJob) return;
  try {
    // Desktop window: the native save dialog (a mix) or folder chooser (tracks) first;
    // cancelling ends here, quietly.
    const options = await exportRequest({
      what,
      format,
      ext: exportFormatList?.find((item) => item.id === format)?.ext,
      name: extra.name,
      ask,
      bridge: globalThis.pywebview?.api,
      hint: () => api.exportFolder(),
      // The native folder dialog has no title of its own, so say what it is for.
      onAsk: () => what === "tracks" && showNotice(t("ui.export.choose_folder"), "ok"),
    });
    if (!options) return;
    const body = { ...(selection ? selectionBody(selection) : {}), ...extra, ...options };
    exportSelectionText = selectionNotice(selection, rate(), t);
    const { jobs } = await (what === "mix" ? api.exportMix(body) : api.exportTracks(body));
    exportJob = jobs[0];
    const running = t(`ui.export.${what}_running`, { percent: 0 });
    showNotice(exportSelectionText ? `${exportSelectionText} ${running}` : running, "ok", {
      sticky: true,
      action: { label: t("ui.export.cancel"), run: () => void cancelExportJob() },
    });
    void followExportJob(exportJob, what);
  } catch (error) {
    showError(error);
  }
}
// "Mix with the automixer…" (WP68): the dialog asks, the server stems and mixes; the notice
// follows the job like an export (no percent after the stems, the tool's last line instead).
let automixDialog = null;
async function openAutomix() {
  if (exportJob) return;
  automixDialog ??= createAutomixDialog({
    api,
    t,
    pickFolder: folderChooser(),
    prefs,
    earshotSetup,
    onRepair: async (tracks) =>
      apply(await api.edit({ op: "set_speech_repair", args: { tracks } })),
    onSetMusicLevel: () => openMusicLevel(),
    onLevelBlocks: () => openBlockLevel(),
    onDuckMusic: () => void duckMusic(),
    onStart: async (body) => {
      try {
        const { jobs } = await api.automix(body);
        exportJob = jobs[0];
        showNotice(t("ui.automix.preparing", { percent: 0 }), "ok", {
          sticky: true,
          action: { label: t("ui.export.cancel"), run: () => void cancelExportJob() },
        });
        void followExportJob(exportJob, "automix");
      } catch (error) {
        showError(error);
      }
    },
  });
  // "Only the selection (a quick preview)": the In/Out range or the selected clips' tracks
  // and span (export-selection-model.js), ticked by default while there is one.
  await automixDialog.open({
    range: selectionChoice(exportSelection(), { length: totalFrames(), rate: rate() }),
    rate: rate(),
  });
}

/** "Play the mix": the finished file instead of the edit, and it plays at once. */
async function playMix() {
  await setRenderListen(true);
  const { render, playing, playhead } = getState();
  if (!render?.listening) return; // refused, and the notice says why
  const at = mixStart(render, playhead);
  if (!playing || at !== playhead) await transport.play(at);
}

// The mix or the edit: the server swaps what the engine plays; the answer is the state.
async function setRenderListen(on) {
  try {
    apply(await api.renderListen(on));
  } catch (error) {
    showError(error);
    void refresh(); // a refusal (stale, missing) also redraws the switch as it now is
  }
}

// "Show automixer log…": everything the automixer printed so far, live while it runs.
let automixLiveDialog = null;
async function openAutomixLog() {
  automixLiveDialog ??= createAutomixLiveDialog({
    api,
    t,
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        showNotice(t("ui.automix.live_copied"), "ok");
      } catch (error) {
        showError(error);
      }
    },
  });
  await automixLiveDialog.open();
}

// File > Statistics… (WP70): the server counts and words it; the dialog shows, copies, saves.
let statsDialog = null;
/** The Auto-Silence options remembered for this project (view memory), else the defaults. */
const silenceOptions = () => normaliseSilence(getState().autoSilence);

/**
 * Track > Auto > Auto-Silence (Alt+Mod+P): close each speech mic where its owner is not
 * talking, with the options remembered for this project; one undo step. `options` is the
 * dialog's choice.
 */
async function autoSilence(options = silenceOptions()) {
  // One run at a time: the button shows a ring and ignores clicks, and so do the key and menu.
  if (getState().autoSilenceBusy) return;
  setState({ autoSilenceBusy: true });
  try {
    apply(await api.command("auto_silence", options));
    showNotice(t("ui.auto_silence.done"), "ok", { undo: true });
  } catch (error) {
    showError(error);
  } finally {
    setState({ autoSilenceBusy: false });
  }
}

let duckMusicJob = null;
const DUCK_MUSIC_PREF = "duckMusicStyle";

/** Track > Auto > Duck music: analyze in a cancellable job, then make one history edit. */
async function runDuckMusic(options = { style: "gaps" }) {
  if (duckMusicJob) return;
  try {
    const { jobs } = await api.duckMusicMeasure(options);
    const id = jobs[0];
    duckMusicJob = id;
    const cancel = async () => {
      if (duckMusicJob !== id) return;
      duckMusicJob = null;
      try {
        await api.cancelJob(id);
      } catch (error) {
        showError(error);
      }
    };
    showNotice(t("ui.duck_music.measuring"), "ok", {
      sticky: true,
      action: { label: t("ui.export.cancel"), run: () => void cancel() },
    });
    while (duckMusicJob === id) {
      const job = (await api.getJobs()).jobs.find((item) => item.id === id);
      if (!job) break;
      if (job.state === "completed") {
        duckMusicJob = null;
        apply(await api.command("duck_music", { measured: job.result, style: options.style }));
        showNotice(t("ui.duck_music.done"), "ok", { undo: true });
        return;
      }
      if (job.state === "failed" || job.state === "cancelled") {
        duckMusicJob = null;
        if (job.state === "failed") showError(job.error?.text || t("ui.duck_music.failed"));
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  } catch (error) {
    showError(error);
  } finally {
    duckMusicJob = null;
  }
}

let duckMusicDialog = null;
function duckMusic() {
  duckMusicDialog ??= createDuckMusicDialog({
    t,
    fmt: (value) => String(Math.round(Math.abs(value) * 10) / 10),
    getSettings: () => normaliseDuckMusic(prefs.getJson(DUCK_MUSIC_PREF, DUCK_MUSIC_DEFAULTS)),
    onRemember: (value) => prefs.setJson(DUCK_MUSIC_PREF, value),
    onApply: (options) => void runDuckMusic(options),
  });
  duckMusicDialog.open();
}

/**
 * Track > Auto > Auto-Silence options…: the live preview panel, docked over the sidebar. The
 * timeline shows and the engine plays what the options would close; Accept commits it as one
 * undo step, Close discards it.
 */
function openSilenceOptions(learnFrom = null) {
  blockLevelPanel?.close(); // the two panels share the sidebar
  silencePanel ??= createSilencePanel({
    root: $("panel-silence"),
    api,
    t,
    getProject: () => getState().project,
    getOptions: silenceOptions,
    onRemember: (options) => setState({ autoSilence: options }),
    onAccepted: (response) => {
      apply(response);
      showNotice(t("ui.auto_silence.done"), "ok", { undo: true });
    },
    setPreview: (ranges) => setState({ silencePreview: ranges }),
    isPlaying: () => Boolean(getState().playing),
    togglePlay: () => actions.togglePlay(),
    hideSidebar: () => actions.toggleSidebar(),
  });
  silencePanel.open(learnFrom);
}

/**
 * Track > Auto > Set music level…: the dialog measures (a job), Apply sets the music tracks'
 * gain as one undo step and the notice says where the music now sits against the speech.
 */
let musicLevelDialog = null;
function openMusicLevel() {
  musicLevelDialog ??= createMusicLevelDialog({
    api,
    t,
    fmt: (value) => formatNumber(value, { digits: 1 }),
    getOffset: () => getState().musicUnderDb,
    onRemember: setMusicUnder,
    onApply: (args) => void setMusicLevel(args),
  });
  musicLevelDialog.open();
}

async function setMusicLevel(args) {
  try {
    const response = await api.command("set_music_level", args);
    apply(response);
    const report = response.music_level;
    const text = report?.clamped?.length
      ? `${report.text} ${t("ui.music_level.clamped")}`
      : report?.text;
    showNotice(text ?? t("history.set_music_level"), "ok", { undo: true });
  } catch (error) {
    showError(error);
  }
}

/**
 * Track > Auto > Level blocks…: the dialog measures (a job) and lists the blocks that are off;
 * Apply splits the clips in the pauses and adds the gains, as one undo step.
 */
let blockLevelPanel = null;
function openBlockLevel() {
  silencePanel?.close(); // the two panels share the sidebar
  blockLevelPanel ??= createBlockLevelPanel({
    root: $("panel-block-level"),
    api,
    t,
    fmt: (value) => formatNumber(value, { digits: 1 }),
    clock: (seconds) => formatClock(seconds),
    getRange: () => {
      const { inPoint, outPoint } = getState();
      return inPoint !== null && outPoint > inPoint ? { start: inPoint, end: outPoint } : null;
    },
    ...createBlockLevelActions({
      api,
      getState,
      setState,
      transport,
      jumpTo,
      onError: showError,
    }),
    onApply: (args) => void levelBlocks(args),
  });
  blockLevelPanel.open();
}

async function levelBlocks(args) {
  try {
    const response = await api.command("level_blocks", args);
    apply(response);
    const report = response.block_level;
    const more = [];
    if (report?.clamped) more.push(t("ui.block_level.clamped"));
    if (report?.left_out) more.push(t("ui.block_level.left_out"));
    const text = [report?.text, ...more].filter(Boolean).join(" ");
    showNotice(text || t("ui.block_level.title"), "ok", { undo: true });
  } catch (error) {
    showError(error);
  }
}

/** Track > Auto > Open all gates on this track: one undo step. */
async function openAllGates() {
  const track = getState().focusTrack;
  if (!track) {
    showNotice(t("ui.gate.no_track"), "error");
    return;
  }
  try {
    apply(await api.command("open_gates", { track_ids: [track] }));
    showNotice(t("ui.gate.all_open"), "ok", { undo: true });
  } catch (error) {
    showError(error);
  }
}

/** Track > Auto > Duck the microphones: write the ducking into each speech track's automation. */
async function duckMicrophones() {
  try {
    apply(await api.command("automix", {}));
    showNotice(t("ui.duck.done"), "ok", { undo: true });
  } catch (error) {
    showError(error);
  }
}

/**
 * Text > Transcribe > On this computer / On Colab: the focused track's recordings, else every
 * speech track's. Low-memory local requests route to Colab, which asks before uploading.
 */
async function transcribeTrack(backend = "local", localEngine = DEFAULT_ENGINE) {
  const state = getState();
  const track = state.project?.tracks.find((item) => item.id === state.focusTrack);
  const asked = track ? [...new Set(track.clips.map((clip) => clip.media))] : undefined;
  // Music is not transcribed (nor uploaded): a music-only track gives a notice, not a job.
  const ids = asked && withoutMusic(state.project, asked);
  if (asked && ids.length === 0) {
    showNotice(t("ui.transcript.music_skipped"), "error");
    return;
  }
  await transcript.transcribe(ids ?? transcript.targetIds(), { backend, localEngine });
}

/** Send local-engine requests to Colab when this Mac cannot safely run them. */
async function transcribeLocalOrColab(
  ids,
  { backend = "local", force = false, localEngine = DEFAULT_ENGINE, model, language } = {},
) {
  await dispatchTranscription({
    ids,
    backend,
    localEngine,
    getLocalStatus: () => api.localModel(),
    onLowMemory: () => showNotice(t("ui.transcript.low_memory_colab"), "warn"),
    transcribeColab: (targetIds) => transcribeOnColab(targetIds, { model, language, force }),
    transcribeLocal: async (targetIds) => {
      const consent = localEngine === "orukeet" ? await orukeetDialogFor().ensure() : true;
      if (!consent) return;
      await api.transcribe(targetIds, {
        force,
        local_engine: localEngine,
        ...(consent.allow_low_memory === true ? { allow_low_memory: true } : {}),
      });
    },
  });
}

/** Text > Transcribe > All on this computer: every recording used on any track, except
 * recordings whose only clips are on music tracks (they are not transcribed). */
async function transcribeAll(backend = "local", localEngine = DEFAULT_ENGINE) {
  const state = getState();
  const project = state.project;
  if (!project) return;
  const used = new Set();
  for (const track of project.tracks) for (const clip of track.clips) used.add(clip.media);
  const ids = withoutMusic(project, [...used]);
  if (ids.length === 0) {
    showNotice(t("ui.transcript.nothing_to_transcribe"), "error");
    return;
  }
  await transcript.transcribe(ids, { backend, localEngine });
}

// Transcription is a background job in a separate process (WP79): it goes on when this window
// is closed. The window looks for what the jobs did meanwhile (a result added, a failure) every
// few seconds and once at the start, and follows a job that is still running.
const BACKGROUND_POLL_MS = 3000;
let backgroundBusy = false;

async function watchBackgroundJobs() {
  if (backgroundBusy) return;
  backgroundBusy = true;
  try {
    const { notices } = await api.jobNotices();
    for (const notice of notices) showNotice(notice.text, notice.kind);
    if (notices.some((notice) => notice.kind === "ok")) await refresh();
    if (!exportJob) {
      const running = resumableJob((await api.getJobs()).jobs);
      if (running) {
        exportJob = running.id;
        colabNames = running.title;
        void followExportJob(running.id, "colab");
      }
    }
  } catch {
    // The next look tries again; a failed look must not hide the project.
  } finally {
    backgroundBusy = false;
  }
}

// Text > Transcribe > Restart interrupted transcriptions.
async function restartTranscriptions() {
  try {
    const { restarted } = await api.restartInterrupted();
    showNotice(
      restarted.length > 0
        ? t("ui.colab.restarted", { count: restarted.length })
        : t("ui.colab.none_interrupted"),
      "ok",
    );
    void watchBackgroundJobs();
  } catch (error) {
    showError(error);
  }
}

// Transcribe on Colab (WP78): the audio leaves the computer, so the first use in a session asks
// (unless the user chose "Do not ask again", a stored preference). One job for all the
// recordings; the notice follows it like the automixer, with Cancel. The words arrive through
// the head change, like any transcript.
let orukeetDialog = null;
function orukeetDialogFor() {
  orukeetDialog ??= createOrukeetDialog({
    api,
    t,
  });
  return orukeetDialog;
}

// Text > Cut candidates > Find uhms from audio (WP56): asks before the model's download,
// then follows one job; the candidates arrive as one undo step.
let uhmModelDialog = null;
const earshotSetup = createEarshotSetup({
  api,
  t,
  prefs,
  notice: (...args) => showNotice(...args),
  showError: (error) => showError(error),
});

const uhmSearch = createUhmSearch({
  api,
  t,
  ensureModel: () => {
    uhmModelDialog ??= createOrukeetDialog({
      api,
      t,
      name: "uhm_model",
      errors: "filled_pauses",
      status: api.filledPauseModel,
      install: api.installFilledPauseModel,
    });
    return uhmModelDialog.ensure();
  },
  notice: (...args) => showNotice(...args),
  done: async () => {
    await refresh();
    await refreshCandidates();
  },
  showError: (error) => showError(error),
});

let colabDialogs = null;
let colabSessionOk = false;
let colabNames = "";
const colabDialogsFor = () => {
  colabDialogs ??= createColabDialogs({
    api,
    t,
    onSettingsSaved: () => showNotice(t("ui.colab.saved"), "ok"),
    onSignedIn: () => showNotice(t("ui.colab.signin_ok"), "ok"),
  });
  return colabDialogs;
};

/** Is Colab signed in to Google? When not, the sign-in dialog opens; resolves whether it is now. */
async function ensureColabSignedIn() {
  try {
    if ((await api.colabSignin()).signed_in) return true;
  } catch (error) {
    showError(error);
    return false;
  }
  return colabDialogsFor().signIn();
}

async function transcribeOnColab(ids, options = {}) {
  const project = getState().project;
  if (exportJob || !project || !ids || ids.length === 0) return;
  const names = project.media
    .filter((item) => ids.includes(item.id))
    .map((item) => item.name)
    .join(", ");
  // The Google sign-in is interactive, so it happens here, before any job exists (a detached
  // worker has no terminal to ask in). Nothing is uploaded and no job is made until it is done.
  if (!(await ensureColabSignedIn())) return;
  if (consentNeeded({ remembered: rememberedConsent(prefs), session: colabSessionOk })) {
    const answer = await colabDialogsFor().askConsent(names);
    if (!answer.ok) return;
    colabSessionOk = true;
    if (answer.remember) rememberConsent(prefs);
  }
  try {
    const { jobs } = await api.transcribe(ids, {
      backend: "colab",
      model: options.model,
      language: options.language,
      force: options.force === true,
    });
    exportJob = jobs[0];
    colabNames = names;
    void transcript.refreshJobs();
    showNotice(t("ui.colab.preparing"), "ok", {
      sticky: true,
      action: { label: t("ui.export.cancel"), run: () => void cancelExportJob() },
    });
    void followExportJob(exportJob, "colab");
  } catch (error) {
    showError(error);
  }
}

// Transport > Record… (WP12a): the record view; the server owns the take, the page only shows it.
const recordView = createRecordView({
  api,
  t,
  prefs,
  getState,
  apply,
  notify: showNotice,
  chip: $("rec-chip"),
  recordButton: $("record"),
  addMarker: () => keyboard.registry.run("marker.add", null, getState()),
  onLive: () => {
    // An in mark with no out mark counts up to the take's place in the corner (Pituus).
    if (getState().inPoint !== null) marksCorner.render(getState());
    if (recordView.isVisible()) return;
    const project = getState().project;
    $("empty").hidden =
      !project ||
      recordView.isRecording() ||
      project.tracks.some((track) => track.clips.length > 0);
    if (fitLive) fitWholeEdit();
    else followLiveHead();
    timeline?.redraw();
    overview?.redraw();
    trackHeaders.setRecording(recordView.isRecording());
  },
});
// The view follows the take's head while it records, until you steer away (live-follow.js).
let liveHeadSeen = true;
function followLiveHead() {
  const head = recordView.liveFrame();
  if (head === null) {
    liveHeadSeen = true;
    return;
  }
  const { scroll, zoom } = getState();
  const next = liveFollowScroll({ head, scroll, zoom, width: width(), wasInView: liveHeadSeen });
  if (next !== null) {
    fitWhole = false;
    setState({ scroll: next });
  }
  liveHeadSeen = headInView({ head, scroll: next ?? scroll, zoom, width: width() });
}
// A clip played while a take records goes on the cart track at the take's place now.
let activeCartIds = null;
function finishCartPlay() {
  const ids = activeCartIds;
  activeCartIds = null;
  if (ids?.length) void api.recordCartEnd(ids).then(apply).catch(showError);
}
function cycleStopMode() {
  const mode = nextStopMode(recordView.stopMode);
  recordView.setStopMode(mode);
  showNotice(t("ui.record.stop_mode.now", { mode: t(`ui.record.stop_mode.${mode}`) }), "ok");
}

// Transport > Pre-roll (WP12c): seconds before Record that the take includes; 0 is off.
function cyclePreroll() {
  const seconds = nextPreroll(recordView.preroll);
  recordView.setPreroll(seconds);
  showNotice(t("ui.record.preroll.now", { value: prerollLabel(seconds, t) }), "ok");
}

// Playback > Recording settings > Live transcription: opt the running (or next) take in or out.
function toggleLiveTranscript() {
  const now = recordView.toggleLiveTranscript();
  if (now === null) {
    showNotice(t("ui.record.live_transcript_unavailable"), "error");
    return;
  }
  const key = now ? "ui.record.live_transcript.now_on" : "ui.record.live_transcript.now_off";
  showNotice(t(key), "ok");
}

let perfDialog = null;

// Help > Record a performance report… : the app samples its own threads for a while and writes
// a text file next to the log (src/kuulas/profiler.py). Works without a project.
async function openPerformanceReport() {
  perfDialog ??= createPerfDialog({
    api,
    t,
    notify: (text, kind) => showNotice(text, kind),
  });
  await perfDialog.open();
}

// File > Export > Music report… (WP25): the preview, and the report as CSV / HTML (named after the
// project by the server) or as a tab-separated table on the clipboard.
let musicReportDialog = null;
async function openMusicReport() {
  musicReportDialog ??= createMusicReportDialog({
    api,
    t,
    getProject: () => getState().project,
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        showNotice(t("ui.music_report.copied"), "ok");
      } catch (error) {
        showError(error);
      }
    },
    saveTag: async (media, field, value) => {
      apply(await api.command("set_music_info", { media, fields: { [field]: value } }));
    },
    saveFile: async (format, range) => {
      const query = reportQuery(format, range);
      const name = await downloadFile(`/api/music-report?${query}`, `music-report.${format}`);
      if (name) showNotice(t("ui.music_report.saved", { name }), "ok");
    },
  });
  // Like every export: the In/Out range or the selected clips' span is the default (tracks are
  // ignored, the report is about time); the dialog's box turns it off.
  await musicReportDialog.open({ selection: exportSelection(), rate: rate() });
}

// Help > What's New… (manual: the current version) and the after-upgrade
// showing (startup: everything since the version last seen). The server reads
// the shipped CHANGELOG.md, so only released entries ever show.
let whatsNewDialog = null;
async function openWhatsNew(after = null) {
  whatsNewDialog ??= createWhatsNewDialog({
    api,
    t,
    onShown: (version) => prefs.set("whats-new-seen", version),
  });
  return whatsNewDialog.open(after);
}

async function openStatistics() {
  statsDialog ??= createStatsDialog({
    api,
    t,
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        showNotice(t("ui.stats.copied"), "ok");
      } catch (error) {
        showError(error);
      }
    },
    saveJson: async () => {
      const name = await downloadFile("/api/stats?format=file", "statistics.json");
      if (name) showNotice(t("ui.stats.saved", { name }), "ok");
    },
  });
  await statsDialog.open();
}

// File > Locate media… (WP39) and File > Send a copy… (WP32). The desktop window has a native
// folder chooser; a plain browser types the folder.
const folderChooser = () =>
  typeof globalThis.pywebview?.api?.pick_project_folder === "function"
    ? () => globalThis.pywebview.api.pick_project_folder()
    : null;
let locateDialog = null;
// Clip > Locate / Relink media… (relink-media.js): pick a file for the selected clip's
// recording; the server imports it in place and reports; confirm; one replace_clip_media edit.
let relinkConfirm = null;
async function relinkClipMedia() {
  const state = getState();
  const [clipId] = [...state.selection];
  const clip = state.project?.tracks.flatMap((track) => track.clips).find((c) => c.id === clipId);
  if (!clip) return;
  try {
    const bridge = nativeBridge();
    const path = bridge
      ? (await bridge.pick_media())?.[0]
      : globalThis.prompt?.(t("ui.relink.path_prompt"));
    if (!path) return;
    const report = await api.replaceCheck(clip.media, path);
    const rate = state.project.rate;
    const seconds = (frames) => `${formatNumber(frames / rate, { digits: 1 })} s`;
    const plan = relinkPlan(report, { t, seconds, mediaId: clip.media });
    if (!plan.confirm) {
      await refresh();
      showNotice(plan.notice, "ok");
      return;
    }
    relinkConfirm ??= createRelinkConfirm({ t });
    if (!(await relinkConfirm.ask(plan))) return;
    apply(await api.edit({ ...plan.edit, label: t("ui.relink.history") }));
    showNotice(t("ui.relink.done"), "ok", { undo: true });
  } catch (error) {
    showError(error);
  }
}

async function openLocateMedia() {
  locateDialog ??= createLocateDialog({
    api,
    t,
    pickFolder: folderChooser(),
    onChanged: () => void refresh().catch(showError),
  });
  await locateDialog.open();
}
let sendCopyDialog = null;
async function openSendCopy() {
  sendCopyDialog ??= createSendCopyDialog({
    api,
    t,
    pickFolder: folderChooser(),
    onDone: (report) => showNotice(t("ui.send_copy.done", { path: report.path }), "ok"),
  });
  await sendCopyDialog.open();
}
// File > Series (docs/design/SERIES.md): settings shared by the episodes of a show. The server
// holds the series and says what differs; the status-bar chip shows it. Nothing is applied
// unless one of these commands is run.
const pageSilence = () => {
  const options = getState().autoSilence;
  return options ? normaliseSilence(options) : null;
};
let seriesDialog = null;
let episodeDialog = null;
async function refreshSeries() {
  if (!getState().project?.series?.id) {
    if (getState().series) setState({ series: null });
    return;
  }
  try {
    setState({ series: await api.seriesStatus(pageSilence()) });
  } catch {
    // The chip is a help: a failed look keeps the last verdict; the next change looks again.
  }
}
let seriesTimer = null;
let seriesHead = null;
function scheduleSeriesRefresh(state) {
  if (state.head === seriesHead) return;
  seriesHead = state.head;
  clearTimeout(seriesTimer);
  seriesTimer = setTimeout(() => void refreshSeries(), 1500);
}
/** An answer that changed the project (save, apply, attach, detach, rename, place). */
function seriesChanged(response) {
  apply(response);
  if (response.settings?.auto_silence) {
    setState({ autoSilence: normaliseSilence(response.settings.auto_silence) });
  }
  if (response.series) setState({ series: response.series });
  void loadSeriesShelf();
}
function updateSeriesChip(state) {
  const chip = seriesChip(state, t);
  const el = $("series-chip");
  el.hidden = chip === null;
  if (chip === null) return;
  el.textContent = chip.text;
  el.title = chip.title;
  el.setAttribute("aria-label", el.title);
  el.classList.toggle("warn", chip.differs);
}
async function openSeries() {
  seriesDialog ??= createSeriesDialog({
    api,
    t,
    getAutoSilence: pageSilence,
    onChanged: seriesChanged,
    notify: (text) => showNotice(text, "ok"),
  });
  await seriesDialog.open();
}
// Saving changes what every later episode starts from and has no undo (the series file is not
// project state), so it always goes through the dialog: the save button has the focus there.
const seriesSave = () => openSeries();
async function seriesApply() {
  try {
    seriesChanged(await api.seriesApply());
    showNotice(t("ui.series.applied", { name: getState().project?.series?.name ?? "" }), "ok", {
      undo: true,
    });
  } catch (error) {
    showError(error);
  }
}
async function openNewEpisode() {
  const bridge = globalThis.pywebview?.api;
  episodeDialog ??= createNewEpisodeDialog({
    api,
    t,
    openFolder:
      typeof bridge?.open_path_in_window === "function"
        ? (path) => bridge.open_path_in_window(path)
        : null,
    notify: (text) => showNotice(text, "ok"),
  });
  await episodeDialog.open();
}
async function seriesMusicAdd() {
  const clips = [...(getState().selection ?? [])];
  try {
    const answer = await api.seriesMusicAdd(clips);
    setState({ series: answer });
    void loadSeriesShelf();
    showNotice(t("ui.series.music_added", { count: answer.music }), "ok");
  } catch (error) {
    showError(error);
  }
}
async function seriesMusicPlace() {
  try {
    const response = await api.seriesMusicPlace();
    apply(response);
    const { placed, missing, skipped } = response.placed;
    const parts = [t("ui.series.music_placed", { count: placed })];
    if (missing.length) parts.push(t("ui.series.music_missing", { count: missing.length }));
    if (skipped.length) parts.push(t("ui.series.music_skipped", { names: skipped.join(", ") }));
    showNotice(parts.join(" "), "ok", { undo: placed > 0 });
  } catch (error) {
    showError(error);
  }
}
async function seriesMusicClipboard() {
  try {
    const { added } = await api.seriesMusicClipboard();
    await refreshClipboard();
    showNotice(t("ui.series.music_clipboard_done", { count: added }), "ok");
  } catch (error) {
    showError(error);
  }
}
/** A project that opens with audio files missing says so once, with one click to locate them. */
function offerToLocate(missing) {
  const notice = missingNotice(missing);
  if (!notice) return;
  showNotice(t(notice.key, notice.values), "ok", {
    sticky: true,
    action: {
      label: t("ui.locate.notice_action"),
      run: () => {
        $("notice").hidden = true;
        void openLocateMedia();
      },
    },
  });
}

const exportTracks = (format, options) => startExport("tracks", format, options);
const exportMix = (format, options) => startExport("mix", format, options);

// What each project last exported (scope, chosen tracks, whether to ask for the folder),
// remembered per user and project (the project's path); the format, quality and loudness the
// server remembers in the project (GET /api/export-settings).
const scopeKey = (project) => `exportscope.${project}`;
const scopeMemory = (project) => prefs.getJson(scopeKey(project), null);
let exportProject = "";

/**
 * Mod+E (and Export in/out range, `force` "range"): export at once with the project's last
 * scope and settings. When the remembered scope cannot be had (no marks now, the tracks are
 * gone) the options open and say why, instead of exporting something else.
 */
async function exportQuick(force) {
  if (exportJob) return;
  try {
    const server = await api.exportSettings();
    exportProject = server.project;
    const state = getState();
    const plan = quickPlan({
      memory: scopeMemory(server.project),
      marks: state,
      project: state.project,
      force,
      selection: exportSelection(),
    });
    if (plan.dialog) {
      showNotice(t(plan.dialog), "ok");
      void openExportDialog("mix");
      return;
    }
    await startExport(plan.what, undefined, {
      ask: false,
      extra: plan.body,
      selection: plan.selection ?? null,
    });
  } catch (error) {
    showError(error);
  }
}

// File > Export mix (options)… / Export all tracks (options)… (WP74): format, and whether to
// choose the folder first (only the desktop window has a folder chooser).
let exportDialog = null;
function openExportDialog(what) {
  exportDialog ??= createExportDialog({
    t,
    formats: () => exportFormatList,
    canChooseFolder: () => typeof globalThis.pywebview?.api?.choose_export_folder === "function",
    canSaveFile: () => typeof globalThis.pywebview?.api?.choose_export_file === "function",
    context: async () => {
      const server = await api.exportSettings();
      exportProject = server.project;
      return {
        server,
        memory: scopeMemory(server.project),
        state: getState(),
        frames: totalFrames(),
        selection: exportSelection(),
      };
    },
    saveMemory: (memory) => prefs.setJson(scopeKey(exportProject), memory),
    onStart: ({ what: kind, body, ask, selection }) =>
      startExport(kind, body.format, { ask, extra: body, selection: selection ?? null }),
  });
  void exportDialog.open(what).catch(showError);
}

// File > Import session…: the desktop window's native dialog names the file; a plain browser asks
// for its path. The server imports it (command import_session) in one undo step.
let importSessionDialog = null;
async function importSession() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.pick_session !== "function") {
    importSessionDialog ??= createImportSessionDialog({
      t,
      onPath: (path) => void runSessionImport(path),
    });
    importSessionDialog.open();
    return;
  }
  try {
    const path = await bridge.pick_session();
    if (path) await runSessionImport(path);
  } catch (error) {
    showError(error);
  }
}
async function runSessionImport(path) {
  try {
    const response = await api.command("import_session", { path });
    apply(response);
    setState(importedMarks(response.import_marks));
    const { key, values, kind, notes } = importResult(response);
    // What did not come along stays until it is closed: it names files to look for.
    showNotice([t(key, values), ...notes].join(" "), kind, {
      undo: kind !== "error",
      sticky: notes.length > 0,
    });
  } catch (error) {
    showError(error);
  }
}

// File > New project… / Open project… (WP74). The desktop window uses its native dialogs and
// opens the project in a window of its own; a plain browser asks for a path in a small dialog
// and the server opens the project in a new tab.
let projectDialog = null;
function askProjectPath(kind) {
  projectDialog ??= createProjectDialog({
    api,
    t,
    onDone: (path) => showNotice(t("ui.project.opened", { path }), "ok", { undo: false }),
  });
  projectDialog.open(kind);
}
async function newProject() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.new_project_in_window !== "function") return askProjectPath("new");
  try {
    await bridge.new_project_in_window();
  } catch (error) {
    showError(error);
  }
}
async function openProject() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.open_project_in_window !== "function") return askProjectPath("open");
  try {
    await bridge.open_project_in_window();
  } catch (error) {
    showError(error);
  }
}

// -- the standard Mac commands (owner, 2026-10-19) -------------------------------------------
// Close project, Open Recent and Minimise talk to the desktop window (src/kuulas/desktop.py);
// in a plain browser tab there is no window to close and no recents list, so they say so.

/** File > Close project (Cmd+W): back to the start page. The window refuses while a take records. */
async function closeProject() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.close_project !== "function") {
    showNotice(t("ui.project.close_desktop_only"));
    return;
  }
  // A running take is the recorder's, not this page's, but it is never walked away from.
  if (recordView.isRecording()) {
    showNotice(t("ui.project.close_recording"), "error");
    return;
  }
  try {
    const answer = await bridge.close_project();
    if (answer?.closed === false) {
      showNotice(
        t(answer.reason === "recording" ? "ui.project.close_recording" : "ui.project.close_armed"),
        "error",
      );
    }
  } catch (error) {
    showNotice(t("ui.project.close_failed", { error: error?.message ?? String(error) }), "error");
  }
}

/** View > Minimise (Cmd+M): the window goes to the Dock. */
async function minimise() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.minimise !== "function") {
    showNotice(t("ui.window.minimise_desktop_only"));
    return;
  }
  try {
    await bridge.minimise();
  } catch (error) {
    showError(error);
  }
}

/** Help > Check for Updates… (WP90): Sparkle's own window answers in the Mac app. */
async function checkUpdates() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.check_updates !== "function") {
    showNotice(t("ui.update.desktop_only"));
    return;
  }
  try {
    if (!(await bridge.check_updates())) showNotice(t("ui.update.unavailable"), "warn");
  } catch (error) {
    showError(error);
  }
}

// File > Open Recent: the start page's records, read from the desktop window (the same
// recent.json); state.recentProjects holds the menu's entries (recent-menu-model.js).
async function refreshRecent() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.recent_records !== "function") return;
  try {
    const records = await bridge.recent_records();
    setState({
      recentProjects: recentMenuItems(records, { nowMs: Date.now(), lang: getLanguage() }),
    });
  } catch {
    // The list is a convenience; the menu keeps what it had.
  }
}
window.addEventListener("pywebviewready", () => void refreshRecent());
window.addEventListener("focus", () => void refreshRecent());
onLanguageChange(() => void refreshRecent());
void refreshRecent();

async function openRecent(path) {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.open_recent_in_window !== "function") return;
  try {
    if ((await bridge.open_recent_in_window(path)) === false) {
      showNotice(t("ui.project.recent_missing", { path }), "error");
    }
  } catch (error) {
    showError(error);
  }
  void refreshRecent();
}

async function clearRecent() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.clear_recent !== "function") return;
  try {
    await bridge.clear_recent();
    showNotice(t("ui.project.recent_cleared"), "ok", { undo: false });
  } catch (error) {
    showError(error);
  }
  void refreshRecent();
}

// File > Open Recent > Remove missing projects from the list: one confirmation (a notice with a
// button), then the entries whose folder is gone leave the list. Nothing on disk is touched.
async function removeMissingRecents() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.remove_missing_recents !== "function") return;
  showNotice(t("ui.project.remove_missing_confirm"), "ok", {
    sticky: true,
    action: {
      label: t("cmd.app.remove_missing_recents"),
      run: async () => {
        try {
          const count = await bridge.remove_missing_recents();
          showNotice(
            count > 0
              ? t("ui.project.remove_missing_done", { count })
              : t("ui.project.remove_missing_none"),
            "ok",
            { undo: false },
          );
        } catch (error) {
          showError(error);
        }
        void refreshRecent();
      },
    },
  });
}

// Settings… (Cmd+,): every control calls the setter of the setting's own menu command.
function openPreferences() {
  settingsWindow ??= createSettingsWindow({
    t,
    read: () => ({
      state: getState(),
      record: { stopMode: recordView.stopMode, preroll: recordView.preroll },
      look: { theme: themeChoice, density: densityChoice, motion: currentMotion() },
    }),
    setters: {
      theme: setTheme,
      density: setDensity,
      motion: setMotion,
      language: (choice) => void actions.setLanguageChoice(choice),
      stopMode: (mode) => recordView.setStopMode(mode),
      preroll: (seconds) => recordView.setPreroll(seconds),
      testUpdates: (on) => void actions.setTestUpdates(on),
      confirmSync: (on) => {
        if (on !== (getState().confirmSync !== false)) toggleConfirmSync();
      },
      showSyncDrift: (on) => {
        if (on !== (getState().showSyncDrift === true)) toggleShowSyncDrift();
      },
      clipboardLimit: (on) => {
        if (on !== (getState().clipboardLimit !== false)) toggleClipboardLimit();
      },
      fast: (speed) => changeFast((fast) => setFast(fast, speed)),
      playBefore: (seconds) => setPlayBeforeLength(seconds),
      quickMute: (seconds) => setQuickMuteLength(seconds),
      musicUnder: (db) => setMusicUnder(db),
      bufferMode: (mode) => setBufferMode(mode),
    },
    prefs,
  });
  settingsWindow.open();
}
subscribe(() => settingsWindow?.refresh());
onLanguageChange(() => settingsWindow?.translate());

// The formats the server can write (ids, in its order); asked for once, at start.
api
  .exportFormats()
  .then((formats) => {
    exportFormatIds = formats.map((format) => format.id);
    exportFormatList = formats;
  })
  .catch(() => {});

// Esc does not cancel a running export or automix (owner, 2026-10-22): a lost render is not a
// "clear the selection" press. The notice's Cancel button is the way.

// One background job renders every region to its own file; the jobs list shows progress.
async function exportRegions() {
  const count = regionCount(getState().project?.markers);
  try {
    await api.exportRegions();
    showNotice(t("ui.markers.regions_queued", { count }), "ok");
  } catch (error) {
    showError(error);
  }
}

function sendMarkerEdit(op, args, labelKey) {
  editor.change({ op, args, label: t(labelKey) });
}

// -- clipboard (WP46) -----------------------------------------------------------------------------------

/** `pending`: the clipboard request, when it was started earlier (the boot). */
async function refreshClipboard(pending = api.getClipboard()) {
  try {
    setState({ clipboard: (await pending).entries });
  } catch (error) {
    showStartupFailure("clipboard", error);
  }
  void loadSharedClipboard();
  void loadSeriesShelf();
}

// -- the series shelf (docs/design/CLIPBOARD-SHELVES.md) ------------------------------------------

const seriesShelf = createSeriesShelf({
  api,
  t,
  setState,
  notify: (text) => showNotice(text, "ok", { undo: false }),
  showError: (error) => showError(error),
});
const loadSeriesShelf = () => seriesShelf.load();
// The Series toggle of a project entry: a copy on the series shelf (same id), or off it again.
const seriesShelfEntry = (id, on) => seriesShelf.toggle(id, on);

// -- clipboard sharing and other projects (WP65) --------------------------------------------------

async function loadSharedClipboard() {
  try {
    setState({ clipboardShared: (await api.getClipboardShared()).entries });
  } catch (error) {
    showStartupFailure("clipboard-shared", error);
  }
}

// The recent projects, with the ones picked by hand in front. The counts are read by the
// server each time, so they are not stale.
async function loadClipboardProjects() {
  try {
    const recent = (await api.getClipboardProjects()).projects;
    const opened = getState().clipboardOpened ?? [];
    const known = new Set(opened.map((project) => project.path));
    setState({ clipboardProjects: [...opened, ...recent.filter((p) => !known.has(p.path))] });
  } catch (error) {
    showError(error);
  }
}

function setForeign(path, value) {
  setState({ clipboardForeign: { ...(getState().clipboardForeign ?? {}), [path]: value } });
}

async function loadForeignClipboard(path) {
  setForeign(path, { status: "loading", entries: [] });
  try {
    const answer = await api.getClipboardProject(path);
    setForeign(path, { status: "ok", entries: answer.entries });
    return answer;
  } catch (error) {
    setForeign(path, { status: "error", entries: [] });
    showError(error);
    return null;
  }
}

function setClipboardView(view) {
  setState({ clipboardView: view });
  if (view === "series") void loadSeriesShelf();
  if (view === "shared") void loadSharedClipboard();
  if (view === "others") void loadClipboardProjects();
}

function showClipboard(view) {
  focusPanel("clipboard");
  setClipboardView(view);
}

function toggleClipboardProject(path) {
  const open = getState().clipboardExpanded ?? [];
  if (open.includes(path)) {
    setState({ clipboardExpanded: open.filter((item) => item !== path) });
    return;
  }
  setState({ clipboardExpanded: [...open, path] });
  void loadForeignClipboard(path);
}

// Any project's clipboard, read-only: the desktop picks the folder natively; a browser types it.
const clipboardPicker = () =>
  typeof globalThis.pywebview?.api?.pick_project_folder === "function"
    ? globalThis.pywebview.api
    : null;

async function openClipboardProjectAt(path) {
  const answer = await loadForeignClipboard(path);
  if (!answer) return;
  const project = {
    name: answer.project.name,
    path: answer.project.path,
    last_opened: "",
    entries: answer.entries.length,
  };
  const opened = [
    project,
    ...(getState().clipboardOpened ?? []).filter((p) => p.path !== project.path),
  ];
  const expanded = getState().clipboardExpanded ?? [];
  // The server resolved the path (links, trailing slash): list and expand it under that name.
  if (project.path !== path) setForeign(project.path, { status: "ok", entries: answer.entries });
  setState({
    clipboardOpened: opened,
    clipboardExpanded: expanded.includes(project.path) ? expanded : [...expanded, project.path],
  });
  void loadClipboardProjects();
}

async function openClipboardProject() {
  showClipboard("others");
  const picker = clipboardPicker();
  if (!picker) {
    queueMicrotask(() => $("panel-clipboard").querySelector(".clip-path")?.focus());
    return;
  }
  try {
    const path = await picker.pick_project_folder();
    if (path) await openClipboardProjectAt(path);
  } catch (error) {
    showError(error);
  }
}

async function shareClipboardEntry(id, on) {
  try {
    const answer = await api.shareClipboardEntry(id, on);
    setState({ clipboard: answer.entries, clipboardShared: answer.shared });
    showNotice(t(on ? "ui.clipboard.shared" : "ui.clipboard.unshared"), "ok", { undo: false });
  } catch (error) {
    showError(error);
  }
}

// Copy an entry of the shared store or another project into this project's clipboard. It becomes
// the newest entry and is picked, so the paste keys paste it. Returns the copy, or null.
async function adoptClipboardEntry(entry, from, { quiet = false, shelf = "" } = {}) {
  try {
    const answer = await adoptRequest(api, entry, from, shelf);
    setState({ clipboard: answer.entries, clipboardSelected: answer.entry.id });
    if (!quiet) {
      showNotice(t("ui.clipboard.adopted", { name: entryTitle(answer.entry, rateOf(), t) }), "ok", {
        undo: false,
      });
    }
    return answer.entry;
  } catch (error) {
    showError(error);
    return null;
  }
}

const rateOf = () => getState().project?.rate ?? 48000;

// Copy changes no project: it has its own route. A new copy becomes the newest entry, so
// the tab's pick is dropped and Mod+V pastes what was just copied. Returns whether it worked.
async function copyToClipboard(body) {
  try {
    const answer = await api.copyToClipboard(body);
    setState({ clipboard: answer.entries, clipboardSelected: null });
    return true;
  } catch (error) {
    showError(error);
    return false;
  }
}

// How many other project windows this desktop app has: the menu item is greyed out at zero.
// Asked when this window gains focus (a window opened or closed elsewhere is noticed when
// you come back here), when the desktop bridge is ready, and after a send.
async function refreshOtherWindows() {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.other_windows !== "function") return;
  try {
    setState({ otherWindows: (await bridge.other_windows()).length });
  } catch (error) {
    console.debug("other windows:", error);
  }
}
window.addEventListener("pywebviewready", () => void refreshOtherWindows());
window.addEventListener("focus", () => void refreshOtherWindows());

// The number chip of a Clipboard row: a small menu of the cart slots (cart-model.js), the
// entry's own checked, and "None". Picking a number another entry holds moves it here.
function pickCartSlot(entryId, event) {
  const entry = (getState().clipboard ?? []).find((item) => item.id === entryId);
  const box = event.currentTarget?.getBoundingClientRect?.();
  const items = [
    ...cartSlots(getState()).map(({ slot, entry: holder }) => ({
      id: String(slot),
      label:
        holder && holder.id !== entryId ? `${slot} · ${holder.name || holder.id}` : String(slot),
      enabled: true,
      checked: entry?.cart === slot,
    })),
    { id: "none", label: t("ui.clipboard.cart_none"), enabled: entry?.cart != null },
  ];
  openContextMenu({
    x: box?.left ?? event.clientX,
    y: (box?.bottom ?? event.clientY) + 2,
    items,
    onPick: (id) =>
      void clipboardAction(() =>
        api.setClipboardCart(entryId, id === "none" ? null : Number(id)),
      )(),
  });
}

// Copy to other window (desktop only): the entry goes onto the clipboard of the project open
// in another window of this app; with several, a small menu asks which. The window that gets
// it says so (kuulasClipboardArrived below) and the paste is made there, as ever.
async function sendToOtherWindow(entry) {
  const bridge = globalThis.pywebview?.api;
  if (typeof bridge?.other_windows !== "function") {
    showNotice(t("ui.sendwindow.desktop_only"), "ok", { undo: false });
    return;
  }
  try {
    const choice = windowChoice(await bridge.other_windows());
    setState({ otherWindows: choice.kind === "none" ? 0 : (choice.items?.length ?? 1) });
    if (choice.kind === "none") {
      showNotice(t("ui.sendwindow.none"), "ok", { undo: false });
      return;
    }
    const folder = choice.kind === "one" ? choice.target.folder : await pickWindow(choice.items);
    if (!folder) return;
    const answer = await bridge.send_to_window(folder, entry);
    showNotice(
      answer.ok ? t("ui.sendwindow.sent", { name: answer.name }) : t("ui.sendwindow.gone"),
      "ok",
      { undo: false },
    );
  } catch (error) {
    showError(error);
  }
}

// A small menu in the middle of the window: which window? Resolves to the folder, or null.
function pickWindow(items) {
  return new Promise((resolve) => {
    let picked = null;
    openContextMenu({
      x: Math.round(window.innerWidth / 2) - 80,
      y: Math.round(window.innerHeight / 3),
      items: [{ separator: true, caption: t("ui.sendwindow.pick") }, ...items],
      onPick: (id) => {
        picked = id;
      },
      // The menu closes before it reports the pick: answer one tick later.
      onClose: () => setTimeout(() => resolve(picked), 0),
    });
  });
}

// Closing the window while a transcription runs (desktop.py Bridge.closing): the window stays open
// and asks. The jobs run in a process of their own, so "keep going" is a real answer.
globalThis.kuulasQuitAsk = async ({ count = 1, titles = [] } = {}) => {
  const answer = await confirmDialog.choose({
    title: t("ui.quit.title"),
    body: t("ui.quit.body", { count, names: titles.join(", ") }),
    buttons: [
      { label: t("ui.quit.stay"), value: "stay", icon: "undo", cancel: true },
      { label: t("ui.quit.cancel_jobs"), value: "cancel", icon: "close" },
      { label: t("ui.quit.background"), value: "background", icon: "check", primary: true },
    ],
  });
  if (answer === "stay") return;
  await globalThis.pywebview?.api?.quit_window(answer === "cancel");
};

// Called by the desktop bridge (Bridge.send_to_window) in the window that received an entry.
globalThis.kuulasClipboardArrived = (note) => {
  void refreshClipboard();
  setState({ clipboardSelected: null });
  const values = arrivedValues(note);
  const keys =
    keyboard.format(shortcutsFor("edit.paste", keyboard.entries())[0] ?? "") || t("cmd.edit.paste");
  showNotice(
    values.name
      ? t("ui.sendwindow.arrived", { ...values, keys })
      : t("ui.sendwindow.arrived_unnamed", { from: values.from, keys }),
    "ok",
    { undo: false },
  );
};

// "Clear old entries": keep the newest `keep` of this project's, say how many went.
async function clearOldClipboard(keep) {
  try {
    const answer = await api.clearOldClipboard(keep);
    setState({ clipboard: answer.entries, clipboardSelected: null });
    showNotice(
      answer.removed > 0
        ? t("ui.clipboard.cleared", { count: answer.removed })
        : t("ui.clipboard.cleared_none"),
      "ok",
      { undo: false },
    );
    return answer.removed;
  } catch (error) {
    showError(error);
    return 0;
  }
}

// Every entry action answers with the whole list, so the tab cannot drift from the file.
const clipboardAction = (call) => async () => {
  try {
    setState({ clipboard: (await call()).entries });
  } catch (error) {
    showError(error);
  }
};

// "Paste again" follows the tab's mode choice; the tab's target choice is read by the command.
const pasteCommand = (state) => (state.pasteMode === "insert" ? "edit.paste_insert" : "edit.paste");

// The Material tab (docs/design/MATERIAL.md): every recording and how much of it is played.
let materialTimer = null;
function loadMaterial() {
  clearTimeout(materialTimer);
  materialTimer = setTimeout(async () => {
    try {
      setState({ material: await api.getMaterial(), materialFailed: false });
    } catch (error) {
      setState({ materialFailed: true }); // the panel says it, with Try again
      showError(error);
    }
  }, 150);
}
async function copyMaterialRecording(id) {
  try {
    const answer = await api.copyMaterial(id);
    setState({ clipboard: answer.entries, clipboardSelected: null });
    const name = answer.entries[0]?.name ?? "";
    showNotice(t("ui.material.copied", { name }), "ok", { undo: false });
    return true;
  } catch (error) {
    showError(error);
    return false;
  }
}
const materialPanel = createMaterialPanel({
  root: $("materials-recordings"),
  actions: {
    filter: (name) => setState({ materialFilter: name }),
    text: (value) => setState({ materialText: value }),
    copy: (id) => void copyMaterialRecording(id),
    import: () => void keyboard.registry.run("app.import", null, getState()),
    retry: loadMaterial,
    async restore(take, seconds) {
      try {
        apply(await api.restoreTake(take));
        loadMaterial();
        showNotice(t("ui.material.restored", { take, time: formatClock(seconds) }), "ok");
      } catch (error) {
        showError(error);
      }
    },
    async place(id) {
      if (await copyMaterialRecording(id)) {
        keyboard.registry.run("edit.paste", null, getState());
      }
    },
  },
});

const clipboardPanel = createClipboardPanel({
  root: $("panel-clipboard"),
  actions: {
    select: (id) => setState({ clipboardSelected: id }),
    rename: (id, name) => void clipboardAction(() => api.renameClipboardEntry(id, name))(),
    move: (id, before) => void clipboardAction(() => api.moveClipboardEntry(id, before))(),
    pickCart: (id, event) => pickCartSlot(id, event),
    contextMenu: (id, event) => {
      setState({ clipboardSelected: id });
      showPanelMenu("clipboard", event);
    },
    remove: (id) => {
      if (getState().clipboardSelected === id) setState({ clipboardSelected: null });
      void clipboardAction(() => api.deleteClipboardEntry(id))();
    },
    choose: (patch) => setState(patch),
    filter: (text) => setState({ clipboardFilter: text }),
    share: (id, on) => void shareClipboardEntry(id, on),
    view: (name) => setClipboardView(name),
    toggleProject: (path) => toggleClipboardProject(path),
    openProject: () => keyboard.registry.run("clipboard.open_project", null, getState()),
    openPath: (path) => void openClipboardProjectAt(path),
    hasPicker: () => clipboardPicker() !== null,
    now: () => Date.now() / 1000,
    adopt: (entry, from, shelf = "") => void adoptClipboardEntry(entry, from, { shelf }),
    async pasteHere(entry, from, shelf = "") {
      if (await adoptClipboardEntry(entry, from, { quiet: true, shelf })) {
        keyboard.registry.run(pasteCommand(getState()), null, getState());
      }
    },
    cartTrim: (value) => {
      const db = cartTrim(value);
      prefs.set(CART_TRIM_KEY, String(db));
      setState({ cartTrim: db });
    },
    keep: (value) => setState({ clipboardKeep: Number(value) }),
    clearOld: () => keyboard.registry.run("edit.clear_old_clipboard", null, getState()),
    preview(id) {
      setState({ clipboardSelected: id });
      keyboard.registry.run("edit.preview_clipboard", null, getState());
    },
    // The playing chip's Stop. Mixed into a playing timeline only its voice goes away and the
    // timeline plays on; played alone, the transport's stop ends it (the playhead goes back).
    stopPreview() {
      if (previewStop(getState()) === "preview") {
        setState({ clipboardPlaying: null });
        void api.stopClipboardPreview().catch(showError);
      } else {
        void transport.stop();
      }
    },
    canPasteAgain: (state) => keyboard.registry.can(pasteCommand(state), state),
    seriesShelf: (id, on) => void seriesShelfEntry(id, on),
    seriesRemove: (id) => void seriesShelfEntry(id, false),
    seriesPlace: () => keyboard.registry.run("series.music_place", null, getState()),
    openSeries: () => keyboard.registry.run("series.dialog", null, getState()),
    dragStart: (entry, source) => clipboardDrag.start(entry, source),
    dragEnd: () => clipboardDrag.end(),
    pasteAgain(id) {
      setState({ clipboardSelected: id });
      keyboard.registry.run(pasteCommand(getState()), null, getState());
    },
  },
});
const markersPanel = createMarkersPanel({
  root: $("panel-markers"),
  actions: {
    jumpLeftOff: () => keyboard.registry.run("nav.to_resume", null, getState()),
    jump(id) {
      const marker = getState().project?.markers?.find((item) => item.id === id);
      if (!marker) return;
      setState({ markerSelected: id });
      jumpTo(marker.start);
    },
    rename: (id, name) =>
      sendMarkerEdit("rename_marker", { marker_id: id, name }, "ui.markers.history.rename"),
    setKind: (id, kind) =>
      sendMarkerEdit("set_marker_kind", { marker_id: id, kind }, "ui.markers.history.kind"),
    remove(id) {
      setState({ markerSelected: id });
      keyboard.registry.run("marker.delete", null, getState());
    },
    jumpClip(clipId, start) {
      setState({ selection: new Set([clipId]) });
      jumpTo(start);
    },
    syncCause: (clipId) => api.getSyncCause(clipId).then((answer) => answer.cause),
    can: (id, state) => keyboard.registry.can(id, state),
    run: (id) => keyboard.registry.run(id, null, getState()),
  },
});

// Another window of kuulas may have copied something: look again when this one is back.
window.addEventListener("focus", () => void refreshClipboard());

// -- cut candidates (WP18) ------------------------------------------------------------------------------

let candidatesToken = 0;

/** Fetch the list again (the newest answer wins). The frames move with every edit, so this
 * runs whenever the head changes, not only while the tab is showing: the timeline draws them. */
async function refreshCandidates() {
  const mine = ++candidatesToken;
  try {
    const answer = await api.getCandidates();
    if (mine === candidatesToken) {
      setState({ candidates: answer.candidates, candidateSummary: answer.summary });
    }
    return answer;
  } catch (error) {
    if (mine === candidatesToken) showError(error);
    return null;
  }
}

// A row picked (click, Alt+Down/Up or the arrows): the play cursor goes to its start, the timeline
// scrolls so it shows, and the preview bar's numbers are fetched.
function selectCandidate(row) {
  const state = getState();
  const patch = { candidateCurrent: row.id, candidatePreview: null };
  if (row.start !== null) {
    patch.scroll = View.clampScroll(
      scrollToShow(row.start, { scroll: state.scroll, zoom: state.zoom, width: width() }),
      state.zoom,
      width(),
      totalFrames(),
    );
  }
  setState(patch);
  if (row.start === null) return;
  jumpTo(row.start);
  api
    .getCandidatePreview(row.id)
    .then((data) => {
      if (getState().candidateCurrent === row.id) {
        setState({ candidatePreview: { id: row.id, ...data } });
      }
    })
    .catch(showError);
}

async function findCandidates() {
  const before = new Set(getState().candidates.map((row) => row.id));
  setState({ candidateBusy: true, candidateFound: null });
  try {
    apply(await api.command("candidates_detect", {}));
    const answer = await refreshCandidates();
    const after = new Set((answer?.candidates ?? []).map((row) => row.id));
    setState({
      candidateFound: {
        added: [...after].filter((id) => !before.has(id)).length,
        dropped: [...before].filter((id) => !after.has(id)).length,
      },
    });
  } catch (error) {
    showError(error);
  } finally {
    setState({ candidateBusy: false });
  }
}

// A decision: the row says at once what was done to it, and the next open candidate is current
// before the server has answered, so quick key presses decide one candidate each.
const deciding = new Set(); // ids whose answer is still on its way
let decisions = 0;
const nextOpen = (rows) =>
  stepTarget(
    listedRows(rows, true).filter((row) => !deciding.has(row.id)),
    { currentId: null, playhead: getState().playhead - 1 },
    1,
  );

async function decide(id, kind, send, said) {
  if (deciding.has(id)) return;
  deciding.add(id);
  const mine = ++decisions;
  const takeBack = candidatesPanel.leave(id, kind);
  const next = nextOpen(getState().candidates ?? []);
  if (next) setState({ candidateCurrent: next.id, candidatePreview: null });
  try {
    apply(await send());
    showNotice(t(said), "ok", { undo: true });
    // The answer itself, not the state: a newer refresh (the live channel's) may still be
    // in flight and the state then still lists the candidate just decided as open.
    const answer = await refreshCandidates();
    // The frames have moved, so the play cursor goes to the next one only now; the latest
    // decision does it for all.
    const there = answer && mine === decisions ? nextOpen(answer.candidates) : null;
    if (there) selectCandidate(there);
  } catch (error) {
    takeBack();
    if (mine === decisions) setState({ candidateCurrent: id });
    showError(error);
  } finally {
    deciding.delete(id);
  }
}

const applyCandidate = (id, mode) =>
  decide(
    id,
    mode,
    () => api.command("candidate_apply", { id, mode }),
    mode === "soft" ? "ui.candidates.deleted" : "ui.candidates.cut",
  );
const keepCandidate = (id) =>
  decide(
    id,
    "kept",
    () => api.command("candidate_set_state", { id, state: "kept" }),
    "ui.candidates.kept",
  );

async function markCandidate(start, end, track) {
  try {
    apply(await api.command("candidate_mark", { start, end, track_id: track }));
    showNotice(t("ui.candidates.marked"), "ok", { undo: true });
    await refreshCandidates();
  } catch (error) {
    showError(error);
  }
}

// Preview: one play request; the engine skips the candidate with a crossfade
// (candidates-preview.js). The project is not touched.
async function previewCandidate(row) {
  try {
    const request = previewRequest(await api.getCandidatePreview(row.id));
    if (!request) return;
    showNotice(t("ui.candidates.preview_running"), "ok");
    await transport.preview(request.at, request.until, request.skip);
  } catch (error) {
    showError(error);
  }
}

const candidatesPanel = createCandidatesPanel({
  root: $("panel-candidates"),
  getState,
  actions: {
    select: (row) => selectCandidate(row),
    find: () => keyboard.registry.run("candidate.find", null, getState()),
    toggleOpenOnly: () => keyboard.registry.run("candidate.filter", null, getState()),
    can: (id, state) => keyboard.registry.can(id, state),
    run: (id) => keyboard.registry.run(id, null, getState()),
  },
});

// -- help ---------------------------------------------------------------------------------------------

// Help reads the command registry and the keymap the user has (entries(): the
// defaults with their overrides), the same data the cheat sheet and menus read.
const help = createHelpPanel({
  root: $("panel-help"),
  revealPanel(name) {
    if (!SIDEBAR_TABS.includes(name)) return;
    silencePanel?.close();
    blockLevelPanel?.close();
    help.close();
    focusPanel(name);
  },
  keymap: () => keyboard.entries(),
  format: (combo) => keyboard.format(combo),
  commands: () => keyboard.registry.ids().filter((id) => keyboard.registry.status(id) === "ready"),
  runCommand: (id) => keyboard.registry.run(id, null, getState()),
  getContext() {
    const state = getState();
    const active = document.activeElement;
    return {
      control: active?.closest?.("[data-help-id]")?.dataset.helpId ?? null,
      empty: !state.project?.tracks?.length,
      panel: state.panel,
      inHeaders: Boolean(active && $("track-headers").contains(active)),
      selection: state.selection.size,
      focusTrack: state.focusTrack,
      focusBus: state.focusBus,
      focusMode: Boolean(state.focusMode),
      // F1 on a menu item: the command it runs.
      command: active?.closest?.("#menubar [data-command]")?.dataset.command ?? null,
    };
  },
  async fetchText(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.text();
  },
});
$("help-button").addEventListener("click", () => void help.open());

const timeline = createTimeline({
  liveTake: recordView.liveTake,
  stack: $("timeline-stack"),
  waveCanvas: $("wave"),
  overlayCanvas: $("timeline"),
  playheadCanvas: $("playhead"),
  getState,
  playheadAt: playheadNow,
  actions: {
    pointerDown: onPointerDown,
    seek: (frame) => void transport.seek(frame),
    scrub: (frame, velocity) => void transport.scrub(frame, velocity),
    // A marker flag dragged along the ruler (owner, 2026-11-01): one undoable move on release.
    moveMarker({ markerId, frame }) {
      const marker = getState().project?.markers.find((item) => item.id === markerId);
      if (!marker || marker.start === frame) return;
      editor.change({
        op: "move_marker",
        args: { marker_id: markerId, start: frame },
        label: t("ui.markers.history.move"),
        done: () => {
          setState({ markerSelected: markerId });
          showNotice(t("ui.markers.moved", { name: marker.name }), "ok", { undo: true });
        },
      });
    },
    renameMarker({ markerId, name }) {
      const marker = getState().project?.markers.find((item) => item.id === markerId);
      if (!marker || marker.name === name) return;
      sendMarkerEdit("rename_marker", { marker_id: markerId, name }, "ui.markers.history.rename");
    },
    // A click on a clip (no travel) also completes a lone in or out mark (marks.js).
    clickSeek: (frame) => {
      const mark = implicitMarkPlan(getState(), frame);
      if (mark) setState(mark);
      void transport.seek(frame);
    },
    contextMenu: (hit, event) => showTimelineMenu(hit, event),
    rangeDragged: onRangeDragged,
    // A drag held at the timeline's edge (edge-scroll.js): a manual scroll, so Follow lets go.
    scrollBy(frames) {
      fitWhole = false;
      markPaused();
      const state = getState();
      setState({ scroll: View.clampScroll(state.scroll + frames, state.zoom, width(), viewEnd()) });
    },
    hint(text) {
      const hint = $("menu-hint");
      if (!hint) return;
      hint.textContent = text ?? "";
      hint.hidden = !text;
      const keyhints = $("keyhints");
      if (keyhints) keyhints.hidden = Boolean(text);
    },
    toggleClipMute(clipId, hit) {
      const plan = clipToggleMutePlan(getState().project, clipId, hit?.gate);
      if (!plan) return;
      noteCoreLoop("timeline.alt_mute");
      editor.change({
        op: plan.op,
        args: plan.args,
        label: t(plan.label.key),
        provisional: (p) => patchClip(p, clipId, { muted: plan.args.muted }),
      });
    },
    clipDrag({ ids, move, alone = false, coalesce = null }) {
      // Alt held: it then asks whether the clip should stay free from sync (owner, 2026-10-16).
      // Nothing but an explicit group moves along with it (WP83).
      const change = clipDragChange(ids, move);
      if (!change) return;
      noteCoreLoop("timeline.clip_move");
      setState({ selection: new Set(ids) }); // the press selected one clip; a move keeps all
      editor.change({
        op: change.op,
        args: change.args,
        label: t(change.labelKey),
        // A portion's drag shares its open's key, so the open and the move undo as one step.
        coalesce,
        done: alone ? () => void askToFree(ids) : undefined,
      });
    },
    // A drag on an implicit portion (clip-drag.js portionDragEdit): open it as a clip, then
    // `done(id)` with the new clip's id (null when it cannot be found), so the drag moves it.
    // The new clip is selected at once, as after M, so a cancelled drag leaves it picked.
    openPortion(edit, done) {
      const before = getState().project;
      const track = before?.tracks?.find((item) => item.id === edit.args.track_id);
      const source = track?.clips.find((item) => item.id === edit.args.clip_id) ?? null;
      editor.change({
        op: edit.op,
        args: edit.args,
        label: t("cmd.app.auto_silence"),
        coalesce: edit.coalesce,
        done: (response) => {
          const id = openedRegionClip(
            response.project,
            edit.args.track_id,
            edit.args.at,
            source,
            track?.gate,
          );
          setState({ ...(id ? { selection: new Set([id]) } : {}), implicitRangeTarget: null });
          done(id);
        },
      });
    },
    clipGain({ clipId, gain }) {
      const { op, args, coalesce, labelKey } = gainChange(clipId, gain);
      editor.change({
        op,
        args,
        coalesce,
        label: t(labelKey),
        provisional: (p) => patchClip(p, clipId, { gain_db: gain }),
      });
    },
    // Double-click on the gain line: the envelope's new points, one undo step.
    clipEnvelope({ clipId, points, coalesce }) {
      const { op, args, labelKey } = envelopeChange(clipId, points);
      editor.change({
        op,
        args,
        coalesce,
        label: t(labelKey),
        provisional: (p) => patchClip(p, clipId, { envelope: points }),
      });
    },
    clipFade({ clipId, side, frames }) {
      const { op, args, coalesce, labelKey } = fadeChange(clipId, side, frames);
      editor.change({
        op,
        args,
        coalesce,
        label: t(labelKey),
        provisional: (p) => patchClip(p, clipId, { [`fade_${side}`]: frames }),
      });
    },
    edgeDrag({ clipId, trackId, edge, frame, ripple, overwrite, alone, implicitRange }) {
      if (implicitRange) {
        const source = getState()
          .project?.tracks?.find((item) => item.id === trackId)
          ?.clips.find((item) => item.id === clipId);
        const regionStart = edge === "start" ? frame : implicitRange[0];
        const regionEnd = edge === "end" ? frame : implicitRange[1];
        editor.change({
          op: "trim_auto_silence_edge",
          args: {
            clip_id: clipId,
            start: implicitRange[0],
            end: implicitRange[1],
            edge,
            frame,
          },
          label: t("cmd.app.auto_silence"),
          done: (response) => {
            const track = response.project?.tracks?.find((item) => item.id === trackId);
            const clip = track?.clips?.find(
              (item) =>
                item.start === regionStart &&
                item.start + item.length === regionEnd &&
                item.ungated &&
                item.media === source?.media &&
                (item.offset ?? 0) === (source.offset ?? 0) + regionStart - source.start,
            );
            setState({
              ...(clip ? { selection: new Set([clip.id]) } : {}),
              implicitRangeTarget: null,
            });
          },
        });
        return;
      }
      const { op, args, labelKey } = edgeChange(
        clipId,
        edge,
        frame,
        ripple,
        overwrite !== false,
        Boolean(alone),
      );
      editor.change({ op, args, label: t(labelKey) });
    },
    openGate: openGateStretch,
    locateMedia: () => void openLocateMedia(),
    editPlaceholder(placeholder) {
      setState({ placeholderSelected: placeholder.id });
      keyboard.registry.run("placeholder.edit", null, getState());
    },
    wheel: onWheel,
    resized() {
      if (fitWhole && getState().project) fitWholeEdit();
      autoFit(getState());
      if (getState().focusMode) resizeFocus({ animate: false });
      updateLanesScroll(getState());
      overview?.redraw();
    },
  },
});
// A clipboard entry dragged from the Clipboard tab onto the timeline (clipboard-drag.js): outlines
// while dragging, and the drop is one paste (adopted into this project first when it comes from
// another shelf). Esc ends a native drag with dragend, which pastes nothing.
const clipboardDrag = createClipboardDrag({
  getState,
  timeline,
  adopt: (entry, source) =>
    adoptClipboardEntry(entry, source.from, { quiet: true, shelf: source.shelf }),
  paste: (args, entry) =>
    keyboard.sendPlan(
      dropPastePlan(
        { ...entry, id: args.entry_id },
        { at: args.at, targetTracks: args.target_tracks },
        args.mode,
      ),
    ),
});
window.addEventListener("dragover", (event) => void clipboardDrag.over(event));
window.addEventListener("drop", (event) => {
  if (clipboardDrag.active()) void clipboardDrag.drop(event);
});
overview = createOverview({
  canvas: $("overview"),
  getState,
  getTimelineWidth: width,
  getLiveEnd: () => recordView.liveFrame(),
  actions: {
    scrollTo(scroll) {
      fitWhole = false;
      // Detach Follow first, as the wheel and the zoom do (see markPaused).
      markPaused();
      setState({ scroll: View.clampScroll(scroll, getState().zoom, width(), viewEnd()) });
    },
  },
});

// The rendered mix's banner and the dimmed track controls (render-listen-view.js).
const renderListenView = createRenderListenView({
  t,
  listen: (on) => setRenderListen(on),
  formatWhen: (iso) => renderWhen(iso, formatAbsoluteTime(iso)),
  rate,
  notice: (text) => showNotice(text, "ok"),
});

// Preview mix: a stretch through the automixer, heard in place (mix-preview.js), and its bar.
const mixPreview = createMixPreview({
  api,
  getState,
  setState,
  apply,
  transport,
  selected: () => exportSelection()?.range ?? null,
  length: totalFrames,
  rate,
  form: loadForm,
  isRecording: () => recordView.liveFrame() !== null,
  onError: showError,
  onFailed: (job) => {
    const { text, kind } = automixToast(job, t).notice;
    const action = { label: t("ui.automix.show_log"), run: () => void openAutomixLog() };
    showNotice(text, kind, { action });
  },
});
const mixPreviewView = createMixPreviewView({ t, rate, preview: mixPreview });

// The Alku / Loppu / Pituus readout in the transport corner.
const marksCorner = createMarksCorner({
  root: document.querySelector(".rcol"),
  getState,
  rate,
  format: frameToTime,
  limit: totalFrames,
  run: (id) => keyboard.registry.run(id, null, getState()),
  patch: setState,
  copy: (text) => void clock.copy(text),
  liveFrame: () => recordView.liveFrame(),
  t,
});

// The big play-cursor time: click copies it, double-click (or Spot, Cmd+J) types a time to jump to.
const clock = createClock({
  el: $("timecode"),
  getState,
  rate,
  limit: totalFrames,
  format: frameToTime,
  jump: jumpTo,
  spot(frame) {
    const plan = spotPlan(getState(), frame);
    if (plan.kind === "playhead") {
      jumpTo(plan.frame);
      return;
    }
    editor.change({ op: plan.op, args: plan.args });
  },
  notify: showNotice,
  t,
});

// -- render -----------------------------------------------------------------------------------------------

function spanText(state) {
  const info = View.describeZoom(state.zoom, viewLevels(), { width: width(), rate: rate() });
  if (info.kind === "whole") return t("ui.zoom.whole");
  if (info.kind === "samples") return t("ui.zoom.samples");
  const { unit, value } = View.spanParts(info.seconds);
  return t(`ui.zoom.${unit}`, { value: formatNumber(value, { digits: GAIN_DIGITS(value) }) });
}

// The status bar's scope chip (WP83): what the next range operation touches, from the one scope
// function (range-scope.js). A warning tone when no track is selected in selected-only mode.
function updateScopeChip(state) {
  const el = $("scope-chip");
  const chip = scopeChip(state);
  el.hidden = chip === null || !state.project;
  if (el.hidden) return;
  el.classList.toggle("warn", chip.kind === "none");
  el.setAttribute("aria-label", t("ui.scope.chip_title"));
  if (chip.kind === "clips") {
    // The clips were selected after the marks: they are what Backspace, X and copy touch.
    el.textContent = t("ui.scope.chip_clips", { count: chip.count });
    return;
  }
  if (chip.kind === "none") {
    el.textContent = t("ui.scope.chip_none");
    return;
  }
  const where = chip.all
    ? t("ui.scope.where_all", { count: chip.count })
    : t("ui.scope.where_some", { names: chip.names.join(", ") });
  el.textContent =
    chip.kind === "range"
      ? t("ui.scope.chip_range", {
          from: frameToTime(chip.start, rate()),
          to: frameToTime(chip.end, rate()),
          where,
        })
      : t("ui.scope.chip_mode", { where });
}

// "2 clips · 37,8 s": the selected clips; pointing at it tells their times (the marks are in
// the corner).
function updateRangeInfo() {
  const el = $("range-info");
  const state = getState();
  const text = rangeShort(state, rate(), formatNumber, t);
  el.hidden = text === null;
  if (text !== null) {
    el.textContent = text;
    el.title = rangeLine(state, rate(), frameToTime, t) ?? "";
  }
  const pasteInfo = $("paste-range-info");
  const pasteText = pasteRangeNotice(state, rate(), frameToTime, t);
  pasteInfo.hidden = pasteText === null;
  if (pasteText !== null) pasteInfo.textContent = pasteText;
}
let lastLoopKey = "null";

function render(state, patch, previous = null) {
  const changed = patch ? new Set(Object.keys(patch)) : null;
  const touched = (...names) => changed === null || names.some((name) => changed.has(name));
  timeline.redraw();
  if (
    touched(
      "project",
      "scroll",
      "zoom",
      "scrollY",
      "laneHeight",
      "laneHeights",
      "focusHeights",
      "focusMode",
      "collapsedBuses",
      "waveformMode",
      "waveformScale",
      "waveformGain",
      "showGates",
      "focusBus",
      "busHeight",
      "groupGap",
      // The silent states and inactive lanes drawn by the waveform layer (SILENCE-VISUALS.md).
      "silencePreview",
      "missingMedia",
      "inactiveStyle",
      "rangeMode",
      "trackSelection",
      "rangeTracks",
    )
  ) {
    timeline.redrawWaveforms();
  }
  if (
    touched(
      "project",
      "scroll",
      "zoom",
      "playhead",
      "candidates",
      "sidebarTab",
      "sidebarShown",
      "silencePreview",
      "inPoint",
      "outPoint",
      "timeArea",
    )
  ) {
    overview.redraw();
  }
  if (touched("playhead", "project")) {
    const time = frameToTime(state.playhead, rate());
    clock.render(time);
    // The hour form is wider, so the corner sets it smaller.
    $("timecode").classList.toggle("hour", time.split(":").length > 2);
  }
  if (touched("project", "selection", "inPoint", "outPoint", "clipboard")) updateRangeInfo();
  if (touched("project", "series")) updateSeriesChip(state);
  if (touched("project", "inPoint", "outPoint")) marksCorner.render(state);
  if (touched("render")) renderListenView.update(state);
  if (touched("mixPreview", "previewBar")) mixPreviewView.update(state);
  if (touched("playing")) {
    if (state.playing) startPlayheadTicker();
    levelMeter.playing(state.playing);
    silencePanel?.playingChanged();
  }
  if (touched("project")) {
    silencePanel?.projectChanged();
    blockLevelPanel?.projectChanged();
  }
  if (touched("clipboardPlaying") && !state.clipboardPlaying) finishCartPlay();
  if (touched("playing", "clipboardPlaying")) {
    // A clipboard preview playing: the Play button stops it (transport.toggle).
    const sounding = state.playing || Boolean(state.clipboardPlaying);
    $("play-icon").textContent = sounding ? "■" : "▶";
    $("play-label").textContent = t(sounding ? "ui.transport.stop" : "ui.transport.play");
  }
  if (touched("loop", "project", "inPoint", "outPoint", "timeArea", "selection", "previewBar")) {
    const button = $("loop");
    button.setAttribute("aria-pressed", String(state.loop));
    button.disabled = !keyboard.registry.can("transport.loop", state);
    button.setAttribute("aria-label", t(state.loop ? "ui.transport.loop_on" : "ui.transport.loop"));
    // A new range or a switch while playing goes to the engine without stopping.
    // Not where the playhead is: a preview's stretch that is only passed through does not loop.
    const { previewBar, ...own } = state;
    const loopKey = JSON.stringify([activeLoop(own), previewBar?.range ?? null]);
    if (loopKey !== lastLoopKey) {
      lastLoopKey = loopKey;
      if (state.playing) void transport.resendLoop();
    }
  }
  if (touched("speed", "playing", "fast", "project", "languageChoice")) {
    const fastButton = $("fast-listen");
    fastButton.setAttribute("aria-pressed", String(state.fast.active));
    fastButton.textContent = t("ui.transport.fast_button", {
      speed: formatNumber(state.fast.fast, { digits: 2 }),
    });
    fastButton.classList.toggle("on", state.fast.active);
    fastButton.disabled = !keyboard.registry.can("transport.speed", state);
    const chip = $("speed-chip");
    // Fast listening plays at its speed too: its button already says so.
    const label = state.fast.active ? null : chipSpeed(state.speed, state.playing, formatNumber);
    chip.hidden = label === null;
    if (label !== null) chip.textContent = t("ui.speed.chip", { speed: label });
    chip.title = t("ui.speed.chip_title");
    chip.setAttribute("aria-label", chip.title);
    const slider = $("fast-speed");
    if (Number(slider.value) !== state.fast.fast) slider.value = String(state.fast.fast);
    slider.setAttribute(
      "aria-valuetext",
      t("ui.speed.chip", { speed: formatNumber(state.fast.fast, { digits: 2 }) }),
    );
  }
  if (touched("zoom", "project", "scroll")) {
    const view = t(views.current === "close" ? "ui.view.close" : "ui.view.wide");
    // The span shown, and a click changes it; which view it is stays in the tooltip.
    const span = t("ui.zoom.label", { view, span: spanText(state) });
    $("view-toggle").textContent = spanText(state);
    $("view-toggle").title = `${span}. ${t("ui.view.toggle")}`;
    $("view-toggle").setAttribute("aria-pressed", String(views.current === "close"));
  }
  if (touched("live")) {
    const chip = $("live-chip");
    chip.hidden = state.live === "open";
    chip.textContent = t(
      state.live === "reconnecting" ? "ui.live.reconnecting" : "ui.live.connecting",
    );
    chip.title = state.live === "reconnecting" ? t("ui.live.reconnecting_title") : "";
  }
  if (touched("waveformGain")) {
    const button = $("waveform-gain");
    button.hidden = state.waveformGain === 1;
    const value = formatNumber(state.waveformGain, { digits: state.waveformGain < 10 ? 1 : 0 });
    button.textContent = `×${value}`;
    button.title = t("ui.view.waveform_reset", { value });
    button.setAttribute("aria-label", button.title);
  }
  if (touched("followMode", "followPaused")) {
    $("follow").textContent = t(
      state.followMode === "page" ? "ui.view.follow_page" : "ui.view.follow_continuous",
    );
    $("follow").title = t("ui.view.follow_title");
    $("follow").setAttribute("aria-label", `${$("follow").textContent}. ${$("follow").title}`);
    $("follow").setAttribute("aria-pressed", String(state.followPaused));
  }
  if (touched("showGates")) $("show-gates").checked = state.showGates;
  if (
    touched(
      "project",
      "inPoint",
      "outPoint",
      "timeArea",
      "rangeMode",
      "trackSelection",
      "rangeTracks",
      "selection",
      "intent",
    )
  )
    updateScopeChip(state);
  if (touched("waveformMode")) $("waveform-mode").value = state.waveformMode;
  if (
    touched(
      "project",
      "focusTrack",
      "rangeMode",
      "trackSelection",
      "rangeTracks",
      "focusBus",
      "laneHeight",
      "laneHeights",
      "focusHeights",
      "focusMode",
      "collapsedBuses",
      "busHeight",
      "groupGap",
      "loudness",
    )
  ) {
    trackHeaders.update(state);
    trackHeaders.setRecording(recordView.isRecording());
    syncReview.update(state.automaticSync ?? []);
  }
  focusChanged(state, touched);
  if (touched("project", "autoFitTracks", "laneHeights", "collapsedBuses", "busHeight", "groupGap"))
    autoFit(state);
  if (
    touched(
      "project",
      "scrollY",
      "laneHeight",
      "laneHeights",
      "focusHeights",
      "collapsedBuses",
      "busHeight",
      "groupGap",
    )
  )
    updateLanesScroll(state);
  if (touched("project", "selection", "focusTrack", "focusBus")) inspector.update(state);
  if (touched("selection", "focusTrack", "focusBus", "focusMode", "panel")) help.update();
  if (
    touched(
      "clipboard",
      "clipboardSelected",
      "clipboardFilter",
      "clipboardKeep",
      "cartTrim",
      "clipboardPlaying",
      "clipboardLevel",
      "clipboardView",
      "clipboardShared",
      "clipboardSeries",
      "clipboardProjects",
      "clipboardForeign",
      "clipboardExpanded",
      "pasteMode",
      "pasteTarget",
      "project",
      "focusTrack",
      "playhead",
    )
  )
    clipboardPanel.update(state);
  if (touched("project", "markerSelected", "playhead", "inPoint", "outPoint", "syncClips"))
    markersPanel.update(state);
  if (state.sidebarTab === "material" && touched("project", "sidebarTab")) loadMaterial();
  if (touched("project")) void musicReportDialog?.projectChanged();
  if (touched("material", "materialFailed", "materialFilter", "materialText", "sidebarTab"))
    materialPanel.update(state);
  if (state.head && touched("head")) void refreshCandidates();
  if (state.head && touched("head")) void refreshSync();
  if (touched("head") && rangeMemory) {
    const step = stepRangeMemory(rangeMemory, state.head, state);
    rangeMemory = step.memory;
    if (step.patch) setState(step.patch);
  }
  if (
    touched(
      "candidates",
      "candidateSummary",
      "candidateCurrent",
      "candidatesOpenOnly",
      "candidateBusy",
      "candidateFound",
      "candidatePreview",
      "project",
    )
  )
    candidatesPanel.update(state);
  if (touched("candidateSummary")) {
    const open = state.candidateSummary?.open ?? 0;
    candidatesOpen = open;
    $("cand-count").hidden = open === 0;
    $("cand-count").textContent = String(open);
    $("tab-candidates").setAttribute(
      "aria-label",
      tabAccessibleName(t("ui.tabs.candidates"), open),
    );
  }
  if (touched("workspace")) markWorkspaceSwitch();
  if (touched("sidebarShown")) {
    document.querySelector(".editor").dataset.sidebar =
      state.sidebarShown === false ? "hidden" : "shown";
    $("side-toggle").setAttribute("aria-pressed", String(state.sidebarShown !== false));
  }
  if (touched("sidebarTab")) {
    for (const name of SIDEBAR_TABS) {
      $(`panel-${name}`).hidden = state.sidebarTab !== name;
      $(`tab-${name}`).setAttribute("aria-selected", String(state.sidebarTab === name));
      $(`tab-${name}`).tabIndex = state.sidebarTab === name ? 0 : -1;
    }
    applySideTitle();
  }
  if (touched("head", "sidebarTab", "historySelected", "canUndo", "canRedo"))
    historyPanel.update(state);
  if (touched("project")) {
    const empty = $("empty");
    const hasClips = state.project?.tracks.some((track) => track.clips.length > 0);
    empty.hidden = !state.project || hasClips || recordView.isRecording();
    empty.textContent = t("ui.project.empty");
  }
  if (touched("readOnly")) {
    const banner = readOnlyBanner(state.readOnly, { locale: getLanguage() });
    $("readonly-banner").hidden = banner === null;
    $("readonly-banner-text").textContent = banner ? t(banner.key, banner.values) : "";
  }
  if (touched("panel")) {
    for (const node of document.querySelectorAll("[data-panel]")) {
      node.toggleAttribute("data-focused", node.dataset.panel === state.panel);
    }
  }
  // Starting or stopping playback puts Follow back on (follow-model.js).
  let current = state;
  if (previous && previous.playing !== current.playing && current.followPaused) {
    followEvent({ type: current.playing ? "play-start" : "play-stop" });
    current = getState();
  }
  if (touched("playhead", "playing", "zoom", "scroll", "followMode", "followPaused")) {
    follow(current, touched("playhead"));
    current = getState();
  }
  if (touched("playhead", "playing", "zoom", "scroll", "followPaused", "project"))
    updateFollowChip(current);
  alwaysBar?.update();
  selectionBar?.update();
  toolbarRail?.update();
  transcript.update(current, patch);
}

// The Follow chip in the timeline corner (on is quiet, off = dim) and, with Follow off and the
// playhead out of the view, the edge arrow with its time. Both bring the playhead back.
function updateFollowChip(state) {
  const chip = $("follow-chip");
  const arrow = $("follow-arrow");
  chip.hidden = !state.project;
  chip.dataset.on = String(!state.followPaused);
  chip.setAttribute("aria-pressed", String(!state.followPaused));
  chip.setAttribute("aria-label", chip.title);
  const side = arrowOf({
    follow: !state.followPaused,
    playhead: playheadNow(state),
    scroll: state.scroll,
    zoom: state.zoom,
    width: width(),
  });
  arrow.hidden = !state.project || side === null;
  if (side === null) return;
  arrow.dataset.side = side;
  const time = frameToTime(playheadNow(state), state.project?.rate);
  arrow.textContent = side === "left" ? `◀ ${time}` : `${time} ▶`;
  arrow.title = t("ui.view.follow_arrow", { time });
  arrow.setAttribute("aria-label", arrow.title);
}
// Right-click on a toolbar button removes it; adding uses the visible plus picker.
// Layout changes are explicit user actions and are remembered per user.
function openToolbarMenu(id, event) {
  const target = event.target.closest?.("button") ?? event.currentTarget;
  const box = target.getBoundingClientRect();
  // From the keyboard (the menu key) the event has no pointer position: use the button.
  const keyboardOpened = event.clientX === 0 && event.clientY === 0;
  openContextMenu({
    x: keyboardOpened ? box.left + 24 : event.clientX,
    y: keyboardOpened ? box.top + 12 : event.clientY,
    items: toolbarMenuItems(id, toolbarRail.layout()),
    onPick: (pick) => {
      if (pick === "reset") {
        void actions.resetToolbar();
        return;
      }
      if (pick === "unpin") {
        removeToolbarButton(id);
        return;
      }
      const layout = toolbarRail.layout();
      const next = applyToolbarMenu(layout, id, pick);
      if (next === layout) return;
      writeLayout(prefs, next, currentWorkspace());
      toolbarRail.setLayout(next);
      const name = t(`cmd.${id}`);
      showNotice(t(pick === "pin" ? "ui.toolbar.added" : "ui.toolbar.removed", { name }), "ok");
    },
  });
}

// Hints from use (WP86): a text notice once, after many hand mutes. The counter stays in this browser.
let useHints = readUse(prefs);
keyboard.registry.onRun((id) => {
  const step = noteUse(useHints, id);
  if (step.state === useHints) return;
  useHints = step.state;
  writeUse(prefs, useHints);
  if (step.hint) showNotice(t(step.hint), "info");
});

// The core-loop onboarding (the owner's sketch v2, 2026-11-12): the five editing-loop keys,
// each row ticked when its command really runs (registry.onRun), not on a bare keypress.
// Non-modal, so the user keeps editing while it is open; the state stays in this browser,
// like the use-hints counter. Help > A few keys for editing opens it again at any time.
let coreLoop = readCoreLoop(prefs);
coreLoopPanel = createCoreLoopPanel({
  root: $("core-loop"),
  t,
  platform: detectPlatform(),
  keyOf: (id) => shortcutsFor(id, keyboard.entries())[0] ?? null,
  undoCombo: shortcutsFor("edit.undo", keyboard.entries())[0] ?? null,
  onHide: () => {
    coreLoop = { ...coreLoop, hidden: true };
    writeCoreLoop(prefs, coreLoop);
  },
  onRestart: () => restartCoreLoop(),
  // The chip's x: no chip on later launches either, until the card is opened again.
  onChipClose: () => {
    coreLoop = { ...coreLoop, chipHidden: true };
    writeCoreLoop(prefs, coreLoop);
  },
});
coreLoopPanel.update(coreLoop);
coreLoopPanel.follow(currentWorkspace());
// One noting path for command runs and for the marquee gesture (fed from onRangeDragged,
// where the pointer work really happened - not on a bare Alt+press).
function noteCoreLoop(id) {
  const step = coreLoopNoteRun(coreLoop, id);
  if (step.state === coreLoop) return;
  coreLoop = step.state;
  writeCoreLoop(prefs, coreLoop);
  coreLoopPanel.update(coreLoop);
  if (step.ticked) coreLoopPanel.flash(step.ticked);
}
keyboard.registry.onRun(noteCoreLoop);
// show() rebuilds the rows (remaps, the language), so the state goes back on after it.
if (showsOnLaunch(coreLoop)) openCoreLoop();
// A dismissed card leaves its chip, so it stays findable where it was, unless its x put it away.
else if (!coreLoop.chipHidden) coreLoopPanel.showChip();

// Help > A few keys for editing…: the card again, even after it was hidden or finished; the
// chip comes back with it.
function openCoreLoop() {
  if (coreLoop.chipHidden) {
    coreLoop = { ...coreLoop, chipHidden: false };
    writeCoreLoop(prefs, coreLoop);
  }
  coreLoopPanel.show();
  coreLoopPanel.update(coreLoop);
}

// Start over (the card's button, or Help > Start the tour over): the progress is cleared,
// the card comes back on page 1, and it keeps showing on launch again.
function restartCoreLoop() {
  coreLoop = { ...emptyCoreLoop(), hidden: false };
  writeCoreLoop(prefs, coreLoop);
  coreLoopPanel.firstPage();
  coreLoopPanel.show();
  coreLoopPanel.update(coreLoop);
}
// Guarded for onRefresh firing before the panel exists (keyboard setup is earlier).
// The panel rebuilds only when a shown combo changed: onRefresh also fires for other keys
// and languages, and rebuilding then would steal the focus from Hide tips.
function refreshCoreLoopPanel() {
  coreLoopPanel?.refresh();
}
onLanguageChange(() => {
  if (!coreLoopPanel.element.hidden) openCoreLoop();
  else coreLoopPanel.update(coreLoop); // the chip's words
});

function removeToolbarButton(id) {
  const before = toolbarRail.layout();
  const next = applyToolbarMenu(before, id, "unpin");
  writeLayout(prefs, next, currentWorkspace());
  toolbarRail.setLayout(next);
  showNotice(t("ui.toolbar.removed", { name: t(`cmd.${id}`) }), "ok", {
    action: {
      label: t("cmd.edit.undo"),
      run: () => {
        const restored = pinButton(toolbarRail.layout(), id, before.indexOf(id));
        writeLayout(prefs, restored, currentWorkspace());
        toolbarRail.setLayout(restored);
      },
    },
  });
}
const toolbarPicker = createToolbarPicker({
  t,
  choices: (query) =>
    toolbarChoices({
      entries: keyboard.entries(),
      layout: [...ALWAYS_BUTTONS, ...toolbarRail.layout()],
      registry: keyboard.registry,
      label: t,
      query,
    }),
  add: (id) => {
    const next = pinButton(toolbarRail.layout(), id);
    writeLayout(prefs, next, currentWorkspace());
    toolbarRail.setLayout(next);
    showNotice(t("ui.toolbar.added", { name: t(`cmd.${id}`) }), "ok");
  },
});

// What is there in every workspace, above the switch (always-bar.js).
alwaysBar = createAlwaysBar({
  root: $("always-bar"),
  registry: keyboard.registry,
  getState,
  t,
  keyOf: (id) => keyboard.format(shortcutsFor(id, keyboard.entries())[0] ?? ""),
  run: (id) => keyboard.registry.run(id, null, getState()),
});
alwaysBar.update();

// The commands that fit what is chosen on the timeline, beside it (selection-bar.js).
selectionBar = createSelectionBar({
  root: $("selection-bar"),
  stage: $("timeline-stack"),
  registry: keyboard.registry,
  getState,
  box: () => ({
    layout: timeline.layout(),
    size: timeline.size(),
  }),
  t,
  keyOf: (id) => keyboard.format(shortcutsFor(id, keyboard.entries())[0] ?? ""),
  onMore: (kind, at) => {
    const sections = timelineMenuItems(getState(), { kind, gate: false }, (id, state) =>
      keyboard.registry.can(id, state),
    );
    const ids = sections.flatMap((section) => section.items.map((item) => item.id));
    openContextMenu({
      x: at.left,
      y: at.bottom + 4,
      items: menuFromSections(sections, keyboard.describe(ids), t),
      onPick: (command) => keyboard.registry.run(command, null, getState()),
    });
  },
});
selectionBar.update();

// The toolbar rail (WP86): the user's own layout, drawn left of the track headers.
toolbarRail = createToolbarRail({
  root: $("toolbar-rail"),
  editor: document.querySelector(".editor"),
  registry: keyboard.registry,
  getState,
  t,
  keyOf: (id) => keyboard.format(shortcutsFor(id, keyboard.entries())[0] ?? ""),
  run: (id) => keyboard.registry.run(id, null, getState()),
  extra: (layout) =>
    currentWorkspace() === "sound" ? mixButton(getState().render, t, layout) : null,
  onContext: openToolbarMenu,
  onRemove: removeToolbarButton,
  onMove: (id, to) => {
    const layout = toolbarRail.layout();
    const next = moveButton(layout, id, to);
    if (next.join("\n") === layout.join("\n")) return;
    writeLayout(prefs, next, currentWorkspace());
    toolbarRail.setLayout(next);
  },
  layout: readLayout(prefs, new Set(menuTargets(MENU)), currentWorkspace()),
  mode: readMode(prefs),
  visible: readVisible(prefs),
});
setState({ toolbarVisible: readVisible(prefs), toolbarMode: readMode(prefs) });
toolbarRail.update();
$("follow-chip").addEventListener("click", () => followEvent({ type: "toggle" }));
$("follow-arrow").addEventListener("click", () => followEvent({ type: "show" }));

// While playing, keep the playhead in view (page or continuous) unless the user
// scrolled away by hand.
function follow(state, moved = false) {
  const next = followScroll({
    moved,
    mode: state.followMode,
    paused: state.followPaused,
    playing: state.playing,
    playhead: state.playhead,
    scroll: state.scroll,
    zoom: state.zoom,
    width: width(),
    totalFrames: viewEnd(),
  });
  if (next.scroll !== state.scroll || next.paused !== state.followPaused) {
    setState({ scroll: next.scroll, followPaused: next.paused });
  }
}

// The live level meter in the status bar: drawn from the live channel's frames, outside the
// store (about 15 frames a second must not re-render the editor).
const levelMeter = createLevelMeter({
  root: $("level-meter"),
  bars: $("level-bars"),
  clipButton: $("level-clip"),
});
subscribe(render);

// The loudness readout in the track headers: asked in the background once the project has
// settled (loudness-readout.js), never blocking an edit.
// The copy editor (dev only, copy-edit.js): the route answers only in a checkout run with
// KUULAS_COPY_EDIT=1, and the module is not in the app bundle, so the app never loads it.
const COPY_EDIT = "./copy-edit.js";
fetch("/api/dev/copy-edit")
  .then(async (answer) => {
    if (!answer.ok) return;
    const { languages } = await answer.json();
    const catalogs = {};
    for (const lang of languages) {
      catalogs[lang] = await (await fetch(`/api/locales/${lang}`)).json();
    }
    const editor = await import(COPY_EDIT);
    editor.start({
      document,
      fetch: (...args) => fetch(...args),
      catalogs,
      language: getLanguage(),
      reload: () => location.reload(),
      setTracer,
      rerender: () => {
        translate();
        render(getState(), null);
      },
    });
  })
  .catch(() => {});

const loudnessLoader = createLoudnessLoader({
  fetchCurve: (signal) => api.getLoudnessCurve(signal),
  onChange: (patch) => setState(patch),
});
// On the level key, not every head: a cut measures nothing (loudness-readout.js levelKey).
subscribe(() => loudnessLoader.settle(levelKey(getState().project)));
onLanguageChange(() => {
  importPanel.refresh();
  translate();
  applyTheme();
  render(getState(), null);
});

// -- view memory (WP35) -----------------------------------------------------------------
// Zoom, scroll, tab, cursor and marks come back when the project is opened again. The
// record lives in a per-user file on the server, never in the project (no undo step).
// Saving starts only after the restore, or the defaults would overwrite what was kept.

const currentRecord = () => recordOf(getState(), { whole: fitWhole });
const viewSaver = createSaver({ save: (record, options) => api.putViewMemory(record, options) });
let viewMemoryOn = false;
let lastViewKey = "";

function scheduleViewSave(state) {
  if (!viewMemoryOn || !state.project) return;
  const key = changeKey(state, { whole: fitWhole, now: Date.now() });
  if (key === lastViewKey) return;
  lastViewKey = key;
  viewSaver.touch(currentRecord);
}

/** What leftOffText needs from the UI: translation, clock format, language. */
const leftOffWords = () => ({
  t,
  clock: (seconds) => formatClock(seconds),
  language: getLanguage(),
});

/** `pending`: the view-memory request, when it was started earlier (the boot). */
async function restoreView(pending = api.getViewMemory()) {
  try {
    const { view } = await pending;
    const { patch, whole } = restoreFrom(view, {
      project: getState().project,
      width: width(),
      totalFrames: viewEnd(),
      audioFrames: totalFrames(),
    });
    // Marks can be beyond surviving audio after a partial NHSX import. Restore
    // them before fitting the view, without changing playable/export duration.
    const { inPoint, outPoint } = patch;
    setState({
      ...(inPoint !== undefined ? { inPoint } : {}),
      ...(outPoint !== undefined ? { outPoint } : {}),
    });
    if (patch.zoom !== undefined) {
      setView({ zoom: patch.zoom, scroll: patch.scroll ?? 0 }, { record: false, whole });
      if (whole) fitWholeEdit();
    } else if (inPoint !== undefined || outPoint !== undefined) {
      fitWholeEdit();
    }
    delete patch.zoom; // applied by setView, with its scroll
    delete patch.scroll;
    setState(patch);
    // The workspace the project was left in, with that workspace's own layout.
    if (patch.workspace) switchWorkspace(patch.workspace, { notice: false });
    if (patch.playhead) void transport.seek(patch.playhead);
    // "Back where you left off": the automatic marker, and a notice for a few seconds.
    const leftOff = leftOffOf(view, totalFrames());
    setState({ leftOff });
    if (leftOff) {
      const rate = getState().project?.rate ?? 48000;
      showNotice(leftOffText(leftOff, rate, leftOffWords(), "notice"), "ok");
    }
  } catch (error) {
    // Nothing remembered, or the server is not reachable: start with the defaults.
    console.warn("the remembered view could not be restored", error);
  }
  viewMemoryOn = true;
  lastViewKey = changeKey(getState(), { whole: fitWhole });
  subscribe(scheduleViewSave);
}

// Leaving the page: write what is pending now (the debounce would be lost with the page).
// The latest record is sent (not just what is pending), also while playing, when the cursor
// moves without a save being queued, and the server then writes resume.json at once. A
// desktop window may fire none of these; desktop.py flushes the position on close.
function flushView() {
  if (viewMemoryOn && getState().project) viewSaver.flush(currentRecord);
}
addEventListener("beforeunload", flushView);
addEventListener("pagehide", flushView);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushView();
});

// -- start --------------------------------------------------------------------------------------------------

// View > Language: an explicit choice (kept on the server) beats the browser's language.
// No answer: follow the browser, as before.
const languageChoice = (await booting.language)?.setting ?? "auto";
setState({ languageChoice });
// No answer: the menu shows INFO checked, the default.
const logLevelAnswer = await booting.logLevel;
if (logLevelAnswer) setState({ logLevel: logLevelAnswer.level });
setState({ testUpdates: (await booting.updateChannel)?.test === true });
try {
  await initI18n({
    document,
    language: languageChoice === "auto" ? detectLanguage() : languageChoice,
  });
} catch (error) {
  console.error("the translations could not be loaded; showing message keys", error);
}
translate();
renderWorkspaceSwitch();
applyTheme();
applyDensity();
applyMotion();
render(getState(), null);

// Which build is this, for a bug report: the last row of the View menu.
api
  .getBuild()
  .then(({ build }) => {
    $("build-info").textContent = build;
  })
  .catch(() => {});

try {
  const [state, words] = await Promise.all([booting.state, booting.words]);
  apply(state);
  offerToLocate(state.missing);
  // The early parallel request is always folded. Do not overwrite an expanded list.
  if (!getState().showMicLeak) {
    setState({
      words: words.words ?? [],
      transcribed: words.transcribed ?? [],
      wordsHead: getState().head,
      wordsShowMicLeak: false,
    });
  }
  await restoreView(booting.view);
  await refreshClipboard(booting.clipboard);
  void refreshSeries();
  subscribe(scheduleSeriesRefresh);
} catch (error) {
  showStartupFailure("state", error);
}
void watchBackgroundJobs();
setInterval(() => void watchBackgroundJobs(), BACKGROUND_POLL_MS);
// A take running for this project shows the record view again; takes a crash left behind
// are offered with one click (never imported by themselves).
void recordView.start();

let handledNotice = 0;
let wasDown = false;
let pingTimer = null;
connectLive({
  url: api.liveUrl(),
  onStatus(status) {
    setState({ live: status });
    if (status === "open" && wasDown) {
      // Whatever happened while the connection was gone: fetch it again.
      void refresh().catch(showError);
      void recordView.refresh();
      void api
        .getTransport()
        .then((s) => setState({ playing: s.playing, playhead: s.position }))
        .catch(showError);
    }
    wasDown = status === "reconnecting";
  },
  onOpen(send) {
    // The playhead clock's offset: a few pings now (the quickest round trip wins), then
    // one now and then.
    for (let i = 0; i < 5; i += 1)
      setTimeout(() => send({ type: "ping", c: performance.now() }), i * 100);
    clearInterval(pingTimer);
    pingTimer = setInterval(() => send({ type: "ping", c: performance.now() }), 10_000);
  },
  onMessage(message) {
    if (message.type === "record") {
      recordView.live(message);
      if (activeCartIds && message.kind === "status" && !message.status?.recording) {
        finishCartPlay();
        void api.stopClipboardPreview().catch(showError);
      }
      return;
    }
    if (message.type === "pong") {
      playheadClock.pong(message.c, message.s, performance.now());
      return;
    }
    const result = reduceLive(getState(), message);
    if (result.anchor && playheadClock.accept(result.anchor, performance.now())) {
      setState(anchorPatch(result.anchor));
      if (result.anchor.playing) startPlayheadTicker();
    }
    if (result.preview) previewAnchor(result.preview);
    if (Object.keys(result.patch).length > 0) setState(result.patch);
    // An answer to our own edit arrives as a state_changed too; while edits are
    // still going out, the editor shows the newest value and applies the last answer.
    if (result.meter) levelMeter.frame(result.meter);
    if (result.clipboard) void refreshClipboard();
    if (result.refresh && !editor.busy) void refresh().catch(showError);
    if (result.notice && result.notice.id > handledNotice) {
      handledNotice = result.notice.id;
      showNotice(result.notice.text);
    }
  },
});

installTooltips();

// After an upgrade, once: What's New with everything since the version last
// seen. No stored version means this feature's first run - show the current
// version's notes, not the whole history. Never in the way of work: it waits
// for the first idle moment, and a fetch failure is silence, not an error.
void (async () => {
  try {
    const seen = prefs.get("whats-new-seen");
    await openWhatsNew(seen);
  } catch {
    /* no changelog shipped, no server: nothing to tell */
  }
  // A new Kuulas may have been made with a newer Earshot than the one installed.
  await earshotSetup.offer().catch(() => {});
})();

// The long-task monitor of the performance rule (no main-thread task over 16 ms):
// open the page with ?dev to log every task that breaks it.
if (new URLSearchParams(location.search).has("dev") && "PerformanceObserver" in window) {
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        console.warn("long task", Math.round(entry.duration), "ms", entry);
    }).observe({ type: "longtask", buffered: true });
  } catch {
    console.warn("long-task monitoring is not supported in this browser");
  }
}
