// The transcript hidden (as in Äänet): the timeline and the side panel fill the window at every
// width. Under 1100 px the clock was left alone in an empty cell of the grid (2026-12-25).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const fills = (part, room, what) => {
  // The grid's gaps are 1 px, one on each side of a row, also of one with no height.
  assert.ok(Math.abs(part.top - room.top) <= 2, `${what} starts at the top bar`);
  assert.ok(Math.abs(part.bottom - room.bottom) <= 2, `${what} ends at the status bar`);
};

for (const size of ["1000,700", "1300,800"]) {
  test(`with the transcript hidden nothing is left empty at ${size}`, async () => {
    const { shown, hidden } = await openPage("hidden-transcript.html", { size });
    fills(shown.timeline, shown.room, "the timeline");
    fills(shown.heads, shown.room, "the track headers");
    fills(shown.sidebar, shown.room, "the side panel");
    assert.equal(shown.clock.height, 0, "the clock belongs to the transcript");
    fills(hidden.timeline, hidden.room, "the timeline, side panel hidden");
    fills(hidden.heads, hidden.room, "the track headers, side panel hidden");
    assert.equal(hidden.clock.height, 0);
  });
}
