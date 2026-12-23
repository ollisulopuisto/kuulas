// Real-browser regression (owner, 2026-11-19): long imported speaker names
// must not leave block rows in a character-wide strip beside the legend.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("speaker names do not squeeze block rows into a single-character column", async () => {
  const widths = await openPage("block-level-width.html", { size: "1140,800", budget: 2000 });
  assert.equal(widths.length, 12);
  for (const width of widths) assert.ok(width > 140, `block text collapsed to ${width}px`);
});
