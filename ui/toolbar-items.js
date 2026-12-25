// The toolbar's buttons as data (WP86): the layout turned into { id, label, tip, enabled, icon }.
// Pure: the registry, the state, the translator and the key lookup are passed in. The order is
// the layout's and nothing else's; a command that cannot run is only `enabled: false`.

import { COMMAND_ICONS, commandIcon } from "./command-icons.js";

/** The default buttons, which have a short label (below); their icons are in command-icons.js. */
const SHORT = Object.freeze([
  "edit.undo",
  "edit.redo",
  "edit.remove",
  "app.import",
  "app.transcribe",
  "app.transcribe_all",
  "app.auto_silence",
  "edit.split",
  "clip.mute",
  "sync.resync_range",
  "export.automix",
  "app.export",
  "transport.record",
  "app.automix",
  "app.duck_music",
  "clip.match_loudness",
  "transport.preview_mix",
]);

/** The icon of each default button (a test checks every workspace's buttons have their own). */
export const TOOLBAR_ICONS = Object.freeze(
  Object.fromEntries(SHORT.map((id) => [id, COMMAND_ICONS[id]])),
);

/**
 * The short label of each default button: the rail is narrow, and the full command names
 * ("Transcribe the track on this computer") do not fit it. The short name lives with the command
 * in the command db (`cmd.<id>.short`, beside `cmd.<id>` and `cmd.<id>.hint`), never in a table
 * of its own. The tip keeps the full name. A command the user pins that is not listed shows its
 * full name.
 */
export const SHORT_LABELS = Object.freeze(
  Object.fromEntries(Object.keys(TOOLBAR_ICONS).map((id) => [id, `cmd.${id}.short`])),
);

/**
 * The search button, the first of the always-there buttons (always-bar.js): it opens the command search (WP75), so not every
 * command has to be a button. It is fixed: not part of the layout, never moved, never removed.
 */
export const RAIL_SEARCH = Object.freeze({
  command: "help.search",
  label: "ui.rail.search",
  icon: "search",
});

const BADGE_MAX = 99;

/** How many silent stretches Auto-Silence has found, over every clip, as button text; null for none. */
function silenceBadge(state) {
  let count = 0;
  for (const track of state?.project?.tracks ?? [])
    for (const clip of track.clips ?? []) count += clip.auto_silence?.length ?? 0;
  if (count === 0) return null;
  return count > BADGE_MAX ? `${BADGE_MAX}+` : String(count);
}

/** A command that is running: its button shows a turning ring and ignores clicks. */
const BUSY = Object.freeze({
  "app.auto_silence": (state) => state?.autoSilenceBusy === true,
  "transport.preview_mix": (state) => (state?.previewBar?.job ?? null) !== null,
});

const BADGES = Object.freeze({ "app.auto_silence": silenceBadge });

/** `layout`: command ids; `registry`: { has, can }; `t`: translate; `keyOf(id)`: the key text or "". */
export function toolbarItems({ layout, registry, state, t, keyOf }) {
  return layout.map((id) => {
    const full = t(`cmd.${id}`);
    const key = keyOf(id);
    const busy = BUSY[id]?.(state) === true;
    return {
      id,
      label: id in SHORT_LABELS ? t(SHORT_LABELS[id]) : full,
      tip: key ? `${full} (${key})` : full,
      enabled: !busy && registry.has(id) && registry.can(id, state),
      busy,
      icon: busy ? "ring" : commandIcon(id).icon,
      badge: BADGES[id]?.(state) ?? null,
    };
  });
}
