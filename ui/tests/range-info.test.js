import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pasteRangeNotice, rangeInfo, rangeLine, rangeShort } from "../range-info.js";

test("marked paste target is visible only when the clipboard can be pasted", () => {
  const t = (key, values) => `${key} ${values.start} ${values.end}`;
  const format = (frame) => `T${frame}`;
  assert.equal(
    pasteRangeNotice(
      { project: {}, clipboard: [{ id: "e" }], inPoint: 12, outPoint: 20 },
      1,
      format,
      t,
    ),
    "ui.edit.paste_marked T12 T20",
  );
  assert.equal(
    pasteRangeNotice({ project: {}, clipboard: [], inPoint: 12, outPoint: 20 }, 1, format, t),
    null,
  );
  assert.equal(
    pasteRangeNotice(
      { project: {}, clipboard: [{ id: "e" }], inPoint: 12, outPoint: null },
      1,
      format,
      t,
    ),
    null,
  );
});

const project = {
  tracks: [
    {
      clips: [
        { id: "a", start: 100, length: 50 },
        { id: "b", start: 400, length: 100 },
      ],
    },
  ],
};
const none = { inPoint: null, outPoint: null, selection: new Set(), project, rate: 1000 };

describe("rangeInfo", () => {
  test("nothing set, nothing to show", () => {
    assert.equal(rangeInfo(none), null);
    assert.equal(rangeInfo({ project, rate: 1000 }), null);
  });
  test("both marks give a range", () => {
    assert.deepEqual(rangeInfo({ ...none, inPoint: 10, outPoint: 60 }), {
      source: "marks",
      start: 10,
      end: 60,
      length: 50,
    });
  });
  test("one mark shows only that mark", () => {
    assert.deepEqual(rangeInfo({ ...none, inPoint: 10 }), {
      source: "marks",
      start: 10,
      end: null,
      length: null,
    });
    assert.deepEqual(rangeInfo({ ...none, outPoint: 70 }), {
      source: "marks",
      start: null,
      end: 70,
      length: null,
    });
  });
  test("a selection spans its clips", () => {
    assert.deepEqual(rangeInfo({ ...none, selection: new Set(["a", "b"]) }), {
      source: "selection",
      start: 100,
      end: 500,
      length: 400,
    });
  });
  test("complete marks win over a selection", () => {
    const info = rangeInfo({ ...none, inPoint: 0, outPoint: 20, selection: new Set(["a"]) });
    assert.equal(info.source, "marks");
  });
  test("a lone mark does not hide a selection; reversed marks fall back to it", () => {
    assert.equal(rangeInfo({ ...none, inPoint: 5, selection: new Set(["a"]) }).source, "selection");
    const rev = rangeInfo({ ...none, inPoint: 90, outPoint: 20, selection: new Set(["a"]) });
    assert.equal(rev.source, "selection");
  });
  test("reversed marks without a selection give no length", () => {
    const info = rangeInfo({ ...none, inPoint: 90, outPoint: 20 });
    assert.equal(info.length, null);
  });
  test("a selection of unknown clips is nothing", () => {
    assert.equal(rangeInfo({ ...none, selection: new Set(["zzz"]) }), null);
  });
});

describe("rangeShort (the status bar text)", () => {
  const tr = (key, values = {}) =>
    key === "ui.zoom.s" ? `${values.value} s` : `${key}${values.count ?? ""}`;
  const short = (ids, rate) =>
    rangeShort(
      { ...none, selection: new Set(ids) },
      rate,
      (v, { digits }) => v.toFixed(digits),
      tr,
    );

  test("nothing selected, nothing to say", () => {
    assert.equal(short([], 1000), null);
  });
  test("how many clips and how long together, in seconds", () => {
    assert.equal(short(["a"], 10), "ui.range.clips_one · 5.0 s");
    assert.equal(short(["a", "b"], 10), "ui.range.clips_many2 · 15.0 s");
  });
  test("a minute or more reads as a clock", () => {
    assert.equal(short(["b"], 1), "ui.range.clips_one · 1:40");
    assert.equal(short(["b"], 100 / 3725), "ui.range.clips_one · 1:02:05");
    assert.equal(short(["b"], 100 / 59.97), "ui.range.clips_one · 1:00");
  });
});

describe("rangeLine (its tooltip, with the times)", () => {
  const fmt = (frame, rate) => `T${frame / rate}`;
  const tr = (key, values = {}) => `${key}${values.count ?? ""}`;
  const line = (extra) => rangeLine({ ...none, ...extra }, 1000, fmt, tr);
  const clipsText = "ui.range.clips_one · T0.1-T0.15 · ui.range.length T0.05";

  test("nothing set, nothing to say", () => {
    assert.equal(line({}), null);
  });
  test("marks alone say nothing: the corner shows them", () => {
    assert.equal(line({ inPoint: 1000, outPoint: 3000 }), null);
    assert.equal(line({ inPoint: 1000 }), null);
  });
  test("a selection reads as clips: count, start-end, length", () => {
    assert.equal(
      line({ selection: new Set(["a", "b"]) }),
      "ui.range.clips_many2 · T0.1-T0.5 · ui.range.length T0.15",
    );
    assert.equal(line({ selection: new Set(["a"]) }), clipsText);
  });
  test("marks and a different selection: the marks are not repeated", () => {
    assert.equal(line({ inPoint: 0, outPoint: 1000, selection: new Set(["a"]) }), clipsText);
  });
  test("marks that say the same as the selection leave only the count", () => {
    assert.equal(
      line({ inPoint: 100, outPoint: 150, selection: new Set(["a"]) }),
      "ui.range.clips_one",
    );
  });
  test("a lone mark does not hide the selection", () => {
    assert.equal(line({ inPoint: 5, selection: new Set(["a"]) }), clipsText);
  });
});
