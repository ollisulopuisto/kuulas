// Key dispatch. The default keys are data (keymap-default.js), the user's
// overrides are merged over them (keymap-config.js), commands are looked up by
// id in the registry that app.js fills (commands.js). This file turns a
// keydown into one of those commands.
//
// How a key is matched, and why:
//  - Letters, digits and named keys (Space, Enter, arrows, F-keys) by
//    `event.code`, the key's position: Alt+Z is "Ω" on a Mac and Z stays Z on
//    a Dvorak board.
//  - [ ] ` by position too (BracketLeft, BracketRight, Backquote): on a
//    Finnish keyboard they need AltGr/Option, but the Å and ¨ keys sit where
//    the US brackets are. What AltGr/Option types ("[" from Digit8) works too.
//  - = - + ? . , / by what the key prints, because they sit on different keys
//    on a Finnish layout than on a US one. Shift is then part of the character
//    and is not compared.
//  - Mod is Cmd on a Mac and Ctrl elsewhere.
//  - AltGr is not Ctrl+Alt: Windows reports it as both, and the AltGraph
//    modifier tells them apart. An AltGr press only ever matches a symbol it
//    typed, never a letter or a Ctrl/Alt binding.

const TYPING_INPUTS = new Set([
  "button",
  "checkbox",
  "radio",
  "range",
  "color",
  "file",
  "reset",
  "submit",
  "image",
]);

/** Is the focus in something the user types text into (or picks from with the keys)? */
export function isTextField(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  return !TYPING_INPUTS.has(String(target.type ?? "text").toLowerCase());
}

/** "mac" or "other". */
export function detectPlatform(nav = globalThis.navigator ?? {}) {
  const platform = nav.userAgentData?.platform ?? nav.platform ?? "";
  return /mac/i.test(platform) ? "mac" : "other";
}

// -- combos --------------------------------------------------------------------------

const MODIFIERS = {
  mod: "mod",
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  shift: "shift",
};
const NAMED = [
  "Space",
  "Enter",
  "Escape",
  "Backspace",
  "Delete",
  "Tab",
  "Comma", // by position, for Mod+Comma (Preferences): the same key on a US and a Finnish board
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
];
const NAMED_BY_LOWER = new Map(NAMED.map((name) => [name.toLowerCase(), name]));
for (const [alias, name] of Object.entries({
  esc: "Escape",
  return: "Enter",
  del: "Delete",
  left: "ArrowLeft",
  right: "ArrowRight",
  up: "ArrowUp",
  down: "ArrowDown",
  pgup: "PageUp",
  pgdn: "PageDown",
})) {
  NAMED_BY_LOWER.set(alias, name);
}
const PHYSICAL = { "[": "BracketLeft", "]": "BracketRight", "`": "Backquote", "\\": "Backslash" };
const CHARS = new Set(["=", "+", "-", "?", ".", ",", "/", ";", "'"]);
// With Alt held, a char key is matched by position: Option+. types "≥" on a Mac.
const CHAR_CODES = { ".": "Period", ",": "Comma" };
const MOD_ORDER = ["ctrl", "alt", "shift", "mod"];

/**
 * "Alt+Mod+ArrowLeft" -> { mod, ctrl, alt, shift, key, kind, code, char } or null when malformed.
 * kind: "code" (matched by position) | "physical" ([ ] ` by position, typed form accepted) | "char".
 * Modifier and key names are case-insensitive; a single letter is upper-cased.
 */
export function parseCombo(text) {
  if (typeof text !== "string") return null;
  const s = text.trim();
  if (!s) return null;
  let keyToken;
  let modTokens;
  if (s === "+") {
    keyToken = "+";
    modTokens = [];
  } else if (s.endsWith("++")) {
    keyToken = "+";
    modTokens = s.slice(0, -2).split("+");
  } else {
    modTokens = s.split("+");
    keyToken = modTokens.pop();
  }
  const mods = { mod: false, ctrl: false, alt: false, shift: false };
  for (const token of keyToken === "+" && s === "+" ? [] : modTokens) {
    const name = MODIFIERS[token.trim().toLowerCase()];
    if (!name || mods[name]) return null;
    mods[name] = true;
  }
  const base = { ...mods, key: "", kind: "code", code: "", char: "" };
  if (keyToken.length === 1) {
    const upper = keyToken.toUpperCase();
    if (/^[A-Z]$/.test(upper)) return { ...base, key: upper, code: `Key${upper}` };
    if (/^[0-9]$/.test(keyToken)) return { ...base, key: keyToken, code: `Digit${keyToken}` };
    if (keyToken in PHYSICAL) {
      return { ...base, key: keyToken, kind: "physical", code: PHYSICAL[keyToken], char: keyToken };
    }
    if (CHARS.has(keyToken)) return { ...base, key: keyToken, kind: "char", char: keyToken };
    return null;
  }
  const named = NAMED_BY_LOWER.get(keyToken.trim().toLowerCase());
  return named ? { ...base, key: named, code: named } : null;
}

/** The same key spelled one way: modifiers in a fixed order, Ctrl folded into Mod off the Mac. */
export function canonicalCombo(text, platform = detectPlatform()) {
  const p = typeof text === "string" ? parseCombo(text) : text;
  if (!p) return null;
  const mac = platform === "mac";
  const flags = {
    ctrl: mac && p.ctrl,
    alt: p.alt,
    // Shift is part of the character for = - + ? . and so on.
    shift: p.kind === "char" ? false : p.shift,
    mod: p.mod || (!mac && p.ctrl),
  };
  return [...MOD_ORDER.filter((m) => flags[m]).map(capitalise), p.key].join("+");
}
const capitalise = (word) => word[0].toUpperCase() + word.slice(1);

/** Does this keydown press this combo? */
export function matchesCombo(event, p, platform = detectPlatform()) {
  const mac = platform === "mac";
  const altGr = Boolean(event.getModifierState?.("AltGraph"));
  // Windows reports AltGr as Ctrl+Alt; it is neither.
  const ctrl = Boolean(event.ctrlKey) && !altGr;
  const meta = Boolean(event.metaKey);
  let alt = Boolean(event.altKey) && !altGr;
  if (!mac && meta) return false;
  const symbolic = p.kind !== "code";
  // "[" typed through AltGr (Windows, Linux) or Option (Mac) from another key.
  const typedSymbol =
    symbolic &&
    event.key === p.char &&
    event.code !== (CHAR_CODES[p.char] ?? p.code) &&
    (altGr || (mac && Boolean(event.altKey)));
  if (altGr && !typedSymbol) return false;
  if (typedSymbol) alt = false;
  const wantMod = p.mod || (!mac && p.ctrl);
  const wantCtrl = mac && p.ctrl;
  if (wantMod !== (mac ? meta : ctrl)) return false;
  if (wantCtrl !== (mac ? ctrl : false)) return false;
  if (p.alt !== alt) return false;
  if (p.kind !== "char" && p.shift !== Boolean(event.shiftKey)) return false;
  if (typedSymbol) return true;
  if (p.kind === "char") {
    if (p.alt && CHAR_CODES[p.char]) return event.code === CHAR_CODES[p.char];
    // US Shift+= types "+", but the key is still the Equal key: lane height, not zoom.
    if (p.char === "+" && event.code === "Equal") return false;
    return event.key === p.char;
  }
  if (!event.code) return String(event.key ?? "").toUpperCase() === p.key.toUpperCase();
  if (p.code === "Enter" && event.code === "NumpadEnter") return true;
  return event.code === p.code;
}

// -- the dispatcher ---------------------------------------------------------------------

/** A legacy ad hoc binding: { code | key | match, shift?, alt?, mod?, inText?, repeat?, run }. */
function legacyMatches(binding, event) {
  if (Boolean(binding.shift) !== Boolean(event.shiftKey)) return false;
  if (Boolean(binding.alt) !== Boolean(event.altKey)) return false;
  if (Boolean(binding.mod) !== Boolean(event.ctrlKey || event.metaKey)) return false;
  if (binding.match) return binding.match(event);
  if (binding.code) return event.code === binding.code;
  return binding.key !== undefined && event.key === binding.key;
}

/** Shift+Up and Shift+Down select text in the transcript, so there only a key the user chose takes them. */
const selectsText = (event) =>
  (event.key === "ArrowUp" || event.key === "ArrowDown") &&
  event.shiftKey &&
  !event.altKey &&
  !event.metaKey &&
  !event.ctrlKey;

const EVERYWHERE = new Set(["global", "text-field"]);

/** The panels of the side column: they hold names, notes and lists, not the edit. */
const SIDE_PANELS = new Set(["side", "markers", "candidates", "clipboard"]);

/**
 * The "not-..." contexts: every panel's keys except these panels' own (a panel that gives the key a
 * meaning of its own, like X and Backspace in the transcript). keymap-config.js reads the same table.
 */
export const EXCLUDING = {
  "not-candidates": ["candidates"],
  "not-transcript": ["transcript"],
  "not-markers": ["markers"],
  // Backspace: the transcript deletes words, the Candidates tab applies the candidate.
  "not-transcript-candidates": ["transcript", "candidates"],
};

/**
 * options: platform; getContext() -> "timeline" | "transcript" | "side" (the focused panel);
 * registry (commands.js); getState() (for each command's `can`).
 * An edit key (a command that explains itself, `registry.explains`) that cannot act is still
 * handled: its default is prevented, so the browser never beeps, and `onIdle(reason, event)` shows
 * why (not for a held key's repeats). Edit keys are left alone while `isModal()` (a modal dialog
 * is open). `onEdited(id, context)` is called after an edit key ran from a panel other than the
 * timeline, so the shell can hand the focus back to it. `changesProject(id)` names the edit keys
 * that change the project: from a side panel those do nothing and say so (owner, 2026-12-20: a
 * misclick beside a name field must not turn typing into cuts); a panel's own keys still work.
 * setEntries(resolved) takes the output of resolveKeymap.
 */
export function createKeymap({
  platform = detectPlatform(),
  getContext = () => "timeline",
  registry = null,
  getState = null,
  onIdle = null,
  onEdited = null,
  onRun = null,
  isModal = () => false,
  changesProject = null,
} = {}) {
  const bindings = [];
  let entries = [];
  return {
    platform,
    bind(binding) {
      bindings.push(binding);
    },
    setEntries(resolved) {
      entries = resolved.map((entry) => ({
        ...entry,
        parsed: entry.raw.map(parseCombo).filter(Boolean),
      }));
    },
    /** Handle a keydown. Returns true when a binding took it. */
    handle(event) {
      const typing = isTextField(event.target);
      for (const binding of bindings) {
        if (typing && !binding.inText) continue;
        if (!legacyMatches(binding, event)) continue;
        event.preventDefault();
        if (event.repeat && !binding.repeat) return true;
        binding.run(event);
        return true;
      }
      if (!registry) return false;
      const panelContext = getContext();
      // Sidebar tabs and docked overlays can have focus without a dedicated key context.
      // Do not let a stale or fallback timeline context turn their key presses into edits.
      const context =
        event.target?.closest?.(".sidebar") && !SIDE_PANELS.has(panelContext)
          ? "side"
          : panelContext;
      const selecting = context === "transcript" && selectsText(event);
      let idle = null;
      for (const entry of entries) {
        if (typing && entry.context !== "text-field") continue;
        if (selecting && !entry.overridden) continue;
        const excluded = EXCLUDING[entry.context];
        if (excluded) {
          if (excluded.includes(context)) continue;
        } else if (
          !EVERYWHERE.has(entry.context) &&
          entry.context !== context &&
          // The Markers tab is a side panel with keys of its own: the side panels' keys work in it too.
          !(entry.context === "side" && ["markers", "clipboard"].includes(context))
        )
          continue;
        if (!entry.parsed.some((p) => matchesCombo(event, p, platform))) continue;
        // A planned command is only listed; its key stays the browser's.
        if (registry.status(entry.id) === "planned") continue;
        const edit = registry.explains?.(entry.id) ?? false;
        // Behind a modal dialog the editing keys must not touch the project.
        if (edit && isModal()) continue;
        const shared = entry.context === "global" || EXCLUDING[entry.context] !== undefined;
        if (edit && shared && SIDE_PANELS.has(context) && changesProject?.(entry.id)) {
          idle = { reason: { key: "ui.edit.idle.side" } };
          continue;
        }
        const state = getState ? getState() : undefined;
        if (state !== undefined && !registry.can(entry.id, state)) {
          // Another entry on this key may still take it; if none does, this one says why.
          if (edit && idle === null) idle = { id: entry.id, state };
          continue;
        }
        event.preventDefault();
        if (event.repeat && !entry.repeat) return true;
        registry.run(entry.id, event);
        onRun?.(entry.id, event);
        if (edit && context !== "timeline" && context !== "transcript") {
          onEdited?.(entry.id, context);
        }
        return true;
      }
      if (idle) {
        // Handled anyway: an unhandled key is the browser's, which beeps.
        event.preventDefault();
        if (!event.repeat) onIdle?.(idle.reason ?? registry.why(idle.id, idle.state), event);
        return true;
      }
      return false;
    },
  };
}
