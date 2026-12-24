// The Material tab (docs/design/MATERIAL.md): every recording of the project, how much the edit
// plays of it, and two ways to use it again: copy it to the clipboard, or place it on the
// timeline. The decisions are in material-model.js; this draws and reports clicks.
import { formatClock, t } from "./i18n.js";
import {
  barShares,
  emptyReason,
  FAILED,
  FILTERS,
  filterRows,
  lengthText,
  stateKey,
  takeGroups,
} from "./material-model.js";

const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "class") node.className = value;
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
};

/**
 * `actions`: filter(name), text(value), copy(id), place(id), restore(take, seconds), import()
 * and retry(). The state it reads: `material` ({ status, rows } or null while loading),
 * `materialFailed` (the last read failed), `materialFilter` and `materialText`.
 */
export function createMaterialPanel({ root, actions }) {
  let signature = "";

  const filters = (current) => {
    const group = el("div", { class: "mat-filters", role: "group" });
    for (const name of FILTERS) {
      const node = el("button", {
        type: "button",
        class: "button mat-filter",
        textContent: t(`ui.material.filter.${name}`),
        "aria-pressed": String(name === current),
        dataset: { id: name, action: "filter" },
      });
      node.addEventListener("click", () => actions.filter(name));
      group.append(node);
    }
    return group;
  };

  const bar = (row) => {
    const shares = barShares(row);
    const part = (kind) =>
      el("span", { class: `mat-part ${kind}`, style: `flex-grow: ${shares[kind]}` });
    return el(
      "span",
      { class: "mat-bar", role: "img", "aria-label": t(stateKey(row)) },
      part("used"),
      part("cut"),
      part("unused"),
    );
  };

  const button = (row, action, labelKey) => {
    const node = el("button", {
      type: "button",
      class: "button",
      textContent: t(labelKey),
      disabled: row.missing,
      dataset: { id: row.id, action },
    });
    node.addEventListener("click", () => actions[action](row.id));
    return node;
  };

  const restoreButton = (group) => {
    const time = formatClock(group.at);
    const node = el("button", {
      type: "button",
      class: "button",
      textContent: t("ui.material.restore"),
      title: t("ui.material.restore.hint", { take: group.take, time }),
      dataset: { id: group.take, action: "restore" },
    });
    node.addEventListener("click", () => actions.restore(group.take, group.at));
    return node;
  };

  const recordedAt = (group) => t("ui.material.recorded_at", { time: formatClock(group.at) });

  // A take the project holds no recording from (`loose`) can only be put back: there is
  // nothing to copy yet.
  const rowNode = (row, group = null) =>
    el(
      "li",
      { class: "mat-row", dataset: { id: row.id, state: row.missing ? "missing" : row.state } },
      el("span", { class: "mat-name", textContent: row.name }),
      el("span", {
        class: "mat-meta",
        textContent: [
          lengthText(row.seconds),
          t(stateKey(row)),
          ...(row.recorded ? [t("ui.material.take")] : []),
          ...(group ? [recordedAt(group)] : []),
        ].join(" · "),
      }),
      bar(row),
      el(
        "span",
        { class: "mat-actions" },
        ...(group?.restorable ? [restoreButton(group)] : []),
        ...(row.loose
          ? []
          : [button(row, "copy", "ui.material.copy"), button(row, "place", "ui.material.place")]),
      ),
    );

  const groupNode = (group) => {
    if (group.rows.length === 1) return rowNode(group.rows[0], group.take ? group : null);
    return el(
      "li",
      { class: "mat-take", dataset: { id: group.take } },
      el("span", { class: "mat-name", textContent: group.take }),
      el("span", { class: "mat-meta", textContent: recordedAt(group) }),
      ...(group.restorable ? [el("span", { class: "mat-actions" }, restoreButton(group))] : []),
      el("ul", { class: "mat-list" }, ...group.rows.map((row) => rowNode(row))),
    );
  };

  // The three parts are made once, so the search field keeps the focus while you type.
  const filtersBox = el("div", { class: "mat-top" });
  const search = el("input", { type: "search", class: "mat-search" });
  search.addEventListener("input", () => actions.text(search.value));
  // A note with the way out of it: why there is nothing here, or that the list is not fresh.
  const note = ({ key, action, value, labelKey }, text) => {
    const box = el("div", { class: "mat-note" });
    box.append(
      el("p", { textContent: action === "text" ? t(key, { text: text.trim() }) : t(key) }),
    );
    if (!action) return box;
    const node = el("button", {
      type: "button",
      class: "button",
      textContent: t(labelKey),
      dataset: { action: "way-out", ...(action === "import" ? { cmd: "app.import" } : {}) },
    });
    node.addEventListener("click", () => {
      if (value === undefined) actions[action]();
      else actions[action](value);
      // The button goes away with the note: the focus moves to what is there to use next.
      if (action === "text" || action === "filter") search.focus();
    });
    box.append(node);
    return box;
  };
  const bodyBox = el("div", { class: "mat-body" });
  let built = false;

  return {
    update(state) {
      const filter = state.materialFilter ?? "all";
      const text = state.materialText ?? "";
      const rows = state.material?.rows ?? null;
      const failed = Boolean(state.materialFailed);
      const key = JSON.stringify([filter, text, rows, failed]);
      if (key === signature) return;
      signature = key;
      if (!built) {
        root.replaceChildren(filtersBox, search, bodyBox);
        built = true;
      }
      search.placeholder = t("ui.material.search");
      search.setAttribute("aria-label", t("ui.material.search"));
      if (search.value !== text) search.value = text;
      filtersBox.replaceChildren(filters(filter));
      const empty = emptyReason(rows, filter, text, failed);
      const list = empty
        ? note(empty, text)
        : el(
            "ul",
            { class: "mat-list" },
            ...takeGroups(filterRows(rows, filter, text)).map(groupNode),
          );
      bodyBox.replaceChildren(...(failed && rows !== null ? [note(FAILED, text)] : []), list);
    },
  };
}
