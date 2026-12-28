import assert from "node:assert/strict";
import { test } from "node:test";

class FakeNode {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.attrs = {};
    this.dataset = {};
    this.className = "";
    this.value = "";
    this.type = "";
    this.hidden = false;
    this.disabled = false;
    this.open = false;
    this.classList = { add() {}, toggle() {} };
  }

  append(...nodes) {
    this.children.push(...nodes);
    for (const node of nodes) node.parent = this;
  }

  get firstChild() {
    return this.children[0] ?? null;
  }

  get lastChild() {
    return this.children.at(-1) ?? null;
  }

  before() {}

  after(node) {
    this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, node);
  }

  addEventListener(type, callback) {
    this.listeners[type] = [...(this.listeners[type] ?? []), callback];
  }

  appendChild(node) {
    this.append(node);
  }

  createTextNode(text) {
    return { textContent: text };
  }

  focus() {}

  matches(selector) {
    return selector.split(",").some((tag) => this.tagName === tag.trim().toUpperCase());
  }

  querySelector(selector) {
    return (
      this.all().find((node) =>
        selector.startsWith(".")
          ? node.className.split(/\s+/).includes(selector.slice(1))
          : node.matches(selector),
      ) ?? null
    );
  }

  querySelectorAll() {
    return [];
  }

  replaceChildren(...nodes) {
    this.children = [...nodes];
  }

  setAttribute(name, value) {
    this.attrs[name] = value;
  }

  removeAttribute(name) {
    delete this.attrs[name];
  }

  showModal() {
    this.open = true;
  }

  close() {
    this.open = false;
    for (const listener of this.listeners.close ?? []) listener();
  }

  all() {
    return this.children.flatMap((child) =>
      child instanceof FakeNode ? [child, ...child.all()] : [],
    );
  }
}

globalThis.document = {
  body: new FakeNode("body"),
  createElement: (tag) => new FakeNode(tag),
  createTextNode: (text) => ({ textContent: text }),
};
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

const { createAutomixDialog } = await import("../automix-dialog.js");

test("opens the settings dialog before waiting for the Automixer settings API", async () => {
  let resolveSettings;
  const settings = new Promise((resolve) => {
    resolveSettings = resolve;
  });
  const dialog = createAutomixDialog({
    api: { automixerSettings: () => settings },
    t: (key) => key,
    onStart: () => {},
  });

  const opening = dialog.open();
  assert.equal(dialog.element.open, true);
  dialog.element.close();
  resolveSettings({});
  await opening;
});

test("a missing Earshot shows its install command, and goes when it is installed", async () => {
  const listeners = {};
  globalThis.addEventListener = (type, callback) => {
    listeners[type] = callback;
  };
  const copied = [];
  const earshot = { name: "Earshot", format: "", path: "earshot:route" };
  let plugins = [{ ...earshot, installed: false, install: "uv tool install earshot" }];
  let scans = 0;
  const dialog = createAutomixDialog({
    api: {
      automixerSettings: async () => ({
        option_specs: [{ key: "speech_plugins", kind: "list", group: "plugins", default: null }],
        settings: { options: { speech_plugins: ["earshot:route"] } },
      }),
      plugins: async () => {
        scans += 1;
        return { plugins };
      },
    },
    t: (key) => key,
    onStart: () => {},
    copyText: async (text) => copied.push(text) > 0,
  });
  await dialog.open();
  const block = dialog.element.querySelector(".automix-install");
  assert.equal(block.hidden, false);
  assert.equal(block.querySelector("code").textContent, "uv tool install earshot");
  const button = block.querySelector("button");
  await button.listeners.click[0]();
  assert.deepEqual(copied, ["uv tool install earshot"]);
  assert.equal(button.textContent, "ui.automix.install_copied");

  plugins = [{ ...earshot, installed: true }];
  await listeners.focus(); // back from Terminal
  assert.equal(block.hidden, true);
  const before = scans;
  await listeners.focus(); // nothing missing: nothing to look for
  assert.equal(scans, before);
  delete globalThis.addEventListener;
});

test("without Earshot the dialog suggests it, the mix is not held, and it is used once there", async () => {
  const listeners = {};
  globalThis.addEventListener = (type, callback) => {
    listeners[type] = callback;
  };
  let answer = { plugins: [], install: "uv tool install earshot" };
  const saved = [];
  const started = [];
  const dialog = createAutomixDialog({
    api: {
      automixerSettings: async () => ({
        option_specs: [
          { key: "speech_plugins", kind: "list", group: "plugins", default: null },
          {
            key: "balance_speakers_max_db",
            kind: "number",
            group: "levels",
            default: 0,
            min: 0,
            max: 20,
          },
        ],
        speech_default: answer,
      }),
      plugins: async () => ({ plugins: [{ name: "Earshot", format: "", path: "earshot:route" }] }),
      saveAutomixerSettings: async (body) => saved.push(body),
    },
    t: (key) => key,
    onStart: async (body) => started.push(body),
  });
  await dialog.open();
  const block = dialog.element.querySelector(".automix-install");
  assert.equal(block.hidden, false);
  assert.equal(block.querySelector("p").textContent, "ui.automix.earshot_suggest");
  const submit = () =>
    dialog.element.querySelector("form").listeners.submit[0]({ preventDefault() {} });
  await submit();
  assert.equal(started[0].options.speech_plugins, undefined);
  assert.equal(saved[0].options.speech_plugins, undefined); // not taken for a no

  await dialog.open();
  answer = { plugins: ["earshot:route"] };
  await listeners.focus();
  assert.equal(block.hidden, true);
  await submit();
  assert.deepEqual(started[1].options.speech_plugins, ["earshot:route"]);
  assert.equal(saved[1].options.speech_plugins, undefined); // the default, not pinned
  delete globalThis.addEventListener;
});

test("an older Earshot is still used, and the button updates it from here", async () => {
  const earshot = { name: "Earshot", format: "", path: "earshot:route", installed: true };
  const update = { version: "1", wanted: "2", too_old: false };
  let plugins = [{ ...earshot, install: "uv tool install earshot", update }];
  let working = false;
  const dialog = createAutomixDialog({
    api: {
      automixerSettings: async () => ({
        option_specs: [{ key: "speech_plugins", kind: "list", group: "plugins", default: null }],
        settings: { options: {} },
        speech_default: { plugins: ["earshot:route"] },
      }),
      plugins: async () => ({ plugins }),
    },
    t: (key, params) => (params ? `${key}${JSON.stringify(params)}` : key),
    onStart: async () => {},
    earshotSetup: {
      busy: () => working,
      onChange() {},
      async run() {
        working = true;
        plugins = [earshot];
        working = false;
        return { ok: true, text: "ready" };
      },
    },
  });
  await dialog.open();
  const block = dialog.element.querySelector(".automix-install");
  assert.equal(block.hidden, false);
  assert.match(block.querySelector("p").textContent, /^ui\.earshot\.outdated\{"version":"1"/);
  const button = block.querySelector("button");
  assert.equal(button.textContent, "ui.earshot.update");
  await button.listeners.click[0]();
  assert.equal(block.hidden, true);
});

test("a changed repair choice is written to the project before the mix starts", async () => {
  const order = [];
  const dialog = createAutomixDialog({
    api: {
      automixerSettings: async () => ({
        option_specs: [{ key: "speech_plugins", kind: "list", group: "plugins", default: null }],
        settings: { options: { speech_plugins: ["/x/Fix.vst3"] } },
        capabilities: { track_plugin: true },
        repair_tracks: [
          { id: "a", name: "Olli", repair: "" },
          { id: "b", name: "Tuija", repair: "" },
        ],
      }),
      plugins: async () => ({ plugins: [] }),
      saveAutomixerSettings: async () => {},
    },
    t: (key) => key,
    onRepair: async (tracks) => order.push(tracks),
    onStart: async () => order.push("start"),
  });
  await dialog.open();
  const nodes = dialog.element.all();
  const block = nodes.find((n) => n.className.includes("automix-repair "));
  assert.equal(block.hidden, false);
  block.all().find((n) => n.id === "automix-repair-1").value = "none";
  const form = nodes.find((n) => n.tagName === "FORM");
  await form.listeners.submit[0]({ preventDefault() {} });
  assert.deepEqual(order, [{ b: "none" }, "start"]);
});
