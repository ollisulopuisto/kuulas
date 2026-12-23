// Real-browser regression for the timeline scroll indicator and waveform stacking.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const measure = (query) => openPage(`scrollbar-probe.html?${query}`, { size: "800,700" });

for (const theme of ["light", "dark"]) {
  test(`${theme}: overflowing tracks scroll and the indicator has an opaque rail above the canvas`, async () => {
    const result = await measure(`theme=${theme}`);
    assert.equal(result.scrollY, 100);
    assert.equal(result.nativeScrollbar, "none");
    assert.ok(result.thumb.width >= 6);
    assert.ok(result.rail.width > result.thumb.width, "thumb needs a contrasting rail");
    assert.ok(result.rail.zIndex > 0, "rail must paint above the waveform canvases");
    assert.ok(!result.rail.background.includes("rgba"), "waveform must not show through the rail");
    assert.ok(result.thumb.x >= result.rail.x);
    assert.ok(result.thumb.x + result.thumb.width <= result.rail.x + result.rail.width);
    assert.ok(result.thumb.height > 0);
  });
}
