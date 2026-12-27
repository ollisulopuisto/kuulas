import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  audibleSegments,
  overviewCandidateRuns,
  overviewMarks,
  overviewRuns,
  showsCandidates,
} from "../overview-segments.js";

const clip = (start, length, extra = {}) => ({ id: `c${start}`, start, length, ...extra });

describe("audibleSegments", () => {
  test("the same track is worked out once, however often the strip is redrawn", () => {
    let read = 0;
    const counted = {
      get start() {
        read++;
        return 0;
      },
      length: 100,
    };
    const track = { clips: [counted] };
    const first = audibleSegments(track);
    const once = read;
    assert.equal(audibleSegments(track), first);
    assert.equal(read, once);
    // Another preview, or an edit (a new track object), is worked out again.
    assert.deepEqual(audibleSegments(track, [[0, 40]]), [[40, 100]]);
    assert.deepEqual(audibleSegments({ ...track, mute: true }), []);
  });
  test("clips merge, gaps between clips stay", () => {
    const track = { clips: [clip(100, 100), clip(0, 100), clip(300, 50)] };
    assert.deepEqual(audibleSegments(track), [
      [0, 200],
      [300, 350],
    ]);
  });
  test("a muted clip and a muted track are gaps", () => {
    assert.deepEqual(audibleSegments({ clips: [clip(0, 100, { muted: true }), clip(100, 50)] }), [
      [100, 150],
    ]);
    assert.deepEqual(audibleSegments({ mute: true, clips: [clip(0, 100)] }), []);
  });
  test("gate ranges are cut out, except under a clip that keeps the mic open", () => {
    const track = { gate: [[40, 60]], clips: [clip(0, 100)] };
    assert.deepEqual(audibleSegments(track), [
      [0, 40],
      [60, 100],
    ]);
    const open = { gate: [[40, 60]], clips: [clip(0, 100, { ungated: true })] };
    assert.deepEqual(audibleSegments(open), [[0, 100]]);
  });
  test("clip Auto-Silence is mapped from source frames into the overview", () => {
    const track = {
      clips: [clip(100, 100, { offset: 500, auto_silence: [[520, 540]] })],
    };
    assert.deepEqual(audibleSegments(track), [
      [100, 120],
      [140, 200],
    ]);
  });
  test("one clip's Auto-Silence does not hide overlapping audio on the same track", () => {
    const track = {
      clips: [clip(100, 100, { auto_silence: [[120, 140]] }), clip(100, 100, { id: "overlap" })],
    };
    assert.deepEqual(audibleSegments(track), [[100, 200]]);
  });
  test("preview ranges are cut out too", () => {
    const track = { gate: [[0, 10]], clips: [clip(0, 100)] };
    assert.deepEqual(audibleSegments(track, [[50, 100]]), [[10, 50]]);
  });
});

describe("overviewRuns", () => {
  test("pixels, minimum one pixel wide, gaps under a pixel merge", () => {
    // 1000 frames over 100 px: 10 frames per pixel
    const runs = overviewRuns(
      [
        [0, 2],
        [5, 100],
        [300, 400],
      ],
      1000,
      100,
    );
    assert.deepEqual(runs, [0, 10, 30, 40]);
  });
  test("short speech still shows", () => {
    assert.deepEqual(overviewRuns([[500, 501]], 1000, 100), [50, 51]);
  });
});

describe("overviewCandidateRuns", () => {
  const open = (...spans) => ({ id: "c", state: "open", spans });

  test("a candidate is as wide as it is, but never too narrow to be hatched", () => {
    assert.deepEqual(overviewCandidateRuns([open([500, 700])], 1000, 100), [50, 70]);
    assert.deepEqual(overviewCandidateRuns([open([500, 501])], 1000, 100), [46.5, 53.5]);
  });
  test("near ones join, so a crowd is one hatched stretch", () => {
    const rows = [open([500, 510]), open([540, 550]), open([100, 110], [800, 810])];
    assert.deepEqual(overviewCandidateRuns(rows, 1000, 100), [7, 14, 47, 58, 77, 84]);
  });
  test("it stays on the map, and only open candidates show", () => {
    const rows = [
      open([-20, 1]),
      open([995, 1020]),
      open([1200, 1300]),
      { id: "kept", state: "kept", spans: [[400, 600]] },
    ];
    assert.deepEqual(overviewCandidateRuns(rows, 1000, 100), [0, 7, 93, 100]);
    assert.deepEqual(overviewCandidateRuns(null, 1000, 100), []);
    assert.deepEqual(overviewCandidateRuns(rows, 0, 100), []);
  });
  test("they show only while the Candidates tab is open in the side panel", () => {
    assert.equal(showsCandidates({ sidebarTab: "candidates" }), true);
    assert.equal(showsCandidates({ sidebarTab: "candidates", sidebarShown: false }), false);
    assert.equal(showsCandidates({ sidebarTab: "inspector" }), false);
  });
});
