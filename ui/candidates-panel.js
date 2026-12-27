// The Candidates tab (WP18): the cut candidates by time, with the summary chips, a
// "Find candidates" button, the filter "Open only" and the action bar (Preview, Delete,
// Cut and close gap, Keep) with the preview bar under the list. The panel only draws and
// reports; what a click does is app.js's (actions), the order and the numbers are
// candidates-model.js's. Spec: GUI-DESIGN.md, 3.6 and the 'candidates' screen.

import { STRIP_TIMES, STRIPS, stripMotion, withLeaving } from "./candidate-strip.js";
import { kindFacts, listedRows, previewBar } from "./candidates-model.js";
import { elWith as el } from "./dom.js";
import { formatDuration, formatNumber, getLanguage, t } from "./i18n.js";

const seconds = (value) => formatNumber(value, { digits: 1 });

/**
 * `actions`: select(row), find(), toggleOpenOnly(), apply(id, mode), keep(id), preview(row),
 * can(commandId, state) -> boolean (the registry's `can`, so the buttons and the keys agree).
 */
export function createCandidatesPanel({ root, getState, actions }) {
  let signature = "";
  let leaving = []; // decided rows on their way out of the list (candidate-strip.js)

  const title = el("h2");
  const find = el("button", {
    type: "button",
    class: "button block",
    "data-icon": "search",
    id: "cand-find",
  });
  // Uhms from the audio itself: transcripts leave most of them out.
  const findHeard = el("button", {
    type: "button",
    class: "button block",
    "data-icon": "search",
    id: "cand-find-heard",
  });
  const filter = el("input", { type: "checkbox", id: "cand-open-only" });
  const filterLabel = el(
    "label",
    { class: "cand-filter check-row form-wide", htmlFor: "cand-open-only" },
    filter,
  );
  const filterText = el("span");
  filterLabel.append(filterText);
  const chips = el("div", { class: "cand-summary", role: "status" });
  const status = el("p", { class: "hint", hidden: true });
  const list = el("ul", { class: "cands", role: "listbox" });
  const scroller = el("div", { class: "cand-scroll" }, list);
  const bar = el("div", { class: "preview-bar", hidden: true, role: "img" });
  const preview = el("button", {
    type: "button",
    class: "button block",
    "data-icon": "play",
    id: "cand-preview",
  });
  const del = el("button", {
    type: "button",
    class: "button block primary",
    "data-icon": "trash",
    id: "cand-delete",
  });
  const cut = el("button", {
    type: "button",
    class: "button block",
    "data-icon": "cut",
    id: "cand-cut",
  });
  const keep = el("button", {
    type: "button",
    class: "button block",
    "data-icon": "check",
    id: "cand-keep",
  });
  // The one action bar, at the top; the preview bar is a readout and stays under the list.
  const actionbar = el(
    "div",
    { class: "actionbar", role: "group" },
    find,
    findHeard,
    preview,
    del,
    cut,
    keep,
  );
  root.replaceChildren(
    title,
    actionbar,
    el("div", { class: "cand-tools" }, filterLabel),
    chips,
    status,
    scroller,
    bar,
  );

  const rowOf = (id) => list.querySelector(`[data-id="${CSS.escape(id)}"]`);

  function candidateRow(row, current) {
    const kind = kindFacts(row.kind);
    const classes = ["cand", row.state];
    if (current) classes.push("current");
    const where =
      row.start === null
        ? t("ui.candidates.off_timeline")
        : formatDuration(row.start / getState().project.rate);
    const quote = row.text ? `“${row.text}”` : row.reason;
    const node = el(
      "li",
      {
        class: classes.join(" "),
        role: "option",
        id: `cand-${row.id}`,
        tabIndex: current ? 0 : -1,
        "aria-selected": String(current),
        dataset: { id: row.id },
      },
      el("span", { class: "when", textContent: where }),
      el("span", {
        class: "dur",
        textContent: t("ui.candidates.seconds", { seconds: seconds(row.seconds) }),
      }),
      el("span", {
        class: `state ${row.state}`,
        textContent: t(`ui.candidates.state.${row.state}`),
      }),
      el(
        "span",
        { class: "kind" },
        el("span", { class: "kind-icon", "aria-hidden": "true", textContent: kind.icon }),
        t(kind.key),
      ),
      el("span", { class: "quote", textContent: quote, title: quote }),
    );
    node.addEventListener("click", () => {
      actions.select(row);
      node.focus({ preventScroll: true });
    });
    return node;
  }

  function leavingRow(item) {
    const strip = STRIPS[item.kind];
    const node = el(
      "li",
      { class: "cand leaving", role: "presentation", "aria-hidden": "true" },
      el(
        "div",
        { class: `cand-strip ${strip.family}` },
        el("span", { class: "cmd-icon", "data-icon": strip.icon }),
        t(strip.key),
      ),
    );
    node.dataset.move = item.move;
    node.style.setProperty("--strip-h", `${item.height}px`);
    node.style.setProperty("--strip-at", `${Math.round(item.began - performance.now())}ms`);
    return node;
  }

  function dropLeaving(item) {
    if (!leaving.includes(item)) return;
    clearTimeout(item.timer);
    leaving = leaving.filter((other) => other !== item);
    draw(getState());
  }

  /**
   * A decision was just made on row `id` (`kind`: soft | ripple | kept): its strip shows at
   * once. -> a function that takes the strip back, for when the server says no. Nothing to do
   * when the row stays in the list (all states shown) or the list is not on screen.
   */
  function leave(id, kind) {
    const state = getState();
    const node = rowOf(id);
    if (state.candidatesOpenOnly === false || !node?.offsetHeight) return () => {};
    const ids = [...listedRows(state.candidates ?? [], true)].map((row) => row.id);
    const item = {
      id,
      kind,
      height: node.offsetHeight,
      following: ids.slice(ids.indexOf(id) + 1),
      began: performance.now(),
      move: stripMotion(document.documentElement.dataset.motion, { playing: state.playing }),
      decided: false,
    };
    item.timer = setTimeout(() => dropLeaving(item), STRIP_TIMES.total);
    leaving = [...leaving, item];
    draw(state);
    return () => dropLeaving(item);
  }

  function draw(state) {
    const rows = state.candidates ?? [];
    // Undone while its strip still showed: the row is open again, so it is simply back.
    leaving = leaving.filter((item) => {
      const open = rows.some((row) => row.id === item.id && row.state === "open");
      if (!open) item.decided = true;
      if (!open || !item.decided) return true;
      clearTimeout(item.timer);
      return false;
    });
    const shown = listedRows(rows, state.candidatesOpenOnly !== false);
    const current = rows.find((row) => row.id === state.candidateCurrent) ?? null;
    const previewData =
      state.candidatePreview && state.candidatePreview.id === current?.id
        ? state.candidatePreview
        : null;
    const next = JSON.stringify([
      getLanguage(),
      shown,
      leaving.map((item) => item.id),
      state.candidateSummary,
      state.candidateCurrent,
      state.candidatesOpenOnly,
      state.candidateBusy,
      state.candidateFound,
      previewData,
      state.project?.rate,
      state.panel === "candidates",
    ]);
    if (next === signature) return;
    signature = next;

    title.textContent = t("ui.candidates.title");
    find.textContent = t(state.candidateBusy ? "ui.candidates.finding" : "ui.candidates.find");
    find.disabled = !actions.can("candidate.find", state);
    findHeard.textContent = t("ui.uhm.find");
    findHeard.disabled = !actions.can("candidate.find_heard", state);
    filter.checked = state.candidatesOpenOnly !== false;
    filterText.textContent = t("ui.candidates.filter_open");
    const summary = state.candidateSummary ?? { open: 0, cut: 0, kept: 0 };
    chips.replaceChildren(
      ...["open", "cut", "kept"].map((name) =>
        el("span", {
          class: `chip ${name}`,
          textContent: t(`ui.candidates.chip.${name}`, { count: summary[name] ?? 0 }),
        }),
      ),
    );
    const found = state.candidateFound;
    if (found && found.added === 0 && found.dropped === 0) {
      status.textContent = t("ui.candidates.nothing");
    } else if (found && (found.added > 0 || found.dropped > 0)) {
      status.textContent = t("ui.candidates.found", found);
    } else if (shown.length === 0 && leaving.length === 0) {
      status.textContent = t(
        rows.length === 0 ? "ui.candidates.empty" : "ui.candidates.empty_open",
      );
    } else {
      status.textContent = "";
    }
    status.hidden = status.textContent === "";
    list.setAttribute("aria-label", t("ui.candidates.list_label"));
    list.replaceChildren(
      ...withLeaving(shown, leaving).map((entry) =>
        entry.leave
          ? leavingRow(entry.leave)
          : candidateRow(entry.row, entry.row.id === state.candidateCurrent),
      ),
    );

    const rate = state.project?.rate ?? 1;
    const lengths = previewData ? previewBar(previewData, rate) : null;
    bar.hidden = lengths === null;
    if (lengths) {
      const part = (cls, key, value) =>
        el("span", { class: cls, textContent: t(key, { seconds: seconds(value) }) });
      bar.setAttribute("aria-label", t("ui.candidates.preview_label"));
      // Proportional widths; whole numbers, because fr values that add up to less than 1
      // would not fill the bar.
      const fr = (value) => Math.max(1, Math.round(value * 100));
      bar.style.gridTemplateColumns = `${fr(lengths.before)}fr ${fr(lengths.skipped)}fr ${fr(lengths.after)}fr`;
      bar.replaceChildren(
        part("", "ui.candidates.preview_before", lengths.before),
        part("skip", "ui.candidates.preview_skip", lengths.skipped),
        part("", "ui.candidates.preview_after", lengths.after),
      );
    }
    preview.textContent = t("ui.candidates.preview");
    del.textContent = t("ui.candidates.delete");
    cut.textContent = t("ui.candidates.cut_close");
    keep.textContent = t("ui.candidates.keep");
    preview.disabled = !actions.can("candidate.preview", state);
    del.disabled = !actions.can("candidate.apply", state);
    cut.disabled = !actions.can("candidate.apply_ripple", state);
    keep.disabled = !actions.can("candidate.reject", state);
    const currentNode = state.candidateCurrent ? rowOf(state.candidateCurrent) : null;
    currentNode?.scrollIntoView({ block: "nearest" });
  }

  find.addEventListener("click", () => actions.find());
  findHeard.addEventListener("click", () => actions.run("candidate.find_heard"));
  filter.addEventListener("change", () => actions.toggleOpenOnly());
  preview.addEventListener("click", () => actions.run("candidate.preview"));
  del.addEventListener("click", () => actions.run("candidate.apply"));
  cut.addEventListener("click", () => actions.run("candidate.apply_ripple"));
  keep.addEventListener("click", () => actions.run("candidate.reject"));

  root.addEventListener("keydown", (event) => {
    const direction = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!direction || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest?.(".actionbar, .cand-tools")) return;
    event.preventDefault();
    const state = getState();
    const shown = listedRows(state.candidates ?? [], state.candidatesOpenOnly !== false);
    const at = shown.findIndex((row) => row.id === state.candidateCurrent);
    const target = shown[Math.min(shown.length - 1, Math.max(0, at + direction))];
    if (!target) return;
    actions.select(target);
    queueMicrotask(() => rowOf(target.id)?.focus());
  });
  // The panel itself takes the keyboard (focus cycling): hand it to the current row.
  root.addEventListener("focus", (event) => {
    if (event.target !== root) return;
    const id = getState().candidateCurrent;
    (id && rowOf(id))?.focus();
  });

  return { update: draw, leave };
}
