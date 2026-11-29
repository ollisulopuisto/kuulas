import assert from "node:assert/strict";
import test from "node:test";
import { startupError } from "../startup-error.js";

test("an Error gives its message", () => {
  assert.deepEqual(startupError("view", new Error("boom")), { stage: "view", error: "boom" });
});

test("a non-Error is stringified, null and undefined included", () => {
  assert.deepEqual(startupError("state", "nope"), { stage: "state", error: "nope" });
  assert.deepEqual(startupError("clipboard", null), { stage: "clipboard", error: "null" });
  assert.deepEqual(startupError("state", undefined), { stage: "state", error: "undefined" });
});
