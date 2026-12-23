import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Biome wraps long selectors, so compare with the whitespace collapsed.
const css = readFileSync(new URL("../style.css", import.meta.url), "utf8").replace(/\s+/g, " ");
const js = readFileSync(new URL("../tracks.js", import.meta.url), "utf8");
const buildBus = js.slice(js.indexOf("function buildBus"));

test("the bus controls rest hidden and drop in a card below the row", () => {
  assert.match(css, /\.track-header\.bus-header \.th-card > \.th-controls \{ display: none;/);
  assert.match(
    css,
    /\.bus-header:is\(\.hover-open, \.controls-open, :has\(:focus-visible\)\) \.th-card > \.th-controls \{[^}]*position: absolute;[^}]*top: calc\(100% \+ 4px\)/s,
  );
});

test("a click on a bus button does not open the card (focus-visible only)", () => {
  assert.doesNotMatch(css, /\.bus-header:is\([^)]*:focus-within[^)]*\) \.th-card > \.th-controls/);
});

test("only the strip opens the bus card on hover, after the intent delay", () => {
  assert.match(buildBus, /strip\.addEventListener\("pointerenter"/);
  assert.doesNotMatch(
    buildBus,
    /card\.addEventListener\("pointerenter", \(\) => \{\s*window\.clearTimeout\(grace\);\s*intent/,
  );
  assert.match(buildBus, /HEADER_OPEN_INTENT_MS/);
});

test("the first press just after the card opens is swallowed", () => {
  assert.match(buildBus, /BUS_FIRST_PRESS_MS/);
  assert.match(buildBus, /event\.stopPropagation\(\)/);
});

// Owner 2026-12-14: the full-width bus band took clicks meant for the timeline. At rest
// the bus is a pill at the left like a track's; the rest of the row lets clicks through.
const lastRule = (selector) => {
  const rules = [...css.matchAll(new RegExp(`${selector} \\{([^}]*)\\}`, "g"))];
  return rules.map((m) => m[1]).join(";");
};
test("the resting bus card is a short row at the left, not a band across the timeline", () => {
  const card = lastRule("\\.track-header\\.bus-header \\.th-card");
  assert.match(card, /right: auto/);
  assert.match(card, /border: 1px solid transparent/);
  assert.doesNotMatch(card.slice(card.lastIndexOf("right:")), /right: 8px/);
});
test("the bus row token matches lanes.js BUS_HEIGHT", () => {
  const tokens = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
  for (const m of tokens.matchAll(/--bus-h: (\d+)px/g)) assert.equal(Number(m[1]), 32);
});
