import assert from "node:assert/strict";
import { test } from "node:test";
import { gutterRulerSeek } from "../gutter-ruler.js";

// The stack's left edge is the gutter's left edge (style.css): x and y are stack-local.
const gutter = 60;
const ruler = 24;

test("a press in the gutter at ruler height seeks to 0:00 (#346)", () => {
  assert.equal(gutterRulerSeek({ x: 10, y: 5, gutter, ruler }), 0);
  assert.equal(gutterRulerSeek({ x: 59, y: 23, gutter, ruler }), 0);
  assert.equal(gutterRulerSeek({ x: 0, y: 0, gutter, ruler }), 0);
});

test("below the ruler the gutter keeps its own behaviour (headers, empty space)", () => {
  assert.equal(gutterRulerSeek({ x: 10, y: 24, gutter, ruler }), null);
  assert.equal(gutterRulerSeek({ x: 10, y: 100, gutter, ruler }), null);
});

test("right of the gutter is the canvas's own business", () => {
  assert.equal(gutterRulerSeek({ x: 60, y: 5, gutter, ruler }), null);
  assert.equal(gutterRulerSeek({ x: 300, y: 5, gutter, ruler }), null);
});

test("no gutter, a press outside the stack, or bad numbers: nothing", () => {
  assert.equal(gutterRulerSeek({ x: 10, y: 5, gutter: 0, ruler }), null);
  assert.equal(gutterRulerSeek({ x: -1, y: 5, gutter, ruler }), null);
  assert.equal(gutterRulerSeek({ x: 10, y: -1, gutter, ruler }), null);
  assert.equal(gutterRulerSeek({ x: Number.NaN, y: 5, gutter, ruler }), null);
});
