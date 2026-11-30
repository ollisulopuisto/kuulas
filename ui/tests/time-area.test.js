// The painted "time area" (#352): selection first, In/Out then.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { escapeAction } from "../escape.js";
import { editRange } from "../intent.js";
import { playSelectionRequest, rehearseRequest } from "../rehearse.js";
import { initialState } from "../store.js";
import { fitTarget } from "../view.js";

const area = { start: 100, end: 300, tracks: new Set(["a1"]) };
const project = { tracks: [{ id: "a1", clips: [{ id: "c1", start: 10, length: 20 }] }] };

describe("time area", () => {
  test("starts empty", () => assert.equal(initialState().timeArea, null));

  test("edits act on the area before In/Out", () => {
    const state = { ...initialState(), inPoint: 500, outPoint: 900, timeArea: area };
    assert.deepEqual(editRange(state), { start: 100, end: 300 });
    assert.deepEqual(editRange({ ...state, timeArea: null }), { start: 500, end: 900 });
  });

  test("preview and play use the area first, In/Out as fallback", () => {
    const state = { inPoint: 500, outPoint: 900, timeArea: area };
    assert.deepEqual(playSelectionRequest(state), { at: 100, until: 300, skip: null });
    assert.deepEqual(rehearseRequest(state, 10, 3).skip, [[100, 300]]);
    assert.equal(rehearseRequest(state, 10, 3).at, 70);
    assert.deepEqual(playSelectionRequest({ ...state, timeArea: null }).at, 500);
    assert.equal(playSelectionRequest({ timeArea: null }), null);
  });

  test("F fits the area before the clips and In/Out", () => {
    const sel = new Set(["c1"]);
    assert.deepEqual(
      fitTarget({ project, selection: sel, inPoint: 5, outPoint: 9, timeArea: area }),
      {
        start: 100,
        end: 300,
      },
    );
    assert.deepEqual(fitTarget({ project, selection: sel, inPoint: null, outPoint: null }), {
      start: 10,
      end: 30,
    });
  });

  test("Esc clears an area", () => {
    assert.equal(escapeAction({ timeArea: area }), "clear");
    assert.equal(escapeAction({ timeArea: null }), "home");
  });
});

import { partRange } from "../part-versions-model.js";
import { scopeChip } from "../range-scope.js";

describe("area-first readers (#352 review)", () => {
  test("partRange uses the area on the current track", () => {
    const state = {
      ...initialState(),
      project,
      focusTrack: "a1",
      focusBus: null,
      selection: new Set(),
      rangeTracks: new Set(),
      timeArea: area,
    };
    assert.deepEqual(partRange(state), { track_id: "a1", start: 100, end: 300 });
  });
  test("scopeChip reports the area's start and end", () => {
    const state = {
      ...initialState(),
      project,
      selection: new Set(),
      rangeTracks: new Set(["a1"]),
      trackSelection: new Set(),
      focusTrack: null,
      focusBus: null,
      rangeMode: "all",
      timeArea: area,
    };
    const chip = scopeChip(state);
    assert.equal(chip.kind, "range");
    assert.equal(chip.start, 100);
    assert.equal(chip.end, 300);
  });
});
