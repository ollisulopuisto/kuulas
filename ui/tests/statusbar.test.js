import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// The status bar says each thing once (owner, 2026-12-27): where you are, what the keys do,
// how loud it is, and the panels.
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const footer = html.match(/<footer class="statusbar"[\s\S]*?<\/footer>/)[0];

test("loudness is LUFS only: no left and right level meter beside it", () => {
  assert.match(footer, /id="level-bars"/);
  assert.doesNotMatch(footer, /lm-rms/);
});

test("the span shown is the button that changes it, once", () => {
  assert.match(footer, /<button id="view-toggle"[^>]*class="[^"]*zoom/);
  assert.doesNotMatch(footer, /zoom-chip/);
});

test("what Tab stops at is one of the hints, not a text of its own", () => {
  assert.doesNotMatch(footer, /tab-scope/);
});

test("the build is always in the View menu, and in the bar only for a test version", () => {
  assert.match(footer, /id="build-label"[^>]* hidden/);
  const menu = html.slice(html.indexOf('<div id="view-menu"'));
  assert.match(menu, /id="build-info"/);
});
