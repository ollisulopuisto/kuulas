import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { activeLoop, loopRange, rangeAvailable } from "../loop-range.js";

describe("loopRange", () => {
  test("marks win over the selection", () => {
    assert.deepEqual(
      loopRange({
        inPoint: 100,
        outPoint: 500,
        selection: { start: 200, end: 600 },
        clip: { start: 0, length: 1000 },
      }),
      { start: 100, end: 500, source: "marks" },
    );
  });

  test("one mark set only falls through to the selection", () => {
    assert.deepEqual(
      loopRange({
        inPoint: 100,
        outPoint: null,
        selection: { start: 200, end: 600 },
        clip: { start: 0, length: 1000 },
      }),
      { start: 200, end: 600, source: "selection" },
    );
    assert.deepEqual(
      loopRange({
        inPoint: undefined,
        outPoint: 500,
        selection: { start: 200, end: 600 },
        clip: { start: 0, length: 1000 },
      }),
      { start: 200, end: 600, source: "selection" },
    );
  });

  test("reversed marks fall through", () => {
    assert.deepEqual(
      loopRange({
        inPoint: 500,
        outPoint: 100,
        selection: { start: 200, end: 600 },
        clip: { start: 0, length: 1000 },
      }),
      { start: 200, end: 600, source: "selection" },
    );
  });

  test("equal marks fall through", () => {
    assert.deepEqual(
      loopRange({
        inPoint: 300,
        outPoint: 300,
        selection: { start: 200, end: 600 },
        clip: { start: 0, length: 1000 },
      }),
      { start: 200, end: 600, source: "selection" },
    );
  });

  test("a selection of zero width falls through to the clip", () => {
    assert.deepEqual(
      loopRange({
        inPoint: null,
        outPoint: null,
        selection: { start: 400, end: 400 },
        clip: { start: 0, length: 1000 },
      }),
      { start: 0, end: 1000, source: "clip" },
    );
  });

  test("a missing selection falls through to the clip", () => {
    assert.deepEqual(
      loopRange({
        inPoint: null,
        outPoint: null,
        selection: null,
        clip: { start: 0, length: 1000 },
      }),
      { start: 0, end: 1000, source: "clip" },
    );
  });

  test("a clip of length 0 gives null", () => {
    assert.equal(
      loopRange({
        inPoint: null,
        outPoint: null,
        selection: null,
        clip: { start: 0, length: 0 },
      }),
      null,
    );
  });

  test("no marks, selection, or clip gives null", () => {
    assert.equal(
      loopRange({
        inPoint: null,
        outPoint: null,
        selection: null,
        clip: null,
      }),
      null,
    );
  });
});

describe("activeLoop", () => {
  const project = { tracks: [{ id: "t", clips: [{ id: "a", start: 1000, length: 500 }] }] };
  const base = { project, loop: true, inPoint: null, outPoint: null, selection: new Set() };

  test("is the range the loop plays, as a frame pair, only while the loop is on", () => {
    assert.deepEqual(activeLoop({ ...base, inPoint: 10, outPoint: 90 }), [10, 90]);
    assert.equal(activeLoop({ ...base, loop: false, inPoint: 10, outPoint: 90 }), null);
  });
  test("falls back to the selected clips and then to nothing", () => {
    assert.deepEqual(activeLoop({ ...base, selection: new Set(["a"]) }), [1000, 1500]);
    assert.equal(activeLoop(base), null);
    assert.equal(activeLoop({ ...base, project: null }), null);
  });
  test("rangeAvailable ignores the switch: it says whether the loop could be turned on", () => {
    const marked = { ...base, loop: false, inPoint: 10, outPoint: 90 };
    assert.deepEqual(rangeAvailable(marked), { start: 10, end: 90, source: "marks" });
    assert.equal(rangeAvailable({ ...base, loop: false }), null);
  });
});
