// The macOS menu bar copy of the in-window menu (docs/desktop.md, "The native menu bar").
// The window's menu stays the one real menu: this file turns the same resolved menu
// (menu-model.js `resolveMenu`) into plain data and hands it to the desktop wrapper, which
// draws it as native menus. A native item does nothing by itself: choosing it sends the
// command id (and `arg`) back to `window.__kuulasNativeRun`, which runs the same command
// as the in-window item. Keys travel as combos and are bound as real key equivalents, so
// AppKit draws them aligned with the submenu arrows (#330); a key activation is swallowed
// on the Python side, so the keymap stays the one owner of keys.

import { titleCase as toTitleCase } from "./title-case.js";

/** Longest menu the wrapper accepts; the real menu is a few hundred items. */
export const MAX_NATIVE_ITEMS = 800;

/** What a Mac keeps in the app menu, not in File (Apple's guidelines; owner, 2026-12-22). */
const APP_MENU_ITEMS = ["app.preferences"];

/**
 * The menus as the Mac's bar has them: the app menu's items leave their menu and come first,
 * as a menu with the id "app", which native_menu.py draws in the Kuulas menu. Works on MENU
 * itself and on resolved menus. The bar in the window keeps Settings in File.
 */
export function macMenus(menus) {
  const moved = [];
  const rest = (menus ?? []).map((menu) => ({
    ...menu,
    items: (menu.items ?? []).filter((entry) => {
      const take = entry.kind === "item" && APP_MENU_ITEMS.includes(entry.id);
      if (take) moved.push(entry);
      return !take;
    }),
  }));
  if (moved.length === 0) return rest;
  return [{ id: "app", labelKey: "menu.app", label: "Kuulas", items: moved }, ...rest];
}

/**
 * Resolved menus -> the data the wrapper draws: `[{ label, items }]` where an item is
 * `{ kind: "item", id, arg?, label, keys, enabled, checked? }`, `{ kind: "separator" }` or
 * `{ kind: "submenu", label, items }`. The Help search field is left out (it is a text box),
 * separators never lead, trail or repeat, and an empty submenu is dropped. With
 * `titleCase` (English on a Mac; Selkeä, owner 2026-12-12) the names are shown in Title
 * Case, except a recent project's (an item with `arg`), which is the person's own name.
 */
export function nativeMenuSpec(menus, { titleCase = false } = {}) {
  let budget = MAX_NATIVE_ITEMS;
  const name = (text) => (titleCase ? toTitleCase(String(text ?? "")) : String(text ?? ""));

  function clean(items) {
    const out = [];
    for (const entry of items ?? []) {
      if (budget <= 0) break;
      if (entry.kind === "separator") {
        if (out.length > 0 && out[out.length - 1].kind !== "separator")
          out.push({ kind: "separator" });
        continue;
      }
      if (entry.kind === "search") continue;
      budget -= 1;
      if (entry.kind === "submenu") {
        const inner = clean(entry.items);
        if (inner.length > 0) out.push({ kind: "submenu", label: name(entry.label), items: inner });
        continue;
      }
      const item = {
        kind: "item",
        id: String(entry.id),
        label:
          entry.arg !== undefined && entry.arg !== null
            ? String(entry.label ?? "")
            : name(entry.label),
        keys: String(entry.keys ?? ""),
        enabled: Boolean(entry.enabled),
      };
      if (entry.combo && typeof entry.combo === "object") {
        const combo = {
          mod: Boolean(entry.combo.mod),
          ctrl: Boolean(entry.combo.ctrl),
          alt: Boolean(entry.combo.alt),
          shift: Boolean(entry.combo.shift),
          key: String(entry.combo.key ?? "").slice(0, 24),
          kind: ["code", "char", "physical"].includes(entry.combo.kind) ? entry.combo.kind : "code",
        };
        if (combo.key) item.combo = combo;
      }
      if (entry.arg !== undefined && entry.arg !== null) item.arg = String(entry.arg);
      if (typeof entry.checked === "boolean") item.checked = entry.checked;
      out.push(item);
    }
    while (out.length > 0 && out[out.length - 1].kind === "separator") out.pop();
    return out;
  }

  return (menus ?? [])
    .map((menu) => ({
      id: String(menu.id ?? ""),
      label: name(menu.label),
      items: clean(menu.items),
    }))
    .filter((menu) => menu.items.length > 0);
}

/**
 * Hides the in-window menu once the wrapper confirms it holds the same menu
 * natively (owner, 2026-11-19: "now that we have the native menu, we don't
 * need to duplicate it inside the app window"): marks the document root, and
 * the CSS drops the menu bar and slims the top bar to the brand and mode
 * chips. The wrapper's draw is queued, so the page waits for its report
 * instead of the bridge method existing (Devin review on #239: a hidden
 * window menu plus a failed native draw leaves no menu at all). A false
 * report brings the in-window menu back. Returns whether it is hidden.
 */
export function syncWindowMenuHidden(doc, installed) {
  const hidden = installed === true;
  doc.documentElement.toggleAttribute("data-native-menu", hidden);
  return hidden;
}

/**
 * Keeps the native menus in step with the window: `push()` sends the menu when it changed
 * (after `delay` ms, so a burst of state changes is one send, but never later than `maxWait` ms). Only the window that has focus
 * sends, since the bar belongs to the front window; `push(true)` (on focus) sends at once, regardless of
 * the last spec. Does nothing without the wrapper's `set_native_menu`, so a browser tab is untouched.
 * `titleCase()` says, at each send, whether the names go in Title Case (English only).
 */
export function createNativeMenuSync({
  getMenus,
  getApi,
  hasFocus = () => true,
  delay = 150,
  maxWait = 500,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  onInstall,
  titleCase = () => false,
}) {
  let last = "";
  let timer = null;
  let firstAt = 0;

  function send() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    firstAt = 0;
    const api = getApi();
    if (!api || typeof api.set_native_menu !== "function" || !hasFocus()) return;
    const spec = nativeMenuSpec(macMenus(getMenus()), { titleCase: titleCase() });
    const text = JSON.stringify(spec);
    if (text === last) return;
    last = text;
    // `false` (or a rejection) is a definite failure: the window menu returns.
    // `true` only means the draw was queued; the wrapper's own report
    // (__kuulasNativeMenuResult) is what confirms it.
    Promise.resolve(api.set_native_menu(spec))
      .then((ok) => {
        if (ok === false) onInstall?.(false);
      })
      .catch(() => {
        last = ""; // let the next change try again
        onInstall?.(false);
      });
  }

  return {
    push(force = false) {
      if (force) {
        // Taking the bar must not wait behind a stream of state changes (the playhead).
        last = "";
        send();
        return;
      }
      const t = now();
      if (timer === null) firstAt = t;
      else clearTimer(timer);
      // A steady stream still sends: at the latest `maxWait` ms after the first change.
      timer = setTimer(send, Math.max(0, Math.min(delay, firstAt + maxWait - t)));
    },
  };
}

/** Cut, Copy, Paste and Select All also belong to text fields (native_menu.py). */
const TEXT_EDITS = new Set(["edit.cut", "edit.copy", "edit.paste", "edit.select_all"]);

/**
 * A chosen native item, run like its key: an editing command (`registry.explains`) is
 * refused while a modal dialog is open, so a native Cut or Undo cannot change the project
 * behind Preferences. Anything else (and the dialog's own controls, which are not menu
 * items) works as before. With the focus in a text field (`typing()`) the clipboard items
 * act on its text through `nativeEdit`, never on clips. Returns true when the command ran.
 */
export function runNativeChoice(
  choice,
  { registry, getState, isModal, typing = () => false, nativeEdit = null },
) {
  if (!choice || typeof choice.id !== "string") return false;
  if (nativeEdit && TEXT_EDITS.has(choice.id) && typing()) {
    nativeEdit(choice.id);
    return true;
  }
  if (isModal() && (registry.explains?.(choice.id) ?? false)) return false;
  registry.run(choice.id, choice.arg ?? null, getState());
  return true;
}

/** The menus with the editing items switched off while a modal dialog is open. */
export function isolateMenusForModal(menus, { explains, isModal }) {
  if (!isModal()) return menus;
  const walk = (items) =>
    (items ?? []).map((entry) => {
      if (entry?.kind === "item" && (explains?.(entry.id) ?? false))
        return { ...entry, enabled: false };
      return entry?.kind === "submenu" ? { ...entry, items: walk(entry.items) } : entry;
    });
  return (menus ?? []).map((menu) => ({ ...menu, items: walk(menu.items) }));
}
