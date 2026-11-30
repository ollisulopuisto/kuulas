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
