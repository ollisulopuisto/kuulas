// The bar beside a selection on the timeline (WP91 part B).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { RULER_HEIGHT } from "../lanes.js";
import {
  barButtons,
  barPlace,
  barTarget,
  CLIP_BUTTONS,
  RANGE_BUTTONS,
  shortKey,
} from "../selection-bar-model.js";

const clip = (id, start, length) => ({ id, start, length, in: 0, out: length });
const project = {
  rate: 48000,
  tracks: [
    { id: "a", clips: [clip("a1", 0, 1000)] },
    { id: "b", clips: [clip("b1", 500, 1000)] },
  ],
};
const none = { selection: new Set(), inPoint: null, outPoint: null, timeArea: null };

describe("what the bar stands beside", () => {
  test("nothing chosen, no project: no bar", () => {
    assert.equal(barTarget({ ...none, project }), null);
    assert.equal(barTarget({ ...none, project: null }), null);
  });

  test("selected clips: their span and tracks", () => {
    const target = barTarget({ ...none, project, selection: new Set(["b1"]) });
    assert.equal(target.kind, "clip");
    assert.equal(target.start, 500);
    assert.deepEqual([...target.tracks], ["b"]);
  });

  test("a painted range is a range, and wins as the edit keys' target does", () => {
    const timeArea = { start: 100, end: 300, tracks: new Set(["a"]) };
    const target = barTarget({ ...none, project, timeArea, rangeTracks: new Set(["a"]) });
    assert.deepEqual([target.kind, target.start, target.end], ["range", 100, 300]);
  });

  test("chosen words have a bar of their own, so this one stays away", () => {
    const state = { ...none, project, selection: new Set(["a1"]) };
    const words = { transcriptSelection: { anchor: 1, cursor: 3 } };
    assert.equal(barTarget({ ...state, ...words, panel: "transcript" }), null);
    assert.notEqual(barTarget({ ...state, ...words, panel: "timeline" }), null);
  });
});

describe("the buttons", () => {
  test("three at most, all real commands, and rehearse and mute only where they fit", () => {
    const ids = new Set(DEFAULT_KEYMAP.map((entry) => entry.id));
    for (const list of [RANGE_BUTTONS, CLIP_BUTTONS]) {
      assert.ok(list.length <= 3);
      for (const id of list) assert.ok(ids.has(id), id);
    }
    // Mute acts on clips, not on a painted range; rehearse needs a range.
    assert.ok(!barButtons("range").includes("clip.mute"));
    assert.ok(!barButtons("clip").includes("transport.rehearse"));
  });

  test("a short key is on the button, a long one only in the tip", () => {
    assert.deepEqual(["X", "⌫", "Ctrl+Shift+Space"].map(shortKey), ["X", "⌫", ""]);
  });
});

describe("its place", () => {
  const layout = {
    rows: [
      { kind: "track", id: "a", top: 0, height: 80 },
      { kind: "gap", id: "gap:1", top: 80, height: 10 },
      { kind: "track", id: "b", top: 90, height: 80 },
    ],
  };
  const view = { scroll: 0, zoom: 1, scrollY: 0 };
  const bar = { width: 200, height: 30 };
  const place = (start, end, tracks, size, more = {}) =>
    barPlace({
      target: { start, end, tracks: tracks && new Set(tracks) },
      layout,
      view: { ...view, ...more },
      size,
      bar,
    });

  test("in the free space under every lane, so no lane is covered", () => {
    for (const tracks of [null, ["a"]])
      assert.equal(place(100, 300, tracks, { width: 1000, height: 400 }).top, RULER_HEIGHT + 178);
  });

  test("under the lowest chosen lane when the lanes fill the view", () => {
    const at = place(100, 300, ["a"], { width: 1000, height: RULER_HEIGHT + 175 });
    assert.equal(at.top, RULER_HEIGHT + 80 + 8);
  });

  test("over the highest when there is no room under it", () => {
    const at = place(100, 300, ["b"], { width: 1000, height: RULER_HEIGHT + 175 });
    assert.equal(at.top, RULER_HEIGHT + 90 - 8 - 30);
  });

  test("beside the selection when the lanes fill the view", () => {
    const size = { width: 1000, height: RULER_HEIGHT + 170 };
    const x = (at) => at.left;
    const right = place(100, 300, null, size);
    const left = place(600, 950, null, size);
    assert.ok(x(right) > 300 - 1 && x(left) + bar.width < 600 + 1, `${x(right)} ${x(left)}`);
  });

  test("never past the view's edges", () => {
    const at = place(950, 990, null, { width: 1000, height: 400 });
    assert.ok(at.left + bar.width <= 1000);
    assert.ok(place(-500, 100, null, { width: 1000, height: 400 }).left >= 0);
  });

  test("a selection scrolled out of view has no bar", () => {
    const size = { width: 1000, height: 400 };
    assert.equal(place(100, 300, null, size, { scroll: 5000 }), null);
    assert.equal(place(100, 300, ["a"], size, { scrollY: 85 }), null);
    assert.equal(place(100, 300, ["folded"], size), null);
  });
});

test("hidden is hidden: its own display rule does not win over [hidden]", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  assert.match(css, /\.selection-bar\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(css, /\.selection-bar\s*\{[^}]*margin-left:\s*var\(--track-gutter-w\)/);
});
