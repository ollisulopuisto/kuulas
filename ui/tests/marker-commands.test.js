import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createRegistry } from "../commands.js";
import { deleteTarget, newMarkerId, registerMarkerCommands } from "../marker-commands.js";

const m = (id, start, extra = {}) => ({ id, name: id, start, kind: "marker", ...extra });

function setup(
  initial,
  recordingFrame = () => null,
  playheadFrame = undefined,
  markerDiag = undefined,
) {
  let state = { playhead: 0, inPoint: null, outPoint: null, ...initial };
  const registry = createRegistry();
  const calls = { edits: [], toasts: [], seeks: [], patches: [] };
  registerMarkerCommands(registry, {
    t: (key, values = {}) => `${key}${Object.keys(values).length ? JSON.stringify(values) : ""}`,
    makeId: () => "kNEW",
    app: {
      getState: () => state,
      patch: (patch) => {
        calls.patches.push(patch);
        state = { ...state, ...patch };
      },
      edit: (change) => {
        calls.edits.push(change);
        change.done?.({});
      },
      toast: (text, options) => calls.toasts.push([text, options]),
      recordingFrame,
      playheadFrame,
      markerDiag,
      seek: (frame) => calls.seeks.push(frame),
      jump: (frame) => calls.seeks.push(frame),
    },
  });
  return { registry, calls, get: () => state };
}

describe("marker.add while playing", () => {
  test("lands on the drawn cursor, not the state's trailing copy (also at 2x)", () => {
    // The state's playhead trails the cursor; at 2x the gap is twice as long in programme frames.
    const { registry, calls, get } = setup(
      { project: { markers: [] }, playhead: 960_000, playing: true, speed: 2 },
      () => null,
      () => 962_400,
    );
    assert.equal(registry.run("marker.add", null, get()), true);
    assert.equal(calls.edits[0].args.start, 962_400);
  });

  test("a take still wins over the cursor", () => {
    const { registry, calls, get } = setup(
      { project: { markers: [] }, playhead: 0 },
      () => 777,
      () => 5,
    );
    registry.run("marker.add", null, get());
    assert.equal(calls.edits[0].args.start, 777);
  });
});

describe("marker.add temporary timing debug", () => {
  test("the toast carries the three sources; nothing extra without the hook", () => {
    const { registry, calls, get } = setup(
      { project: { rate: 48000, markers: [] }, playhead: 48000 },
      () => null,
      undefined,
      () => ({ state: 48000, drawn: 81600, ageMs: 120, playing: true, speed: 1 }),
    );
    registry.run("marker.add", null, get());
    assert.match(
      calls.toasts[0][0],
      /marker 1\.000 s, state 1\.000 s, cursor 1\.700 s, anchor age 120 ms, playing x1/,
    );
    const plain = setup({ project: { markers: [] }, playhead: 10 });
    plain.registry.run("marker.add", null, plain.get());
    assert.ok(!plain.calls.toasts[0][0].includes("temp debug"));
  });
});

describe("marker.add", () => {
  test("adds a marker at the playhead, selects it, toasts with Undo", () => {
    const { registry, calls, get } = setup({ project: { markers: [] }, playhead: 4800 });
    assert.equal(registry.run("marker.add", null, get()), true);
    assert.deepEqual(calls.edits[0].args, {
      marker_id: "kNEW",
      name: "ui.markers.default.marker 1",
      start: 4800,
      kind: "marker",
    });
    assert.equal(calls.edits[0].op, "add_marker");
    assert.deepEqual(calls.patches.at(-1), { markerSelected: "kNEW" });
    assert.equal(calls.toasts[0][1].undo, true);
  });

  test("not where a marker already is, and not without a project", () => {
    const s = setup({ project: { markers: [m("a", 100)] }, playhead: 100 });
    assert.equal(s.registry.can("marker.add", s.get()), false);
    assert.equal(s.registry.can("marker.add", {}), false);
    assert.equal(s.registry.can("marker.add", { ...s.get(), playhead: 101 }), true);
  });
});

describe("marker.add while recording (owner, 2026-10-23, BUGS #106)", () => {
  test("the marker goes where the take is now, not at the playhead", () => {
    const { registry, calls, get } = setup(
      { project: { markers: [] }, playhead: 4800 },
      () => 96000,
    );
    assert.equal(registry.run("marker.add", null, get()), true);
    assert.equal(calls.edits[0].args.start, 96000);
  });

  test("it is allowed where a marker already sits at the playhead", () => {
    const s = setup({ project: { markers: [m("a", 100)] }, playhead: 100 }, () => 96000);
    assert.equal(s.registry.can("marker.add", s.get()), true);
  });

  test("a second marker at the same take time is refused, like on the playhead", () => {
    const s = setup({ project: { markers: [m("a", 96000)] }, playhead: 0 }, () => 96000);
    assert.equal(s.registry.can("marker.add", s.get()), false);
  });

  test("not recording: the playhead, as before", () => {
    const { registry, calls, get } = setup({ project: { markers: [] }, playhead: 4800 });
    registry.run("marker.add", null, get());
    assert.equal(calls.edits[0].args.start, 4800);
  });
});

describe("region.from_selection", () => {
  test("makes a region of the in-out range", () => {
    const { registry, calls, get } = setup({
      project: { markers: [] },
      inPoint: 9000,
      outPoint: 3000,
    });
    registry.run("region.from_selection", null, get());
    assert.deepEqual(calls.edits[0].args, {
      marker_id: "kNEW",
      name: "ui.markers.default.region 1",
      start: 3000,
      kind: "region",
      end: 9000,
    });
  });

  test("needs both points", () => {
    const s = setup({ project: { markers: [] }, inPoint: 5, outPoint: null });
    assert.equal(s.registry.can("region.from_selection", s.get()), false);
    assert.equal(s.registry.run("region.from_selection", null, s.get()), false);
  });
});

describe("marker.next and marker.prev", () => {
  test("move the playhead to the next or previous start and pick it", () => {
    const s = setup({ project: { markers: [m("a", 100), m("b", 200)] }, playhead: 150 });
    s.registry.run("marker.next", null, s.get());
    s.registry.run("marker.prev", null, s.get());
    assert.deepEqual(s.calls.seeks, [200, 100]);
    assert.deepEqual(s.calls.patches[0], { markerSelected: "b" });
  });

  test("disabled at the ends", () => {
    const s = setup({ project: { markers: [m("a", 100)] }, playhead: 100 });
    assert.equal(s.registry.can("marker.next", s.get()), false);
    assert.equal(s.registry.can("marker.prev", s.get()), false);
  });
});

describe("marker.delete", () => {
  test("deletes the picked marker, else the one at the playhead", () => {
    assert.equal(
      deleteTarget({
        project: { markers: [m("a", 5), m("b", 9)] },
        playhead: 5,
        markerSelected: "b",
      }).id,
      "b",
    );
    assert.equal(deleteTarget({ project: { markers: [m("a", 5)] }, playhead: 5 }).id, "a");
    assert.equal(deleteTarget({ project: { markers: [m("a", 5)] }, playhead: 6 }), null);
  });

  test("sends delete_marker, clears the pick and toasts with Undo", () => {
    const s = setup({
      project: { markers: [m("a", 5)] },
      playhead: 0,
      markerSelected: "a",
    });
    s.registry.run("marker.delete", null, s.get());
    assert.deepEqual(s.calls.edits[0].args, { marker_id: "a" });
    assert.deepEqual(s.calls.patches.at(-1), { markerSelected: null });
    assert.equal(s.calls.toasts[0][1].undo, true);
  });
});

test("newMarkerId makes a 11 character id starting with k", () => {
  assert.match(newMarkerId(), /^k[0-9a-f]{10}$/);
  assert.match(
    newMarkerId(() => 0),
    /^k0{10}$/,
  );
});

test("the keyboard setup registers the marker commands (they would be planned otherwise)", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../shell-keys.js", import.meta.url), "utf8");
  assert.match(source, /registerMarkerCommands\(registry/);
});

test("number jumps use current time order, skip chapters and regions, keep panel focus", () => {
  const s = setup({
    panel: "markers",
    project: {
      markers: [
        m("late", 300),
        m("region", 0, { kind: "region", end: 20 }),
        m("chapter", 50, { kind: "chapter" }),
        m("early", 100),
      ],
    },
  });
  assert.equal(s.registry.run("marker.jump_2", null, s.get()), true);
  assert.deepEqual(s.calls.seeks, [300]);
  assert.equal(s.get().panel, "markers");
  s.get().project.markers.push(m("new", 200));
  s.registry.run("marker.jump_2", null, s.get());
  assert.deepEqual(s.calls.seeks, [300, 200]);
  assert.equal(s.registry.can("marker.jump_9", s.get()), false);
  assert.equal(s.registry.can("marker.jump_1", {}), false);
});

describe("a marker and the playhead share one time-to-pixel mapping", () => {
  test("at his zoom (about 0.5 s = 200 px, 20:38) the flag and the cursor have the same x", async () => {
    const { flagLayout } = await import("../markers-model.js");
    const { drawPlayhead } = await import("../playhead-render.js");
    const rate = 48000;
    const zoom = (0.5 * rate) / 200;
    const scroll = (20 * 60 + 37.2) * rate;
    const frame = Math.round((20 * 60 + 38.3) * rate);
    const { flags } = flagLayout([{ id: "k", kind: "marker", name: "M", start: frame }], {
      scroll,
      zoom,
      width: 900,
      measure: () => 10,
    });
    const moves = [];
    const ctx = new Proxy(
      {},
      {
        get:
          () =>
          (...a) =>
            moves.push(a),
        set: () => true,
      },
    );
    drawPlayhead(ctx, { frame, scroll, zoom, width: 900, height: 300, color: "#f00" });
    assert.equal(flags[0].x, (frame - scroll) / zoom);
    assert.equal(moves.find((a) => a.length === 2)[0], flags[0].x);
  });
});
