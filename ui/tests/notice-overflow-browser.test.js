// Real-browser regression (owner, 2026-11-19): after an automix export the result
// notice's buttons rendered outside the panel's right edge, because the message's
// long export paths set a wide minimum content width. Every button must stay inside.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("the automix result buttons stay inside the notice", async () => {
  const result = await openPage("notice-overflow.html", { size: "1140,460" });
  for (const id of ["notice-action", "notice-action2", "notice-close"]) {
    assert.ok(result[id] <= 0, `${id} overflows the panel by ${result[id]} px`);
  }
  assert.ok(result.panelRight <= result.stageWidth, "the panel itself leaves the stage");
});
