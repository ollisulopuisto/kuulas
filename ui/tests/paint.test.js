import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { clusterColumns, makeWaveformJob, paintWaveforms } from "../paint.js";
import { SILENT_WAVE_ALPHA } from "../silence-visuals.js";
import { TILE_PEAKS } from "../waveform.js";

function fakeContext() {
  const calls = [];
  const sets = [];
  const target = {};
  return {
    calls,
    sets,
    ctx: new Proxy(target, {
      get:
        (_t, name) =>
        (...args) =>
          calls.push([name, ...args]),
      set: (_t, name, value) => {
        sets.push([name, value]);
        return true;
      },
    }),
  };
}

const palette = [{ fill: "#123", ink: "#fff", wave: "#456", label: "#abc" }];
const job = (over = {}) => ({
  id: 1,
  width: 200,
  height: 100,
  ratio: 2,
  scroll: 0,
  zoom: 256,
  scrollY: 0,
  rulerHeight: 24,
  mode: "half",
  scale: "linear",
  gain: 1,
  palette,
  rows: [
    {
      top: 0,
      height: 48,
      paletteIndex: 0,
      clips: [{ id: "c1", media: "m1", start: 0, offset: 0, length: 100 * 256, muted: false }],
    },
  ],
  ...over,
});
const loud = () => {
  const tile = new Float32Array(TILE_PEAKS * 2);
  for (let i = 0; i < TILE_PEAKS; i += 1) {
    tile[2 * i] = -0.5;
    tile[2 * i + 1] = 0.5;
  }
  return tile;
};
const count = (calls, name) => calls.filter((c) => c[0] === name).length;
// One-pixel-wide rects are the bars; the other rect is the clip region.
const bars = (calls) => calls.filter((c) => c[0] === "rect" && c[3] === 1).length;

describe("painting waveforms (what the worker runs)", () => {
  test("a clip is a body plus one bar per pixel column, drawn from the tile", () => {
    const { ctx, calls } = fakeContext();
    const out = paintWaveforms(ctx, job(), () => loud());
    assert.deepEqual(out.missing, []);
    assert.equal(count(calls, "fillRect"), 1, "the clip body");
    assert.equal(bars(calls), 100, "100 px wide at 256 frames per pixel");
    assert.ok(count(calls, "fill") >= 1);
  });

  test("a tile that has not arrived is reported once, and its columns stay empty", () => {
    const { ctx, calls } = fakeContext();
    const asked = [];
    const out = paintWaveforms(ctx, job(), (media, level, tile) => {
      asked.push([media, level, tile]);
      return undefined;
    });
    assert.deepEqual(out.missing, [{ media: "m1", level: 256, tile: 0 }]);
    assert.equal(bars(calls), 0);
    assert.ok(asked.length > 0);
  });

  test("rows and clips outside the view are skipped (no tile is asked for)", () => {
    const { ctx, calls } = fakeContext();
    const far = job({
      scroll: 10_000_000,
      rows: [
        {
          top: 0,
          height: 48,
          paletteIndex: 0,
          clips: [{ id: "c", media: "m", start: 0, offset: 0, length: 5000, muted: false }],
        },
        {
          top: 5000,
          height: 48,
          paletteIndex: 0,
          clips: [
            { id: "d", media: "m", start: 10_000_000, offset: 0, length: 5000, muted: false },
          ],
        },
      ],
    });
    const out = paintWaveforms(ctx, far, () => {
      throw new Error("asked for a tile that is not on screen");
    });
    assert.deepEqual(out.missing, []);
    assert.equal(count(calls, "fillRect"), 0);
  });

  test("a clip from the other file of a pair takes the alternate body tone", () => {
    const { ctx, sets } = fakeContext();
    const zebra = job({
      palette: [{ fill: "#111111", fillAlt: "#222222", ink: "#fff", wave: "#456" }],
    });
    zebra.rows[0].clips[0].step = 1;
    paintWaveforms(ctx, zebra, () => loud());
    const fills = sets.filter((s) => s[0] === "fillStyle").map((s) => s[1]);
    assert.ok(fills.includes("#222222"));
    assert.ok(!fills.includes("#111111"));
  });

  test("clipping is one dot per cluster, not a recoloured column; a clean clip has none", () => {
    const hot = () => {
      const tile = new Float32Array(TILE_PEAKS * 2);
      for (let i = 0; i < TILE_PEAKS; i += 1) {
        tile[2 * i] = -1;
        tile[2 * i + 1] = 1;
      }
      return tile;
    };
    const { ctx, calls } = fakeContext();
    paintWaveforms(ctx, job({ clipping: "#ff0000" }), hot);
    assert.equal(count(calls, "fillRect"), 1, "only the body: no recoloured column, no cap");
    assert.equal(count(calls, "arc"), 2, "one dot (ring + dot) for the one cluster");
    const { ctx: clean, calls: none } = fakeContext();
    paintWaveforms(clean, job({ clipping: "#ff0000" }), () => loud());
    assert.equal(count(none, "fillRect"), 1);
    assert.equal(count(none, "arc"), 0);
  });

  test("the dot stays inside the lane and its ring matches an alternate-tone body", () => {
    const hot = () => {
      const tile = new Float32Array(TILE_PEAKS * 2);
      for (let i = 0; i < TILE_PEAKS; i += 1) {
        tile[2 * i] = -1;
        tile[2 * i + 1] = 1;
      }
      return tile;
    };
    const alt = { ...palette[0], fillAlt: "#789" };
    const j = job({ clipping: "#ff0000", palette: [alt] });
    j.rows[0].clips[0].step = 1;
    const { ctx, calls, sets } = fakeContext();
    paintWaveforms(ctx, j, hot);
    const laneTop = j.rulerHeight + j.rows[0].top;
    for (const [, , cy, radius] of calls.filter((c) => c[0] === "arc")) {
      assert.ok(cy - radius >= laneTop, "the dot is not cut by the lane or viewport top");
    }
    const ring = calls.findIndex((c) => c[0] === "arc");
    const fillsBeforeRing = sets.filter((x) => x[0] === "fillStyle").map((x) => x[1]);
    assert.ok(fillsBeforeRing.includes("#789"));
    assert.ok(ring >= 0);
  });

  test("clusterColumns merges runs closer than the gap", () => {
    const f = new Uint8Array(100);
    for (const i of [2, 3, 10, 60]) f[i] = 1;
    assert.deepEqual(clusterColumns(f, 24), [
      [2, 10],
      [60, 60],
    ]);
    assert.deepEqual(clusterColumns(new Uint8Array(5), 24), []);
  });

  test("a bus member's lane carries the bus band behind its clips", () => {
    const { ctx, calls, sets } = fakeContext();
    const banded = job();
    banded.rows[0].band = "#00ff0011";
    paintWaveforms(ctx, banded, () => loud());
    assert.equal(count(calls, "fillRect"), 2);
    assert.equal(sets.find((s) => s[0] === "fillStyle")[1], "#00ff0011");
  });

  test("makeWaveformJob marks no current-track highlight", () => {
    const state = {
      project: {
        rate: 48_000,
        media: [],
        buses: [],
        tracks: [
          { id: "t1", kind: "speech", clips: [] },
          { id: "t2", kind: "speech", clips: [] },
        ],
      },
      scroll: 0,
      zoom: 256,
      scrollY: 0,
      laneHeight: 48,
      focusTrack: "t2",
      waveformMode: "half",
      waveformScale: "linear",
    };
    const made = makeWaveformJob(state, { width: 100, height: 300, ratio: 1, id: 1 }, palette, {
      laneCurrent: "#123456",
    });
    assert.equal(
      made.rows.some((row) => "current" in row),
      false,
      "no highlight on the current track: the others are dimmed by the overlay (WP83)",
    );
    assert.deepEqual(
      made.rows.map((row) => row.band),
      ["", ""],
      "no bus, no band",
    );
    assert.equal("laneCurrent" in made, false);
  });

  // The silent-state language (docs/design/SILENCE-VISUALS.md): a silent stretch is a much
  // darker body carrying the same filled half-shape heavily dimmed; nothing is striped or
  // outlined (owner, 2026-11-20).
  test("nothing is striped or outlined over a silent run", () => {
    const { ctx, calls, sets } = fakeContext();
    const gated = job({ silentBody: "rgb(0 0 0 / 0.08)", silentHatch: "rgb(9 9 9 / 0.3)" });
    gated.rows[0].gate = [20, 60];
    paintWaveforms(ctx, gated, () => loud());
    assert.equal(count(calls, "stroke"), 0, "no stripes, no outline");
    assert.ok(!sets.some((s) => s[0] === "strokeStyle"), "the hatch colour is never set");
  });

  test("columns under a gate keep their shape as a dimmed filled ghost", () => {
    const { ctx, calls, sets } = fakeContext();
    const gated = job({ silentBody: "rgb(0 0 0 / 0.08)" });
    gated.rows[0].gate = [20, 60];
    paintWaveforms(ctx, gated, () => loud());
    const columns = calls.filter((c) => c[0] === "rect" && c[3] === 1).map((c) => c[1]);
    assert.equal(columns.length, 100, "every column is filled, sounding or ghost");
    const alphas = sets.filter((s) => s[0] === "globalAlpha").map((s) => s[1]);
    assert.ok(alphas.includes(SILENT_WAVE_ALPHA), `the ghost is dimmed: alphas ${alphas}`);
    // The body tone over the silent run only, in the silent-body colour.
    assert.ok(calls.some((c) => c[0] === "fillRect" && c[1] === 20 && c[3] === 40));
    assert.ok(sets.some((s) => s[0] === "fillStyle" && s[1] === "rgb(0 0 0 / 0.08)"));
  });

  test("a muted clip is the dimmed ghost everywhere (dimming is not a silence signal)", () => {
    const { ctx, calls, sets } = fakeContext();
    const muted = job();
    muted.rows[0].clips[0].muted = true;
    paintWaveforms(ctx, muted, () => loud());
    assert.equal(bars(calls), 100, "the ghost keeps every column's shape");
    assert.equal(count(calls, "stroke"), 0);
    const alphas = sets.filter((s) => s[0] === "globalAlpha").map((s) => s[1]);
    assert.ok(
      alphas.every((a) => a === 1 || a === SILENT_WAVE_ALPHA),
      `alphas ${alphas}`,
    );
    assert.ok(alphas.includes(SILENT_WAVE_ALPHA), "the ghost is dimmed");
  });

  test("a clip that keeps the mic open is filled under the gate", () => {
    const { ctx, calls } = fakeContext();
    const open = job();
    open.rows[0].gate = [0, 100];
    open.rows[0].clips[0].ungated = true;
    paintWaveforms(ctx, open, () => loud());
    assert.equal(bars(calls), 100);
    assert.equal(count(calls, "stroke"), 0);
  });

  test("the Auto-Silence preview: what would close is outlined in the preview colour", () => {
    const { ctx, calls, sets } = fakeContext();
    const shown = job({ previewColour: "#0aa" });
    shown.rows[0].preview = [50, 100];
    paintWaveforms(ctx, shown, () => loud());
    assert.equal(bars(calls), 50, "the first half sounds and stays filled");
    assert.equal(count(calls, "stroke"), 1);
    assert.ok(sets.some((s) => s[0] === "strokeStyle" && s[1] === "#0aa"));
  });

  test("an inactive row (outside the range scope) draws with the desaturated palette", () => {
    const { ctx, sets } = fakeContext();
    const grey = job({ paletteInactive: [{ fill: "#eeeeee", ink: "#555555", wave: "#666666" }] });
    grey.rows[0].inactive = true;
    paintWaveforms(ctx, grey, () => loud());
    const styles = sets.filter((s) => s[0] === "fillStyle").map((s) => s[1]);
    assert.ok(styles.includes("#eeeeee") && styles.includes("#666666"));
    assert.ok(!styles.includes("#123") && !styles.includes("#456"));
  });

  test("a clip whose media is missing draws no waveform and asks for no tile", () => {
    const { ctx, calls, sets } = fakeContext();
    const lost = job({ missingFill: "#fee" });
    lost.rows[0].clips[0].missing = true;
    const out = paintWaveforms(ctx, lost, () => {
      throw new Error("asked for a tile of missing media");
    });
    assert.deepEqual(out.missing, []);
    assert.equal(bars(calls), 0);
    assert.equal(count(calls, "stroke"), 0, "not an outline either: missing is not silent");
    assert.ok(sets.some((s) => s[0] === "fillStyle" && s[1] === "#fee"));
  });

  test("a gated column gets no clipping cap", () => {
    const hot = () => {
      const tile = new Float32Array(TILE_PEAKS * 2);
      for (let i = 0; i < TILE_PEAKS; i += 1) {
        tile[2 * i] = -1;
        tile[2 * i + 1] = 1;
      }
      return tile;
    };
    const { ctx, calls } = fakeContext();
    const gated = job({ clipping: "#f00" });
    gated.rows[0].gate = [0, 100];
    paintWaveforms(ctx, gated, () => hot());
    assert.equal(count(calls, "fillRect"), 1, "only the clip body");
  });

  test("makeWaveformJob carries each row's gate as merged pixel runs, unless hidden", () => {
    const state = {
      project: {
        rate: 48_000,
        media: [],
        buses: [],
        tracks: [
          {
            id: "t1",
            kind: "speech",
            clips: [],
            gate: [
              [2560, 5120],
              [5130, 7680],
            ],
          },
        ],
      },
      scroll: 0,
      zoom: 256,
      scrollY: 0,
      laneHeight: 48,
      waveformMode: "half",
      waveformScale: "linear",
    };
    const make = (over) =>
      makeWaveformJob({ ...state, ...over }, { width: 100, height: 300, ratio: 1, id: 1 }, palette);
    assert.deepEqual(make({}).rows[0].gate, [10, 30]);
    assert.deepEqual(make({ showGates: true }).rows[0].gate, [10, 30]);
    assert.deepEqual(make({ showGates: false }).rows[0].gate, []);
  });

  test("a row's scale follows its track's role: speech dB-shaped, music linear (auto)", () => {
    const kinds = ["speech", "music"];
    const project = {
      rate: 48_000,
      media: [],
      buses: [],
      tracks: kinds.map((kind, i) => ({ id: `t${i}`, kind, clips: [] })),
    };
    const state = {
      project,
      scroll: 0,
      zoom: 256,
      scrollY: 0,
      laneHeight: 48,
      waveformMode: "half",
      waveformScale: "auto",
    };
    const make = (over) =>
      makeWaveformJob({ ...state, ...over }, { width: 100, height: 300, ratio: 1, id: 1 }, palette);
    assert.deepEqual(
      make({}).rows.map((row) => row.scale),
      ["db", "linear"],
    );
    // Changing the role changes the very next job (no cache keyed without the kind).
    const flipped = {
      ...project,
      tracks: project.tracks.map((t) => (t.id === "t0" ? { ...t, kind: "music" } : t)),
    };
    assert.equal(make({ project: flipped }).rows[0].scale, "linear");
    // A forced scale wins for every role.
    assert.deepEqual(
      make({ waveformScale: "linear" }).rows.map((row) => row.scale),
      ["linear", "linear"],
    );
  });

  test("the painter uses the row's scale: a dB row draws a taller bar than a linear one", () => {
    const quiet = () => {
      const tile = new Float32Array(TILE_PEAKS * 2);
      for (let i = 0; i < TILE_PEAKS; i += 1) {
        tile[2 * i] = -0.05;
        tile[2 * i + 1] = 0.05;
      }
      return tile;
    };
    const height = (scale) => {
      const { ctx, calls } = fakeContext();
      const j = job();
      j.rows[0].scale = scale;
      paintWaveforms(ctx, j, () => quiet());
      return Math.max(...calls.filter((c) => c[0] === "rect" && c[3] === 1).map((c) => c[4]));
    };
    assert.ok(height("db") > height("linear") * 2);
  });

  test("the canvas is scaled for the device and cleared first", () => {
    const { ctx, calls } = fakeContext();
    paintWaveforms(ctx, job(), () => loud());
    assert.deepEqual(calls[0], ["setTransform", 2, 0, 0, 2, 0, 0]);
    assert.equal(calls[1][0], "clearRect");
  });

  test("makeWaveformJob carries the silent states: ungated, missing, preview, inactive", () => {
    const project = {
      rate: 48_000,
      media: [],
      buses: [],
      tracks: [
        {
          id: "t1",
          kind: "speech",
          clips: [
            { id: "a", media: "m1", start: 0, offset: 0, length: 2560, ungated: true },
            { id: "b", media: "gone", start: 2560, offset: 0, length: 2560 },
          ],
        },
        { id: "t2", kind: "speech", clips: [] },
      ],
    };
    const state = {
      project,
      scroll: 0,
      zoom: 256,
      scrollY: 0,
      laneHeight: 48,
      waveformMode: "half",
      waveformScale: "linear",
      missingMedia: new Set(["gone"]),
      silencePreview: new Map([["t1", [[0, 2560]]]]),
    };
    const made = makeWaveformJob(state, { width: 100, height: 300, ratio: 1, id: 1 }, palette, {
      silentBody: "rgb(0 0 0 / 0.06)",
      preview: "#0aa",
      missingFill: "#fee",
      inactive: new Set(["t2"]),
      paletteInactive: [{ fill: "#eee", ink: "#555", wave: "#666" }],
    });
    const [a, b] = made.rows[0].clips;
    assert.equal(a.ungated, true);
    assert.equal("missing" in a, false);
    assert.equal(b.missing, true);
    assert.equal("ungated" in b, false);
    assert.deepEqual(made.rows[0].preview, [0, 10]);
    assert.equal("preview" in made.rows[1], false);
    assert.equal("inactive" in made.rows[0], false);
    assert.equal(made.rows[1].inactive, true);
    assert.equal(made.silentBody, "rgb(0 0 0 / 0.06)");
    assert.equal(made.previewColour, "#0aa");
    assert.equal(made.missingFill, "#fee");
    assert.equal(made.paletteInactive.length, 1);
    assert.doesNotThrow(() => structuredClone(made));
  });

  test("makeWaveformJob keeps only what is on screen, as plain data", () => {
    const project = {
      buses: [],
      tracks: [
        {
          id: "t1",
          kind: "speech",
          clips: [
            { id: "c1", media: "m", start: 0, offset: 0, length: 1000, muted: false, gain_db: 0 },
          ],
        },
        { id: "t2", kind: "music", clips: [] },
      ],
    };
    const state = {
      project,
      scroll: 0,
      zoom: 10,
      scrollY: 0,
      laneHeight: 48,
      waveformMode: "half",
      waveformScale: "linear",
      waveformGain: 1,
    };
    const made = makeWaveformJob(state, { width: 400, height: 300, ratio: 1, id: 7 }, palette);
    assert.equal(made.id, 7);
    assert.equal(made.rows.length, 2);
    assert.deepEqual(Object.keys(made.rows[0].clips[0]).sort(), [
      "id",
      "length",
      "media",
      "muted",
      "offset",
      "start",
      "step",
    ]);
    assert.doesNotThrow(() => structuredClone(made));
  });
});
