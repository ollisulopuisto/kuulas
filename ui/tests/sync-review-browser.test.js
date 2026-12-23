// Real-browser timing-review regressions for selection, failures and playback.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("sync keyboard targets, visible errors and playback seek stay coordinated", async () => {
  const result = await openPage("sync-review.html", { size: "1400,1000", budget: 2000 });
  assert.equal(result.error, undefined);
  assert.equal(result.pointerTarget, "c");
  assert.deepEqual(result.keyboard, {
    label: "Guest C",
    fieldBefore: "0.210",
    focusKept: true,
    movedTrack: "c",
    frames: 24000,
  });
  assert.equal(result.errorVisible, true);
  assert.equal(result.seekSent, true);
  assert.equal(result.boundedOriginalSeek, true);
  assert.equal(result.playbackErrorVisible, true);
});
