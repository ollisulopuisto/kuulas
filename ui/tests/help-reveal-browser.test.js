// Contextual help reveals hidden controls through panel state before highlighting them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

test("Show me reveals the real sidebar panel and enclosing disclosures", async () => {
  const result = await openPage("help-reveal.html", { size: "800,800", budget: 1000 });
  assert.deepEqual(result, {
    panel: "inspector",
    visible: true,
    helpClosed: true,
    disclosureOpen: true,
    highlighted: true,
    focusedPanel: true,
  });
});
