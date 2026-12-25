// File > Import session…: the checks before the server is asked and the sentence said afterwards.
// The import itself is the server command `import_session` (src/kuulas/import_session.py): it adds
// the tracks, clips and markers of a Hindenburg or Audition session to the open project in one undo
// step, and links the recordings in place.
import { summariseImport } from "./importing.js";
import { isAbsolutePath } from "./project-name.js";

/** { ok: true, body: { path } } or { ok: false, key } for a path that cannot be a session file. */
export function sessionRequest(typed) {
  let path = typeof typed === "string" ? typed.trim() : "";
  // A path copied from a file manager often comes in quotes.
  if (/^(["']).*\1$/.test(path)) path = path.slice(1, -1).trim();
  if (!isAbsolutePath(path)) return { ok: false, key: "ui.import_session.need_path" };
  if (!/\.(nhsx|sesx)$/i.test(path)) return { ok: false, key: "ui.import_session.need_session" };
  return { ok: true, body: { path } };
}

/**
 * What to say after the import, from the server's answer: the sentence's `key` and `values`, its
 * `kind`, and `notes`, the server's own sentences on what was left behind.
 */
export function importResult({ report, import_markers: markers = 0, import_notes: notes = [] }) {
  const count = summariseImport(report).imported;
  if (count > 0)
    return {
      key: "ui.import_session.done",
      values: { count },
      kind: notes.length ? "warn" : "ok",
      notes,
    };
  if (markers > 0)
    return {
      key: "ui.import_session.markers_done",
      values: { count: markers },
      kind: notes.length ? "warn" : "ok",
      notes,
    };
  return { key: "ui.import_session.nothing", values: {}, kind: "error", notes };
}

/** Imported transport marks are global, like keyboard In/Out, not an old lane drag. */
export function importedMarks(marks) {
  return marks && Object.keys(marks).length > 0 ? { ...marks, rangeTracks: new Set() } : {};
}
