// The transcript's text and the controls round it (heading, engine choices, recordings) do
// different jobs, so they never scroll together (owner, 2026-12-30). Checked over every control
// in the dock, so one added later is covered too.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const measure = (query) =>
  openPage(`transcript-panes.html?${query}`, { size: "1440,900", budget: 3000 });

for (const [name, query] of [
  ["a usual dock", "width=1400&height=360"],
  ["the lowest dock", "width=1400&height=140"],
  ["a narrow dock", "width=480&height=420"],
]) {
  test(`the text scrolls alone in ${name}`, async () => {
    const result = await measure(`${query}&words=1`);
    const seen = JSON.stringify(result);
    assert.ok(result.controls > 5, seen);
    assert.equal(result.textScrollers, 1, `scrollers inside each other: ${seen}`);
    assert.deepEqual(result.movedWithText, [], `controls that scroll with the text: ${seen}`);
    assert.equal(result.startMoved, 0, seen);
    assert.equal(result.textMoved, 0, seen);
    assert.equal(result.stillFollows, "true", `scrolling the settings let go of Follow: ${seen}`);
    assert.ok(result.paged > 0, `Page Down does not move the text: ${seen}`);
    // Both are there without scrolling, however little room there is.
    assert.equal(result.wordInView, true, seen);
    assert.equal(result.startInView, true, seen);
    assert.equal(result.lastSettingReached, true, seen);
    assert.ok(result.textWidth >= 400, seen);
  });
}

test("before there is any text the transcribe view has the whole dock", async () => {
  const result = await measure("width=1400&height=360");
  assert.equal(result.startInView, true, JSON.stringify(result));
});
