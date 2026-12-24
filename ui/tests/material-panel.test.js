// The Material tab drawn into a tiny stand-in for the DOM: what rows show and what a click
// reports. How it looks is for a screen.
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.attrs = {};
    this.listeners = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.title = "";
    this.disabled = false;
    this.type = "";
    this.placeholder = "";
    this.style = {};
  }

  append(...nodes) {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.children = nodes;
  }

  setAttribute(name, value) {
    this.attrs[name] = value;
  }

  addEventListener(type, fn) {
    this.listeners[type] = [...(this.listeners[type] ?? []), fn];
  }

  focus() {}

  click() {
    for (const fn of this.listeners.click ?? []) fn({});
  }

  all() {
    return this.children.flatMap((child) =>
      child instanceof FakeNode ? [child, ...child.all()] : [],
    );
  }
}

globalThis.document = { createElement: (tag) => new FakeNode(tag) };

const { createMaterialPanel } = await import("../material-panel.js");

const row = (id, state, extra = {}) => ({
  id,
  name: `file ${id}`,
  state,
  seconds: 100,
  used_s: state === "unused" ? 0 : 100,
  cut_s: 0,
  unused_s: state === "unused" ? 100 : 0,
  missing: false,
  recorded: false,
  ...extra,
});

let calls;
let panel;
let root;

beforeEach(() => {
  calls = [];
  root = new FakeNode("section");
  const record =
    (name) =>
    (...args) =>
      calls.push([name, ...args]);
  panel = createMaterialPanel({
    root,
    actions: {
      filter: record("filter"),
      text: record("text"),
      copy: record("copy"),
      place: record("place"),
      restore: record("restore"),
      retry: record("retry"),
      import: record("import"),
    },
  });
});

const state = (extra = {}) => ({
  material: { status: "ok", rows: [row("a", "used"), row("b", "unused")] },
  materialFilter: "all",
  materialText: "",
  ...extra,
});
const byAction = (action) => root.all().filter((node) => node.dataset.action === action);

describe("the Material tab", () => {
  test("one row per recording shown by the filter", () => {
    panel.update(state());
    assert.equal(byAction("copy").length, 2);
    panel.update(state({ materialFilter: "unused" }));
    assert.equal(byAction("copy").length, 1);
    assert.equal(byAction("copy")[0].dataset.id, "b");
  });

  test("a row's two buttons report its id", () => {
    panel.update(state());
    byAction("copy")[0].click();
    byAction("place")[1].click();
    assert.deepEqual(calls, [
      ["copy", "a"],
      ["place", "b"],
    ]);
  });

  test("a filter button reports the filter and shows which one is on", () => {
    panel.update(state({ materialFilter: "timeline" }));
    const filters = byAction("filter");
    assert.equal(filters.length, 4);
    assert.equal(filters.find((n) => n.dataset.id === "timeline").attrs["aria-pressed"], "true");
    filters.find((n) => n.dataset.id === "takes").click();
    assert.deepEqual(calls, [["filter", "takes"]]);
  });

  test("a take is put back whole, with one button for all its microphones", () => {
    const mic = (id) => row(id, "unused", { recorded: true, take: "Take 1", take_at_s: 80 });
    panel.update(
      state({ material: { status: "ok", rows: [mic("a"), mic("b"), row("c", "unused")] } }),
    );
    assert.equal(byAction("restore").length, 1);
    assert.equal(byAction("copy").length, 3);
    byAction("restore")[0].click();
    assert.deepEqual(calls, [["restore", "Take 1", 80]]);
  });

  test("a take the project has no recording from can only be put back", () => {
    const loose = row("take:Take 2", "unused", { take: "Take 2", take_at_s: 0, loose: true });
    panel.update(state({ material: { status: "ok", rows: [loose] } }));
    assert.equal(byAction("restore").length, 1);
    assert.equal(byAction("copy").length + byAction("place").length, 0);
  });

  test("a missing file is marked and cannot be placed", () => {
    panel.update(
      state({ material: { status: "ok", rows: [row("a", "used", { missing: true })] } }),
    );
    assert.equal(byAction("place")[0].disabled, true);
    assert.equal(byAction("copy")[0].disabled, true);
  });

  const says = (key) => root.all().some((node) => node.textContent.startsWith(key));

  test("each reason for an empty list has its own text and its own way out", () => {
    const rows = [row("a", "used")];
    const material = { status: "ok", rows };
    const cases = [
      [{ material: null }, "ui.material.loading", null],
      [{ material: null, materialFailed: true }, "ui.material.failed", ["retry"]],
      [{ material: { status: "ok", rows: [] } }, "ui.material.empty", ["import"]],
      [{ material, materialText: "zzz" }, "ui.material.no_match", ["text", ""]],
      [{ material, materialFilter: "unused" }, "ui.material.none.unused", ["filter", "all"]],
      [{ material, materialFilter: "takes" }, "ui.material.none.takes", ["filter", "all"]],
      [
        { material: { status: "ok", rows: [row("b", "unused")] }, materialFilter: "timeline" },
        "ui.material.none.timeline",
        ["filter", "all"],
      ],
      // With both on, the search is the reason named.
      [
        { material, materialFilter: "unused", materialText: "zzz" },
        "ui.material.no_match",
        ["text", ""],
      ],
    ];
    const texts = new Set(cases.map(([, key]) => key));
    for (const [extra, key, call] of cases) {
      panel.update(state(extra));
      for (const other of texts) assert.equal(says(other), other === key, `${key}: ${other}`);
      calls.length = 0;
      const ways = byAction("way-out");
      assert.equal(ways.length, call ? 1 : 0, key);
      ways[0]?.click();
      assert.deepEqual(calls, call ? [call] : [], key);
    }
  });

  test("a list that could not be read again stays, and says so", () => {
    panel.update(state({ materialFailed: true }));
    assert.equal(byAction("copy").length, 2);
    assert.ok(says("ui.material.failed"));
    byAction("way-out")[0].click();
    assert.deepEqual(calls, [["retry"]]);
    panel.update(state());
    assert.ok(!says("ui.material.failed"));
  });
});
