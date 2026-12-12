// The Mod+K palette drawn into a small stand-in for the DOM: Enter twice on a repeatable
// command (zoom in) runs it twice and leaves the palette open; a normal command closes it.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createPalette, paletteRows } from "../palette.js";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.hidden = false;
    this.isConnected = true;
    this.id = "";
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
  querySelector() {
    return null;
  }
}

function press(node, key) {
  for (const fn of node.listeners.keydown ?? []) {
    fn({ key, preventDefault() {}, stopPropagation() {} });
  }
}

const ENTRIES = [
  { id: "view.zoom_in", labelKey: "cmd.zoom_in", raw: ["Mod+="] },
  { id: "edit.split", labelKey: "cmd.split", raw: ["B"] },
];

function build({ entries = ENTRIES, trackRecent = false } = {}) {
  globalThis.document = {
    createElement: (tag) => new FakeNode(tag),
    activeElement: null,
    body: new FakeNode("body"),
  };
  const registry = {
    has: () => true,
    can: () => true,
    status: () => "ready",
    hintKey: () => null,
  };
  const ran = [];
  const recent = [];

  const names = { "cmd.zoom_in": "Zoom in", "cmd.split": "Split" };
  const palette = createPalette({
    t: (key) => key,
    getRows: (query) =>
      paletteRows({
        entries,
        registry,
        state: {},
        query,
        recent,
        label: (key) => names[key] ?? key,
        format: (raw) => raw,
        platform: "other",
      }),
    run(id) {
      ran.push(id);
      if (trackRecent) recent.unshift(id);
      return true;
    },
  });
  const input = palette.element.children[0];
  return { palette, input, ran };
}

describe("palette: repeatable commands", () => {
  test("rows carry the repeatable flag", () => {
    const { palette } = build();
    palette.open();
    const rows = paletteRows({
      entries: ENTRIES,
      registry: { has: () => true, can: () => true, status: () => "ready", hintKey: () => null },
      state: {},
      label: (key) => key,
      format: (raw) => raw,
      platform: "other",
    });
    assert.equal(rows.find((row) => row.id === "view.zoom_in").repeatable, true);
    assert.equal(rows.find((row) => row.id === "edit.split").repeatable, undefined);
  });

  test("Enter twice on zoom in runs it twice and the palette stays open", () => {
    const { palette, input, ran } = build();
    palette.open();
    input.value = "zoom in";
    for (const fn of input.listeners.input) fn();
    press(input, "Enter");
    press(input, "Enter");
    assert.deepEqual(ran, ["view.zoom_in", "view.zoom_in"]);
    assert.equal(palette.isOpen(), true);
  });

  test("a normal command closes the palette", () => {
    const { palette, input, ran } = build();
    palette.open();
    input.value = "split";
    for (const fn of input.listeners.input) fn();
    press(input, "Enter");
    assert.deepEqual(ran, ["edit.split"]);
    assert.equal(palette.isOpen(), false);
  });

  test("empty query: the selection follows the command into Recent, so Enter repeats it", () => {
    // Split is listed first, zoom in second. Select zoom in, run it: it moves to the top
    // of Recent, and the old row number now points at Split (an edit). Enter must still
    // run zoom in.
    const entries = [ENTRIES[1], ENTRIES[0]];
    const { palette, input, ran } = build({ entries, trackRecent: true });
    palette.open();
    press(input, "ArrowDown");
    press(input, "Enter");
    press(input, "Enter");
    press(input, "Enter");
    assert.deepEqual(ran, ["view.zoom_in", "view.zoom_in", "view.zoom_in"]);
    assert.equal(palette.isOpen(), true);
  });

  test("typing a new query resets the selection to the first match", () => {
    const { palette, input, ran } = build({ trackRecent: true });
    palette.open();
    press(input, "ArrowDown");
    input.value = "split";
    for (const fn of input.listeners.input) fn();
    press(input, "Enter");
    assert.deepEqual(ran, ["edit.split"]);
  });
});

describe("palette: Option+digit picks a row", () => {
  const ROWS = ["a", "b", "c", "d"].map((id) => ({
    id: `cmd.${id}`,
    labelKey: `cmd.${id}`,
    raw: [],
  }));
  const keyEvent = (init) => ({
    key: "@",
    preventDefault() {
      this.prevented = true;
    },
    stopPropagation() {
      this.stopped = true;
    },
    ...init,
  });
  const send = (node, event) => {
    for (const fn of node.listeners.keydown ?? []) fn(event);
    return event;
  };

  test("positionDigit reads the key position, not the typed character", async () => {
    const { positionDigit } = await import("../palette.js");
    assert.equal(positionDigit({ altKey: true, code: "Digit2", key: "@" }), 2);
    assert.equal(positionDigit({ altKey: true, code: "Digit9", key: "\u00ab" }), 9);
    assert.equal(positionDigit({ altKey: true, key: "2" }), null);
    assert.equal(positionDigit({ altKey: true, code: "Digit1" }), null);
    assert.equal(positionDigit({ altKey: true, code: "Digit0" }), null);
    assert.equal(positionDigit({ altKey: false, code: "Digit2" }), null);
    assert.equal(positionDigit({ altKey: true, metaKey: true, code: "Digit1" }), null);
    assert.equal(positionDigit({ altKey: true, ctrlKey: true, code: "Digit2" }), null);
    assert.equal(positionDigit({ altKey: true, shiftKey: true, code: "Digit2" }), null);
  });

  test("Option+3 runs the third row and the field never sees the key", () => {
    const { palette, input, ran } = build({ entries: ROWS });
    palette.open();
    const event = send(input, keyEvent({ altKey: true, code: "Digit3" }));
    assert.deepEqual(ran, ["cmd.c"]);
    assert.equal(event.prevented, true);
    assert.equal(event.stopped, true);
    assert.equal(palette.isOpen(), false);
  });

  test("a row that does not exist is swallowed, nothing runs, the palette stays open", () => {
    const { palette, input, ran } = build({ entries: ROWS });
    palette.open();
    const event = send(input, keyEvent({ altKey: true, code: "Digit9" }));
    assert.deepEqual(ran, []);
    assert.equal(event.prevented, true);
    assert.equal(palette.isOpen(), true);
  });

  test("Alt+Cmd+1 and Alt+0 are left alone for the global keymap", () => {
    const { palette, input, ran } = build({ entries: ROWS });
    palette.open();
    const one = send(input, keyEvent({ altKey: true, metaKey: true, code: "Digit1" }));
    const zero = send(input, keyEvent({ altKey: true, code: "Digit0" }));
    assert.deepEqual(ran, []);
    assert.notEqual(one.prevented, true);
    assert.notEqual(zero.prevented, true);
  });

  test("rows 2 to 9 carry an Option+digit pill, row 1 none", () => {
    const { palette } = build({ entries: ROWS });
    palette.open();
    const list = palette.element.children[1];
    const pills = list.children.map(
      (li) => li.children.find((node) => node.className === "palette-pos")?.textContent ?? null,
    );
    assert.deepEqual(pills, [null, "\u23252", "\u23253", "\u23254"]);
  });
});

describe("the palette's icons", () => {
  test("every row starts with its command's icon; a group icon is marked as such", () => {
    const { palette } = build({
      entries: [
        { id: "view.zoom_in", labelKey: "cmd.zoom_in", raw: ["Mod+="] },
        { id: "export.mix_flac", labelKey: "cmd.flac", raw: [] },
      ],
    });
    palette.open();
    const list = palette.element.children[1];
    const icons = list.children.map((li) => li.children[0]);
    assert.deepEqual(
      icons.map((node) => [node.className, node.dataset.icon, node.dataset.own]),
      [
        ["cmd-icon", "zoomin", "true"],
        ["cmd-icon", "export", "false"],
      ],
    );
    assert.equal(icons[0].attrs["aria-hidden"], "true");
  });
});
