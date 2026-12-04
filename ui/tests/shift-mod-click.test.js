import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { forwardFromClips } from "../selection-ops.js";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");

test("Shift+Cmd+click selects this clip and the ones after it on its own track", () => {
  assert.match(
    app,
    /mod && event\.shiftKey && !event\.altKey && hit\.clip && hit\.row\?\.kind === "track"/,
  );
  const project = {
    tracks: [
      {
        id: "a",
        clips: [
          { id: "a1", start: 0 },
          { id: "a2", start: 10 },
          { id: "a3", start: 20 },
        ],
      },
      { id: "b", clips: [{ id: "b1", start: 15 }] },
    ],
  };
  assert.deepEqual([...forwardFromClips(project, new Set(["a2"]))].sort(), ["a2", "a3"]);
});
