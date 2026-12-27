// Wires the keyboard layer into the page: the registry (app-commands.js), the
// dispatcher (keys.js), the user's keymap (localStorage, import, export, reset),
// the held modifiers, the command palette, the cheat sheet, the menu bar and the
// status-bar hints. app.js calls setupKeyboard once.

import { registerAppCommands } from "./app-commands.js";
import { registerCandidateCommands } from "./candidate-commands.js";
import { cheatSheetData, createCheatSheet } from "./cheatsheet.js";
import { commandRecords, isRepeatable, searchAll } from "./command-search.js";
import { createCommandSearch, createSearchPanel, loadOnFocus } from "./command-search-ui.js";
import { synonymsFor } from "./command-synonyms.js";
import { createRegistry } from "./commands.js";
import { openDialogs } from "./dialog-keys.js";
import { registerEditCommands } from "./edit-commands.js";
import { registerExportCommands } from "./export-commands.js";
import { shortcutsFor } from "./help.js";
import { hintList, resolveHints } from "./hints.js";
import {
  ensureCatalog,
  formatNumber,
  getLanguage,
  LANGUAGES,
  setShortcutResolver,
  tIn,
} from "./i18n.js";
import {
  formatCombo,
  loadOverrides,
  parseOverrideText,
  resolveKeymap,
  safeStorage,
  saveOverrides,
  serializeOverrides,
  validateOverrides,
} from "./keymap-config.js";
import { DEFAULT_KEYMAP, STATUS_HINTS } from "./keymap-default.js";
import { createKeymap, detectPlatform, isTextField } from "./keys.js";
import { registerLoudnessCommands } from "./loudness-commands.js";
import { registerMarkerCommands } from "./marker-commands.js";
import { MENU, MENU_ALIASES, resolveMenu } from "./menu-model.js";
import { createMenubar } from "./menubar.js";
import { createModifierTracker } from "./modifiers.js";
import {
  createNativeMenuSync,
  isolateMenusForModal,
  macMenus,
  runNativeChoice,
  syncWindowMenuHidden,
} from "./native-menu.js";
import { copiesToastText } from "./notice-hold.js";
import { createPalette, paletteRows } from "./palette.js";
import { registerPlaceholderCommands } from "./placeholder-commands.js";
import { loadRecent, recordRecent, saveRecent } from "./recent-commands.js";
import { registerSaveCommands } from "./save-commands.js";
import { registerSelectCommands } from "./select-commands.js";
import { createStatusTeacher, teachForCommand, teachForDeadDigit } from "./status-teach.js";
import { subscribe } from "./store.js";
import { registerSyncCommands } from "./sync-commands.js";
import { registerTranscriptCommands } from "./transcript-commands.js";

// Which keymap context a keyboard panel gives (keymap-default.js). The help panel
// is docked in the sidebar, so it takes the side panels' keys: the timeline's
// letters and arrows do not fire while the keyboard is in help.
export const CONTEXT_OF_PANEL = {
  material: "side",
  timeline: "timeline",
  transcript: "transcript",
  inspector: "side",
  candidates: "candidates",
  clipboard: "clipboard",
  markers: "markers",
  history: "side",
  help: "side",
};

/** The edit keys that change nothing in the project: the focus stays where it was. */
const KEEPS_FOCUS = new Set(["edit.copy", "edit.select_all", "edit.select_all_track"]);

/** Is a modal dialog open (one of ours, or any native one shown modally)? */
function modalOpen() {
  if (openDialogs().length > 0) return true;
  try {
    return Boolean(document.querySelector("dialog:modal"));
  } catch {
    return false;
  }
}

/**
 * `onRefresh(entries)` is called whenever the keys or the language change (the Help button shows F1 from it).
 * `help` (WP75, Help search): { topics() -> the loaded help topics, load() -> promise of them,
 * open(id) -> show that topic }; read lazily, the help panel is made after this.
 */
export function setupKeyboard({
  actions,
  app,
  t,
  notify,
  onLanguageChange,
  onRefresh,
  prefs,
  help = null,
  getCoreLoop = () => null,
  getTabScope = () => "edge",
}) {
  const platform = detectPlatform();
  const storage = safeStorage();
  const registry = createRegistry();
  // Quick actions: the last commands run, from keys or the palette (ids only, per user).
  let recent = prefs ? loadRecent(prefs) : [];
  registry.onRun((id) => {
    // Any other command ends a held slow listening (it only plays while its key is down).
    if (!id.startsWith("transport.slow_")) actions.slowCancel?.();
    const next = recordRecent(recent, id);
    if (next.join() === recent.join()) return;
    recent = next;
    if (prefs) saveRecent(prefs, recent);
  });
  const label = (key) => t(key);
  const format = (raw, forPlatform) => formatCombo(raw, forPlatform);

  // -- the user's keys -------------------------------------------------------------
  let overrides = {};
  let entries = [];
  setShortcutResolver((id) => shortcutsFor(id, entries)[0] ?? null);
  const problemText = (problem) =>
    problem.code === "not-object"
      ? t("ui.keymap.problem.not-object")
      : t(`ui.keymap.problem.${problem.code}`, {
          id: problem.id,
          combo: problem.combo ?? "",
          with: (problem.with ?? []).join(", "),
        });

  const keymap = createKeymap({
    platform,
    registry,
    getState: app.getState,
    getContext: () => CONTEXT_OF_PANEL[app.getState().panel] ?? "timeline",
    // An edit key that cannot act says why (edit-reasons.js) and never beeps (owner, 2026-10-22).
    onIdle: (reason) =>
      app.toast(t(reason?.key ?? "ui.edit.idle.generic", reason?.values), { undo: false }),
    // After an edit key from a side panel the timeline has the focus again: the next key works
    // there and the change is in view. Copy and selecting change nothing in the project.
    onEdited: (id) => {
      if (!KEEPS_FOCUS.has(id)) app.focusTimeline?.();
    },
    // Behind a modal dialog the editing keys stay off the project.
    isModal: modalOpen,
    // From the side panel only copying and selecting: the rest says to click the timeline.
    changesProject: (id) => !KEEPS_FOCUS.has(id),
    // The menu that holds the command flashes, as macOS does for a key equivalent.
    onRun: (id, event) => menubar?.flash(id, event),
  });

  function useOverrides(next, { persist = true } = {}) {
    overrides = next;
    entries = resolveKeymap(DEFAULT_KEYMAP, overrides, platform);
    keymap.setEntries(entries);
    if (persist && !saveOverrides(storage, overrides) && Object.keys(overrides).length > 0) {
      notify(t("ui.keymap.saved_off"), "error");
    }
    refreshAll();
  }

  // -- commands --------------------------------------------------------------------
  const tracker = createModifierTracker({ platform });
  let palette;
  let cheat;
  let menubar;
  let searchPanel;
  registerAppCommands(registry, {
    actions,
    app: {
      ...app,
      openPalette: () => palette.toggle(),
      // Help search (WP75): the field in the in-window Help menu; the panel over the window
      // where there is no such menu (or the desktop app's native Help menu asks for it).
      // The window menu hides while macOS holds it natively, Help's field with it:
      // search opens in the panel then (Devin review on #239).
      openSearch: () =>
        document.documentElement.hasAttribute("data-native-menu")
          ? searchPanel.open()
          : menubar?.openSearch()
            ? true
            : searchPanel.open(),
      openKeys: () => cheat.toggle(),
      importKeys: () => importKeys(),
      exportKeys: () => exportKeys(),
      resetKeys: () => {
        useOverrides({});
        notify(t("ui.keymap.reset"), "ok");
      },
    },
  });
  const edits = registerEditCommands(registry, {
    app,
    t,
    formatSeconds: (seconds) => formatNumber(seconds, { digits: 1 }),
  });
  registerSelectCommands(registry, { app });
  registerTranscriptCommands(registry, { app, t });
  registerLoudnessCommands(registry, { app, t });
  registerExportCommands(registry, { app, t });
  registerSaveCommands(registry, { app, t });
  registerMarkerCommands(registry, { app, t });
  registerSyncCommands(registry, { app, t });
  registerPlaceholderCommands(registry, { app, t });
  registerCandidateCommands(registry, { app, t });
  // The rest of the sheet is listed everywhere and does nothing until its WP lands.
  registry.planMissing(DEFAULT_KEYMAP.map((entry) => entry.id));

  function importKeys() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      const parsed = parseOverrideText(await file.text());
      if (!parsed.ok) return notify(t("ui.keymap.unreadable"), "error");
      const result = validateOverrides(parsed.value, DEFAULT_KEYMAP, platform);
      useOverrides(result.accepted);
      const count = Object.keys(result.accepted).length;
      if (result.problems.length === 0) notify(t("ui.keymap.imported", { count }), "ok");
      else {
        notify(
          t("ui.keymap.problems", {
            count: result.problems.length,
            details: result.problems.map(problemText).join(" "),
          }),
          "error",
        );
      }
    });
    input.click();
  }

  function exportKeys() {
    const blob = new Blob([serializeOverrides(overrides)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "kuulas-keys.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    notify(t("ui.keymap.exported"), "ok");
  }

  // -- surfaces ----------------------------------------------------------------------
  // The names in the other language(s) also find a command (people remember the English name
  // from other programs); Help search and the palette share this (command-search.js).
  const otherLabels = () =>
    LANGUAGES.filter((lang) => lang !== getLanguage()).map((lang) => (key) => tIn(lang, key));
  for (const lang of LANGUAGES) void ensureCatalog(lang).then(() => refreshSearch());
  const rows = (query) =>
    paletteRows({
      entries,
      registry,
      state: app.getState(),
      query,
      label,
      format,
      platform,
      recent,
      otherLabels: otherLabels(),
      synonymsFor,
    });

  // -- Help search (WP75) --------------------------------------------------------------
  const searchRecords = () =>
    commandRecords({
      entries,
      registry,
      state: app.getState(),
      // The search says where a command is: on a Mac, Settings is in the Kuulas menu.
      menu: document.documentElement.hasAttribute("data-native-menu") ? macMenus(MENU) : MENU,
      aliases: MENU_ALIASES,
      label,
      otherLabels: otherLabels(),
      format,
      platform,
      synonymsFor,
      reasons: {
        planned: t("ui.search.reason.planned"),
        noProject: t("ui.search.reason.no_project"),
        unavailable: t("ui.search.reason.unavailable"),
      },
    });
  const makeSearch = (hooks) =>
    createCommandSearch({
      t,
      hooks,
      search: (query) =>
        searchAll({ records: searchRecords(), topics: help?.topics() ?? [], query, recent }),
      run: (id) => registry.run(id, null, app.getState()),
      reveal: (id) =>
        document.documentElement.hasAttribute("data-native-menu")
          ? searchPanel.open()
          : (menubar?.reveal(id) ?? false),
      openTopic: (id) => help?.open(id),
    });
  const menuSearch = makeSearch({});
  // Help topics load lazily; whichever search field is focused first loads them.
  // Devin review on #239: the panel's field never did, so a first search before
  // opening the Help sidebar found no topics (owner, 2026-11-19).
  loadOnFocus(menuSearch, () => help?.load());
  searchPanel = createSearchPanel({
    t,
    makeSearch: (hooks) => {
      const widget = makeSearch(hooks);
      loadOnFocus(widget, () => help?.load());
      return widget;
    },
  });
  function refreshSearch() {
    if (menubar?.isOpen()) menuSearch.refresh();
    searchPanel?.refresh();
  }
  palette = createPalette({
    getRows: rows,
    t,
    run(id) {
      // Repeatable commands keep the palette open (palette.js); the rest close it first,
      // so the command runs with focus back where it was.
      if (!isRepeatable(id)) palette.close();
      return registry.run(id, null, app.getState());
    },
  });
  palette.element.querySelector("input").placeholder = t("ui.palette.placeholder");
  const dock = document.querySelector(".editor");
  dock?.append(palette.element);

  cheat = createCheatSheet({
    t,
    getHeld: tracker.held,
    getData: (query) => cheatSheetData({ entries, registry, query, label, format, platform }),
    actions: {
      importKeys: () => importKeys(),
      exportKeys: () => exportKeys(),
      resetKeys: () => registry.run("keymap.reset"),
    },
  });

  const hintBar = document.getElementById("keyhints");
  const menuHint = document.getElementById("menu-hint");
  // Teaching the two-step panel keys (owner, 2026-11-17): the status bar says what a bare
  // number does right after Markers or Clipboard opens, and corrects a dead number press
  // elsewhere. Both stop once the core-loop row for the pattern has ticked.
  const teacher = createStatusTeacher({ menuHint, keyhints: hintBar, t });
  registry.onRun((id) => {
    const message = teachForCommand(id, getCoreLoop());
    if (message) teacher.show(message);
  });
  function renderHints() {
    if (!hintBar) return;
    const state = app.getState();
    const items = resolveHints({
      panel: hintList(CONTEXT_OF_PANEL[state.panel] ?? "timeline", state),
      tabScope: getTabScope(),
      hints: STATUS_HINTS,
      entries,
      registry,
      state,
      held: tracker.held(),
      label,
      format,
      platform,
    });
    hintBar.replaceChildren(
      ...items.map((item) => {
        const span = document.createElement("span");
        if (item.alternate) span.dataset.alternate = "";
        const kbd = document.createElement("kbd");
        kbd.textContent = item.keys;
        const word = document.createElement("span");
        word.textContent = item.label;
        span.append(kbd, word);
        return span;
      }),
    );
  }

  const root = document.getElementById("menubar");
  if (root) {
    menubar = createMenubar({
      root,
      t,
      search: menuSearch,
      getMenus: () =>
        resolveMenu({
          menu: MENU,
          entries,
          registry,
          state: app.getState(),
          label,
          platform,
          held: tracker.held(),
        }),
      run: (id, arg) => registry.run(id, arg ?? null, app.getState()),
      onHint(text) {
        if (!menuHint || !hintBar) return;
        menuHint.textContent = text ?? "";
        menuHint.hidden = !text;
        hintBar.hidden = Boolean(text);
      },
    });
  }

  // The macOS menu bar copy (native-menu.js): same menu, held keys ignored, sent only from the
  // window that has focus. Choosing a native item comes back here and runs the same command.
  const nativeSync =
    platform === "mac"
      ? createNativeMenuSync({
          getMenus: () =>
            isolateMenusForModal(
              resolveMenu({
                menu: MENU,
                entries,
                registry,
                state: app.getState(),
                label,
                platform,
              }),
              { explains: (id) => registry.explains?.(id), isModal: modalOpen },
            ),
          getApi: () => window.pywebview?.api,
          hasFocus: () => document.hasFocus(),
          onInstall: (ok) => syncWindowMenuHidden(document, ok),
          // The Mac's English menu bar is in Title Case (Selkeä); Finnish stays as written.
          titleCase: () => getLanguage() === "en",
        })
      : null;
  if (nativeSync) {
    window.__kuulasNativeRun = (choice) =>
      runNativeChoice(choice, {
        registry,
        getState: app.getState,
        isModal: modalOpen,
        typing: () => isTextField(document.activeElement),
        nativeEdit: (id) => window.pywebview?.api?.native_edit?.(id),
      });
    // The window's menu copy hides once the wrapper confirms the native draw
    // (owner, 2026-11-19), and returns if it fails (Devin review on #239).
    window.__kuulasNativeMenuResult = (ok) => syncWindowMenuHidden(document, ok);
    window.__kuulasNativeMenuResult(false);
    // A dialog closing changes what the menu may do; opening one is caught by the next push.
    document.addEventListener("close", () => nativeSync.push(), true);
    window.addEventListener("focus", () => nativeSync.push(true));
    window.addEventListener("pywebviewready", () => nativeSync.push(true));
  }

  function refreshAll() {
    renderHints();
    nativeSync?.push();
    menubar?.refresh();
    searchPanel?.refresh();
    palette.refresh();
    cheat.refresh();
    onRefresh?.(entries);
  }

  // A modifier went down or up: only a list on screen can swap its items. The menu bar's titles,
  // the names and the keys stay, so a closed menu and `onRefresh` (which translates the page) are
  // left alone: it took 18 ms on every Shift, Alt and Cmd, four times in one Shift+Alt+X.
  function refreshHeld() {
    renderHints();
    nativeSync?.push();
    if (menubar?.isOpen()) menubar.refresh();
    searchPanel?.refresh();
    palette.refresh();
    cheat.refresh();
  }

  // -- events ------------------------------------------------------------------------
  tracker.subscribe(refreshHeld);
  subscribe((_state, patch) => {
    if (
      !patch ||
      "panel" in patch ||
      "project" in patch ||
      "selection" in patch ||
      "words" in patch ||
      "recentProjects" in patch ||
      "canUndo" in patch ||
      "canRedo" in patch
    ) {
      renderHints();
      if (menubar?.isOpen()) menubar.refresh();
    }
    nativeSync?.push();
  });
  onLanguageChange(() => {
    root?.setAttribute("aria-label", t("menu.bar"));
    palette.element.querySelector("input").placeholder = t("ui.palette.placeholder");
    refreshAll();
  });
  document.addEventListener("keydown", (event) => {
    tracker.update(event);
    // Text selected in the toast: Cmd+C is the browser's copy, not the clips' (notice-hold.js).
    if (
      copiesToastText({
        key: event.key,
        mod: event.metaKey || event.ctrlKey,
        selection: window.getSelection?.(),
        notice: document.getElementById("notice"),
      })
    )
      return;
    if (!event.isComposing) {
      const handled = keymap.handle(event);
      if (!handled) {
        const message = teachForDeadDigit(
          {
            code: event.code,
            mod: Boolean(event.metaKey || event.ctrlKey),
            alt: Boolean(event.altKey),
            shift: Boolean(event.shiftKey),
            repeat: Boolean(event.repeat),
            typing: isTextField(event.target),
            modal: modalOpen(),
            context: CONTEXT_OF_PANEL[app.getState().panel] ?? "timeline",
          },
          getCoreLoop(),
        );
        if (message) teacher.show(message);
      }
    }
  });
  document.addEventListener("keyup", (event) => {
    tracker.update(event);
    actions.slowRelease?.(event.code);
  });
  // A modifier released while the window had no focus never sends a keyup; pointer
  // events carry the truth, and blur or a hidden tab let go of everything.
  document.addEventListener("pointermove", (event) => tracker.update(event), { passive: true });
  window.addEventListener("blur", () => {
    tracker.reset();
    actions.slowCancel?.();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    tracker.reset();
    actions.slowCancel?.();
  });
  // Focus moving out of the page (a dialog, the address bar) never sends the keyup.
  document.addEventListener("focusout", (event) => {
    if (!event.relatedTarget && !document.hasFocus()) actions.slowCancel?.();
  });

  // -- start --------------------------------------------------------------------------
  const loaded = validateOverrides(loadOverrides(storage), DEFAULT_KEYMAP, platform);
  useOverrides(loaded.accepted, { persist: false });
  if (loaded.problems.length > 0 && Object.keys(loadOverrides(storage)).length > 0) {
    notify(
      t("ui.keymap.problems", {
        count: loaded.problems.length,
        details: loaded.problems.map(problemText).join(" "),
      }),
      "error",
    );
  }
  return {
    registry,
    // A plan built outside a command (a clipboard entry dropped on the timeline): sent as one edit.
    sendPlan: (plan) => edits.send(plan),
    keymap,
    palette,
    cheat,
    searchPanel,
    refresh: refreshAll,
    /**
     * Label, keys and tooltip for these command ids, as the menu bar shows them now:
     * a Map id -> { label, keys, tooltip } (the timeline context menus read it).
     */
    describe(ids) {
      const [menu] = resolveMenu({
        menu: [
          {
            id: "ctx",
            labelKey: "ui.context_menu",
            items: ids.map((id) => ({ kind: "item", id })),
          },
        ],
        entries,
        registry,
        state: app.getState(),
        label,
        platform,
        held: tracker.held(),
      });
      return new Map(menu.items.map((item) => [item.baseId, item]));
    },
    /** The keymap the user has right now (defaults with overrides): what help reads. */
    entries: () => entries,
    /** A combo as the user reads it: "⇧⌘Z" or "Ctrl+Shift+Z", the same as the cheat sheet. */
    format: (combo) => format(combo, platform),
  };
}
