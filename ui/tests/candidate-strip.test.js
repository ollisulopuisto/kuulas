// A decided candidate says what was done to it on its own row (Selkeä, Feedback).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STRIP_TIMES, STRIPS, stripMotion, withLeaving } from "../candidate-strip.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../style.css");
const row = (id) => ({ id });
const names = (list) => list.map((entry) => (entry.leave ? `(${entry.id})` : entry.id));

test("a leaving row stays where it was, whatever the cut did to the times", () => {
  const one = { id: "b", following: ["c", "d"] };
  assert.deepEqual(names(withLeaving([row("a"), row("c"), row("d")], [one])), [
    "a",
    "(b)",
    "c",
    "d",
  ]);
  // Still listed as open until the server answers: shown once.
  assert.deepEqual(names(withLeaving([row("a"), row("b"), row("c")], [one])), ["a", "(b)", "c"]);
  assert.deepEqual(names(withLeaving([], [{ id: "z", following: [] }])), ["(z)"]);
});

test("quick decisions one after another each keep their place", () => {
  const leaving = [
    { id: "a", following: ["b", "c", "d"] },
    { id: "b", following: ["c", "d"] },
  ];
  assert.deepEqual(names(withLeaving([row("c"), row("d")], leaving)), ["(a)", "(b)", "c", "d"]);
});

test("off and playing are still, subtle fades, full wipes", () => {
  assert.equal(stripMotion("full"), "wipe");
  assert.equal(stripMotion("subtle"), "fade");
  assert.equal(stripMotion("off"), "still");
  assert.equal(stripMotion("full", { playing: true }), "still");
});

test("the times in the stylesheet are the model's, and the words can be read", () => {
  const { words, wipe, gapAt, gap, total } = STRIP_TIMES;
  assert.ok(words >= 500);
  assert.equal(gapAt + gap, total);
  assert.ok(
    css.includes(`strip-gap ${gap}ms var(--ease-standard) calc(${gapAt}ms + var(--strip-at))`),
  );
  assert.match(
    css,
    new RegExp(`strip-done ${wipe}ms [^;]*calc\\(${words}ms \\+ var\\(--strip-at\\)\\)`),
  );
  assert.match(
    css,
    new RegExp(`strip-fade ${wipe}ms [^;]*calc\\(${words}ms \\+ var\\(--strip-at\\)\\)`),
  );
});

test("every strip has its words in both languages", () => {
  for (const lang of ["en", "fi"]) {
    const words = JSON.parse(read(`../../src/kuulas/locales/${lang}.json`));
    for (const strip of Object.values(STRIPS)) assert.ok(words[strip.key], strip.key);
  }
});
