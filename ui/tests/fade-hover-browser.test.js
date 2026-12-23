// Layout and pointer regressions for the overlay track headers (header redesign,
// 2026-11-18), run in a real browser: the real tracks.js and style.css in
// tests/browser/headers.html. Needs Chrome or Chromium (set CHROME to point at one);
// without it the suite fails, never skips (docs/PLAN.md, no skipped tests).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const measure = (query) => openPage(`fade-hover.html?${query}`, { size: "800,700" });

test("selected clip has one nearby fade pill and none over its body", async () => {
  const result = await measure("");
  assert.deepEqual(result.body, []);
  assert.deepEqual(result.away, []);
  assert.deepEqual(result.left, [[97, 25, 26, 12]]);
  assert.deepEqual(result.right, [[677, 25, 26, 12]]);
});
