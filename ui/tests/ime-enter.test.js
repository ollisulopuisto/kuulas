// Enter during IME composition (CJK input) is the composition's confirm key,
// not a submit: a keydown-Enter action must check isComposing / keyCode 229,
// the same idiom as ui/dialog-keys.js. modern-web-guidance legacy-scan
// (ime-safe-enter-submit) flagged the first ones.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { bindToggle } from "../ab-value.js";
import { createClock } from "../clock.js";

class FakeElement {
  listeners = new Map();
  attributes = {};
  children = [];
  textContent = "0:00:00";
  classList = { remove() {}, add() {} };

  addEventListener(name, listener) {
    const listeners = this.listeners.get(name) ?? [];
    listeners.push(listener);
    this.listeners.set(name, listeners);
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  append(child) {
    this.children.push(child);
  }

  focus() {}
  select() {}
  setSelectionRange() {}

  fire(name, event = {}) {
    for (const listener of this.listeners.get(name) ?? []) listener(event);
  }
}

const keyEvent = (extra = {}) => ({
  key: "Enter",
  stopPropagation() {},
  preventDefault() {},
  ...extra,
});

describe("ab-value bindToggle", () => {
  test("Shift+Enter toggles; a composing Enter does not", () => {
    const input = new FakeElement();
    const writes = [];
    bindToggle(input, {
      key: "ime-enter-test",
      fallback: 0,
      read: () => -2,
      write: (value) => writes.push(value),
    });
    input.fire("keydown", keyEvent({ shiftKey: true, isComposing: true }));
    input.fire("keydown", keyEvent({ shiftKey: true, keyCode: 229 }));
    assert.deepEqual(writes, []);
    input.fire("keydown", keyEvent({ shiftKey: true }));
    assert.equal(writes.length, 1);
  });
});

describe("playhead clock entry", () => {
  const harness = () => {
    const previousDocument = globalThis.document;
    const jumps = [];
    let state = { project: {}, playhead: 0 };
    const el = new FakeElement();
    globalThis.document = { createElement: () => new FakeElement() };
    const clock = createClock({
      el,
      getState: () => state,
      rate: () => 48_000,
      limit: () => 20 * 3600 * 48_000,
      format: (frame) => String(frame),
      jump: (frame) => {
        jumps.push(frame);
        state = { ...state, playhead: frame };
      },
      notify: () => {},
      t: (key) => key,
    });
    return {
      clock,
      el,
      jumps,
      open() {
        el.fire("dblclick", { preventDefault() {} });
        return el.children.at(-1);
      },
      restore() {
        if (previousDocument === undefined) delete globalThis.document;
        else globalThis.document = previousDocument;
      },
    };
  };

  test("a composing Enter does not jump; the next plain Enter does", () => {
    const h = harness();
    try {
      const input = h.open();
      input.fire("paste", {
        preventDefault() {},
        clipboardData: { getData: () => "1:00" },
      });
      input.fire("keydown", keyEvent({ isComposing: true }));
      assert.deepEqual(h.jumps, []);
      input.fire("keydown", keyEvent({}));
      assert.deepEqual(h.jumps, [60 * 48_000]);
    } finally {
      h.restore();
    }
  });
});

// Every keydown listener in ui/ that acts on Enter, found by reading the source, so a new
// text field is checked without a list to keep up. A handler for a text field returns while
// a composition is open, before it looks at the key. WebKit (the Mac app) sends the confirming
// Enter with isComposing false and keyCode 229, so both are asked.
const UI = new URL("../", import.meta.url);

function enterListeners(file, source) {
  const found = [];
  for (const m of source.matchAll(
    /^([ \t]*)([\w.]+)\.addEventListener\("keydown", \((\w+)\) => \{$/gm,
  )) {
    const start = m.index + m[0].length;
    const body = source.slice(start, source.indexOf(`\n${m[1]}});`, start));
    if (!body.includes('"Enter"')) continue;
    found.push({ file, target: m[2], event: m[3], body });
  }
  return found;
}

const LISTENERS = readdirSync(UI)
  .filter((name) => name.endsWith(".js"))
  .flatMap((name) => enterListeners(name, readFileSync(new URL(name, UI), "utf8")));

// Not a text field: nothing is composed there.
const NOT_TEXT = {
  "clock.js el": "the clock itself; its field is a separate input",
  "history-panel.js root": "rows of the list; its text fields are left out by the first lines",
  "marks-corner.js button": "a button",
  "menubar.js root": "menu items",
  "transcript.js list": "rows of the list",
  "copy-edit.js panel": "developer tool; Enter counts only with Cmd or Ctrl",
};

describe("every text field that acts on Enter waits for the IME", () => {
  test("the scan finds the listeners, and every exception still exists", () => {
    const keys = LISTENERS.map((l) => `${l.file} ${l.target}`);
    assert.ok(keys.length >= 20, `only ${keys.length} listeners found: has their form changed?`);
    for (const key of Object.keys(NOT_TEXT)) assert.ok(keys.includes(key), `${key} is gone`);
  });
  for (const { file, target, event, body } of LISTENERS) {
    if (`${file} ${target}` in NOT_TEXT) continue;
    test(`${file}: ${target}`, () => {
      const guard = body.indexOf(`if (${event}.isComposing || ${event}.keyCode === 229) return;`);
      assert.notEqual(guard, -1, "no composition guard");
      const key = body.search(/\.key\b/);
      assert.ok(guard < key, "the guard must come before the key is looked at");
    });
  }
});

// Devin review (PR #216, tracks.js): a handler that stops every keydown must do so while
// composing too, or a composing Escape bubbles up and closes what the field is in. So where
// a handler stops every key, it does so before the guard.
describe("a field that contains its keys contains composing keys too", () => {
  // One of its first two statements stops every key; the other is the guard.
  const opening = (body) =>
    body
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("//"))
      .slice(0, 2);
  const contained = LISTENERS.filter(({ event, body }) =>
    opening(body).includes(`${event}.stopPropagation();`),
  );
  test("the scan finds them", () => assert.ok(contained.length >= 7, `${contained.length}`));
  for (const { file, target, body } of contained) {
    if (`${file} ${target}` in NOT_TEXT) continue;
    test(`${file}: ${target}`, () => {
      assert.ok(body.indexOf("stopPropagation()") < body.indexOf("isComposing"));
    });
  }
});
