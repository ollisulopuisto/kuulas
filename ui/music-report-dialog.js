// File > Export > Music report… (WP25): what music this edit plays, for Teosto / Gramex.
// The server builds the report from a snapshot of the edit (GET /api/music-report; it does not
// hold the session lock while it analyses speech), so the dialog stays responsive and shows
// "Building the report…" meanwhile. The rows, summary, warnings and the copied table are pure
// (music-report-model.js); Save CSV / Save HTML are the server's own files, downloaded.

import { enhanceDialog } from "./dialog-keys.js";
import {
  COLUMNS,
  emptyReasonKey,
  headerText,
  previewRows,
  reportQuery,
  selectionLine,
  summaryOf,
  toTsv,
  warningsOf,
} from "./music-report-model.js";

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * `api`: { musicReport(query) }; `saveTag(media, field, value)` stores one tag of a recording; `t` translates; `getProject()` the open edit (for the empty
 * state's reason); `copyText(text)` copies; `saveFile(format, range)` downloads the CSV or HTML
 * ("csv" | "html") of the span `range` [start, end] frames, or of the whole edit (null).
 * Returns { element, projectChanged(), open({ selection, rate }) }; the app calls projectChanged()
 * when the project changes, so an open preview never shows tags that were undone; open() asks the server afresh every time.
 * `selection` (export-selection-model.js, null = none) makes "Only the selection" appear, ticked:
 * the preview, Copy and both saves then cover its span only (tracks are ignored: it is about time).
 */
export function createMusicReportDialog({ api, t, getProject, copyText, saveFile, saveTag }) {
  const dialog = el("dialog", "cheatsheet music-report-dialog");
  dialog.setAttribute("aria-labelledby", "music-report-title");
  const heading = el("h2", "", t("ui.music_report.title"));
  heading.id = "music-report-title";
  const scope = el("p", "form-note", t("ui.music_report.scope"));
  const reportNotice = el("p", "music-report-warnings");
  reportNotice.setAttribute("role", "note");
  reportNotice.hidden = true;
  // "Only the selection" (as the export dialogs): a line with the span, and the box.
  const onlyBox = el("input");
  onlyBox.type = "checkbox";
  onlyBox.checked = true;
  const selectionHelp = el("p", "form-help");
  selectionHelp.setAttribute("role", "note");
  const selectionRow = el("div", "form-row");
  selectionRow.append(
    el("span", "form-label", t("ui.music_report.only_selection")),
    onlyBox,
    selectionHelp,
  );
  selectionRow.hidden = true;
  const status = el("p", "music-report-summary");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const warnings = el("div", "music-report-warnings");
  warnings.hidden = true;
  const error = el("p", "form-msg");
  error.setAttribute("role", "alert");
  error.hidden = true;
  // A focusable scroller, so the keyboard can scroll a long report.
  const scroller = el("div", "music-report-scroll");
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", t("ui.music_report.table_label"));

  const editHint = el("p", "form-help", t("ui.music_report.edit_hint"));
  editHint.hidden = true;

  const buttons = el("div", "cheatsheet-footer");
  const button = (labelKey, onClick, extra = "") => {
    const b = el("button", `button block ${extra}`.trim(), t(labelKey));
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };
  let rows = [];
  let reportWarnings = [];
  let selection = null;
  let rate = 48000;
  // The span the report covers: the selection's while the box is ticked, else the whole edit.
  const span = () => (selection && onlyBox.checked ? [...selection.range] : null);
  const copy = button("ui.music_report.copy", () => void copyText(toTsv(rows, t, reportWarnings)));
  const saveCsv = button("ui.music_report.save_csv", () => void saveFile("csv", span()));
  const saveHtml = button("ui.music_report.save_html", () => void saveFile("html", span()));
  const close = button("ui.music_report.close", () => dialog.close(), "primary");
  copy.dataset.icon = "copy";
  saveCsv.dataset.icon = "save";
  saveHtml.dataset.icon = "save";
  close.dataset.icon = "close";
  close.dataset.dialogCancel = "";
  close.dataset.dialogPrimary = "";
  // Copy and Save keep the dialog open: the left edge; Close (the primary) last.
  for (const b of [copy, saveCsv, saveHtml]) b.classList.add("footer-start");
  buttons.append(copy, saveCsv, saveHtml, close);
  dialog.append(
    heading,
    scope,
    reportNotice,
    selectionRow,
    status,
    warnings,
    error,
    editHint,
    scroller,
    buttons,
  );
  document.body.append(dialog);
  enhanceDialog(dialog, { t });

  const setEnabled = (on) => {
    for (const b of [copy, saveCsv, saveHtml]) b.disabled = !on;
  };

  // The tag fields on screen, in the rows' order: after a save they are refreshed in place, so
  // the one you moved on to keeps the focus and what you have typed.
  let tagFields = [];

  function tagField(media, { field, value, placeholder }, column) {
    const input = el("input", "music-report-tag");
    input.type = "text";
    input.value = value;
    input.placeholder = placeholder;
    input.dataset.dialogEnterLocal = ""; // Enter keeps the tag, never presses Close
    input.setAttribute("aria-label", headerText(column.header, t));
    const entry = { input, media, field, saved: value };
    tagFields.push(entry);
    const save = () => void saveField(entry);
    input.addEventListener("change", save);
    input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      save();
    });
    return input;
  }

  async function saveField(entry) {
    const value = entry.input.value.trim();
    if (value === entry.saved) return;
    const before = entry.saved;
    entry.saved = value;
    const mine = round;
    try {
      await saveTag(entry.media, entry.field, value); // the project changes: projectChanged()
      if (mine === round) error.hidden = true;
    } catch (e) {
      entry.saved = before;
      if (mine !== round) return;
      error.textContent = e.message;
      error.hidden = false;
    }
  }

  // The same uses with new tags: every field of the recording follows, but not one being typed in.
  function refresh(answer) {
    const next = previewRows(answer.rows ?? [], t);
    const cells = next.flatMap((row) =>
      row.cells.filter((cell) => typeof cell !== "string").map((cell) => ({ ...cell, ...row })),
    );
    const same =
      cells.length === tagFields.length &&
      cells.every(
        (cell, i) => cell.media === tagFields[i].media && cell.field === tagFields[i].field,
      );
    if (!same) {
      render(answer);
      return;
    }
    rows = answer.rows ?? [];
    cells.forEach((cell, i) => {
      const entry = tagFields[i];
      const typing = entry.input.value.trim() !== entry.saved;
      entry.saved = cell.value;
      if (!typing) entry.input.value = cell.value;
    });
    tableRows.forEach((tr, i) => {
      tr.className = next[i].missing ? "missing" : "";
    });
    warningsView(warningsOf(rows));
  }

  let tableRows = [];

  function tableOf(items) {
    tagFields = [];
    tableRows = [];
    const table = el("table", "music-report-table");
    const top = table.createTHead().insertRow();
    for (const column of COLUMNS) {
      const th = el("th", column.numeric ? "num" : "", headerText(column.header, t));
      th.scope = "col";
      top.append(th);
    }
    const body = table.createTBody();
    for (const item of items) {
      const tr = body.insertRow();
      tableRows.push(tr);
      if (item.missing) tr.className = "missing";
      item.cells.forEach((text, index) => {
        const cell = tr.insertCell();
        if (COLUMNS[index].numeric) cell.className = "num";
        if (typeof text === "string") cell.textContent = text;
        else cell.append(tagField(item.media, text, COLUMNS[index]));
      });
    }
    return table;
  }

  function warningsView(list) {
    warnings.replaceChildren();
    warnings.hidden = list.length === 0;
    if (list.length === 0) return;
    warnings.append(
      el("p", "music-report-warn-head", t("ui.music_report.warnings_head", { count: list.length })),
    );
    const ul = el("ul", "music-report-warn-list");
    for (const { order, label, missing } of list) {
      const key = missing.length === 2 ? "both" : missing[0];
      ul.append(el("li", "", t(`ui.music_report.warn_${key}`, { order, label })));
    }
    warnings.append(ul);
  }

  function render(answer) {
    rows = answer.rows ?? [];
    reportWarnings = answer.warnings ?? [];
    reportNotice.textContent = reportWarnings.join(" ");
    reportNotice.hidden = reportWarnings.length === 0;
    error.hidden = true;
    editHint.hidden = rows.length === 0;
    if (rows.length === 0) {
      status.textContent = t("ui.music_report.empty");
      const why = el("p", "form-note", t(emptyReasonKey(getProject(), span() !== null)));
      scroller.replaceChildren(why);
      warningsView([]);
      setEnabled(reportWarnings.length > 0);
      return;
    }
    const sum = summaryOf(rows);
    status.textContent = t("ui.music_report.summary", { count: sum.pieces, time: sum.time });
    scroller.replaceChildren(tableOf(previewRows(rows, t)));
    warningsView(warningsOf(rows));
    setEnabled(true);
  }

  // Bumped on every open, every change of the box and every close: an answer that arrives after
  // that is dropped.
  let round = 0;
  dialog.addEventListener("close", () => {
    round += 1;
  });

  async function load() {
    round += 1;
    const mine = round;
    rows = [];
    reportWarnings = [];
    reportNotice.textContent = "";
    reportNotice.hidden = true;
    selectionRow.hidden = !selection;
    selectionHelp.textContent = selectionLine(selection, onlyBox.checked, rate, t);
    status.textContent = t("ui.music_report.loading");
    scroller.replaceChildren();
    warningsView([]);
    error.hidden = true;
    setEnabled(false);
    try {
      const answer = await api.musicReport(reportQuery("json", span()));
      if (mine === round) render(answer);
    } catch (e) {
      if (mine !== round) return;
      status.textContent = "";
      error.textContent = e.message;
      error.hidden = false;
    }
  }
  onlyBox.addEventListener("change", () => void load());

  // A tag was saved, or an undo or another window changed the project, while the dialog is open.
  async function projectChanged() {
    if (!dialog.open) return;
    const mine = round;
    try {
      const answer = await api.musicReport(reportQuery("json", span()));
      if (mine === round) refresh(answer);
    } catch (e) {
      if (mine !== round) return;
      error.textContent = e.message;
      error.hidden = false;
    }
  }

  return {
    element: dialog,
    projectChanged,
    async open({ selection: chosen = null, rate: frameRate = 48000 } = {}) {
      selection = chosen;
      rate = frameRate;
      onlyBox.checked = true;
      if (!dialog.open) dialog.showModal();
      close.focus();
      await load();
    },
  };
}
