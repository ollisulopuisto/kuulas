// The system's accent colour (Selkeä, owner 2026-12-12: "Why not go with Mac OS system
// accent color?"). The Mac app reads NSColor.controlAccentColor; system-accent.js turns it
// into the same lightness steps as the teal fallback, so every contrast the light and dark
// themes were tuned for still holds whichever of the eight accents the person picked.
// A filled button is the exception (owner 2026-12-13, option C): it is the accent itself,
// as on the Mac's own buttons, with black or white text, whichever reads better.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ACCENT_PRIMITIVES,
  accentFill,
  accentPrimitives,
  applySystemAccent,
  FILL_PRIMITIVES,
  syncSystemAccent,
} from "../system-accent.js";

/** The declarations of the first `selector {` block after the comment `from`. */
function block(css, selector, from) {
  const open = css.indexOf(`${selector} {`, css.indexOf(from));
  return css.slice(open, css.indexOf("\n}", open));
}
function declarations(body) {
  const out = new Map();
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1], m[2].trim());
  return out;
}

const CSS = readFileSync(fileURLToPath(new URL("../tokens.css", import.meta.url)), "utf8");
const PRIMITIVES = declarations(block(CSS, ":root", "== 1. primitives"));
const LIGHT = declarations(block(CSS, ":root", "== 2. semantic roles: light"));
const DARK = declarations(block(CSS, ':root[data-theme="dark"]', "chosen explicitly"));
/** The teal fallback, as tokens.css has it (the page reads it from computed style). */
const teal = (name) => PRIMITIVES.get(name);
const forAccent = (hex) => accentPrimitives(hex, teal);
/** Every primitive the Mac app sets for `hex`: the shaded ones and the button fill. */
const allFor = (hex) => new Map([...forAccent(hex), ...accentFill(hex)]);

// macOS's eight accent colours (System Settings > Appearance), light appearance.
const MAC_ACCENTS = {
  blue: "#007aff",
  purple: "#953d96",
  pink: "#f74f9e",
  red: "#e0383e",
  orange: "#f7821b",
  yellow: "#ffc600",
  green: "#62ba46",
  graphite: "#8c8c8c",
};

function parse(text) {
  const hex = text.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex[1].slice(i, i + 2), 16) / 255).concat(1);
  const fn = text.match(/^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/);
  assert.ok(fn, `cannot parse ${text}`);
  return [fn[1] / 255, fn[2] / 255, fn[3] / 255, Number(fn[4])];
}
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A semantic token's colour in `theme`, with the accent primitives replaced by `accent`. */
function colour(theme, name, accent) {
  const raw = theme.get(name);
  assert.ok(raw, `${name} is not set`);
  const ref = raw.match(/^var\((--[\w-]+)\)$/)[1];
  return parse(accent.get(ref) ?? PRIMITIVES.get(ref)).slice(0, 3);
}

test("the module knows every accent primitive of tokens.css", () => {
  const inCss = [...PRIMITIVES.keys()].filter((name) => name.startsWith("--p-accent-"));
  assert.deepEqual([...ACCENT_PRIMITIVES, ...FILL_PRIMITIVES].sort(), inCss.sort());
  assert.equal(
    [...PRIMITIVES.keys()].some((name) => name.startsWith("--p-teal-")),
    false,
    "the accent is not named after its fallback hue",
  );
});

test("the teal fallback put through the mapping gives back the teal", () => {
  const out = forAccent(teal("--p-accent-49"));
  for (const name of ACCENT_PRIMITIVES) {
    const got = parse(out.get(name));
    const want = parse(teal(name));
    for (let i = 0; i < 4; i += 1)
      assert.ok(
        Math.abs(got[i] - want[i]) <= 1.5 / 255,
        `${name}: ${out.get(name)} != ${teal(name)}`,
      );
  }
});

test("an unreadable accent or fallback gives nothing, so the teal stays", () => {
  assert.equal(accentPrimitives("blue", teal), null);
  assert.equal(
    accentPrimitives("#007aff", () => ""),
    null,
  );
});

test("every Mac accent keeps the contrast of the teal in light and dark", () => {
  const failures = [];
  const surfaces = (theme) =>
    [...theme.keys()].filter((n) => n.startsWith("--surface-") && n !== "--surface-scrim");
  for (const [accentName, hex] of Object.entries(MAC_ACCENTS)) {
    const accent = allFor(hex);
    for (const [themeName, theme] of [
      ["light", LIGHT],
      ["dark", DARK],
    ]) {
      const c = (name) => colour(theme, name, accent);
      const need = (what, r, min) => {
        if (r < min) failures.push(`${accentName} ${themeName}: ${what} ${r.toFixed(2)} < ${min}`);
      };
      need("text on the fill", ratio(c("--text-on-accent-fill"), c("--accent-fill")), 4.5);
      need("text on the hover", ratio(c("--text-on-accent-fill"), c("--accent-fill-hover")), 4.5);
      need("text on accent-subtle", ratio(c("--text"), c("--accent-subtle")), 7);
      need("text on the current lane", ratio(c("--text"), c("--surface-lane-current")), 7);
      for (const s of surfaces(theme)) {
        need(`accent-text on ${s}`, ratio(c("--accent-text"), c(s)), 4.5);
        need(`focus ring on ${s}`, ratio(c("--focus-ring"), c(s)), 3);
        need(`accent on ${s}`, ratio(c("--accent"), c(s)), 3);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test("without the wrapper the button fill is the teal it always was", () => {
  // The fill primitives start as copies of the shades the themes used before option C.
  assert.equal(teal("--p-accent-fill-light"), teal("--p-accent-49"));
  assert.equal(teal("--p-accent-fill-dark"), teal("--p-accent-76"));
  assert.equal(teal("--p-accent-fill-hover-dark"), teal("--p-accent-80"));
  assert.equal(teal("--p-accent-fill-text-light"), teal("--p-gray-100"));
  assert.equal(teal("--p-accent-fill-text-dark"), teal("--p-gray-22-b"));
});

test("a button fill is the system accent itself, with black or white text that reads", () => {
  const black = [0, 0, 0];
  const white = [1, 1, 1];
  for (const [name, hex] of Object.entries(MAC_ACCENTS)) {
    const fill = accentFill(hex);
    assert.deepEqual([...fill.keys()].sort(), [...FILL_PRIMITIVES].sort(), name);
    // The same colour as the Mac's own buttons, in both themes.
    assert.equal(fill.get("--p-accent-fill-light"), hex, name);
    assert.equal(fill.get("--p-accent-fill-dark"), hex, name);
    for (const theme of ["light", "dark"]) {
      const text = parse(fill.get(`--p-accent-fill-text-${theme}`)).slice(0, 3);
      assert.ok(
        [black, white].some((c) => c.every((v, i) => v === text[i])),
        `${name} text`,
      );
      const bg = parse(fill.get(`--p-accent-fill-${theme}`)).slice(0, 3);
      const other = text[0] === 0 ? white : black;
      assert.ok(ratio(text, bg) >= ratio(other, bg), `${name}: the better of black and white`);
      const hover = parse(fill.get(`--p-accent-fill-hover-${theme}`)).slice(0, 3);
      assert.notDeepEqual(hover, bg, `${name}: hover shows`);
      // Hover moves away from the text, so it reads at least as well as the fill.
      assert.ok(ratio(text, hover) >= ratio(text, bg), `${name}: hover reads`);
    }
  }
  assert.equal(accentFill(MAC_ACCENTS.yellow).get("--p-accent-fill-text-light"), "#000000");
  assert.equal(accentFill(MAC_ACCENTS.purple).get("--p-accent-fill-text-light"), "#ffffff");
  assert.equal(accentFill("blue"), null);
});

test("graphite gives greys, and the hue follows the accent", () => {
  const grey = parse(forAccent(MAC_ACCENTS.graphite).get("--p-accent-49"));
  assert.ok(Math.max(...grey.slice(0, 3)) - Math.min(...grey.slice(0, 3)) < 0.02);
  const [r, , b] = parse(forAccent(MAC_ACCENTS.blue).get("--p-accent-49"));
  assert.ok(b > r + 0.3, "blue stays blue");
  const [r2, , b2] = parse(forAccent(MAC_ACCENTS.red).get("--p-accent-49"));
  assert.ok(r2 > b2 + 0.3, "red stays red");
});

test("alpha primitives keep their alpha", () => {
  const out = forAccent(MAC_ACCENTS.blue);
  assert.equal(parse(out.get("--p-accent-49-a28"))[3], 0.28);
  assert.equal(parse(out.get("--p-accent-76-a16"))[3], 0.16);
});

function fakeRoot() {
  const props = new Map();
  return {
    props,
    style: {
      setProperty: (name, value) => props.set(name, value),
      removeProperty: (name) => props.delete(name),
    },
  };
}

test("applying an accent sets every accent primitive on the root; none removes them", () => {
  const root = fakeRoot();
  assert.equal(applySystemAccent(root, "#007aff", teal), true);
  assert.deepEqual(
    [...root.props.keys()].sort(),
    [...ACCENT_PRIMITIVES, ...FILL_PRIMITIVES].sort(),
  );
  assert.equal(root.props.get("--p-accent-fill-light"), "#007aff");
  assert.equal(applySystemAccent(root, null, teal), false);
  assert.equal(root.props.size, 0);
  assert.equal(applySystemAccent(root, "not a colour", teal), false);
  assert.equal(root.props.size, 0);
});

test("sync asks the desktop wrapper, applies its answer and reports a change", async () => {
  const root = fakeRoot();
  let changes = 0;
  const onChange = () => {
    changes += 1;
  };
  // A browser tab: no wrapper, the teal stays.
  assert.equal(
    await syncSystemAccent({ getApi: () => undefined, root, onChange, read: teal }),
    false,
  );
  assert.equal(changes, 0);
  let answer = "#e0383e";
  const api = { system_accent: async () => answer };
  assert.equal(await syncSystemAccent({ getApi: () => api, root, onChange, read: teal }), true);
  assert.equal(changes, 1);
  // The same accent again (a focus with no change) repaints nothing.
  await syncSystemAccent({ getApi: () => api, root, onChange, read: teal });
  assert.equal(changes, 1);
  answer = null;
  assert.equal(await syncSystemAccent({ getApi: () => api, root, onChange, read: teal }), false);
  assert.equal(changes, 2);
  assert.equal(root.props.size, 0);
  // A wrapper that fails leaves the page as it was.
  const broken = {
    system_accent: async () => {
      throw new Error("gone");
    },
  };
  assert.equal(await syncSystemAccent({ getApi: () => broken, root, onChange, read: teal }), false);
  assert.equal(changes, 2);
});
