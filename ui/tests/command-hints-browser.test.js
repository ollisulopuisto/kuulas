// Command hints use the existing hover-tip rendering.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("command control displays translated hint with the remapped key in the real tooltip", async () => {
  const result = await openPage("command-hints.html", { size: "800,800", budget: 1500 });
  assert.equal(result.nativeTitle, false);
  assert.equal(result.accessibleName, "Fit the edit");
  assert.equal(result.visible, true);
  assert.equal(result.correct, true);
  assert.match(result.text, /F8/);
  assert.doesNotMatch(result.text, /cmd\./);
  assert.ok(result.text.split(" · ").length >= 3);
});
