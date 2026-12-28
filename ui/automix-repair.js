// How the speech plug-in is run on each speech track (docs/FORMAT.md, `repair`): on its own,
// once on several tracks summed, or not at all. The choice is the project's, so the dialog
// writes it as an edit when the mix starts, and Preview mix follows it.

import { el } from "./dom.js";

export const REPAIR_CHOICES = ["", "shared", "none"];
const WORDS = { "": "own", shared: "shared", none: "none" };

/** What was chosen differently from the project: { track id: choice }, or null. */
export function repairChanges(tracks, chosen) {
  const changed = tracks.filter((track) => (chosen[track.id] ?? "") !== track.repair);
  return changed.length === 0
    ? null
    : Object.fromEntries(changed.map((track) => [track.id, chosen[track.id] ?? ""]));
}

/**
 * What the block shows: { visible, enabled, note: [key, params] | null }. Without a tool that
 * can do it the block stays hidden, unless the project already asks for it (then: why not).
 */
export function repairView(tracks, chosen, { supported, plugins }) {
  const asked = tracks.some((track) => (chosen[track.id] ?? "") !== "");
  const visible = plugins > 0 && tracks.length > 0 && (supported || asked);
  if (!supported) return { visible, enabled: false, note: ["ui.automix.repair_unsupported"] };
  if (plugins > 1) return { visible, enabled: false, note: ["ui.automix.repair_one_plugin"] };
  const shared = tracks.filter((track) => chosen[track.id] === "shared");
  if (shared.length === 1) return { visible, enabled: true, note: ["ui.automix.repair_alone"] };
  const names = shared.map((track) => track.name).join(" + ");
  return {
    visible,
    enabled: true,
    note: shared.length > 1 ? ["ui.automix.repair_together", { tracks: names }] : null,
  };
}

/** The block under Speech plug-ins: { node, setTracks, show, changes }. */
export function createRepairBlock({ t }) {
  const node = el("div", "automix-repair form-sub");
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", t("ui.automix.repair_title"));
  node.hidden = true;
  const note = el("p", "automix-repair-note form-help");
  note.setAttribute("role", "status");
  let tracks = [];
  let selects = new Map();
  const chosen = () => Object.fromEntries([...selects].map(([id, select]) => [id, select.value]));
  return {
    node,
    setTracks(list) {
      tracks = list;
      selects = new Map();
      const rows = tracks.map((track, at) => {
        const row = el("div", "form-row");
        const label = el("label", "form-label", track.name);
        const select = el("select");
        select.id = `automix-repair-${at}`;
        label.htmlFor = select.id;
        for (const choice of REPAIR_CHOICES) {
          const option = el("option", "", t(`ui.automix.repair.${WORDS[choice]}`));
          option.value = choice;
          select.append(option);
        }
        select.value = track.repair;
        selects.set(track.id, select);
        const cell = el("div", "form-field");
        cell.append(select);
        row.append(label, cell);
        return row;
      });
      node.replaceChildren(el("p", "form-help", t("ui.automix.repair_title.hint")), ...rows, note);
    },
    show(can) {
      const view = repairView(tracks, chosen(), can);
      node.hidden = !view.visible;
      for (const select of selects.values()) select.disabled = !view.enabled;
      note.hidden = view.note === null;
      note.textContent = view.note ? t(...view.note) : "";
    },
    changes: () => repairChanges(tracks, chosen()),
  };
}
