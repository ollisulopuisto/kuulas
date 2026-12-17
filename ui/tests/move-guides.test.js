// WP63 part 2 (owner, 2026-10-18): while a clip is dragged, the edges of speech on the other
// tracks are snap targets, a guide line fades in as a moved edge comes within 40 px of one, and a
// badge measures the pause between the speaker before and the moved clip's first word.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  activityEdges,
  activitySpans,
  gapBadge,
  guideLines,
  movedActivity,
  otherActivity,
  snapEdges,
} from "../move-guides.js";

const clip = (id, start, length, extra = {}) => ({ id, start, length, offset: 0, ...extra });

describe("activitySpans: where a clip sounds", () => {
  test("a clip with no silence sounds from edge to edge", () => {
    assert.deepEqual(activitySpans(clip("a", 100, 50)), [[100, 150]]);
  });

  test("Auto-Silence stretches (source frames) leave the speech between them", () => {
    // source 0..50 at timeline 100; silent source 0..10 and 40..50
    const c = clip("a", 100, 50, {
      auto_silence: [
        [0, 10],
        [40, 50],
      ],
    });
    assert.deepEqual(activitySpans(c), [[110, 140]]);
  });

  test("the track's gate (timeline frames) closes too, merged with Auto-Silence", () => {
    const c = clip("a", 100, 100, { auto_silence: [[0, 20]] });
    assert.deepEqual(
      activitySpans(c, [
        [110, 130],
        [180, 250],
      ]),
      [[130, 180]],
    );
  });

  test("a muted clip does not sound; an ungated clip sounds whole", () => {
    assert.deepEqual(activitySpans(clip("a", 0, 10, { muted: true })), []);
    assert.deepEqual(
      activitySpans(clip("a", 0, 10, { ungated: true, auto_silence: [[0, 5]] }), [[0, 5]]),
      [[0, 10]],
    );
  });
});

describe("the spans of the other clips and of the moved ones", () => {
  const project = {
    tracks: [
      { id: "A", gate: [[150, 200]], clips: [clip("a1", 100, 200)] },
      { id: "B", clips: [clip("b1", 400, 100, { auto_silence: [[0, 30]] })] },
    ],
  };

  test("otherActivity leaves the moved clips out and reads each track's gate", () => {
    assert.deepEqual(otherActivity(project, ["b1"]), [
      [100, 150],
      [200, 300],
    ]);
  });

  test("only speech tracks count: a music bed under everything is not a speaker", () => {
    const withMusic = {
      tracks: [...project.tracks, { id: "M", kind: "music", clips: [clip("m1", 0, 1000)] }],
    };
    assert.deepEqual(otherActivity(withMusic, ["b1"]), otherActivity(project, ["b1"]));
  });

  test("movedActivity is the moved clips' own speech before the move", () => {
    assert.deepEqual(movedActivity(project, ["b1"]), [[430, 500]]);
  });

  test("activityEdges are every start and end, sorted, once", () => {
    assert.deepEqual(
      activityEdges([
        [100, 150],
        [150, 300],
        [10, 20],
      ]),
      [10, 20, 100, 150, 300],
    );
  });
});

describe("snapEdges: any moved edge may snap, the nearest wins", () => {
  test("an inner speech edge snaps when the block's own edges are far", () => {
    // block 0..1000, its speech starts at 300; a target at 505 with delta 200 (300 -> 500)
    const got = snapEdges({ edges: [0, 300, 1000], delta: 200, targets: [505], zoom: 1 });
    assert.deepEqual(got, { delta: 205, at: 505 });
  });

  test("the nearest of several candidates wins, and nothing in range leaves the delta", () => {
    const got = snapEdges({ edges: [0, 100], delta: 0, targets: [3, 104], zoom: 1 });
    assert.deepEqual(got, { delta: 3, at: 3 });
    assert.deepEqual(snapEdges({ edges: [0], delta: 0, targets: [50], zoom: 1 }), {
      delta: 0,
      at: null,
    });
  });

  test("the radius is 8 px at the current zoom", () => {
    assert.equal(snapEdges({ edges: [0], delta: 0, targets: [80], zoom: 10 }).at, 80);
    assert.equal(snapEdges({ edges: [0], delta: 0, targets: [81], zoom: 10 }).at, null);
  });
});

describe("guideLines: shown only near a moved edge, stronger as it nears", () => {
  test("an edge more than 40 px from every moved edge draws nothing", () => {
    assert.deepEqual(guideLines({ moving: [0], edges: [41], zoom: 1 }), []);
  });

  test("strength rises as the distance shrinks; within the snap distance it is full", () => {
    const [far] = guideLines({ moving: [0], edges: [30], zoom: 1 });
    const [near] = guideLines({ moving: [0], edges: [10], zoom: 1 });
    const [snapped] = guideLines({ moving: [0], edges: [0], zoom: 1 });
    assert.ok(far.strength < near.strength);
    assert.equal(snapped.strength, 1);
    assert.equal(snapped.snapped, true);
    assert.equal(far.snapped, false);
  });

  test("distances are in pixels at the current zoom", () => {
    assert.equal(guideLines({ moving: [0], edges: [400], zoom: 10 }).length, 1);
    assert.equal(guideLines({ moving: [0], edges: [401], zoom: 10 }).length, 0);
  });
  // Owner 2026-12-17 ("vertical helper lines when moving clip are TOO MUCH"): with Auto-Silence
  // every pause is a speech edge, so a dragged clip lit a dozen lines at once.
  test("each moved edge shows only its nearest speech edge", () => {
    const lines = guideLines({ moving: [0], edges: [-30, -12, 5, 20, 35], zoom: 1 });
    assert.deepEqual(
      lines.map((line) => line.frame),
      [5],
    );
  });

  test("never more than two lines, the nearest ones", () => {
    const lines = guideLines({ moving: [0, 100, 200], edges: [3, 110, 220], zoom: 1 });
    assert.deepEqual(
      lines.map((line) => line.frame).sort((a, b) => a - b),
      [3, 110],
    );
  });

  test("two moved edges near the same speech edge give one line", () => {
    const lines = guideLines({ moving: [0, 10], edges: [5], zoom: 1 });
    assert.equal(lines.length, 1);
  });
});

describe("gapBadge: the pause before the moved speech", () => {
  const rate = 1000;

  test("measures from the last speech that ends before the moved speech starts", () => {
    const badge = gapBadge({
      moved: [[1420, 2000]],
      others: [
        [0, 900],
        [1000, 1000 + 0],
        [500, 1000],
      ],
      rate,
    });
    assert.deepEqual(badge.before, { from: 1000, to: 1420, seconds: 0.42 });
    assert.equal(badge.equal, false);
  });

  test("no speech before, or one overlapping the moved start, gives no badge", () => {
    assert.equal(gapBadge({ moved: [[100, 200]], others: [[300, 400]], rate }), null);
    assert.equal(gapBadge({ moved: [[100, 200]], others: [[50, 150]], rate }), null);
  });

  test("a pause longer than 10 s is not measured", () => {
    assert.equal(gapBadge({ moved: [[20000, 21000]], others: [[0, 9000]], rate }), null);
  });

  test("equal gaps: the moved speech sits exactly between the speech before and after", () => {
    const badge = gapBadge({
      moved: [[1500, 2000]],
      others: [
        [0, 1000],
        [2500, 3000],
      ],
      rate,
      tolerance: 2,
    });
    assert.equal(badge.equal, true);
    assert.deepEqual(badge.after, { from: 2000, to: 2500, seconds: 0.5 });
  });
});
