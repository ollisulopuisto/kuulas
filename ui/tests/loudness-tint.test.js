import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { loudnessState } from "../loudness-tint.js";

describe("loudnessState", () => {
  test("within 2 LUFS of target is ok, boundary inclusive", () => {
    assert.equal(loudnessState(-18, -16), "ok");
    assert.equal(loudnessState(-14, -16), "ok");
    assert.equal(loudnessState(-16, -16), "ok");
  });

  test("between 2 and 5 LUFS away is notice, both bounds inclusive", () => {
    assert.equal(loudnessState(-18.1, -16), "notice");
    assert.equal(loudnessState(-21, -16), "notice");
    assert.equal(loudnessState(-11, -16), "notice");
    assert.equal(loudnessState(-20, -15), "notice");
  });

  test("more than 5 LUFS away is warn", () => {
    assert.equal(loudnessState(-21.1, -16), "warn");
    assert.equal(loudnessState(-26, -16), "warn");
    assert.equal(loudnessState(-5, -16), "warn");
  });

  test("negative distances count the same way", () => {
    assert.equal(loudnessState(-14, -16), "ok");
    assert.equal(loudnessState(-11, -16), "notice");
    assert.equal(loudnessState(-10, -16), "warn");
    assert.equal(loudnessState(-19, -16), "notice");
    assert.equal(loudnessState(-21, -16), "notice");
    assert.equal(loudnessState(-22, -16), "warn");
  });

  test("null, undefined or non-finite values give none", () => {
    assert.equal(loudnessState(null, -16), "none");
    assert.equal(loudnessState(undefined, -16), "none");
    assert.equal(loudnessState(NaN, -16), "none");
    assert.equal(loudnessState(Infinity, -16), "none");
    assert.equal(loudnessState(-16, null), "none");
    assert.equal(loudnessState(-16, undefined), "none");
    assert.equal(loudnessState(-16, NaN), "none");
    assert.equal(loudnessState(-16, Infinity), "none");
  });
});
