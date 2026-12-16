// Owner, 2026-12-16: the waveforms vanished after switching to another app and back, and came
// back only on a zoom. WebKit may drop the contents of the worker's OffscreenCanvas while the
// window is hidden or covered; the timeline skips a draw whose job has not changed, so nothing
// painted it again. Coming back to the window must force one repaint.
import assert from "node:assert/strict";
import { test } from "node:test";
import { onWindowReturn } from "../wave-revive.js";

function target() {
  const handlers = new Map();
  return {
    handlers,
    addEventListener(type, fn) {
      handlers.set(type, fn);
    },
    removeEventListener(type) {
      handlers.delete(type);
    },
    fire(type) {
      handlers.get(type)?.();
    },
  };
}

test("focus, pageshow and becoming visible each ask for one repaint", () => {
  const win = target();
  const doc = target();
  doc.visibilityState = "visible";
  let calls = 0;
  onWindowReturn(win, doc, () => {
    calls += 1;
  });
  win.fire("focus");
  win.fire("pageshow");
  doc.fire("visibilitychange");
  assert.equal(calls, 3);
});

test("becoming hidden asks for nothing", () => {
  const win = target();
  const doc = target();
  doc.visibilityState = "hidden";
  let calls = 0;
  onWindowReturn(win, doc, () => {
    calls += 1;
  });
  doc.fire("visibilitychange");
  assert.equal(calls, 0);
});

test("the returned function removes every listener", () => {
  const win = target();
  const doc = target();
  const stop = onWindowReturn(win, doc, () => {});
  stop();
  assert.equal(win.handlers.size, 0);
  assert.equal(doc.handlers.size, 0);
});

test("the timeline forces a waveform repaint when the window comes back", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../timeline.js", import.meta.url), "utf8");
  assert.match(
    src,
    /onWindowReturn\(window, document, \(\) => \{\s*lastWaveKey = "";\s*requestWaveforms\(\);/,
  );
});
