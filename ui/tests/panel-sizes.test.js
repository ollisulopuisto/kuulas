// Dragging the transcript's top edge and the side panel's left edge (owner 2026-12-11).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  clampDockHeight,
  clampSidebarWidth,
  MAX_SIDEBAR_SHARE,
  MIN_DOCK_PX,
  MIN_SIDEBAR_PX,
  MIN_TIMELINE_PX,
  panelStyle,
  shareOf,
} from "../panel-sizes.js";

describe("the remembered sizes", () => {
  test("a share of the window, else the default", () => {
    assert.equal(shareOf("0.42"), 0.42);
    for (const odd of [null, undefined, "", "0", "1", "-0.2", "1.5", "wide", "NaN"])
      assert.equal(shareOf(odd), null, String(odd));
  });

  test("nothing dragged: the stylesheet's own sizes", () => {
    assert.deepEqual(panelStyle({ dockHeight: null, sidebarWidth: null }), {
      dock: "normal",
      dockH: null,
      sidebarW: null,
    });
  });

  test("dragged sizes become window units, so a resized window keeps the proportions", () => {
    assert.deepEqual(panelStyle({ dockHeight: "0.5", sidebarWidth: 0.25 }), {
      dock: "custom",
      dockH: "50vh",
      sidebarW: "25vw",
    });
  });
});

describe("the drag limits", () => {
  test("the dock never below its minimum, the timeline never below its own", () => {
    assert.equal(clampDockHeight(10, 900), MIN_DOCK_PX);
    assert.equal(clampDockHeight(5000, 900), 900 - MIN_TIMELINE_PX);
    assert.equal(clampDockHeight(400.4, 900), 400);
    assert.equal(clampDockHeight(500, 200), MIN_DOCK_PX, "a tiny window: the dock wins");
  });

  test("the side panel between its minimum and a share of the editor", () => {
    assert.equal(clampSidebarWidth(50, 1600), MIN_SIDEBAR_PX);
    assert.equal(clampSidebarWidth(5000, 1600), 1600 * MAX_SIDEBAR_SHARE);
    assert.equal(clampSidebarWidth(333, 1600), 333);
  });
});
