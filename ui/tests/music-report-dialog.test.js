// File > Statistics… drawn into a tiny stand-in for the DOM: a row the server sends with a
// third element (the Size group's one-line hint) shows that hint under its label.
import assert from "node:assert/strict";
import { test } from "node:test";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.className = "";
    this.textContent = "";
    this.open = false;
    this.classList = {
      add: (name) => {
        this.className = `${this.className} ${name}`.trim();
      },
    };
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes) {
    this.children = nodes;
    this.textContent = "";
  }
  setAttribute(name, value) {
    if (name === "aria-label") this.aria = value;
  }
  addEventListener(type, fn) {
    this.listeners[type] = [...(this.listeners[type] ?? []), fn];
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
  createTHead() {
    return this;
  }
  createTBody() {
    return this;
  }
  insertRow() {
    const row = new FakeNode("tr");
    this.append(row);
    return row;
  }
  insertCell() {
    const cell = new FakeNode("td");
    this.append(cell);
    return cell;
  }
  all() {
    return this.children.flatMap((c) => (c instanceof FakeNode ? [c, ...c.all()] : []));
  }
}

globalThis.document = {
  createElement: (tag) => new FakeNode(tag),
  body: new FakeNode("body"),
};

const { createMusicReportDialog } = await import("../music-report-dialog.js");

test("solo notice survives an empty report and copy, and clears on reload", async () => {
  const notice = "Solo is active: some music is excluded from this report.";
  let answer = { rows: [], warnings: [notice] };
  let copied;
  const dialog = createMusicReportDialog({
    api: { musicReport: async () => answer },
    t: (key) => key,
    getProject: () => ({}),
    copyText: (text) => {
      copied = text;
    },
    saveFile: () => {},
  });
  await dialog.open();
  const node = dialog.element.children[2];
  assert.equal(node.textContent, notice);
  assert.equal(node.hidden, false);
  const copy = dialog.element.all().find((n) => n.dataset.icon === "copy");
  assert.equal(copy.disabled, false);
  copy.listeners.click[0]();
  assert.equal(copied.split("\n").at(-1).split("\t").at(-1), notice);
  answer = { rows: [] };
  await dialog.open();
  assert.equal(node.hidden, true);
  assert.equal(node.textContent, "");
  assert.equal(copy.disabled, true);
});

const use = (order, media, tags = {}) => ({
  order,
  media_id: media,
  title: "",
  artist: "",
  composer: "",
  publisher: "",
  isrc: "",
  file_name: `${media}.wav`,
  in_time: "00:00:00",
  duration: "00:00:10",
  background: false,
  missing_metadata: !(tags.title && tags.artist),
  ...tags,
});

/** A dialog over a little server that keeps the tags of each recording. */
async function tagged() {
  const tags = { m1: {}, m2: { title: "Outro", artist: "Band" } };
  const saved = [];
  const dialog = createMusicReportDialog({
    api: {
      musicReport: async () => ({
        rows: [use(1, "m1", tags.m1), use(2, "m2", tags.m2), use(3, "m1", tags.m1)],
      }),
    },
    t: (key) => key,
    getProject: () => ({}),
    copyText: () => {},
    saveFile: () => {},
    saveTag: async (media, field, value) => {
      saved.push([media, field, value]);
      tags[media] = { ...tags[media], [field]: value };
      void dialog.projectChanged(); // as the app does
    },
  });
  await dialog.open();
  const fields = (name) =>
    dialog.element
      .all()
      .filter((n) => n.tagName === "input" && n.aria === `music_report.header.${name}`);
  return { dialog, saved, fields, tags };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a tag typed into the report is saved for every place the recording plays", async () => {
  const { dialog, saved, fields } = await tagged();
  const titles = fields("title");
  assert.deepEqual(
    titles.map((n) => [n.value, n.placeholder]),
    [
      ["", "m1.wav"],
      ["Outro", "m2.wav"],
      ["", "m1.wav"],
    ],
  );
  titles[0].value = " Intro ";
  titles[0].listeners.change[0]();
  // Typing goes on in another field while the first is being saved: it is left alone.
  fields("artist")[0].value = "Half a na";
  await settle();
  assert.deepEqual(saved, [["m1", "title", "Intro"]]);
  assert.equal(titles[2].value, "Intro");
  assert.equal(fields("artist")[0].value, "Half a na");
  assert.equal(fields("title")[0], titles[0], "the fields are not made anew");
  titles[0].listeners.change[0]();
  await settle();
  assert.equal(saved.length, 1, "nothing changed, nothing saved");
  fields("artist")[0].value = "Someone";
  fields("artist")[0].listeners.change[0]();
  await settle();
  assert.equal(dialog.element.all().filter((n) => n.className === "missing").length, 0);
});

test("Enter keeps the tag and leaves the dialog open, and not while composing", async () => {
  const { saved, fields } = await tagged();
  const title = fields("title")[0];
  // The dialogs' shared handler hears Enter first (in the capture phase) and would press Close.
  assert.equal(title.dataset.dialogEnterLocal, "");
  title.value = "Intro";
  const press = (extra) => {
    const calls = [];
    title.listeners.keydown[0]({
      key: "Enter",
      preventDefault: () => calls.push("prevent"),
      stopPropagation: () => calls.push("stop"),
      ...extra,
    });
    return calls;
  };
  assert.deepEqual(press({ isComposing: true }), []);
  assert.deepEqual(press({}), ["prevent", "stop"]);
  await settle();
  assert.deepEqual(saved, [["m1", "title", "Intro"]]);
});

test("an undo while the report is open takes the tag off the screen too", async () => {
  const { dialog, fields, tags } = await tagged();
  tags.m2 = { title: "Outro" };
  await dialog.projectChanged();
  assert.equal(fields("artist")[1].value, "");
});
