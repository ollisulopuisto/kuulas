// Help > Record a performance report…: reopening the dialog while a recording runs must not
// start a second polling chain. Before, each reopen added one more GET /api/profile every
// 500 ms until the recording ended.
import assert from "node:assert/strict";
import { mock, test } from "node:test";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.className = "";
    this.textContent = "";
    this.open = false;
    this.classList = { add: () => {} };
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  setAttribute() {}
  addEventListener(type, fn) {
    this.listeners = { ...this.listeners, [type]: fn };
  }
  querySelectorAll() {
    return [];
  }
  querySelector() {
    return null;
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
  }
  focus() {}
}

globalThis.document = {
  createElement: (tag) => new FakeNode(tag),
  body: new FakeNode("body"),
};

const { createPerfDialog } = await import("../perf-dialog.js");

test("opening the dialog again while recording keeps one poll going", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let calls = 0;
    const api = {
      getProfile: async () => {
        calls += 1;
        return { state: "running", seconds: 60, elapsed: 1 };
      },
    };
    const dialog = createPerfDialog({ api, t: (key) => key, notify: () => {} });
    await dialog.open();
    for (let i = 0; i < 5; i += 1) await dialog.open(); // closed and opened again
    const settle = async () => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
    await settle();
    const before = calls;
    for (let i = 0; i < 4; i += 1) {
      mock.timers.tick(500);
      await settle();
    }
    assert.equal(calls - before, 4, `${calls - before} polls in 4 ticks`);
  } finally {
    mock.timers.reset();
  }
});

// Owner, 2026-12-14: "can't really do any editing while the perf cap modal is open". Start
// closes the dialog; the recording runs on, and a toast says when the report is saved.
test("Start closes the dialog and the report still ends in a toast", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let state = { state: "running", seconds: 30, elapsed: 0 };
    const api = {
      getProfile: async () => state,
      startProfile: async () => state,
    };
    const toasts = [];
    const dialog = createPerfDialog({
      api,
      t: (key) => key,
      notify: (text, kind) => toasts.push([text, kind]),
    });
    state = { state: "idle" };
    await dialog.open();
    assert.equal(dialog.element.open, true);
    state = { state: "running", seconds: 30, elapsed: 0 };
    const start = dialog.element.children
      .find((n) => n.className === "cheatsheet-footer")
      .children.find((b) => b.textContent === "ui.perf.start");
    start.listeners.click();
    for (let j = 0; j < 5; j += 1) await Promise.resolve();
    assert.equal(dialog.element.open, false, "the dialog is out of the way");
    assert.deepEqual(toasts, [["ui.perf.started", "ok"]]);
    state = { state: "done", report: "/Users/x/Library/Logs/Kuulas/performance-1.txt", samples: 9 };
    for (let i = 0; i < 3; i += 1) {
      mock.timers.tick(500);
      for (let j = 0; j < 5; j += 1) await Promise.resolve();
    }
    assert.deepEqual(toasts.at(-1), ["ui.perf.toast_done", "ok"]);
  } finally {
    mock.timers.reset();
  }
});
