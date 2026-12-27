// The place an undo or redo changed (undo-flash.js, PLAN.md WP8): the sound that came back or
// went away, not the hour-long clip it is a part of, and not what only slid along with it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { changedSpans, flashBox, hiddenChange } from "../undo-flash.js";

const clip = (id, start, offset, length, more = {}) => ({
  id,
  media: "m",
  start,
  offset,
  length,
  gain_db: 0,
  muted: false,
  envelope: [],
  ...more,
});
const project = (...lanes) => ({ tracks: lanes.map((clips, i) => ({ id: `t${i}`, clips })) });
const whole = project([clip("a", 0, 0, 1000)]);

test("a cut that is undone flashes where the cut was, not the whole recording", () => {
  const cut = project([clip("a", 0, 0, 400), clip("b", 400, 500, 500)]);
  assert.deepEqual(changedSpans(cut, whole), [{ track: "t0", start: 400, end: 500 }]);
});

test("a closed cut that is redone flashes its seam; a soft one the gap it left", () => {
  const ripple = project([clip("a", 0, 0, 400), clip("b", 400, 500, 500)]);
  assert.deepEqual(changedSpans(whole, ripple), [{ track: "t0", start: 400, end: 400 }]);
  const soft = project([clip("a", 0, 0, 400), clip("b", 500, 500, 500)]);
  assert.deepEqual(changedSpans(whole, soft), [{ track: "t0", start: 400, end: 500 }]);
});

test("a cut across tracks flashes on each of them, and later clips that only slid do not", () => {
  const was = project(
    [clip("a", 0, 0, 400), clip("b", 400, 500, 500), clip("c", 900, 2000, 100)],
    [clip("x", 0, 0, 400), clip("y", 400, 500, 500)],
  );
  const is = project([clip("a", 0, 0, 1000), clip("c", 1000, 2000, 100)], [clip("x", 0, 0, 1000)]);
  assert.deepEqual(changedSpans(was, is), [
    { track: "t0", start: 400, end: 500 },
    { track: "t1", start: 400, end: 500 },
  ]);
});

test("a changed level flashes the clip; so do a move and a split when nothing else changed", () => {
  assert.deepEqual(changedSpans(whole, project([clip("a", 0, 0, 1000, { muted: true })])), [
    { track: "t0", start: 0, end: 1000 },
  ]);
  assert.deepEqual(changedSpans(whole, project([clip("a", 300, 0, 1000)])), [
    { track: "t0", start: 300, end: 1300 },
  ]);
  const split = project([clip("a", 0, 0, 600), clip("b", 600, 600, 400)]);
  assert.deepEqual(changedSpans(whole, split), [
    { track: "t0", start: 0, end: 600 },
    { track: "t0", start: 600, end: 1000 },
  ]);
});

test("a fade that moved to the cut's edge does not light up the whole clip", () => {
  const was = project([clip("a", 0, 0, 400), clip("b", 400, 500, 500, { fade_out: 50 })]);
  const is = project([clip("a", 0, 0, 1000, { fade_out: 50 })]);
  assert.deepEqual(changedSpans(was, is), [{ track: "t0", start: 400, end: 500 }]);
});

test("a clip on another track flashes there and where it was", () => {
  const was = project([clip("a", 0, 0, 100)], []);
  const is = project([], [clip("a", 0, 0, 100)]);
  assert.deepEqual(
    changedSpans(was, is).map((span) => span.track),
    ["t1", "t0"],
  );
});

test("the same project, a removed track or no project flash nothing", () => {
  assert.deepEqual(changedSpans(whole, structuredClone(whole)), []);
  assert.deepEqual(changedSpans(whole, project()), []);
  assert.deepEqual(changedSpans(null, whole), []);
});

test("the view moves only when all of the change is outside it", () => {
  const view = { scroll: 1000, zoom: 10, width: 100 };
  const at = (start, end) => ({ track: "t0", start, end });
  assert.equal(hiddenChange([at(0, 500), at(5000, 6000)], view), 0);
  assert.equal(hiddenChange([at(0, 500), at(1500, 1600)], view), null);
  assert.equal(hiddenChange([at(0, 9000)], view), null);
  assert.equal(hiddenChange([], view), null);
});

test("a seam is wide enough to see", () => {
  assert.deepEqual(flashBox({ start: 400, end: 400 }, { scroll: 0, zoom: 10 }), { x: 36, w: 8 });
  assert.deepEqual(flashBox({ start: 400, end: 800 }, { scroll: 0, zoom: 10 }), { x: 40, w: 40 });
});
