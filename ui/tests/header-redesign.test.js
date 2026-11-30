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

test("name-top lanes keep the name pill in place when the card opens (#331)", () => {
  // The resting pill sits above the strip on a lane of 130 px or more; the
  // open card must not pull it into the header band (owner, 2026-11-30).
  const sel = String.raw`\.track-header\.name-top:not\(\.bus-header\):is\([\s\S]*?\.controls-open\s*\)`;
  assert.match(
    css,
    new RegExp(sel + String.raw`[\s\n]*\.th-card\s*\{[^}]*display:\s*grid`, "s"),
    "the open name-top card is not a grid",
  );
  assert.match(
    css,
    new RegExp(sel + String.raw`[\s\n]*\.th-main\s*\{[^}]*display:\s*contents`, "s"),
    ".th-main is not display:contents in the open name-top card",
  );
  assert.match(
    css,
    new RegExp(
      sel + String.raw`[\s\n]*\.th-main[\s\n]*>[\s\n]*\.track-name\s*\{[^}]*border-radius:\s*999px`,
      "s",
    ),
    "the open name-top name does not keep its pill chrome",
  );
  assert.match(
    css,
    new RegExp(
      sel +
        String.raw`[\s\n]*\.th-main[\s\n]*>[\s\n]*\.th-row2::before\s*\{[^}]*border-right-color:\s*var\(--track-colour\)`,
      "s",
    ),
    "the pointer notch does not hang off row 2",
  );
});

test("the recording dot syncs with the header update, not on every render", () => {
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(app, /\)\s*\{\s*trackHeaders\.update\(state\);\s*trackHeaders\.setRecording\(/);
});
