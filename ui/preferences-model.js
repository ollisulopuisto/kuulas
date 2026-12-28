// The Settings window (Cmd+,) as data: its panes and their rows. It gathers settings that already exist and keep
// themselves in their own stores (language on the server, the rest in prefs.js); nothing here
// stores anything. `applyField` hands a change to the setter the original menu command uses.
// Pure, no DOM.

import { DEFAULT_FAST, MAX_FAST, MIN_FAST, STEP } from "./fast-speed.js";
import { formatNumber } from "./i18n.js";
import { MOTION_MODES } from "./motion.js";
import {
  DEFAULT_MUSIC_UNDER_DB,
  MAX_MUSIC_UNDER_DB,
  MIN_MUSIC_UNDER_DB,
  MUSIC_UNDER_STEP_DB,
} from "./music-level-model.js";
import {
  DEFAULT_PLAY_BEFORE_S,
  MAX_PLAY_BEFORE_S,
  MIN_PLAY_BEFORE_S,
  PLAY_BEFORE_STEP_S,
} from "./play-before.js";
import { PREROLL_CHOICES } from "./preroll.js";
import {
  DEFAULT_QUICK_MUTE_S,
  MAX_QUICK_MUTE_S,
  MIN_QUICK_MUTE_S,
  QUICK_MUTE_STEP_S,
} from "./quick-mute.js";
import { STOP_MODES } from "./stop-mode.js";
import { THEMES } from "./theme.js";

const LANGUAGES = ["auto", "fi", "en"];

/** How much sound is kept ready: `bufferMode`. */
export const BUFFER_MODES = ["low", "auto", "safe"];
const DENSITIES = ["comfortable", "compact"];

/**
 * The panes, in Selkeä's order (Settings): General and Appearance, then the app's own topics.
 * One shows at a time. At most seven, and none scrolls.
 */
export const SETTINGS_PANES = [
  { id: "general", icon: "gear" },
  { id: "appearance", icon: "theme" },
  { id: "record", icon: "record" },
  { id: "listen", icon: "solo" },
  { id: "edit", icon: "cut" },
];

const choice = (pane, id, labelKey, values, prefix) => ({
  pane,
  id,
  kind: "choice",
  labelKey,
  options: values.map((value) => ({ value, labelKey: `${prefix}.${value}` })),
});

/**
 * The settings, in the order their pane shows them. A checkbox's `labelKey` is its sentence;
 * `aboutKey` is what it is about, in the label column. `rule`: a thin line above it. The help
 * under each is `ui.prefs.help.<id>`.
 */
export const PREFERENCE_FIELDS = [
  choice("general", "language", "ui.prefs.language", LANGUAGES, "ui.prefs.language"),
  {
    pane: "general",
    id: "testUpdates",
    kind: "check",
    labelKey: "cmd.app.test_updates",
    aboutKey: "ui.prefs.about.updates",
    rule: true,
  },
  choice("appearance", "theme", "ui.prefs.theme", THEMES, "ui.prefs.theme"),
  choice("appearance", "density", "ui.density.title", DENSITIES, "ui.density"),
  choice("appearance", "motion", "ui.motion.title", MOTION_MODES, "ui.motion"),
  choice("record", "stopMode", "ui.record.stop_mode", STOP_MODES, "ui.record.stop_mode"),
  {
    pane: "record",
    id: "preroll",
    kind: "choice",
    labelKey: "ui.record.preroll",
    options: PREROLL_CHOICES.map((seconds) => ({
      value: String(seconds),
      labelKey: seconds === 0 ? "ui.record.preroll.off" : "ui.record.preroll.seconds",
      params: { seconds },
    })),
  },
  choice("listen", "bufferMode", "ui.prefs.buffer", BUFFER_MODES, "ui.prefs.buffer"),
  {
    pane: "listen",
    id: "fast",
    kind: "range",
    labelKey: "ui.prefs.fast_speed",
    min: MIN_FAST,
    max: MAX_FAST,
    step: STEP,
    rule: true,
  },
  {
    pane: "listen",
    id: "playBefore",
    kind: "range",
    labelKey: "ui.prefs.play_before",
    min: MIN_PLAY_BEFORE_S,
    max: MAX_PLAY_BEFORE_S,
    step: PLAY_BEFORE_STEP_S,
    unit: "s",
  },
  {
    pane: "listen",
    id: "clipboardLimit",
    kind: "check",
    labelKey: "cmd.view.clipboard_limit",
    aboutKey: "ui.prefs.about.clipboard",
    rule: true,
  },
  {
    pane: "edit",
    id: "confirmSync",
    kind: "check",
    labelKey: "cmd.sync.confirm",
    aboutKey: "ui.prefs.about.sync",
  },
  { pane: "edit", id: "showSyncDrift", kind: "check", labelKey: "cmd.sync.show_drift" },
  {
    pane: "edit",
    id: "quickMute",
    kind: "range",
    labelKey: "ui.prefs.quick_mute",
    min: MIN_QUICK_MUTE_S,
    max: MAX_QUICK_MUTE_S,
    step: QUICK_MUTE_STEP_S,
    unit: "s",
    rule: true,
  },
  {
    // Track > Auto > Set music level…: where the music's loudest moment sits under the speech.
    pane: "edit",
    id: "musicUnder",
    kind: "range",
    labelKey: "ui.prefs.music_under_speech",
    min: MIN_MUSIC_UNDER_DB,
    max: MAX_MUSIC_UNDER_DB,
    step: MUSIC_UNDER_STEP_DB,
    unit: "dB",
  },
];

export const fieldsOf = (pane) => PREFERENCE_FIELDS.filter((field) => field.pane === pane);
export const helpKey = (field) => `ui.prefs.help.${field.id}`;

/** The pane to open: the one remembered, else the first. */
export const knownPane = (id) =>
  SETTINGS_PANES.some((pane) => pane.id === id) ? id : SETTINGS_PANES[0].id;

/** Every setting whose name, help or choices hold every word of `query`, in the panes' order. */
export function searchSettings(query, t) {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return PREFERENCE_FIELDS.filter((field) => {
    const text = [
      t(field.labelKey),
      field.aboutKey ? t(field.aboutKey) : "",
      t(helpKey(field)),
      t(`ui.prefs.pane.${field.pane}`),
      ...(field.options ?? []).map((option) => t(option.labelKey, option.params)),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** The pane the arrows step to from `pane` among those with a match; null when no other has. */
export function stepPane(matches, pane, by) {
  const panes = SETTINGS_PANES.map((p) => p.id).filter((id) => matches.some((m) => m.pane === id));
  const at = panes.indexOf(pane);
  if (panes.length < 2) return null;
  return panes[(at + by + panes.length) % panes.length];
}

/** A slider's value at the end of its line. Its unit is in the label; a speed has "×". */
export function readoutText(field, value) {
  const digits = String(field.step).split(".")[1]?.length ?? 0;
  const number = formatNumber(Number(value), { digits });
  return field.unit ? number : `${number}×`;
}

/**
 * The value of each field now: `state` is app.js's state (language, confirm, clipboard, fast
 * listening), `record` the record view's { stopMode, preroll }, `look` { theme, density, motion }.
 */
export function currentValues(state, record, look) {
  return {
    language: state?.languageChoice ?? "auto",
    theme: look?.theme ?? "system",
    density: look?.density ?? "comfortable",
    motion: look?.motion ?? "full",
    bufferMode: state?.bufferMode ?? "auto",
    stopMode: record?.stopMode ?? STOP_MODES[0],
    preroll: String(record?.preroll ?? 60),
    confirmSync: state?.confirmSync !== false,
    testUpdates: state?.testUpdates === true,
    showSyncDrift: state?.showSyncDrift === true,
    clipboardLimit: state?.clipboardLimit !== false,
    fast: state?.fast?.fast ?? DEFAULT_FAST,
    playBefore: state?.playBeforeS ?? DEFAULT_PLAY_BEFORE_S,
    quickMute: state?.quickMuteS ?? DEFAULT_QUICK_MUTE_S,
    musicUnder: state?.musicUnderDb ?? DEFAULT_MUSIC_UNDER_DB,
  };
}

const optionValues = (id) =>
  PREFERENCE_FIELDS.find((field) => field.id === id).options.map((option) => option.value);

/**
 * Set field `id` to `value` through `setters` ({ language(choice), stopMode(mode),
 * preroll(seconds), confirmSync(on), clipboardLimit(on), fast(speed) }), unless it is the value
 * it already has or not a valid one. -> whether a setter was called.
 */
export function applyField(id, value, current, setters) {
  if (!(id in current)) return false;
  const { kind, min, max } = PREFERENCE_FIELDS.find((field) => field.id === id);
  let typed = Boolean(value);
  if (kind === "choice") {
    if (!optionValues(id).includes(String(value))) return false;
    typed = id === "preroll" ? Number(value) : String(value);
  } else if (kind === "range") {
    typed = Number(value);
    if (!Number.isFinite(typed) || typed < min || typed > max) return false;
  }
  if (String(typed) === String(current[id])) return false;
  setters[id](typed);
  return true;
}
