import assert from "node:assert/strict";
import { test } from "node:test";
import { repairChanges, repairView } from "../automix-repair.js";

const TRACKS = [
  { id: "a", name: "Olli", repair: "" },
  { id: "b", name: "Tuija", repair: "shared" },
];
const one = { supported: true, plugins: 1 };

test("only the tracks chosen differently are written to the project", () => {
  assert.equal(repairChanges(TRACKS, { a: "", b: "shared" }), null);
  assert.deepEqual(repairChanges(TRACKS, { a: "none", b: "shared" }), { a: "none" });
  assert.deepEqual(repairChanges(TRACKS, { a: "", b: "" }), { b: "" });
});

test("two tracks repaired together are named; one is told it is still alone", () => {
  const both = repairView(TRACKS, { a: "shared", b: "shared" }, one);
  assert.deepEqual(both.note, ["ui.automix.repair_together", { tracks: "Olli + Tuija" }]);
  const single = repairView(TRACKS, { a: "", b: "shared" }, one);
  assert.deepEqual(single.note, ["ui.automix.repair_alone"]);
  assert.equal(repairView(TRACKS, { a: "", b: "none" }, one).note, null);
});

test("an automixer that cannot share a run hides the choice, unless the project asks for it", () => {
  const old = { supported: false, plugins: 1 };
  assert.equal(repairView(TRACKS, { a: "", b: "" }, old).visible, false);
  const asked = repairView(TRACKS, { a: "", b: "shared" }, old);
  assert.equal(asked.visible, true);
  assert.equal(asked.enabled, false);
  assert.deepEqual(asked.note, ["ui.automix.repair_unsupported"]);
});

test("it needs exactly one speech plug-in", () => {
  assert.equal(repairView(TRACKS, {}, { supported: true, plugins: 0 }).visible, false);
  const two = repairView(TRACKS, {}, { supported: true, plugins: 2 });
  assert.equal(two.enabled, false);
  assert.deepEqual(two.note, ["ui.automix.repair_one_plugin"]);
});
