import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8").replace(/\s+/g, " ");

function rulesFor(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll(" ", "\\s*");
  return [...css.matchAll(new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, "g"))].map(
    (m) => m[1],
  );
}

// BUGS 143: the header column (124-160 px) leaves no room for a third column beside the 56 px
// Play and Record, so loop, fast listening and the speed chip got 0 px and vanished under the
// overview. They take full rows under the two buttons instead.
// Owner, 2026-12-15: "crammed, no grouping, no rhythm, no hierarchy". Play is the one primary
// action and takes the row's width; Record is a square icon beside it.
test("the corner has two columns: a wide Play and a square Record", () => {
  const [corner] = rulesFor(".corner");
  assert.ok(corner, "no .corner rule");
  assert.match(corner, /grid-template-columns:\s*minmax\(0, 1fr\) auto;/);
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

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("Record is a square icon at rest; its name stays for screen readers and the tooltip", () => {
  const rec = rulesFor(".corner .rec-button").join(" ");
  assert.match(rec, /width:\s*var\(--play-h\)/);
  const label = rulesFor(".corner .rec-button:not(.record-stop) .lbl").join(" ");
  assert.match(label, /clip-path:\s*inset\(50%\)/, "hide the word visually, not from readers");
  // while a take records, the Stop face takes the whole row and shows its words
  assert.match(rulesFor(".corner .rec-button.record-stop").join(" "), /grid-column:\s*1 \/ -1/);
});

test("loop, fast listening and the speed are one row, one rhythm", () => {
  const row = rulesFor(".corner .t-row:not(.render-ab)").join(" ");
  assert.match(row, /grid-template-columns:\s*28px auto minmax\(0, 1fr\)/);
  assert.match(rulesFor(".corner #speed-chip").join(" "), /grid-column:\s*3/);
});

// Owner 2026-12-22 (screenshot): the slider was a 35 px stub, its knob cut off at the edge.
test("the speed slider opens under its button, by pointer or by focus", () => {
  const group = html.slice(html.indexOf('class="fast-group"'), html.indexOf('id="speed-chip"'));
  assert.ok(group.indexOf('id="fast-listen"') < group.indexOf('id="fast-speed"'));
  const pop = rulesFor(".fast-pop").join(" ");
  assert.match(pop, /opacity:\s*0/);
  assert.match(pop, /top:\s*100%/, "no gap to the button, or the pointer would lose it");
  assert.doesNotMatch(pop, /display:\s*none|visibility:\s*hidden/, "focus must reach it");
  for (const open of [".fast-group:hover .fast-pop", ".fast-pop:has(:focus-visible)"])
    assert.ok(css.includes(open), open);
});

test("the Listen-to choice is its own labelled group that moves nothing above it", () => {
  const group = html.slice(html.indexOf('id="render-ab"'), html.indexOf('id="render-mix"'));
  assert.match(group, /class="render-ab-label"[^>]*data-i18n="ui.render.group"/);
  const rules = rulesFor(".corner .render-ab").join(" ");
  assert.match(rules, /border-top:/, "a divider sets the group apart");
  // the speed slider used to vanish when the render appeared, so the rows above jumped
  assert.doesNotMatch(css, /:has\(#render-ab:not\(\[hidden\]\)\)/);
});

// Owner 2026-12-17 (screenshot, 152 px header column): "Pysä…" while playing, the speed twice
// ("» 1,65×" and a "1,65×" chip spilling out of its pill).
test("Play's padding leaves room for the longer word, Pysäytä, at 152 px", () => {
  const play = rulesFor(".corner .play").join(" ");
  assert.match(play, /padding:\s*0 var\(--space-2\);/);
  assert.match(play, /gap:\s*var\(--space-2\);/);
});

test("fast listening shows its speed once, on its button: the chip is for shuttle speeds", () => {
  const code = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const block = code.slice(code.indexOf('const chip = $("speed-chip");'));
  const end = block.indexOf('const slider = $("fast-speed");');
  assert.ok(end > 0);
  assert.doesNotMatch(block.slice(0, end), /chipFast/);
  // fast listening plays at its speed, so the shuttle chip must not repeat it while it plays
  assert.match(block.slice(0, end), /state\.fast\.active \? null : chipSpeed\(/);
  assert.doesNotMatch(code, /chipDrag/, "the chip is no longer a drag handle: the slider is");
});
