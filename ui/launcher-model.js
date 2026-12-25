// The start screen's recent-projects list: pure functions from a stored record to what a row
// shows. No DOM. The start page (src/kuulas/desktop.py launcher_html) inlines this file, so it
// has no imports.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const startOfDay = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** "2 min ago", "yesterday", "3 days ago" in `lang`; null when `thenMs` is not a time. */
export function relativeTime(thenMs, nowMs, lang) {
  if (typeof thenMs !== "number" || !Number.isFinite(thenMs)) return null;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const diff = Math.max(0, nowMs - thenMs);
  if (diff < MIN) return rtf.format(0, "second");
  if (diff < HOUR) return rtf.format(-Math.floor(diff / MIN), "minute");
  const sameDay = startOfDay(thenMs) === startOfDay(nowMs);
  if (diff < 6 * HOUR || (sameDay && diff < DAY)) {
    return rtf.format(-Math.floor(diff / HOUR), "hour");
  }
  const days = Math.max(1, Math.round((startOfDay(nowMs) - startOfDay(thenMs)) / DAY));
  if (days < 7) return rtf.format(-days, "day");
  if (days < 30) return rtf.format(-Math.floor(days / 7), "week");
  if (days < 365) return rtf.format(-Math.floor(days / 30), "month");
  return rtf.format(-Math.floor(days / 365), "year");
}

const UNITS = ["B", "kB", "MB", "GB", "TB"];

/** "1.5 kB", "250 MB" (binary steps, one decimal under 10); null when not a size. */
export function formatSize(bytes, lang) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return null;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit > 0 && value < 10 ? 1 : 0;
  const number = new Intl.NumberFormat(lang, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${number} ${UNITS[unit]}`;
}

/** "m:ss" or "h:mm:ss"; null when not a duration. */
export function formatDuration(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The project's name: the folder name without the `.kuulas` suffix. */
export function folderName(path) {
  const last = path.replaceAll("\\", "/").replace(/\/+$/, "").split("/").pop() ?? "";
  return last.endsWith(".kuulas") ? last.slice(0, -".kuulas".length) : last;
}

/**
 * What one row shows. `record` is the stored one ({path, exists, opened_utc, tracks,
 * duration_s, size_bytes}; every field but path may be absent), `labels` the translated chip
 * names. A chip exists only for a fact that is known.
 */
export function rowModel(record, nowMs, lang, labels) {
  const chips = [];
  const add = (key, text, title) => {
    if (text === null || text === undefined) return;
    chips.push({ key, label: labels[key], text, ...(title ? { title } : {}) });
  };
  const opened = record.opened_utc
    ? relativeTime(Date.parse(record.opened_utc), nowMs, lang)
    : null;
  add("opened", opened);
  add("tracks", Number.isInteger(record.tracks) ? String(record.tracks) : null);
  add("duration", formatDuration(record.duration_s));
  add("size", formatSize(record.size_bytes, lang), labels.size_tip);
  const missing = record.exists === false;
  return {
    path: record.path,
    name: folderName(record.path),
    missing,
    note: missing ? labels.missing : null,
    chips,
  };
}

/** The row to focus after `key` from row `current` (-1: none yet); null for other keys. */
export function nextRow(current, key, count) {
  if (count < 1) return null;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown") return current < 0 ? 0 : Math.min(current + 1, count - 1);
  if (key === "ArrowUp") return current < 0 ? count - 1 : Math.max(current - 1, 0);
  return null;
}

/** The most recent projects that get a Cmd/Ctrl+digit key (one digit each). */
export const MAX_KEYED = 9;

/**
 * The key chip of each row: "⌘1" on a Mac, "Ctrl+1" elsewhere (the text keymap-config.js
 * formatCombo gives "Mod+1"; this file is inlined into the start page, which cannot import).
 * Rows past the ninth get null. `platform`: "mac" or "other".
 */
export function rowKeyChips(count, platform) {
  const mod = platform === "mac" ? "⌘" : "Ctrl+";
  return Array.from({ length: Math.max(0, count) }, (_, i) =>
    i < MAX_KEYED ? `${mod}${i + 1}` : null,
  );
}

/**
 * The row index (0-based) a key press opens, or null. Cmd+digit on a Mac, Ctrl+digit
 * elsewhere, no other modifier; the digit is read by position (`code`), the same on a Finnish
 * board. A digit past the last row opens nothing.
 */
export function rowForKey(event, platform, count) {
  const wanted =
    platform === "mac" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!wanted || event.altKey || event.shiftKey || event.repeat) return null;
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(event.code ?? "");
  if (match === null) return null;
  const index = Number(match[1]) - 1;
  return index < count ? index : null;
}

// -- the buttons' keys ---------------------------------------------------------

// The start page's buttons and their keys. The combos mirror keymap-default.js
// (ids app.open, app.new, app.import_nhsx); this file is inlined into the start
// page, which cannot import it, so the three combos repeat here.
export const BUTTON_KEYS = [
  { button: "open", combo: "Mod+O" },
  { button: "new", combo: "Mod+N" },
  { button: "import-session", combo: "Alt+Mod+I" },
];

const MOD_GLYPH = { Mod: "\u2318", Alt: "\u2325", Shift: "\u21e7", Control: "\u2303" };
const ARIA_MOD = { Mod: "Meta", Alt: "Alt", Shift: "Shift", Control: "Control" };

const splitCombo = (combo) => {
  const parts = combo.split("+");
  return { key: parts[parts.length - 1], mods: parts.slice(0, -1) };
};

/** The chip a button shows for `combo`: "\u2318O" on a Mac, "Ctrl+O" elsewhere. */
export function buttonChip(combo, platform) {
  const { key, mods } = splitCombo(combo);
  if (platform === "mac") {
    const order = ["Control", "Alt", "Shift", "Mod"];
    const glyphs = [...mods].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return `${glyphs.map((mod) => MOD_GLYPH[mod] ?? mod).join("")}${key.toUpperCase()}`;
  }
  const order = ["Mod", "Alt", "Shift", "Control"];
  const names = [...mods]
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((mod) => (mod === "Mod" ? "Ctrl" : mod));
  return [...names, key.toUpperCase()].join("+");
}

/** The aria-keyshortcuts value for `combo`: "Meta+O" on a Mac, "Control+O" elsewhere. */
export function buttonAria(combo, platform) {
  const { key, mods } = splitCombo(combo);
  const order =
    platform === "mac" ? ["Control", "Alt", "Shift", "Mod"] : ["Mod", "Alt", "Shift", "Control"];
  const names = [...mods]
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((mod) => (platform === "mac" ? (ARIA_MOD[mod] ?? mod) : mod === "Mod" ? "Control" : mod));
  return [...names, key.toUpperCase()].join("+");
}

/**
 * The button a key press triggers (`button` in BUTTON_KEYS), or null. The letter is
 * read by position (`code`, the same on a Finnish board: Option+i types a dead key);
 * every modifier in the combo must be down and the others up. A held key fires once.
 */
export function buttonForKey(event, platform, buttons = BUTTON_KEYS) {
  if (event.repeat) return null;
  for (const { button, combo } of buttons) {
    const { key, mods } = splitCombo(combo);
    const mod = platform === "mac" ? event.metaKey : event.ctrlKey;
    const other = platform === "mac" ? event.ctrlKey : event.metaKey;
    if (other) continue;
    if (Boolean(mods.includes("Mod")) !== Boolean(mod)) continue;
    if (Boolean(mods.includes("Alt")) !== Boolean(event.altKey)) continue;
    if (Boolean(mods.includes("Shift")) !== Boolean(event.shiftKey)) continue;
    if (mods.includes("Control")) continue; // no start-page key uses a literal Control
    if ((event.code ?? "") === `Key${key.toUpperCase()}`) return button;
  }
  return null;
}

// -- removing entries: only the list changes, never a project folder (ground rule 17) -------

/** The list without `path`, what went and where (`index` -1 when it was not there). */
export function removeEntry(rows, path) {
  const index = rows.findIndex((row) => row.path === path);
  if (index < 0) return { rows: [...rows], removed: null, index: -1 };
  return { rows: rows.filter((_, at) => at !== index), removed: rows[index], index };
}

/** Undo of `removeEntry`: the entry back at `index` (clamped); once, whatever the number of calls. */
export function restoreEntry(rows, removed, index) {
  if (!removed || rows.some((row) => row.path === removed.path)) return [...rows];
  const at = Math.max(0, Math.min(index, rows.length));
  return [...rows.slice(0, at), removed, ...rows.slice(at)];
}

/** The paths of the entries whose folder is gone (`exists === false`). */
export function missingPaths(rows) {
  return rows.filter((row) => row.exists === false).map((row) => row.path);
}

/** The buttons a row carries, in order: a missing project can be located, any can be removed. */
export function rowActions(model) {
  return model.missing ? ["locate", "remove"] : ["remove"];
}

// -- the highlight before a key opens a project ---------------------------------------------

/** How long the chosen row shows before it opens (a subtle pulse): long enough to be seen,
 * short enough not to feel like a wait. */
export const PULSE_MS = 180;
/** With reduced motion there is no animation, only the static highlight, for a shorter moment. */
export const PULSE_REDUCED_MS = 120;

/**
 * The one way in for the click and the key. `request(model, index, via)`: a missing project is
 * explained, never opened; a key press highlights row `index` and opens after the pulse; a click
 * opens at once. While a key's pulse is pending, further requests are ignored (no double open).
 * The timer and the DOM are injected, so this is tested without either.
 */
export function createOpener({ schedule, highlight, unhighlight, open, explain, reducedMotion }) {
  let pending = false;
  return {
    request(model, index, via) {
      if (model.missing) {
        explain(model);
        return;
      }
      if (pending) return;
      if (via !== "key") {
        open(model);
        return;
      }
      pending = true;
      highlight(index);
      schedule(
        () => {
          pending = false;
          unhighlight(index);
          open(model);
        },
        reducedMotion ? PULSE_REDUCED_MS : PULSE_MS,
      );
    },
  };
}
