import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8").replace(/\s+/g, " ");

function rulesFor(selector) {
  const escaped = selector.replaceAll(".", "\\.").replaceAll(" ", "\\s*");
  return [...css.matchAll(new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, "g"))].map(
    (m) => m[1],
  );
}

// BUGS 143: the header column (124-160 px) leaves no room for a third column beside the 56 px
// Play and Record, so loop, fast listening and the speed chip got 0 px and vanished under the
// overview. They take full rows under the two buttons instead.
test("the corner has two columns, Play and Record", () => {
  const [corner] = rulesFor(".corner");
  assert.ok(corner, "no .corner rule");
  assert.match(corner, /grid-template-columns:\s*auto auto;/);
  assert.doesNotMatch(
    corner,
    /(^|[^-])height:\s*var\(--corner-h\)/,
    "a fixed height clips the rows",
  );
});

test("loop, speed and the recording chip span the corner's full width", () => {
  for (const selector of [".t-row", ".recording-controls"]) {
    const rules = rulesFor(selector);
    assert.ok(rules.length, `no ${selector} rule`);
    for (const body of rules) {
      assert.doesNotMatch(body, /grid-column:\s*3/, `${selector} still in a third column`);
    }
    assert.ok(
      rules.some((body) => /grid-column:\s*1 \/ -1/.test(body)),
      `${selector} does not span the corner`,
    );
  }
});
