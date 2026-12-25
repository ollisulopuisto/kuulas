import assert from "node:assert/strict";
import test, { describe } from "node:test";
import { snapToPoints } from "../snap.js";

describe("snapToPoints", () => {
  test("finds nearest point within radius", () => {
    const points = [100, 200, 300];
    assert.equal(snapToPoints(104, points, 5), 100);
    assert.equal(snapToPoints(96, points, 5), 100);
    assert.equal(snapToPoints(200, points, 5), 200);
  });

  test("breaks ties in favor of smaller point", () => {
    const points = [100, 110];
    assert.equal(snapToPoints(105, points, 5), 100);
    const pointsRev = [110, 100];
    assert.equal(snapToPoints(105, pointsRev, 5), 100);
  });

  test("returns null when no point is within radius", () => {
    const points = [100, 200];
    assert.equal(snapToPoints(106, points, 5), null);
    assert.equal(snapToPoints(50, points, 10), null);
  });

  test("inclusive boundary check for radius", () => {
    const points = [100];
    assert.equal(snapToPoints(105, points, 5), 100);
    assert.equal(snapToPoints(95, points, 5), 100);
    assert.equal(snapToPoints(106, points, 5), null);
  });

  test("handles empty, missing, or invalid points and radius", () => {
    assert.equal(snapToPoints(100, [], 10), null);
    assert.equal(snapToPoints(100, null, 10), null);
    assert.equal(snapToPoints(100, undefined, 10), null);
    assert.equal(snapToPoints(100, [100], -1), null);
    assert.equal(snapToPoints(100, [100], Number.NaN), null);
    assert.equal(snapToPoints(100, [100], Infinity), null);
    assert.equal(snapToPoints(Number.NaN, [100], 10), null);
  });

  test("does not mutate points array", () => {
    const points = Object.freeze([300, 100, 200]);
    assert.equal(snapToPoints(102, points, 10), 100);
  });
});
