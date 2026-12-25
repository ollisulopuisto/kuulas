import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("a held Shift redraws an open menu, and nothing while the menus are closed", async () => {
  const result = await openPage("held-keys.html");
  // Closed, every Shift, Alt and Cmd resolved all the menus twice and translated the page.
  assert.deepEqual(result.closed, { menu: false, page: 0 }, JSON.stringify(result));
  assert.equal(result.open.menu, true, JSON.stringify(result));
  assert.equal(result.swapped, true, JSON.stringify(result));
  assert.equal(result.back, true, JSON.stringify(result));
});
