import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("transcript follow button is clickable and scrolls back to the playhead word", async () => {
  const result = await openPage("transcript-follow.html", { size: "1280,820", budget: 5000 });
  assert.ok(result.scrollHeight > result.clientHeight, JSON.stringify(result));
  assert.equal(result.hitIsButton, true, JSON.stringify(result));
  assert.ok(result.scrollBeforeClick > 100, JSON.stringify(result));
  assert.ok(result.scrollAfterClick < result.scrollBeforeClick, JSON.stringify(result));
  // Always there, in the heading row, pressed while it follows (owner 2026-12-17).
  assert.equal(result.visibleAtStart, true, JSON.stringify(result));
  assert.equal(result.inHeading, true, JSON.stringify(result));
  assert.equal(result.pressedAtStart, "true", JSON.stringify(result));
  assert.equal(result.pressedAfterScroll, "false", JSON.stringify(result));
  assert.equal(result.pressedAfterClick, "true", JSON.stringify(result));
  // its word follows the language (it stood in English in the Finnish app)
  assert.equal(result.finnish, "Seuraa toistoa", JSON.stringify(result));
});
