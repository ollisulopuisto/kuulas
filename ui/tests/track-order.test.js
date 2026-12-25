import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { moveToIndex } from "../track-order.js";

describe("moveToIndex", () => {
  test("moves track to specified index", () => {
    const order = ["a", "b", "c", "d"];
    assert.deepEqual(moveToIndex(order, "a", 2), ["b", "c", "a", "d"]);
    assert.deepEqual(moveToIndex(order, "d", 0), ["d", "a", "b", "c"]);
    assert.deepEqual(moveToIndex(order, "b", 1), ["a", "b", "c", "d"]);
  });

  test("clamps index to 0..length-1", () => {
    const order = ["a", "b", "c", "d"];
    assert.deepEqual(moveToIndex(order, "c", -5), ["c", "a", "b", "d"]);
    assert.deepEqual(moveToIndex(order, "b", 99), ["a", "c", "d", "b"]);
  });

  test("throws Error for unknown track id", () => {
    const order = ["a", "b"];
    assert.throws(() => moveToIndex(order, "x", 0), /unknown/i);
  });

  test("does not mutate original array", () => {
    const order = Object.freeze(["a", "b", "c"]);
    const res = moveToIndex(order, "c", 0);
    assert.deepEqual(order, ["a", "b", "c"]);
    assert.deepEqual(res, ["c", "a", "b"]);
  });
});
