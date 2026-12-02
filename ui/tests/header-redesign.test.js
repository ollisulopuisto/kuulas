import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
const source = readFileSync(new URL("../tracks.js", import.meta.url), "utf8");

test("compact headers show the channel and current gain and pan", () => {
  assert.match(source, /compactSummary\.textContent =/);
  assert.match(source, /formatDb\(track\.gain_db\)/);
  assert.match(source, /panText\(track\.pan\)/);
  assert.match(css, /\.track-compact-summary\s*\{/);
});

test("the headers overlay the lanes: a strip and a name pill, expanding on hover", () => {
  // The waveforms run from the rail's right edge; the header is a card that
  // floats over the lane (header redesign, 2026-11-18).
  assert.match(css, /\.th-card\s*\{/);
  assert.match(css, /\.th-strip\s*\{/);
  assert.match(
    css,
    /\.track-header:not\(\.bus-header\):is\(\.hover-open, :focus-within, \.controls-open\)\s*\.th-main\s*\n\s*> \.track-name/,
  );
  assert.match(source, /setRecording\(active\)/);
});

test("name-top lanes no longer keep a separate open layout: the name becomes the band", () => {
  // Owner, 2026-12-02: on hover the name is the open card's header band at every lane
  // height. The #331 override that kept the pill on top is gone.
  assert.doesNotMatch(css, /\.track-header\.name-top:not\(\.bus-header\):is\(/);
});

test("the recording dot syncs with the header update, not on every render", () => {
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /\)\s*\{\s*trackHeaders\.update\(state\);\s*trackHeaders\.setRecording\(/);
});

test("an open header card paints over the lanes below it", () => {
  assert.match(
    css,
    /\.track-header:not\(\.bus-header\):is\(\.hover-open, :focus-within, \.controls-open\)\s*\{\s*z-index:\s*\d+/,
  );
});
