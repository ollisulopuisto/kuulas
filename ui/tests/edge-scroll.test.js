// The timeline scrolls while a drag is held at its left or right edge (owner 2026-12-11).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createEdgeScroll, EDGE_ZONE_PX, edgeSpeed, MAX_SPEED_PX } from "../edge-scroll.js";

describe("edgeSpeed", () => {
  test("nothing in the middle; left is backwards, right is forwards", () => {
    assert.equal(edgeSpeed(500, 1000), 0);
    assert.ok(edgeSpeed(5, 1000) < 0);
    assert.ok(edgeSpeed(995, 1000) > 0);
  });
  test("faster the deeper the pointer goes, capped past the edge", () => {
    assert.ok(edgeSpeed(1000 - EDGE_ZONE_PX + 2, 1000) < edgeSpeed(995, 1000));
    assert.equal(edgeSpeed(1400, 1000), MAX_SPEED_PX);
    assert.equal(edgeSpeed(-400, 1000), -MAX_SPEED_PX);
  });
  test("just inside the zone still moves; a view too narrow never scrolls", () => {
    assert.equal(edgeSpeed(1000 - EDGE_ZONE_PX + 0.1, 1000), 1);
    assert.equal(edgeSpeed(0, 2 * EDGE_ZONE_PX), 0);
    assert.equal(edgeSpeed(Number.NaN, 1000), 0);
  });
});

describe("createEdgeScroll", () => {
  function setup() {
    const queue = [];
    const scrolled = [];
    let rereads = 0;
    const edge = createEdgeScroll({
      width: () => 1000,
      scrollBy: (px) => scrolled.push(px),
      onScroll: () => {
        rereads += 1;
      },
      frame: (run) => queue.push(run),
      cancel: () => queue.splice(0),
    });
    const step = () => queue.shift()?.();
    return { edge, queue, scrolled, step, rereads: () => rereads };
  }

  test("held at the edge it keeps scrolling each frame and re-reads the pointer", () => {
    const { edge, scrolled, step, rereads } = setup();
    edge.update(1100);
    step();
    step();
    step();
    assert.deepEqual(scrolled, [MAX_SPEED_PX, MAX_SPEED_PX, MAX_SPEED_PX]);
    assert.equal(rereads(), 3);
    assert.ok(edge.active());
  });

  test("back in the middle it stops; one loop however many moves", () => {
    const { edge, queue, scrolled, step } = setup();
    edge.update(990);
    edge.update(995);
    assert.equal(queue.length, 1);
    step();
    edge.update(500);
    step();
    assert.equal(scrolled.length, 1);
    assert.equal(queue.length, 0);
  });

  test("stop() ends it at once", () => {
    const { edge, queue, scrolled } = setup();
    edge.update(-50);
    edge.stop();
    assert.equal(queue.length, 0);
    assert.equal(scrolled.length, 0);
    assert.ok(!edge.active());
  });
});
