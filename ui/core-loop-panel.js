// The core-loop onboarding panel (core-loop-model.js): a paged card docked at the bottom of the
// timeline stack, kept open while the user edits. Page 1 is the essentials; the tabs lead to a page
// per step of the work, and once the essentials are done the card opens on the workspace's own. Each row shows the key the command has
// now (remaps show), and ticks when the command runs - app.js feeds it from the registry.
// Gesture rows (drag, click, marquee) show literal chips and are fed from the pointer code.
// A non-modal section, never a dialog: the loop is tried by editing, and a modal would be in
// the way of exactly that.

import { commandIcon } from "./command-icons.js";
import {
  CORE_LOOP,
  complete,
  PAGES,
  pageOf,
  rowsOf,
  TOTAL,
  triedCount,
} from "./core-loop-model.js";
import { keyName } from "./i18n.js";
import { setIcon } from "./icons.js";
import { parseCombo } from "./keys.js";

// Modifier names inside literal gesture chips get the platform's glyph like any combo.
// Matches the .cl-leaving / .cl-entering animation length in style.css.
const LEAVE_MS = 180;
const MOD_CHIPS = new Set(["Mod", "Alt", "Shift", "Ctrl"]);

/**
 * One chip per key: "Shift+Mod+Space" -> ["⇧", "⌘", "Space"] on a Mac, named
 * ["Shift", "Ctrl", "Space"] elsewhere; the plus key keeps its chip ("Mod++" ->
 * ["⌘", "+"]), which a naive split on "+" would eat. parseCombo does the reading.
 * An unbound command is no chips, never an error.
 */
export function comboParts(combo, platform = "other") {
  const parsed = parseCombo(combo);
  if (!parsed) return [];
  const mods =
    platform === "mac"
      ? [
          // Apple's order (i18n.js MAC_ORDER): control, option, shift, command.
          [parsed.ctrl, "Ctrl"],
          [parsed.alt, "Alt"],
          [parsed.shift, "Shift"],
          [parsed.mod, "Mod"],
        ]
      : [
          [parsed.mod || parsed.ctrl, "Mod"],
          [parsed.alt, "Alt"],
          [parsed.shift, "Shift"],
        ];
  return [...mods.filter(([on]) => on).map(([, name]) => name), parsed.key].map((key) =>
    keyName(key, platform),
  );
}

/**
 * `root`: the <section id="core-loop"> from index.html. `keyOf(command)` is the command's
 * current combo or null; `undoCombo` fills the cut row's "{undo} brings it back".
 * `onHide()` persists the dismissal; `onRestart()` resets the progress.
 * The panel only hides itself.
 */
export function createCoreLoopPanel({
  root,
  t,
  platform,
  keyOf,
  undoCombo,
  onHide,
  onRestart,
  onChipClose,
}) {
  const rows = new Map();
  let progress = null;
  let intro = null;
  let page = 1;
  let currentTab = null;
  // The combos on show and the last state applied: a keys/language refresh rebuilds only
  // when a shown combo really changed (a bare modifier press refreshes the keyboard layer
  // too, and rebuilding then would steal the focus from Hide tips).
  const comboOf = (entry) => keyOf(entry.combo ?? entry.command ?? entry.example?.panel) ?? null;
  const signature = () =>
    JSON.stringify([
      ...CORE_LOOP.map((entry) => (entry.chips ? null : comboOf(entry))),
      undoCombo ?? null,
    ]);
  let rendered = null;
  let lastState = null;

  // The "Tips 2/5" chip (Linear's object permanence, owner 2026-12-02): hiding the card shrinks
  // it into this chip in the card's own spot, and opening grows it back out of the chip. The
  // chip holds the progress, so a dismissed card stays findable where it was. Reduced motion
  // swaps the two without animation.
  // The x beside it puts the chip away for good (owner 2026-12-11): Help > A few keys for
  // editing brings the card, and with it the chip, back.
  const chipBox = document.createElement("div");
  chipBox.className = "cl-chip";
  chipBox.hidden = true;
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "button primary small cl-chip-open";
  chip.addEventListener("click", () => api.show({ animate: true }));
  const chipClose = document.createElement("button");
  chipClose.type = "button";
  chipClose.className = "button small cl-chip-close";
  chipClose.textContent = "×";
  chipClose.addEventListener("click", () => {
    chipBox.hidden = true;
    onChipClose?.();
  });
  chipBox.append(chip, chipClose);
  root.after?.(chipBox);
  const motionOk = () =>
    typeof globalThis.matchMedia === "function" &&
    !globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let motionTimer = null;
  function settle() {
    clearTimeout(motionTimer);
    root.classList.remove("cl-leaving", "cl-entering");
  }
  function chipText() {
    const state = lastState ?? { tried: [] };
    // Counting stops with the essentials: nobody is behind on the rest.
    chip.textContent = complete(state)
      ? t("ui.coreloop.chip.done")
      : t("ui.coreloop.chip", { tried: triedCount(state), total: TOTAL });
    chip.setAttribute("aria-label", t("ui.coreloop.chip.label"));
    const closeText = t("ui.coreloop.chip.close", { command: t("cmd.help.core_loop") });
    chipClose.setAttribute("aria-label", closeText);
    chipClose.title = closeText;
  }
  /** Card -> chip: the card shrinks toward the chip's spot, then the chip shows. */
  function collapse() {
    settle();
    chipText();
    if (root.hidden) {
      chipBox.hidden = false;
      return;
    }
    if (!motionOk()) {
      root.hidden = true;
      chipBox.hidden = false;
      return;
    }
    root.classList.add("cl-leaving");
    motionTimer = setTimeout(() => {
      settle();
      root.hidden = true;
      chipBox.hidden = false;
    }, LEAVE_MS);
  }

  /** A key inside a sentence: ⌘Z on a Mac, Ctrl+Z elsewhere. */
  const comboText = (combo) => comboParts(combo, platform).join(platform === "mac" ? "" : "+");

  function kbdChip(label) {
    const chip = document.createElement("kbd");
    chip.textContent = label;
    return chip;
  }

  // A plain row shows its command's combo; the steps row shows the pattern as an example:
  // the panel key, an arrow, the bare number. A gesture row (drag, click, marquee) shows
  // literal chips: no command combo exists for a mouse drag. `combo` rows show another
  // command's combo plus loose extra chips (the nudge row: Cmd+Left, then Right).
  function buildKeys(entry) {
    const keys = document.createElement("div");
    keys.className = "cl-keys";
    if (entry.chips) {
      for (const part of entry.chips)
        keys.append(
          kbdChip(MOD_CHIPS.has(part) ? keyName(part, platform) : t(`ui.coreloop.gesture.${part}`)),
        );
      return keys;
    }
    if (entry.example) {
      for (const part of comboParts(keyOf(entry.example.panel), platform))
        keys.append(kbdChip(part));
      const arrow = document.createElement("span");
      arrow.className = "cl-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";
      keys.append(arrow, kbdChip(entry.example.key));
      return keys;
    }
    const parts = comboParts(comboOf(entry), platform);
    if (parts.length === 0 && entry.icon) {
      // No key: the toolbar button's icon, so the row says what to look for.
      const icon = document.createElement("span");
      icon.className = "cmd-icon";
      icon.setAttribute("aria-hidden", "true");
      setIcon(icon, commandIcon(entry.icon).icon);
      keys.append(icon);
    }
    for (const part of parts) keys.append(kbdChip(part));
    for (const extra of entry.extraKeys ?? []) keys.append(kbdChip(keyName(extra, platform)));
    return keys;
  }

  function buildRow(entry) {
    const row = document.createElement("div");
    row.className = "cl-row";
    row.dataset.row = entry.id;
    row.setAttribute("role", "listitem");

    const dot = document.createElement("span");
    dot.className = "cl-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.textContent = "✓";

    const keys = buildKeys(entry);

    const text = document.createElement("div");
    const name = document.createElement("div");
    name.className = "cl-name";
    name.textContent = t(`ui.coreloop.row.${entry.id}`);
    const hint = document.createElement("div");
    hint.className = "cl-hint";
    hint.textContent = t(`ui.coreloop.row.${entry.id}.hint`, {
      undo: undoCombo ? comboText(undoCombo) : "",
      panel: entry.example ? comboText(keyOf(entry.example.panel)) : "",
    });
    text.append(name, hint);

    row.append(dot, keys, text);
    return row;
  }

  function smallButton(labelKey, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button ghost small";
    button.textContent = t(labelKey);
    button.addEventListener("click", onClick);
    return button;
  }

  function goToPage(next) {
    page = Math.min(Math.max(next, 1), PAGES.length);
    render();
    rendered = signature();
    if (lastState) apply(lastState);
  }

  /** The pages as a row of tabs: any of them, in any order. */
  function buildTabs() {
    const tabs = document.createElement("nav");
    tabs.className = "cl-tabs";
    tabs.setAttribute("aria-label", t("ui.coreloop.tabs"));
    let current = null;
    PAGES.forEach((_, index) => {
      const number = index + 1;
      const tab = smallButton(`ui.coreloop.page.${number}.tab`, () => {
        goToPage(number);
        currentTab?.focus?.(); // the rebuild took the pressed tab away
      });
      if (number === page) {
        tab.classList.add("on");
        tab.setAttribute("aria-current", "page");
        current = tab;
      }
      tabs.append(tab);
    });
    currentTab = current;
    return tabs;
  }

  function render() {
    rows.clear();
    root.replaceChildren();

    const header = document.createElement("header");
    header.className = "cl-header";
    const title = document.createElement("h2");
    title.className = "cl-title";
    title.textContent = t(`ui.coreloop.page.${page}`);
    progress = document.createElement("span");
    progress.className = "cl-progress";
    progress.setAttribute("aria-live", "polite");
    header.append(title, progress);

    intro = document.createElement("p");
    intro.className = "cl-intro";

    const list = document.createElement("div");
    list.className = "cl-rows";
    list.setAttribute("role", "list");
    for (const entry of rowsOf(page)) {
      const row = buildRow(entry);
      rows.set(entry.id, row);
      list.append(row);
    }

    const footer = document.createElement("div");
    footer.className = "cl-footer";
    const note = document.createElement("span");
    note.textContent = t("ui.coreloop.footer");
    const hide = smallButton("ui.coreloop.hide", () => {
      collapse();
      onHide?.();
    });
    const restart = smallButton("ui.coreloop.restart", () => onRestart?.());
    footer.append(note, restart, hide);

    root.append(buildTabs(), header, intro, list, footer);
    applyIntro();
  }

  /** Page 1 says so when the essentials are done, and where the rest is. */
  function applyIntro() {
    const done = page === 1 && lastState && complete(lastState);
    intro.textContent = t(done ? "ui.coreloop.essentials_done" : `ui.coreloop.page.${page}.intro`);
  }

  /** The remembered state on the rows: done ticks, the counter. Re-applied after a rebuild. */
  function apply(state) {
    for (const entry of CORE_LOOP)
      rows.get(entry.id)?.classList.toggle("done", state.tried.includes(entry.id));
    chipText();
    applyIntro();
    // Only the essentials are counted: the other pages are to look things up in.
    if (progress)
      progress.textContent =
        page === 1 ? t("ui.coreloop.progress", { tried: triedCount(state), total: TOTAL }) : "";
  }

  render();
  rendered = signature();

  const api = {
    element: root,
    /** Opens the card. `animate`: grow it out of the chip (the chip's click), motion allowing. */
    show({ animate = false } = {}) {
      settle();
      render();
      rendered = signature();
      root.hidden = false;
      chipBox.hidden = true;
      if (lastState) apply(lastState);
      if (animate && motionOk()) {
        root.classList.add("cl-entering");
        motionTimer = setTimeout(settle, LEAVE_MS);
      }
    },
    hide() {
      settle();
      root.hidden = true;
      chipBox.hidden = true;
    },
    /** The card is dismissed already (a hidden launch): only the chip shows. */
    showChip() {
      collapse();
    },
    /** Reflects the remembered state: done rows ticked, the counter current. */
    update(state) {
      lastState = state;
      apply(state);
    },
    /**
     * A keys refresh (the keyboard layer re-reads the keymap): rebuild only when a shown
     * combo changed, so a modifier press alone never re-creates the focused Hide tips.
     */
    refresh() {
      if (root.hidden) return;
      const now = signature();
      if (now === rendered) return;
      render();
      rendered = now;
      if (lastState) apply(lastState);
    },
    /**
     * The user went to a workspace: its page, once the essentials are done or left. Never opens
     * the card; the next time it opens it is there.
     */
    follow(workspace) {
      const target = pageOf(workspace);
      const learning = page === 1 && !(lastState && complete(lastState));
      if (target && target !== page && !learning) goToPage(target);
    },
    /** Back to page 1 (after a restart). */
    firstPage() {
      goToPage(1);
    },
    /** The row that just ticked flashes; the done class stays. */
    flash(id) {
      const row = rows.get(id);
      if (!row) return;
      row.classList.add("flash");
      setTimeout(() => row.classList.remove("flash"), 400);
    },
  };
  return api;
}
