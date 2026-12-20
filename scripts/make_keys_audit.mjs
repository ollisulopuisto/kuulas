#!/usr/bin/env node
// Generate docs/KEYS-AUDIT.md: the WP5 shortcut audit table the owner marks in one sitting
// (ROADMAP "Keyboard shortcut review" and "Shortcut audit decisions"). One row per command in
// ui/keymap-default.js, grouped by the menu it lives in. The flags are computed here, never typed
// by hand, so the table cannot drift from the keymap: ui/tests/keys-audit.test.js fails when the
// committed file differs from what this script writes.
// Run with: node scripts/make_keys_audit.mjs [output_path]
// Nothing here changes a key: the owner decides, then one change set edits the keymap.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { setCatalogs, t } from "../ui/i18n.js";
import { findCollisions, resolveKeymap } from "../ui/keymap-config.js";
import { DEFAULT_KEYMAP } from "../ui/keymap-default.js";
import { parseCombo } from "../ui/keys.js";
import {
	MENU,
	MENU_ALIASES,
	menuTargets,
	PALETTE_ONLY,
} from "../ui/menu-model.js";
import { escapeCell } from "./make_keys_doc.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLATFORMS = ["mac", "other"];
const asList = (value) =>
	value === null || value === undefined ? [] : [value].flat();

// -- Finnish layout ---------------------------------------------------------------------------
// Owner, 2026-10-21: "no key may need AltGr or Shift+digit, [ ] / = \ are unusable on the
// Finnish layout". The character sets are the Finnish (ISO) layout's.
const UNUSABLE = new Set(["[", "]", "/", "=", "\\"]);
const ALTGR_CHARS = new Set([
	"[",
	"]",
	"{",
	"}",
	"\\",
	"|",
	"@",
	"£",
	"$",
	"€",
	"~",
]);
const SHIFT_DIGIT_CHARS = new Set([
	"!",
	'"',
	"#",
	"¤",
	"%",
	"&",
	"/",
	"(",
	")",
	"=",
]);
// Off the Mac, Windows reads Ctrl+Alt as AltGr; where AltGr+key types a character on the Finnish
// layout (2 @, 3 £, 4 $, 5 €, 7 {, 8 [, 9 ], 0 }, E €, M µ) the press is a character, and
// keys.js never matches a typed AltGr character to a letter or digit binding.
const ALTGR_TYPES = new Set(["2", "3", "4", "5", "7", "8", "9", "0", "E", "M"]);

/** -> the Finnish-layout problems of one combo: "unusable", "altgr", "shift-digit", "ctrl-alt". */
export function finnishProblems(combo, platform) {
	const parsed = parseCombo(combo);
	if (!parsed) return [];
	const problems = [];
	const char = parsed.kind === "code" ? "" : parsed.key;
	if (UNUSABLE.has(char)) problems.push("unusable");
	if (ALTGR_CHARS.has(char)) problems.push("altgr");
	if (
		SHIFT_DIGIT_CHARS.has(char) ||
		(parsed.shift && /^[0-9]$/.test(parsed.key))
	) {
		problems.push("shift-digit");
	}
	const ctrl = parsed.mod || parsed.ctrl;
	if (
		platform === "other" &&
		ctrl &&
		parsed.alt &&
		ALTGR_TYPES.has(parsed.key)
	) {
		problems.push("ctrl-alt");
	}
	return problems;
}

// -- collisions -------------------------------------------------------------------------------

/** -> Map id -> [{ platform, combo, with: [ids] }] from the WP5 collision rule (keymap-config.js). */
export function collisionsById(keymap) {
	const found = new Map();
	for (const platform of PLATFORMS) {
		for (const { combo, ids } of findCollisions(
			resolveKeymap(keymap, {}, platform),
			platform,
		)) {
			for (const id of ids) {
				if (!found.has(id)) found.set(id, []);
				found
					.get(id)
					.push({ platform, combo, with: ids.filter((other) => other !== id) });
			}
		}
	}
	return found;
}

// -- single keys first ------------------------------------------------------------------------
// WP5 (owner, 2026-10-16): every editing action has a key with no modifier; Mod is kept for file
// and app actions (undo/redo, copy/paste, select all, import, export, save, palette, settings).
const EDITING_PREFIXES = [
	"edit.",
	"clip.",
	"sync.",
	"candidate.",
	"transcript.",
	"placeholder.",
];
const MOD_BY_RULE = new Set([
	"edit.undo",
	"edit.redo",
	"edit.copy",
	"edit.cut",
	"edit.paste",
	"edit.paste_insert",
	"edit.paste_track",
	"edit.paste_same",
	"edit.paste_insert_track",
	"edit.paste_insert_same",
	"edit.select_all",
	"edit.select_all_track",
	"app.save",
	"transcript.cut_words",
	"transcript.find",
	"transcript.find_removed",
	// A view of the candidates, not an edit.
	"candidate.filter",
]);

export function isEditingCommand(id) {
	return (
		!MOD_BY_RULE.has(id) &&
		EDITING_PREFIXES.some((prefix) => id.startsWith(prefix))
	);
}

const combosOf = (entry) => PLATFORMS.flatMap((p) => asList(entry.keys[p]));
const hasMod = (combo) => {
	const parsed = parseCombo(combo);
	return Boolean(parsed && (parsed.mod || parsed.ctrl));
};
const isPlain = (combo) => {
	const parsed = parseCombo(combo);
	return Boolean(
		parsed && !parsed.mod && !parsed.ctrl && !parsed.alt && !parsed.shift,
	);
};
// Shift+Space and Shift+Tab pair with a plain key (play selection, previous stop): near enough to
// plain for a frequent command, so only Mod, Ctrl and Alt draw the "plain key?" hint.
const isPlainOrShift = (combo) => {
	const parsed = parseCombo(combo);
	return Boolean(parsed && !parsed.mod && !parsed.ctrl && !parsed.alt);
};

/** An editing command whose keys, on either platform, all need Mod (or Ctrl). */
export function modOnlyEditing(entry) {
	if (!isEditingCommand(entry.id)) return false;
	return PLATFORMS.some((p) => {
		const combos = asList(entry.keys[p]);
		return combos.length > 0 && combos.every(hasMod);
	});
}

// -- every command in a menu ------------------------------------------------------------------
const ALLOWED_OUTSIDE_MENUS = new Set([
	...PALETTE_ONLY,
	...Object.keys(MENU_ALIASES),
]);

/** A command with no key that no menu shows (bar the documented WP74 allowances). */
export function menuless(entry, targets) {
	if (combosOf(entry).length > 0) return false;
	return !targets.has(entry.id) && !ALLOWED_OUTSIDE_MENUS.has(entry.id);
}

// -- frequency (a suggestion) -----------------------------------------------------------------
// Owner, 2026-10-21: frequency decides. Things used many times a session get the plain key
// (F Fit selection, Z zoom, A range scope, M mute); rarely toggled modes get a modifier (Shift+F
// focus, Shift+P follow, Shift+S solo, Mod+U loop). The frequent list is the owner's examples and
// the WP5 single-key editing actions; a command without a key is taken to be rare. Only the owner
// knows the real numbers, so the table says "suggested".
const FREQUENT = new Set([
	"transport.play",
	"transport.play_before",
	"transport.play_selection",
	"transport.shuttle_back",
	"transport.shuttle_forward",
	"transport.shuttle_stop",
	"transport.speed",
	"mark.in",
	"mark.out",
	"nav.home",
	"nav.to_in",
	"nav.to_out",
	"nav.start",
	"nav.end",
	"nav.back",
	"nav.forward",
	"nav.prev_stop",
	"nav.next_stop",
	"track.prev",
	"track.next",
	"view.toggle",
	"view.fit",
	"view.fit_selection",
	"edit.undo",
	"edit.redo",
	"edit.copy",
	"edit.cut",
	"edit.paste",
	"edit.split",
	"edit.remove",
	"edit.delete",
	"edit.lift_cut",
	"edit.trim_start",
	"edit.trim_end",
	"edit.nudge_left",
	"edit.nudge_right",
	"clip.mute",
	"clip.quick_mute",
	"clip.fade",
	"clip.gain_up",
	"clip.gain_down",
	"range.scope_toggle",
	"sync.mark",
	"sync.resync",
	"candidate.mark",
	"candidate.next",
	"candidate.previous",
	"transcript.delete_words",
	"transcript.remove_words",
	"app.save",
]);
const RARE_MODES = new Set([
	"view.focus",
	"view.follow",
	"track.solo",
	"transport.loop",
]);

/** -> { use: "frequent" | "occasional" | "rare", hint } with a hint where the key disagrees. */
export function frequencyClass(entry) {
	const combos = combosOf(entry);
	const use = FREQUENT.has(entry.id)
		? "frequent"
		: RARE_MODES.has(entry.id) || combos.length === 0
			? "rare"
			: "occasional";
	let hint = "";
	if (use === "frequent" && !MOD_BY_RULE.has(entry.id) && combos.length > 0) {
		if (!combos.some(isPlainOrShift)) hint = "plain key?";
	} else if (use === "rare" && combos.some(isPlain)) {
		hint = "modifier?";
	}
	return { use, hint };
}

// -- Hindenburg PRO ---------------------------------------------------------------------------
// Only what the repository writes down: the WP5 table in docs/PLAN.md (taken from Hindenburg
// PRO's shortcut list; the original keys kept as aliases in its "Single keys first" list) and,
// marked (R), the ROADMAP "Shortcut audit decisions". Blank means not known; never guess.
const HINDENBURG = {
	"transport.play": "Space",
	"transport.play_selection": "Shift+Space",
	"nav.home": "Escape",
	"nav.start": "Home",
	"nav.end": "End",
	"nav.back": "ArrowLeft",
	"nav.forward": "ArrowRight",
	"nav.back_far": "Shift+ArrowLeft",
	"nav.forward_far": "Shift+ArrowRight",
	"nav.back_fine": "Alt+ArrowLeft",
	"nav.forward_fine": "Alt+ArrowRight",
	"nav.prev_stop": "Shift+Tab",
	"nav.next_stop": "Tab",
	"track.prev": "ArrowUp",
	"track.next": "ArrowDown",
	"mark.in": "I",
	"mark.out": "O",
	"edit.split": "Mod+B",
	"edit.remove": "Mod+X",
	"edit.cut_track": "Shift+Mod+X",
	"edit.delete": "Backspace or Delete",
	"edit.trim_start": "Q",
	"edit.trim_end": "W",
	"edit.undo": "Mod+Z",
	"edit.redo": "Shift+Mod+Z",
	"edit.select_all_track": "Mod+A",
	"edit.select_all": "Alt+Mod+A",
	"select.to_end": "Shift+End",
	"select.to_start": "Shift+Home",
	"select.to_end_all": "Shift+Alt+End",
	"select.to_start_all": "Shift+Alt+Home",
	"edit.nudge_left": "Mod+ArrowLeft",
	"edit.nudge_right": "Mod+ArrowRight",
	"edit.move_up": "Mod+ArrowUp",
	"edit.move_down": "Mod+ArrowDown",
	"clip.gain_up": "Shift+Mod+ArrowUp",
	"clip.gain_down": "Shift+Mod+ArrowDown",
	"clip.mute": "Alt+Mod+M",
	"clip.fade": "Mod+F",
	"track.mute": "Shift+M",
	"track.solo": "Shift+S",
	"range.scope_toggle": "Mod+G (group editing)",
	"view.zoom_in": "Mod+=",
	"view.zoom_out": "Mod+-",
	"view.fit_selection": "Mod+H",
	"app.import": "Mod+T",
	"app.export": "Mod+E",
	"sync.mark": "Alt+Mod+S",
	"sync.resync": "Alt+Mod+R",
	"sync.resync_end": "Shift+Alt+Mod+R",
	"edit.merge": "Shift+Mod+M (R)",
	"app.automix": "Mod+L is Auto levels (R)",
	"transcript.find": "none; Mod+F is fade (R)",
	"select.none": "none; Mod+D is Duplicate (R)",
};

// -- rows -------------------------------------------------------------------------------------

/** id -> [[top menu labelKey, submenu labelKey, ...], ...] in menu order. */
function menuPaths(menu) {
	const paths = new Map();
	const walk = (items, path) => {
		for (const entry of items) {
			if (entry.kind === "item" || entry.kind === "search") {
				if (!paths.has(entry.id)) paths.set(entry.id, []);
				paths.get(entry.id).push(path);
			} else if (entry.kind === "submenu")
				walk(entry.items, [...path, entry.labelKey]);
		}
	};
	for (const top of menu) walk(top.items, [top.labelKey]);
	return paths;
}

/**
 * -> [{ id, labelKey, group, paths, entry, hindenburg, use, hint, flags: [{ code, text }] }]
 * One per keymap entry, in menu order; `group` is the first top menu (or "none").
 */
export function auditRows(keymap, menu) {
	const paths = menuPaths(menu);
	const targets = new Set(menuTargets(menu));
	const collisions = collisionsById(keymap);
	const order = new Map(
		menuTargets(menu)
			.map((id, index) => [id, index])
			.reverse(),
	);
	const rows = keymap.map((entry, index) => {
		const flags = [];
		for (const hit of collisions.get(entry.id) ?? []) {
			flags.push({
				code: "collision",
				text: `collision: ${hit.combo} with ${hit.with.join(", ")}`,
			});
		}
		const fi = new Map();
		for (const platform of PLATFORMS) {
			for (const combo of asList(entry.keys[platform])) {
				for (const problem of finnishProblems(combo, platform)) {
					if (!fi.has(problem)) fi.set(problem, new Set());
					fi.get(problem).add(combo);
				}
			}
		}
		for (const [problem, combos] of fi) {
			flags.push({
				code: `fi-${problem}`,
				text: `${FI_TEXT[problem]}: ${[...combos].join(", ")}`,
			});
		}
		if (modOnlyEditing(entry))
			flags.push({ code: "mod-only", text: "editing, Mod key only" });
		if (menuless(entry, targets))
			flags.push({ code: "no-menu", text: "no key and in no menu" });
		const ownPaths = paths.get(entry.id) ?? [];
		return {
			id: entry.id,
			labelKey: entry.labelKey,
			context: entry.context,
			group: ownPaths[0]?.[0] ?? "none",
			paths: ownPaths,
			entry,
			hindenburg: HINDENBURG[entry.id] ?? "",
			...frequencyClass(entry),
			flags,
			sort:
				order.get(entry.id) ?? Number.MAX_SAFE_INTEGER - keymap.length + index,
		};
	});
	return rows.sort((a, b) => a.sort - b.sort);
}

const FI_TEXT = {
	unusable: "Finnish: [ ] / = \\ unusable",
	altgr: "Finnish: needs AltGr",
	"shift-digit": "Finnish: needs Shift+digit",
	"ctrl-alt": "Windows Finnish: Ctrl+Alt is AltGr",
};

export const FLAG_CODES = [
	["collision", "(a) Collision: same key, overlapping scope"],
	["fi-unusable", "(b) Finnish: uses [ ] / = \\ (unusable)"],
	["fi-altgr", "(b) Finnish: needs AltGr"],
	["fi-shift-digit", "(b) Finnish: needs Shift+digit"],
	[
		"fi-ctrl-alt",
		"(b) Windows Finnish: Ctrl+Alt+key is AltGr there (check on a PC)",
	],
	["mod-only", "(c) Editing command with only a Mod key (single keys first)"],
	["no-menu", "(d) No key and in no menu (every command in a menu)"],
];

// -- open items from the 2026-10-21 audit -----------------------------------------------------

/** 1-based line of the first line holding `needle` in ROOT-relative `path`, or 0. */
function lineOf(root, path, needle) {
	const lines = readFileSync(resolve(root, path), "utf8").split("\n");
	return lines.findIndex((line) => line.includes(needle)) + 1;
}

const KEYMAP_FILE = "ui/keymap-default.js";
const X_FAMILY = [
	"edit.remove",
	"edit.remove_track",
	"edit.cut",
	"edit.cut_track",
	"edit.lift_cut",
	"edit.close_gap_all",
];

/**
 * The open P1 items of ROADMAP "Shortcut audit decisions", checked against the code.
 * -> [{ title, status, evidence: ["`file:line` what is there"] }]. Statuses come from the keymap
 * passed in; line numbers from the files under `root`.
 */
export function openItems(root = ROOT, keymap = DEFAULT_KEYMAP) {
	const byId = new Map(keymap.map((entry) => [entry.id, entry]));
	const keysOf = (id) => [...new Set(combosOf(byId.get(id) ?? { keys: {} }))];
	const users = (combo) =>
		keymap.filter((entry) => combosOf(entry).includes(combo));
	const at = (path, needle, what) => {
		const line = lineOf(root, path, needle);
		if (line === 0)
			throw new Error(
				`${path}: "${needle}" not found; update make_keys_audit.mjs`,
			);
		return `\`${path}:${line}\` ${what}`;
	};
	const keyLine = (id) =>
		at(
			KEYMAP_FILE,
			`id: "${id}"`,
			`${id}: ${keysOf(id).join(" or ") || "no key"}, context ${byId.get(id)?.context}`,
		);

	const offTimeline = X_FAMILY.filter(
		(id) => byId.get(id)?.context !== "timeline",
	);
	const shiftX = users("Shift+X");
	const freeKeys = keysOf("sync.free");
	const splitAllKeys = keysOf("edit.split_all");
	const altU = users("Alt+U").map((e) => e.id);
	const altB = users("Alt+B").map((e) => e.id);
	const escapeTests = "ui/tests/escape-layers.test.js";
	const escapeChecks = [
		[
			"ui/escape.js",
			"ONE transient",
			"one layer per Esc press, innermost first",
		],
		[
			escapeTests,
			"goHome does not also run",
			"transcript word range: Esc does not also go home",
		],
		[
			escapeTests,
			"Esc does not cancel an export",
			"Esc does not cancel an export",
		],
		[
			escapeTests,
			"Esc on an empty field falls through",
			"empty clipboard filter falls through",
		],
		[
			escapeTests,
			"Auto-Silence preview goes first",
			"Auto-Silence preview is the first layer",
		],
	];
	const escapeFound = escapeChecks.every(
		([path, needle]) => lineOf(root, path, needle) > 0,
	);

	return [
		{
			title: "X family only on the timeline",
			status:
				offTimeline.length === 0
					? "done"
					: lineOf(root, "ui/keys.js", "const SIDE_PANELS") > 0
						? "decided otherwise (owner 2026-12-20): not timeline-only. The editing keys (the X family with them) work from the timeline and the transcript; from the side panel the ones that change the project do nothing and say why, so a misclick beside a name field cannot cut."
						: `not done: ${offTimeline.length} of ${X_FAMILY.length} X commands also work outside the timeline. The later rule "Edit keys never fail silently" (ROADMAP, 2026-10-22: editing keys are global) chose the opposite; the owner picks one.`,
			evidence: [
				...X_FAMILY.map(keyLine),
				at(
					KEYMAP_FILE,
					"The editing keys (B, X",
					"the keymap's note: the editing keys are global",
				),
				at(
					"ui/keys.js",
					"const SIDE_PANELS",
					"the side panels, where they say why instead",
				),
			],
		},
		{
			title: "Shift+X unbound",
			status:
				shiftX.length === 0
					? "done: no command has Shift+X (owner 2026-10-22: keep it free); cut this track only is Shift+Mod+X, remove on this track has no key."
					: `not done: Shift+X is ${shiftX.map((e) => e.id).join(", ")}`,
			evidence: [
				at(KEYMAP_FILE, "Shift+X stays free", "edit.remove_track has no key"),
				keyLine("edit.cut_track"),
				at(
					"ui/tests/keymap-default.test.js",
					"Shift+X has no default key",
					"the test that keeps it free",
				),
			],
		},
		{
			title: "Alt+U for free from sync",
			status: freeKeys.includes("Alt+U")
				? "done"
				: `not done: free from sync is ${freeKeys.join(" or ") || "unbound"}; Alt+U is ${altU.length ? altU.join(", ") : "free"}.`,
			evidence: [keyLine("sync.free")],
		},
		{
			title: "Alt+B for split-all",
			status: splitAllKeys.includes("Alt+B")
				? "done"
				: `not done: split on all tracks is ${splitAllKeys.join(" or ") || "unbound"}; Alt+B is ${altB.length ? altB.join(", ") : "free"}.`,
			evidence: [keyLine("edit.split_all"), keyLine("edit.split")],
		},
		{
			title: "Escape per mode",
			status: escapeFound
				? "partly done: the layered Esc and the fixes below are built and tested. Not in the repository: the per-mode audit itself (scratchpad/escape-audit.md); not checked here: tests for drag cancels and menus, the cheat sheet and `ui.hint.home` wording. The owner confirms or lists what is missing."
				: "not done: a fix listed below is missing from the code",
			evidence: escapeChecks.map(([path, needle, what]) =>
				lineOf(root, path, needle) > 0
					? at(path, needle, what)
					: `\`${path}:0\` missing: ${what}`,
			),
		},
	];
}

// -- the document -----------------------------------------------------------------------------

function keyCell(entry) {
	const mac = asList(entry.keys.mac).join(" or ");
	const other = asList(entry.keys.other).join(" or ");
	if (mac === other) return mac;
	return `Mac: ${mac || "none"}; Win/Linux: ${other || "none"}`;
}

export function renderAudit({
	keymap = DEFAULT_KEYMAP,
	menu = MENU,
	en,
	root = ROOT,
} = {}) {
	setCatalogs({ en });
	const label = (key) => (en[key] ? t(key) : key);
	const rows = auditRows(keymap, menu);
	const lines = [];
	const push = (...more) => lines.push(...more);

	push("# Keyboard shortcut audit (WP5)", "");
	push(
		"This file is generated by `node scripts/make_keys_audit.mjs` from `ui/keymap-default.js` and",
		"`ui/menu-model.js`. Do not edit it by hand; `ui/tests/keys-audit.test.js` checks it is current.",
		"",
		"**How to mark changes (owner, one sitting).** Go down the table and write in the last column,",
		"*Change to*: the new key in the keymap's spelling (`Mod` is Cmd on a Mac and Ctrl elsewhere,",
		"for example `Alt+B` or `Shift+Mod+X`), `none` to free the key, or a short note. Leave it empty",
		"to keep the key. Hand the marked copy back: one change set then edits `ui/keymap-default.js`",
		"with tests, and this file and `docs/KEYS.md` are regenerated.",
		"",
		"Columns: **Key** is the default (one value when Mac and Windows/Linux agree). **Where** is the",
		"key's scope. **Hindenburg PRO** comes from the WP5 table in `docs/PLAN.md` (taken from",
		'Hindenburg PRO\'s shortcut list); (R) marks the ROADMAP "Shortcut audit decisions"; blank',
		'means not written down anywhere, not "none". **Use** is a suggestion from the agreed',
		"principle (frequent editing gets a plain key, rare modes a modifier; no key counts as rare);",
		'the owner corrects it. "plain key?" or "modifier?" says where the key disagrees with it.',
		"",
	);

	push("## Summary", "", "| Flag | Commands |", "| --- | --- |");
	for (const [code, text] of FLAG_CODES) {
		const count = rows.filter((row) =>
			row.flags.some((flag) => flag.code === code),
		).length;
		push(`| ${escapeCell(text)} | ${count} |`);
	}
	const hints = (hint) => rows.filter((row) => row.hint === hint).length;
	push(
		`| Use suggestion: frequent, but no plain key (plain key?) | ${hints("plain key?")} |`,
		`| Use suggestion: rare, but a plain key (modifier?) | ${hints("modifier?")} |`,
		"",
		`Commands: ${rows.length}, with a default key: ${rows.filter((row) => combosOf(row.entry).length).length}.`,
		"",
	);

	push("## Open from the 2026-10-21 audit", "");
	push(
		'The P1 items still open in ROADMAP "Shortcut audit decisions", checked against the code.',
		"",
	);
	for (const item of openItems(root, keymap)) {
		push(`### ${item.title}`, "", `Status: ${item.status}`, "");
		for (const line of item.evidence) push(`- ${line}`);
		push("");
	}

	const groups = [...new Set(rows.map((row) => row.group))];
	for (const group of groups) {
		push(
			`## ${group === "none" ? "In no menu (palette only, or shown through a twin)" : label(group)}`,
			"",
		);
		push(
			"| Command | Name | Menu | Key | Where | Hindenburg PRO | Use (suggested) | Flags | Change to |",
			"| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
		);
		for (const row of rows.filter((r) => r.group === group)) {
			const menuCell = row.paths
				.map((path) => path.map(label).join(" > "))
				.join("; ");
			const use = row.hint ? `${row.use}: ${row.hint}` : row.use;
			const cells = [
				`\`${row.id}\``,
				label(row.labelKey),
				menuCell,
				keyCell(row.entry),
				row.context,
				row.hindenburg,
				use,
				row.flags.map((flag) => flag.text).join("; "),
				"",
			];
			push(`| ${cells.map(escapeCell).join(" | ")} |`);
		}
		push("");
	}
	return `${lines.join("\n").trimEnd()}\n`;
}

const main = () => {
	const en = JSON.parse(
		readFileSync(resolve(ROOT, "src/kuulas/locales/en.json"), "utf8"),
	);
	const outPath = process.argv[2] || resolve(ROOT, "docs/KEYS-AUDIT.md");
	writeFileSync(outPath, renderAudit({ en }), "utf8");
};

// Only run when invoked directly, not when imported (e.g. by tests).
if (fileURLToPath(import.meta.url) === process.argv[1]) main();
