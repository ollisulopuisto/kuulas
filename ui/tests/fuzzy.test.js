import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fuzzyMatch } from "../fuzzy.js";

describe("fuzzy match", () => {
  test("letters must appear in order, case-insensitively", () => {
    assert.notEqual(fuzzyMatch("spl", "Split at playhead"), null);
    assert.notEqual(fuzzyMatch("SPH", "Split at playhead"), null);
    assert.equal(fuzzyMatch("lps", "Split"), null);
    assert.equal(fuzzyMatch("x", "Split"), null);
  });

  test("returns the indices to underline", () => {
    assert.deepEqual(fuzzyMatch("spt", "Split").indices, [0, 1, 4]);
  });

  test("works on accented Finnish text", () => {
    assert.notEqual(fuzzyMatch("pät", "Pätkä"), null);
    assert.notEqual(fuzzyMatch("PÄT", "pätkä"), null);
  });
});
