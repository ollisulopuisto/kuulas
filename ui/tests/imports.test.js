// Every name a module imports exists where it is imported from. The browser refuses the whole
// page over one that does not, and no other test loads the modules that draw.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";

test("every import in the page's modules can be resolved", async () => {
  const folder = new URL("../", import.meta.url);
  const modules = readdirSync(folder).filter((name) => name.endsWith(".js"));
  assert.ok(modules.length > 100, "the page's modules are here");
  const broken = [];
  for (const name of modules) {
    try {
      await import(new URL(name, folder));
    } catch (error) {
      // Linking comes before running: a missing name or file fails here, while a module that
      // needs a window only fails once it runs, which is fine.
      if (error instanceof SyntaxError || error.code === "ERR_MODULE_NOT_FOUND")
        broken.push(`${name}: ${error.message}`);
    }
  }
  assert.deepEqual(broken, []);
});
