// The Material tab's decisions (docs/design/MATERIAL.md), pure: which rows a filter shows, the
// shares of the played bar, and the texts' keys. The server's rows are src/kuulas/material.py.

export const FILTERS = ["all", "timeline", "unused", "takes"];

/** The rows a filter and a text show: on the timeline (played or only cut), not on it, takes. */
export function filterRows(rows, filter, text) {
  const wanted = String(text ?? "")
    .trim()
    .toLowerCase();
  return (rows ?? []).filter((row) => {
    if (filter === "timeline" && row.state === "unused") return false;
    if (filter === "unused" && row.state !== "unused") return false;
    if (filter === "takes" && !row.recorded) return false;
    return (
      wanted === "" ||
      String(row.name ?? "")
        .toLowerCase()
        .includes(wanted)
    );
  });
}

/** The rows as the list draws them: the recordings of one take together (a take of three
 * microphones is one thing to put back), in the order the first of each comes. `restorable`:
 * a take that is not played whole. */
export function takeGroups(rows) {
  const groups = [];
  const byTake = new Map();
  for (const row of rows ?? []) {
    const known = row.take ? byTake.get(row.take) : null;
    if (known) {
      known.rows.push(row);
    } else {
      const group = { take: row.take ?? null, at: row.take_at_s ?? 0, rows: [row] };
      if (row.take) byTake.set(row.take, group);
      groups.push(group);
    }
  }
  for (const group of groups)
    group.restorable =
      group.take !== null &&
      group.rows.some((row) => row.state !== "used") &&
      !group.rows.some((row) => row.missing);
  return groups;
}

/** The shares of the recording that are played, only cut, and not on the timeline (sum 1). */
export function barShares(row) {
  const total = (row.used_s ?? 0) + (row.cut_s ?? 0) + (row.unused_s ?? 0);
  if (!(total > 0)) return { used: 0, cut: 0, unused: 1 };
  return { used: row.used_s / total, cut: row.cut_s / total, unused: row.unused_s / total };
}

/** A length in seconds as m:ss, or h:mm:ss from an hour. */
export function lengthText(seconds) {
  const whole = Math.max(0, Math.floor(seconds ?? 0));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The message key that says what became of the recording. */
export function stateKey(row) {
  return `ui.material.state.${row.missing ? "missing" : row.state}`;
}

/**
 * Why the list is empty, null when it is not: { key, action, value, labelKey } with the message
 * and the way out of it (no action while loading). The most particular reason wins: a search
 * before a filter. "Not on the timeline" with nothing in it is good news, not a failed search.
 */
export function emptyReason(rows, filter, text, failed = false) {
  if (rows === null) {
    return failed ? FAILED : { key: "ui.material.loading", action: null };
  }
  if (rows.length === 0) {
    return { key: "ui.material.empty", action: "import", labelKey: "cmd.app.import" };
  }
  if (filterRows(rows, filter, text).length > 0) return null;
  if (String(text ?? "").trim() !== "") {
    return {
      key: "ui.material.no_match",
      action: "text",
      value: "",
      labelKey: "ui.material.clear_search",
    };
  }
  return {
    key: `ui.material.none.${filter}`,
    action: "filter",
    value: "all",
    labelKey: "ui.material.show_all",
  };
}

/** The list could not be read: also shown over the rows that were already there. */
export const FAILED = {
  key: "ui.material.failed",
  action: "retry",
  labelKey: "ui.material.try_again",
};
