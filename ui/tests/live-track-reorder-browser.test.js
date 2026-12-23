// Real-browser regression for the timeline scroll indicator and waveform stacking.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage } from "./browser-page.js";

const measure = (query) => openPage(`live-reorder.html?${query}`, { size: "800,700" });

test("track order changes before release and the dragged controls survive repeated crossings", async () => {
  const result = await measure("");
  assert.equal(result.error, undefined);
  assert.deepEqual(result.afterFirstMove, ["b", "a", "c"]);
  assert.deepEqual(result.afterSecondMove, ["b", "c", "a"]);
  assert.deepEqual(result.afterBackMove, ["a", "b", "c"]);
  assert.equal(result.sameHandle, true);
  assert.equal(
    result.detachedDuringDrag,
    0,
    "moving a captured handle releases native pointer capture",
  );
  assert.equal(result.stoppedOnCancel, true);
  assert.equal(result.separateDragsHaveDifferentKeys, true);
  assert.equal(result.connectedThroughout, true);
  assert.equal(result.uniqueDragKeys, 1);
  assert.equal(result.callsBeforeUp, 3);
  assert.equal(result.callsAfterUp, 3, "release must not add a duplicate edit");
  assert.deepEqual(result.domAfterCancel, ["b", "c", "a"], "DOM order is stale after a drag");
  assert.deepEqual(result.domAfterExternal, ["a", "c", "b"], "external reorder leaves stale DOM");
  assert.equal(result.noopRemovals, 0, "a routine update churns the DOM");
  assert.equal(result.focusKept, true, "a routine update steals focus");
  assert.deepEqual(
    result.domWhileHeld,
    ["a", "c", "b"],
    "a reorder landed while a control held the pointer",
  );
  assert.deepEqual(result.domAfterRelease, ["c", "b", "a"], "the deferred reorder never landed");
  assert.deepEqual(
    result.domAfterMissedRelease,
    result.expectedAfterMissedRelease,
    "a release outside the headers froze the DOM order",
  );
});

test("a stationary click never moves a track past folded bus members", async () => {
  const result = await measure("folded=1");
  assert.equal(result.error, undefined);
  assert.equal(result.stationaryCalls, 0, "a click without movement sent edits");
  assert.deepEqual(result.stationaryOrder, ["a", "h1", "h2", "b"]);
  assert.equal(result.aboveBusCalls, 0, "hovering the folded bus's top half moved the track");
  assert.deepEqual(result.aboveBusOrder, ["a", "h1", "h2", "b"]);
  assert.equal(result.belowBusCalls, 1);
  assert.deepEqual(result.belowBusOrder, ["h1", "h2", "a", "b"]);
});

test("a stationary click after a terminal folded bus stays put", async () => {
  const result = await measure("terminal=1");
  assert.equal(result.error, undefined);
  assert.equal(result.stationaryCalls, 0, "a click without movement sent edits");
  assert.deepEqual(result.stationaryOrder, ["h1", "h2", "a"]);
  assert.equal(result.aboveBusCalls, 1);
  assert.deepEqual(result.aboveBusOrder, ["a", "h1", "h2"]);
});
