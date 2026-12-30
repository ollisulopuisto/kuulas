// Real-browser contract for the dock's clock: at ordinary window widths the playhead time is
// shown whole, never hidden and never cut to "0:" (it was hidden at every width: the column
// it lived in was the sliver beside the speaker names).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const measure = (width, height = 900) =>
  openPage("dock-clock.html", { size: `${width},${height}`, budget: 3000 });

for (const width of [1280, 1440, 1700]) {
  test(`the dock clock shows whole at ${width} px`, async () => {
    const result = await measure(width);
    for (const form of ["minute", "hour"]) {
      assert.equal(result[form].visible, true, `${form} form hidden: ${JSON.stringify(result)}`);
      assert.equal(result[form].clipped, false, `${form} form cut: ${JSON.stringify(result)}`);
    }
  });
}

test("the clock's column does not cover the first speaker's name", async () => {
  for (const width of [1280, 1440, 1700]) {
    const result = await measure(width, 1100); // a low window has only the heading row
    assert.equal(result.overName, "", `${width}: ${JSON.stringify(result)}`);
    assert.equal(result.numbersFill, "rgba(0, 0, 0, 0)", `${width}: ${JSON.stringify(result)}`);
  }
});
