// Real-browser contract for the permanent track-control gutter (owner, 2026-11-19):
// the timeline canvases start at the gutter's right edge and the painter measures
// the canvas, so time 0 begins where the wave area begins.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("the wave area starts at the gutter's right edge", async () => {
  const result = await openPage("gutter-layout.html", { size: "940,400" });
  assert.equal(result.error, undefined);
  assert.equal(result.gutter, 44, "the gutter width is not wired into the theme");
  assert.equal(result.canvasLeft, 44, "the timeline canvas starts at the stack's left edge");
  assert.equal(result.canvasWidth, result.stackWidth - 44, "the canvas runs under the gutter");
  assert.equal(
    result.sizeWidth,
    result.canvasWidth,
    "the painter measures the stack, not the canvas",
  );
});
