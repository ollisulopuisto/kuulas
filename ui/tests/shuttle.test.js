import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chipSpeed, press } from "../shuttle.js";

const cases = JSON.parse(
  readFileSync(fileURLToPath(new URL("./fixtures/shuttle-cases.json", import.meta.url)), "utf8"),
);

describe("the shuttle ladder", () => {
  for (const c of cases.press) {
    test(`${c.speed} then ${c.key} gives ${c.result}`, () => {
      assert.equal(press(c.speed, c.key) + 0, c.result);
    });
  }
  test("an unknown key is refused", () => assert.throws(() => press(1, "x")));
});

describe("the speed chip", () => {
  const format = (v, { digits }) => v.toFixed(digits).replace("-", "−");
  test("hidden at 1x and while stopped", () => {
    assert.equal(chipSpeed(1, true, format), null);
    assert.equal(chipSpeed(2, false, format), null);
  });
  test("shows forward, backward and fractional speeds", () => {
    assert.equal(chipSpeed(2, true, format), "2");
    assert.equal(chipSpeed(-1.5, true, format), "−1.5");
    assert.equal(chipSpeed(-1, true, format), "−1");
  });
});
