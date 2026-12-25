import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CLIP_LIMIT_DB, columnOvers, overLabel } from "../clip-overs.js";

describe("clip overs edge cases", () => {
  test("the limit is -0.1 dBFS (a future setting)", () => {
    assert.equal(CLIP_LIMIT_DB, -0.1);
  });
  test("each column is judged at its own gain, either side of zero", () => {
    // Peaks 0.5, -0.8 and 0.99 at +6, +3 and 0 dB: just under full scale, over, over the limit.
    const { over, maxOver } = columnOvers([-0.1, 0.45, -0.8, 0.2, 0, 0.99], [6, 3, 0]);
    assert.deepEqual([...over], [0, 1, 1]);
    assert.ok(Math.abs(maxOver - (20 * Math.log10(0.8) + 3)) < 1e-9);
  });
  test("nothing over full scale reports no level", () => {
    assert.equal(columnOvers([-0.2, 0.2], [0]).maxOver, 0);
  });
});

describe("overLabel", () => {
  const t = (key, values = {}) => `${key}${values.db === undefined ? "" : `:${values.db}`}`;
  const format = (value) => value.toFixed(1);
  test("says how far over full scale", () => {
    assert.equal(overLabel(2.14, t, format), "ui.clip.over:2.1");
  });
  test("between the limit and full scale it says it is at the limit", () => {
    assert.equal(overLabel(0, t, format), "ui.clip.at_limit");
  });
});

describe("columnOvers (per drawn column, gain varies by column)", () => {
  test("flags only the columns whose peak after their own gain passes the limit", () => {
    const data = Float32Array.of(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5);
    const db = Float32Array.of(0, 6.5, 5.5);
    const { over, maxOver } = columnOvers(data, db);
    assert.deepEqual([...over], [0, 1, 0]);
    assert.ok(Math.abs(maxOver - 20 * Math.log10(0.5 * 10 ** (6.5 / 20))) < 1e-6);
  });
  test("nothing over gives 0 dB over and no flags", () => {
    const { over, maxOver } = columnOvers(Float32Array.of(-0.1, 0.1), Float32Array.of(0));
    assert.deepEqual([...over], [0]);
    assert.equal(maxOver, 0);
  });
  test("between the limit and full scale is over, but 0 dB above full scale", () => {
    const { over, maxOver } = columnOvers(Float32Array.of(0, 0.995), Float32Array.of(0));
    assert.deepEqual([...over], [1]);
    assert.equal(maxOver, 0);
  });
  test("-inf gain is silence", () => {
    const { over } = columnOvers(Float32Array.of(-1, 1), Float32Array.of(Number.NEGATIVE_INFINITY));
    assert.deepEqual([...over], [0]);
  });
});
