import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

test("the timeline has no focus frame of its own: the panel's top edge says it has the keys (owner 2026-12-14)", () => {
  // The timeline takes the focus on every press, and after any edit key the browser counts
  // the focus as keyboard focus, so a ring round the lanes stayed up all the time; in the
  // Mac's own accent (orange) it framed the whole work area. The 2 px top edge of the
  // focused panel ([data-panel][data-focused]) is the one sign.
  assert.match(css, /#timeline:focus-visible \{[^}]*outline: none;/s);
  assert.match(css, /\[data-panel\]\[data-focused\]::before \{[^}]*height: 2px;/s);
});
