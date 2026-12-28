// Settings (Cmd+,): a window of panes over the app, never modal (Selkeä, Settings). One pane
// shows at a time, the title is its name, and every change applies at once. Nothing is stored
// here but which pane was open: each control hands its change to the setter of the original menu
// command (preferences-model.js applyField), so the two always agree.

import { el } from "./dom.js";
import { setIcon } from "./icons.js";
import { motionOff } from "./motion.js";
import {
  applyField,
  currentValues,
  fieldsOf,
  helpKey,
  knownPane,
  readoutText,
  SETTINGS_PANES,
  searchSettings,
  stepPane,
} from "./preferences-model.js";

const PANE_KEY = "settingsPane";
const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta"]);
const EDGE = 8; // px of the app that stay around the window

/**
 * What a key does while the focus is in the window: { type: "close" | "pane" | "step", ... } or
 * null. `where`: "tabs", "search" or "field".
 */
export function settingsKey(event, where) {
  const mod = event.metaKey || event.ctrlKey;
  if (event.altKey || event.shiftKey || event.isComposing) return null;
  if (mod) {
    if (event.key.toLowerCase() === "w") return { type: "close" };
    const at = /^Digit([1-9])$/.exec(event.code ?? "");
    const pane = at && SETTINGS_PANES[Number(at[1]) - 1];
    return pane ? { type: "pane", id: pane.id } : null;
  }
  if (event.key === "Escape") return { type: "close" };
  if (where === "tabs" && event.key === "ArrowRight") return { type: "step", by: 1 };
  if (where === "tabs" && event.key === "ArrowLeft") return { type: "step", by: -1 };
  if (where === "search" && event.key === "ArrowDown") return { type: "match", by: 1 };
  if (where === "search" && event.key === "ArrowUp") return { type: "match", by: -1 };
  return null;
}

/**
 * `t` translates; `read()` -> { state, record, look } (what currentValues reads); `setters` as in
 * applyField; `prefs` remembers the pane. Returns { element, open(), refresh(), translate() }.
 */
export function createSettingsWindow({ t, read, setters, prefs }) {
  const node = el("section", "settings-window");
  node.setAttribute("role", "dialog");
  node.setAttribute("aria-modal", "false");
  node.tabIndex = -1; // a click on its own ground keeps the focus, and so the keys, in it
  node.hidden = true;
  node.setAttribute("aria-labelledby", "settings-title");
  const head = el("div", "settings-head");
  const title = el("h2", "");
  title.id = "settings-title";
  const search = el("input", "settings-search");
  search.type = "search";
  search.spellcheck = false;
  search.autocomplete = "off";
  const close = setIcon(el("button", "button ghost icon small"), "close");
  close.type = "button";
  close.addEventListener("click", hide);
  head.append(title, search, close);
  const tabs = el("div", "settings-tabs");
  tabs.setAttribute("role", "tablist");
  const pane = el("div", "settings-pane form-grid");
  pane.id = "settings-pane";
  pane.setAttribute("role", "tabpanel");
  pane.setAttribute("aria-labelledby", "settings-title");
  node.append(head, tabs, pane);
  document.body.append(node);

  let cameFrom = null; // what had the focus: it gets it back
  function hide() {
    const inside = node.contains(document.activeElement);
    node.hidden = true;
    if (inside && cameFrom?.isConnected) cameFrom.focus();
  }

  let current = knownPane(prefs?.get(PANE_KEY));
  let matches = [];
  let controls = new Map();
  const buttons = new Map();

  function change(field, value) {
    const { state, record, look } = read();
    applyField(field.id, value, currentValues(state, record, look), setters);
    refresh();
  }

  /** A choice of two that is not yes and no: radio buttons. A longer one is a pop-up menu. */
  function radiosOf(field) {
    const row = el("div", "form-row");
    row.dataset.field = field.id;
    const name = el("span", "form-label", t(field.labelKey));
    name.id = `settings-${field.id}-label`;
    const group = el("div", "form-choices");
    group.setAttribute("role", "radiogroup");
    group.setAttribute("aria-labelledby", name.id);
    const radios = field.options.map((option) => {
      const label = el("label", "form-choice");
      const input = el("input");
      input.type = "radio";
      input.name = field.id;
      input.value = option.value;
      input.addEventListener("change", () => change(field, input.value));
      label.append(input, el("span", "", t(option.labelKey, option.params)));
      group.append(label);
      return input;
    });
    const help = el("p", "form-help", t(helpKey(field)));
    help.id = `settings-${field.id}-help`;
    group.setAttribute("aria-describedby", help.id);
    const cell = el("div", "form-field");
    cell.append(group, help);
    row.append(name, cell);
    controls.set(field.id, { field, radios, row });
    return row;
  }

  function rowOf(field) {
    if (field.options?.length === 2) return radiosOf(field);
    const row = el("div", "form-row");
    row.dataset.field = field.id;
    const cell = el("div", "form-field");
    const control = el(field.kind === "choice" ? "select" : "input");
    control.id = `settings-${field.id}`;
    control.name = field.id;
    const help = el("p", "form-help", t(helpKey(field)));
    help.id = `${control.id}-help`;
    control.setAttribute("aria-describedby", help.id);
    let readout = null;
    if (field.kind === "check") {
      control.type = "checkbox";
      const label = el("label", "settings-check");
      label.append(control, el("span", "", t(field.labelKey)));
      row.append(el("span", "form-label", field.aboutKey ? t(field.aboutKey) : ""));
      cell.append(label);
    } else {
      const label = el("label", "form-label", t(field.labelKey));
      label.htmlFor = control.id;
      row.append(label);
      if (field.kind === "choice") {
        for (const option of field.options) {
          const item = el("option", "", t(option.labelKey, option.params));
          item.value = option.value;
          control.append(item);
        }
        cell.append(control);
      } else {
        control.type = "range";
        for (const bound of ["min", "max", "step"]) control[bound] = String(field[bound]);
        readout = el("output", "form-readout");
        const line = el("div", "form-inline");
        line.append(control, readout);
        cell.append(line);
        control.addEventListener("input", () => {
          readout.textContent = readoutText(field, control.value);
        });
      }
    }
    control.addEventListener("change", () =>
      change(field, field.kind === "check" ? control.checked : control.value),
    );
    cell.append(help);
    row.append(cell);
    controls.set(field.id, { field, control, readout, row });
    return row;
  }

  /** The pane's rows, or the line that says nothing matched; the height follows in one move. */
  function draw() {
    const from = !node.hidden ? pane.offsetHeight : 0;
    controls = new Map();
    const searching = search.value.trim() !== "";
    const none = searching && matches.length === 0;
    pane.replaceChildren();
    if (none) {
      const text = t("ui.prefs.no_match", { query: search.value.trim() });
      const said = el("p", "form-note", text);
      said.setAttribute("role", "status");
      pane.append(said);
    } else {
      for (const field of fieldsOf(current)) {
        if (field.rule) pane.append(el("hr", "settings-rule"));
        pane.append(rowOf(field));
      }
    }
    for (const { field, row } of controls.values()) {
      row.classList.toggle("is-match", searching && matches.includes(field));
    }
    title.textContent = t(`ui.prefs.pane.${current}`);
    for (const [id, button] of buttons) {
      button.setAttribute("aria-selected", String(id === current && !none));
      button.tabIndex = id === current ? 0 : -1;
    }
    refresh();
    const to = pane.offsetHeight;
    if (from && to !== from && !motionOff()) {
      const { transitionDuration } = getComputedStyle(pane);
      pane.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: Number.parseFloat(transitionDuration) * 1000,
        easing: "ease-out",
      });
    }
  }

  function show(id, { focus = false } = {}) {
    current = id;
    prefs?.set(PANE_KEY, id);
    draw();
    if (focus) buttons.get(id)?.focus();
  }

  function translate() {
    search.placeholder = t("ui.prefs.search");
    search.setAttribute("aria-label", t("ui.prefs.search"));
    close.title = t("ui.prefs.close");
    close.setAttribute("aria-label", close.title);
    tabs.setAttribute("aria-label", t("ui.prefs.title"));
    buttons.clear();
    tabs.replaceChildren(
      ...SETTINGS_PANES.map(({ id, icon }) => {
        const button = el("button", "settings-tab");
        button.type = "button";
        button.setAttribute("role", "tab");
        button.setAttribute("aria-controls", pane.id);
        const image = setIcon(el("span", "tab-icon"), icon);
        button.append(image, el("span", "", t(`ui.prefs.pane.${id}`)));
        button.addEventListener("click", () => {
          search.value = "";
          matches = [];
          show(id);
        });
        buttons.set(id, button);
        return button;
      }),
    );
    matches = searchSettings(search.value, t);
    draw();
  }

  /** The values as they are now: the same settings also change in the menus meanwhile. */
  function refresh() {
    const { state, record, look } = read();
    const values = currentValues(state, record, look);
    for (const { field, control, readout, radios } of controls.values()) {
      if (radios) {
        for (const radio of radios) radio.checked = radio.value === values[field.id];
        continue;
      }
      if (field.kind === "check") control.checked = Boolean(values[field.id]);
      else if (field.kind !== "range" || document.activeElement !== control) {
        control.value = String(values[field.id]);
      }
      if (readout) readout.textContent = readoutText(field, control.value);
    }
  }

  search.addEventListener("input", () => {
    matches = searchSettings(search.value, t);
    const here = matches.some((field) => field.pane === current);
    if (matches.length > 0 && !here) show(matches[0].pane);
    else draw();
  });

  node.addEventListener("keydown", (event) => {
    const where =
      event.target === search ? "search" : tabs.contains(event.target) ? "tabs" : "field";
    const action = settingsKey(event, where);
    // The keys are the window's while it has the focus: S or Delete here must not edit clips.
    if (!MODIFIERS.has(event.key)) event.stopPropagation();
    if (!action) return;
    event.preventDefault();
    if (action.type === "close") {
      if (event.key === "Escape" && search.value) {
        search.value = "";
        matches = [];
        draw();
      } else hide();
    } else if (action.type === "pane") show(action.id, { focus: true });
    else if (action.type === "step") {
      const ids = SETTINGS_PANES.map((p) => p.id);
      const at = ids.indexOf(current) + action.by + ids.length;
      show(ids[at % ids.length], { focus: true });
    } else {
      const next = stepPane(matches, current, action.by);
      if (next) show(next);
    }
  });
  // Space on a checkbox or a button acts on release; the app would swallow it (app.js).
  node.addEventListener("keyup", (event) => {
    if (!MODIFIERS.has(event.key)) event.stopPropagation();
  });

  // Dragged by its title row, so it never has to hide what the setting changes.
  head.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("input, button")) return;
    const box = node.getBoundingClientRect();
    const grab = { x: event.clientX - box.x, y: event.clientY - box.y };
    head.setPointerCapture(event.pointerId);
    const move = (e) => {
      const within = (at, size, room) => Math.max(EDGE, Math.min(at, room - size - EDGE));
      node.style.left = `${within(e.clientX - grab.x, box.width, innerWidth)}px`;
      node.style.top = `${within(e.clientY - grab.y, box.height, innerHeight)}px`;
      node.style.marginInline = "0";
    };
    const end = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", end);
      head.removeEventListener("pointercancel", end);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", end);
    head.addEventListener("pointercancel", end);
  });

  return {
    element: node,
    refresh() {
      if (!node.hidden) refresh();
    },
    translate() {
      if (!node.hidden) translate();
    },
    open() {
      if (node.hidden) {
        cameFrom = document.activeElement;
        search.value = "";
        for (const name of ["left", "top", "marginInline"]) node.style[name] = "";
        node.hidden = false;
        translate();
      }
      buttons.get(current)?.focus();
    },
  };
}
