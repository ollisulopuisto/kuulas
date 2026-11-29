import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");

describe("follow in app.js render", () => {
  test("re-reads state after followEvent and follow so chip and transcript are not overwritten with stale state", () => {
    const start = appSource.indexOf("// Starting or stopping playback puts Follow back on");
    const end = appSource.indexOf("function updateFollowChip", start);
    assert.ok(start > 0 && end > start, "follow block found in render");
    const block = appSource.slice(start, end);
    assert.match(block, /followEvent\(/);
    assert.match(block, /getState\(\)/, "render re-reads state after followEvent/follow");
    assert.doesNotMatch(
      block,
      /updateFollowChip\(state\)/,
      "updateFollowChip must use the refreshed state, not the stale parameter",
    );
    assert.doesNotMatch(
      block,
      /transcript\.update\(state,/,
      "transcript.update must use the refreshed state, not the stale parameter",
    );
  });

  test("follow() clamps next.scroll to viewEnd() like every other scroll setter", () => {
    const start = appSource.indexOf("function follow(state, moved = false)");
    const end = appSource.indexOf("\n}\n", start);
    assert.ok(start > 0 && end > start, "follow() found in app.js");
    const body = appSource.slice(start, end);
    assert.match(body, /View\.clampScroll\(/);
  });
});
