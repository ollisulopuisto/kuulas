import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

const css = readFileSync(new URL("../style.css", import.meta.url), "utf8").replace(/\s+/g, " ");

// The transcribe card's bars: native <progress> shows no fill in the dock (review on #336),
// so they carry the same explicit styling as .job-progress.
describe("the transcribe card's progress bars are styled, not native", () => {
  for (const selector of [".tx-run-progress progress", ".tx-run-state progress"]) {
    test(selector, () => {
      const block = css.match(new RegExp(`${selector.replaceAll(".", "\\.")}[^}]*\\{([^}]*)\\}`));
      assert.ok(block, `no rule for ${selector}`);
      assert.match(block[1], /appearance:\s*none/);
      assert.match(block[1], /accent-color:\s*var\(--accent\)/);
      assert.ok(
        css.includes(`${selector}::-webkit-progress-value`),
        `no ::-webkit-progress-value rule for ${selector}`,
      );
    });
  }
});
