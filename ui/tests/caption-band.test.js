import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { captionLine, trackAudible } from "../clip-words.js";

const RATE = 1000;
const w = (text, s, e, track = "a") => ({ w: text, s, e, track });
// "Hello there. Next one here" then a pause, then Ville talks over it.
const words = [
  w("Hello", 0, 400),
  w("there.", 450, 900),
  w("Next", 1000, 1300),
  w("one", 1350, 1600),
  w("here", 1650, 2000),
  w("hm", 1200, 1300, "b"),
];
words.sort((x, y) => x.s - y.s);
const measure = (text) => text.length * 10;
const run = (frame, extra = {}) =>
  captionLine({
    words,
    trackId: "a",
    frame,
    rate: RATE,
    widthPx: 500,
    measure,
    ...extra,
  });

describe("captionLine", () => {
  test("the line is the phrase of that speaker and the word under the cursor is current", () => {
    const line = run(500);
    assert.deepEqual(
      line.map((i) => i.text),
      ["Hello", "there."],
    );
    assert.deepEqual(
      line.map((i) => i.mark),
      ["plain", "current"],
    );
  });
  test("the text stays put while the cursor moves along the line", () => {
    const a = run(100).map((i) => [i.text, i.x]);
    const b = run(700).map((i) => [i.text, i.x]);
    assert.deepEqual(a, b);
  });
  test("the next sentence replaces it when the cursor reaches it", () => {
    assert.deepEqual(
      run(1400).map((i) => i.text),
      ["Next", "one", "here"],
    );
  });
  test("another speaker's words are not in the line", () => {
    assert.ok(!run(1250).some((i) => i.text === "hm"));
  });
  test("a narrow lane wraps and shows the line that holds the cursor", () => {
    const line = run(1700, { widthPx: 90 });
    assert.deepEqual(
      line.map((i) => i.text),
      ["here"],
    );
  });
  test("it holds a moment after the last word, then hides; nothing before the first word", () => {
    assert.equal(run(2500).length, 3);
    assert.equal(run(3500).length, 0);
    assert.equal(
      captionLine({ words, trackId: "z", frame: 500, rate: RATE, widthPx: 500, measure }).length,
      0,
    );
  });
});

describe("trackAudible", () => {
  const project = { tracks: [{ id: "a" }, { id: "b", mute: true }, { id: "c", solo: true }] };
  test("muted and un-soloed lanes are silent", () => {
    assert.equal(trackAudible(project, project.tracks[0]), false);
    assert.equal(trackAudible(project, project.tracks[1]), false);
    assert.equal(trackAudible(project, project.tracks[2]), true);
    assert.equal(trackAudible({ tracks: [{ id: "a" }] }, { id: "a" }), true);
  });
});
