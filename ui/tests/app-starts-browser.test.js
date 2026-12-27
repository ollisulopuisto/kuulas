// The whole window starts. app.js is one module that runs top to bottom, so a name used before
// its line stops everything after it: a blank window, while every other test passed (2026-12-27).
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("app.js runs to its end and fills the window", async () => {
  const { faults, notice, help, hints } = await openPage("app-starts.html", {
    size: "1440,760",
    budget: 8000,
  });
  const early = /before initialization|is not defined|is not a function/;
  assert.deepEqual(
    [...faults, notice].filter((text) => early.test(text)),
    [],
  );
  assert.equal(help, "Help", "the texts are in place");
  assert.ok(hints.length > 0, "the status bar has its key hints");
});
