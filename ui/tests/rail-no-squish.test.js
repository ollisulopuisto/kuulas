// The toolbar rail scrolls; it never squeezes its buttons (owner 2026-12-11: "toolbar gets
// squished"). The rail is a flex column of fixed height. Its buttons could shrink below their
// text (min-height is one line), so "Tee uudelleen" and a long name ran over the next button
// whenever the transcript took more height.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

test("the rail's children keep their height and the rail scrolls instead", () => {
  const rule = css.match(/\.tool-rail > \* \{([^}]*)\}/);
  assert.ok(rule, "a .tool-rail > * rule");
  assert.match(rule[1], /flex-shrink:\s*0/);
  const rail = css.match(/\n\.tool-rail \{([^}]*)\}/)[1];
  assert.match(rail, /overflow:\s*hidden auto/);
});
