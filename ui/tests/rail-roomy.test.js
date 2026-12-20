// The left column (transport corner, workspaces, toolbar rail) was too cramped at 124 px
// (owner 2026-12-14, Finnish UI: "Tee uudelleen" on two lines, "Leikkaus | Miksaus" touching
// its edges, the rail showing six buttons). It is wider now, every rail label stays on one
// line, and the range rows beside the speaker names (not the clock, which has the whole
// column in the heading row) do not show clipped when their space is a sliver.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");

test("the rail with labels is wide enough for the Finnish commands on one line", () => {
  const rule = css.match(/\.editor\[data-rail="labels"\] \{([^}]*)\}/);
  assert.ok(rule, 'an .editor[data-rail="labels"] rule');
  const width = Number(rule[1].match(/--rail-w:\s*(\d+)px/)[1]);
  assert.ok(width >= 148, `rail is ${width}px`);
});

test("a rail label is one line, cut with an ellipsis, never wrapped", () => {
  const rule = css.match(/\n\.rail-label \{([^}]*)\}/)[1];
  assert.match(rule, /white-space:\s*nowrap/);
  assert.match(rule, /text-overflow:\s*ellipsis/);
  assert.doesNotMatch(rule, /overflow-wrap:\s*anywhere/);
});

test("the range rows hide when their strip is too narrow, the clock never does", () => {
  // The clock sits in the dock's heading row and takes the whole heads column (2026-12-20:
  // under the old rule it was hidden at every window width); only Alku / Loppu / Pituus,
  // beside the speaker names, live in the sliver and hide below it.
  const numbers = css.match(/\n\.tx-numbers \{([^}]*)\}/)[1];
  assert.match(numbers, /width:\s*var\(--heads-col\)/);
  assert.doesNotMatch(numbers, /container-type/);
  const rows = css.match(/\n\.tx-numbers \.rcol \{([^}]*)\}/)[1];
  assert.match(rows, /container-type:\s*inline-size/);
  assert.match(
    css,
    /@container \(max-width: \d+px\) \{\s*\.tx-numbers \.rcol > \* \{\s*visibility: hidden;/,
  );
});
