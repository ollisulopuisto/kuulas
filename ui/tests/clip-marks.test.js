import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { clipMarks, explainedRanges, namesItself } from "../clip-marks.js";

const project = {
  people: [
    { id: "p1", name: "Matti" },
    { id: "p2", name: "Aino" },
  ],
  media: [
    { id: "m1", person: "p1" },
    { id: "m2", person: "p2" },
    { id: "m3", interview: "i1" },
  ],
  interviews: [{ id: "i1", title: "Studio" }],
};
const track = { id: "t", name: "matti " };

describe("a clip's name at rest", () => {
  test("the track's own person is not repeated on every clip", () => {
    assert.equal(namesItself(project, track, { id: "a", media: "m1" }), false);
  });
  test("another person's clip and a clip with its own name say so", () => {
    assert.equal(namesItself(project, track, { id: "a", media: "m2" }), true);
    assert.equal(namesItself(project, track, { id: "a", media: "m1", name: "Alku" }), true);
    assert.equal(namesItself(project, track, { id: "a", media: "m1", name: " " }), false);
  });
  test("the name a recording gives by itself is not the user's own", () => {
    for (const name of ["Otto 1", "take 2", "Take 1 (2)"]) {
      assert.equal(namesItself(project, track, { id: "a", media: "m1", name }), false, name);
      assert.equal(namesItself(project, track, { id: "a", media: "m2", name }), true, name);
    }
  });
  test("media with no person is not told apart: the interview would repeat on every clip", () => {
    assert.equal(namesItself(project, track, { id: "a", media: "m3" }), false);
    assert.equal(namesItself(project, track, { id: "a", media: "gone" }), false);
  });
});

describe("the marks of a clip", () => {
  test("at rest an ordinary clip has none", () => {
    assert.deepEqual(clipMarks({ gain_db: -3, ungated: true }, {}), {
      name: false,
      anchor: false,
      icon: null,
      gain: false,
    });
  });
  test("in hand it has them all", () => {
    assert.deepEqual(clipMarks({ ungated: true }, { inHand: true }), {
      name: true,
      anchor: true,
      icon: "unlock",
      gain: true,
    });
  });
  test("the mute icon waits for the pointer or the selection: the dark body says silent", () => {
    assert.equal(clipMarks({ muted: true }, {}).icon, null);
    assert.equal(clipMarks({ muted: true }, { inHand: true }).icon, "mute");
    assert.equal(clipMarks({ muted: true, ungated: true }, { inHand: true }).icon, "mute");
  });
  test("the anchor is findable while the drift is shown", () => {
    assert.equal(clipMarks({}, { syncShown: true }).anchor, true);
  });
});

describe("the closed stretches that are explained", () => {
  const clips = [
    { id: "a", start: 0, length: 100 },
    { id: "b", start: 100, length: 100 },
  ];
  const ranges = [
    [10, 20],
    [90, 110],
    [150, 160],
  ];
  test("none at rest", () => {
    assert.deepEqual(explainedRanges(ranges, clips, {}), []);
  });
  test("those under the clip pointed at, one that crosses into it as well", () => {
    assert.deepEqual(explainedRanges(ranges, clips, { hovered: "b" }), [
      [90, 110],
      [150, 160],
    ]);
  });
  test("those under the only selected clip, not under a large selection", () => {
    assert.deepEqual(explainedRanges(ranges, clips, { selection: new Set(["a"]) }), [
      [10, 20],
      [90, 110],
    ]);
    assert.deepEqual(explainedRanges(ranges, clips, { selection: new Set(["a", "b"]) }), []);
  });
});

test("a switch that is on by default does not wear the accent; nor does the count badge", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  for (const selector of [
    '.follow-chip[data-on="true"]',
    '.tx-follow[aria-pressed="true"]',
    ".rail-badge",
  ]) {
    const start = css.indexOf(`\n${selector} {`);
    assert.ok(start >= 0, `${selector} is in style.css`);
    assert.ok(!css.slice(start, css.indexOf("}", start)).includes("--accent"), selector);
  }
});

test("a command that is always on screen has a soft fill and no outline", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  const rule = css.match(/\n\.tool-rail \.rail-btn,\s*\.always-bar \.always-btn \{([^}]*)\}/)[1];
  assert.match(rule, /background: var\(--button-soft-bg\)/);
  assert.match(rule, /border: 1px solid transparent/);
});
