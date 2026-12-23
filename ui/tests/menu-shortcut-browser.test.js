// Layout and pointer regressions for the overlay track headers (header redesign,
// 2026-11-18), run in a real browser: the real tracks.js and style.css in
// tests/browser/headers.html. Needs Chrome or Chromium (set CHROME to point at one);
// without it the suite fails, never skips (docs/PLAN.md, no skipped tests).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const measure = (query) => openPage(`menu-shortcut.html?${query}`, { size: "800,700" });

test("Finnish long label keeps shortcut on the first line in a shared right column", async () => {
  const rows = await measure("");
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.ok(Math.abs(row.keyTop - row.firstTop) < 5, JSON.stringify(row));
    assert.ok(row.rowRight <= 800, JSON.stringify(row));
  }
  assert.ok(Math.abs(rows[0].keyRight - rows[1].keyRight) < 1);
});

test("A one-line item keeps its label vertically centered in the row", async () => {
  const rows = await measure("");
  const one = rows[1];
  const above = one.labelTop - one.rowTop;
  const below = one.rowBottom - one.labelBottom;
  assert.ok(Math.abs(above - below) < 2, JSON.stringify(one));
});
