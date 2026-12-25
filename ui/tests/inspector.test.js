import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import * as i18n from "../i18n.js";
import { formatDb, t } from "../i18n.js";
import {
  clipLengthText,
  createInspector,
  openSections,
  processedEdit,
  selectedClip,
  syncGroupOf,
} from "../inspector.js";
import { createTrackClips, trackClipRows, trackFileRows } from "../inspector-clips.js";
import { createSourceSection } from "../inspector-source.js";
import { addBusForTrack, buildTrackSections, hasDuckControl } from "../inspector-track.js";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.attrs = {};
    this.classList = {
      toggle() {},
      add() {},
      remove() {},
      contains() {
        return false;
      },
    };
    this.listeners = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.title = "";
    this.disabled = false;
    this.type = "";
    this.placeholder = "";
    this.style = { setProperty() {} };
    this.checked = false;
    this.hidden = false;
    this.focused = false;
    this.selected = false;
  }
  get options() {
    return this.children.filter((c) => c.tagName === "option");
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
  getAttribute(name) {
    return this.attrs[name];
  }
  addEventListener(type, fn) {
    this.listeners[type] = [...(this.listeners[type] ?? []), fn];
  }
  focus() {
    this.focused = true;
    globalThis.document.activeElement = this;
  }
  select() {
    this.selected = true;
  }
  closest() {
    return null;
  }
  querySelector(sel) {
    if (sel === "summary") return this.children.find((c) => c.tagName === "summary") ?? null;
    return null;
  }
  querySelectorAll() {
    return [];
  }
  all() {
    return this.children.flatMap((child) =>
      child instanceof FakeNode ? [child, ...child.all()] : [],
    );
  }
}

globalThis.document = {
  createElement: (tag) => new FakeNode(tag),
  documentElement: { lang: "en" },
  activeElement: null,
};

const locales = fileURLToPath(new URL("../../src/kuulas/locales/", import.meta.url));
const catalog = (lang) => JSON.parse(readFileSync(`${locales}${lang}.json`, "utf8"));
beforeEach(() => {
  i18n.setCatalogs({ en: catalog("en"), fi: catalog("fi") });
  i18n.setLanguageNow("en");
});

// The server sends sync-group members as { mediaId: origin } (SyncGroup.to_dict).
const project = {
  media: [{ id: "m1", name: "a.wav" }],
  tracks: [{ id: "t1", clips: [{ id: "c1", media: "m1" }] }],
  sync_groups: [{ id: "g1", main: "m1", members: { m1: 0, m2: 5 } }],
};

describe("inspector lookups", () => {
  test("the duck switch exists only for music tracks", () => {
    assert.equal(hasDuckControl({ kind: "music" }), true);
    assert.equal(hasDuckControl({ kind: "speech" }), false);
    assert.equal(hasDuckControl(null), false);
  });
  test("the sync group is found from the members object", () => {
    assert.equal(syncGroupOf(project, "m2").id, "g1");
    assert.equal(syncGroupOf(project, "zz"), null);
    assert.equal(syncGroupOf({ ...project, sync_groups: undefined }, "m1"), null);
  });

  test("only a single selection is inspected", () => {
    const base = { project, selection: new Set(["c1"]) };
    assert.equal(selectedClip(base).media.name, "a.wav");
    assert.equal(selectedClip(base).track.id, "t1", "the track gives the header colour");
    assert.equal(selectedClip({ ...base, selection: new Set(["c1", "x"]) }), null);
    assert.equal(selectedClip({ ...base, selection: new Set(["gone"]) }), null);
  });
});

describe("clip length readout", () => {
  test("a clip's length is h:mm:ss.mmm like every timecode", () => {
    assert.equal(clipLengthText({ length: 48_000 * 125.5 }, 48_000), "2:05.500");
    assert.equal(clipLengthText({ length: 48_000 * 3725.25 }, 48_000), "1:02:05.250");
    assert.equal(clipLengthText({ length: 0 }, 48_000), "0:00.000");
  });
});

describe("inspector sections (density rework, 2026-10-18)", () => {
  test("Track, Bus, Level and Sync start open, the rest closed", () => {
    assert.deepEqual(openSections(null), {
      track: true,
      clips: true,
      bus: true,
      level: true,
      fades: false,
      sync: true,
      source: false,
      details: false,
    });
  });

  test("what the user opened or closed is remembered; junk is ignored", () => {
    assert.deepEqual(openSections('{"fades":true,"level":false,"track":false}'), {
      track: false,
      clips: true,
      bus: true,
      level: false,
      fades: true,
      sync: true,
      source: false,
      details: false,
    });
    assert.deepEqual(openSections("not json"), openSections(null));
    assert.deepEqual(openSections('{"level":"yes","bogus":true}'), openSections(null));
  });
});

describe("New bus from a track (header pop-up and inspector)", () => {
  const run = (answer) => {
    const sent = [];
    const created = [];
    addBusForTrack({ change: (edit) => sent.push(edit) }, "t1", (id) => created.push(id));
    answer?.(sent[0]);
    return { sent, created };
  };

  test("creates the bus for the track and reports the new bus once the server answers", () => {
    const { sent, created } = run((edit) =>
      edit.done({ project: { buses: [{ id: "b1" }, { id: "b2" }] } }),
    );
    assert.equal(sent[0].op, "add_bus");
    assert.deepEqual(sent[0].args, { track_ids: ["t1"] });
    assert.deepEqual(created, ["b2"]);
  });

  test("an answer without a bus calls nothing back", () => {
    const { created } = run((edit) => {
      edit.done({ project: { buses: [] } });
      edit.done(undefined);
    });
    assert.deepEqual(created, []);
  });
});

describe("clip name in inspector", () => {
  const testProject = {
    rate: 48000,
    media: [{ id: "m1", name: "olli.wav", sha256: "abc" }],
    tracks: [
      {
        id: "t1",
        name: "Olli",
        clips: [
          {
            id: "c1",
            media: "m1",
            name: "Take 1",
            length: 48000,
            gain_db: 0,
            pan: 0,
            fade_in: 0,
            fade_out: 0,
          },
        ],
      },
    ],
    buses: [],
    sync_groups: [],
  };

  test("shows clip name input and focuses/selects it with focusName (F2)", () => {
    const root = new FakeNode("section");
    const sent = [];
    const editor = {
      change: (edit) => sent.push(edit),
    };
    const inspector = createInspector({ root, editor });
    const state = { project: testProject, selection: new Set(["c1"]), head: "1" };
    inspector.update(state);

    const nameInput = root.all().find((n) => n.className.includes("inspector-clip-name"));
    assert.ok(nameInput, "Clip name input exists in inspector");
    assert.equal(nameInput.value, "Take 1");

    inspector.focusName();
    assert.equal(nameInput.focused, true);
    assert.equal(nameInput.selected, true);

    // Editing to empty resets name to auto (sends name: "")
    nameInput.value = "   ";
    nameInput.listeners.blur[0]();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].op, "set_clip");
    assert.equal(sent[0].args.clip_id, "c1");
    assert.equal(sent[0].args.name, "");
  });

  test("Processed switches a clip between its source and voice-chain variant", () => {
    const root = new FakeNode("section");
    const sent = [];
    const editor = { change: (edit) => sent.push(edit) };
    const inspector = createInspector({ root, editor });
    const sourceState = {
      project: {
        ...testProject,
        media: [
          ...testProject.media,
          { id: "m2", name: "olli.wav", variant_of: "m1", variant: "voice chain" },
        ],
      },
      selection: new Set(["c1"]),
      head: "1",
    };

    inspector.update({
      ...sourceState,
      project: { ...testProject, media: testProject.media },
    });
    assert.equal(
      root.all().find((n) => n.className.includes("inspector-processed")),
      undefined,
      "no Processed toggle appears until the voice-chain variant exists",
    );

    inspector.update(sourceState);
    let processed = root.all().find((n) => n.className.includes("inspector-processed"));
    assert.ok(processed, "the source clip exposes the Processed toggle");
    assert.equal(processed.checked, false);
    assert.equal(processed.attrs["aria-label"], "Processed");
    processed.checked = true;
    processed.listeners.change[0]();
    assert.deepEqual(sent[0], {
      op: "use_variant",
      args: { clip_ids: ["c1"], media_id: "m2" },
      label: "Use the processed version",
    });

    const variantState = {
      ...sourceState,
      project: {
        ...sourceState.project,
        tracks: [
          {
            ...testProject.tracks[0],
            clips: [{ ...testProject.tracks[0].clips[0], media: "m2" }],
          },
        ],
      },
    };
    inspector.update(variantState);
    processed = root.all().find((n) => n.className.includes("inspector-processed"));
    assert.equal(processed.checked, true);
    processed.checked = false;
    processed.listeners.change[0]();
    assert.deepEqual(sent[1], {
      op: "use_variant",
      args: { clip_ids: ["c1"], media_id: "m2" },
      label: "Use the source version",
    });
  });
});

describe("processedEdit (Processed checkbox, clip.processed command)", () => {
  const t = (key) => key;
  const testProject = {
    rate: 48000,
    media: [{ id: "m1", name: "olli.wav", sha256: "abc" }],
    tracks: [{ id: "t1", name: "Olli", clips: [{ id: "c1", media: "m1", length: 48000 }] }],
  };
  const project = (clipMedia) => ({
    ...testProject,
    media: [
      ...testProject.media,
      { id: "m2", name: "olli.wav", variant_of: "m1", variant: "voice chain" },
    ],
    tracks: [
      {
        ...testProject.tracks[0],
        clips: [{ ...testProject.tracks[0].clips[0], media: clipMedia }],
      },
    ],
  });

  test("both directions send the variant's id, as use_variant requires", () => {
    const toVariant = processedEdit({ project: project("m1"), selection: new Set(["c1"]) }, t);
    const toSource = processedEdit({ project: project("m2"), selection: new Set(["c1"]) }, t);
    assert.deepEqual(toVariant.args, { clip_ids: ["c1"], media_id: "m2" });
    assert.deepEqual(toSource.args, { clip_ids: ["c1"], media_id: "m2" });
    assert.equal(toVariant.label, "ui.clip.processed_on");
    assert.equal(toSource.label, "ui.clip.processed_off");
  });

  test("it is unavailable without exactly one clip that has a variant", () => {
    assert.equal(processedEdit({ project: project("m1"), selection: new Set() }, t), null);
    assert.equal(
      processedEdit({ project: project("m1"), selection: new Set(["c1", "c2"]) }, t),
      null,
    );
    assert.equal(processedEdit({ project: testProject, selection: new Set(["c1"]) }, t), null);
  });
});

describe("track clip properties list", () => {
  const project = {
    rate: 48000,
    media: [{ id: "m", name: "Audio.wav" }],
    tracks: [
      {
        id: "t",
        clips: [
          { id: "b", media: "m", start: 48000, length: 24000, muted: true },
          { id: "a", media: "m", start: 0, length: 48000, name: "Intro" },
        ],
      },
      { id: "other", clips: [{ id: "x", start: 0, length: 2 }] },
    ],
  };
  test("timeline order includes repeated source uses and muted clips, excludes other tracks", () => {
    assert.deepEqual(
      trackClipRows(project, "t").map((x) => [x.id, x.name, x.muted]),
      [
        ["a", "Intro", false],
        ["b", "Audio.wav", true],
      ],
    );
    assert.deepEqual(trackClipRows(project, "gone"), []);
  });
  test("click selects/jumps through existing action and edits/deletions refresh the list", () => {
    const details = new FakeNode("details");
    const calls = [];
    const view = createTrackClips({ details, trackId: "t", jump: (...args) => calls.push(args) });
    view.update({ project, selection: new Set(["a"]) });
    const buttons = details.all().filter((n) => n.tagName === "button");
    assert.equal(buttons.length, 2);
    assert.equal(buttons[0].attrs["aria-pressed"], "true");
    buttons[1].listeners.click[0]();
    assert.deepEqual(calls, [["b", "t", 48000]]);
    view.update({
      project: { ...project, tracks: [{ id: "t", clips: [] }] },
      selection: new Set(),
    });
    assert.equal(details.all().filter((n) => n.tagName === "button").length, 0);
  });
});

describe("track source file list", () => {
  const project = {
    rate: 48000,
    media: [
      { id: "m1", name: "same.wav" },
      { id: "m2", name: "same.wav" },
    ],
    tracks: [
      {
        id: "t",
        clips: [
          { id: "c1", media: "m1", start: 0, length: 48000 },
          { id: "c2", media: "m2", start: 96000, length: 24000, muted: true },
          { id: "c3", media: "m1", start: 48000, length: 24000 },
          { id: "c4", start: 144000, length: 24000, name: "Free" },
        ],
      },
      { id: "other", clips: [{ id: "x", media: "m1", start: 0, length: 2 }] },
    ],
  };
  test("one row per source file, names stay separate, timeline order by first clip", () => {
    assert.deepEqual(
      trackFileRows(project, "t").map((row) => [row.key, row.name, row.clips.map((c) => c.id)]),
      [
        ["m1", "same.wav", ["c1", "c3"]],
        ["m2", "same.wav", ["c2"]],
        ["c4", "Free", ["c4"]],
      ],
    );
    assert.deepEqual(trackFileRows(project, "gone"), []);
  });
  test("file rows expand to clips that keep jump and selection, empty state unchanged", () => {
    const details = new FakeNode("details");
    const calls = [];
    const view = createTrackClips({ details, trackId: "t", jump: (...args) => calls.push(args) });
    view.update({ project, selection: new Set(["c3"]) });
    const files = details.all().filter((n) => n.tagName === "details");
    assert.equal(files.length, 3);
    const summaries = files.map((f) => f.querySelector("summary").textContent);
    assert.deepEqual(summaries, ["same.wav · 2 clips", "same.wav · 1 clip", "Free · 1 clip"]);
    const buttons = details.all().filter((n) => n.tagName === "button");
    assert.equal(buttons.length, 4);
    assert.deepEqual(
      buttons.map((b) => b.attrs["aria-pressed"]),
      ["false", "true", "false", "false"],
    );
    buttons[0].listeners.click[0]();
    assert.deepEqual(calls, [["c1", "t", 0]]);
    view.update({
      project: { ...project, tracks: [{ id: "t", clips: [] }] },
      selection: new Set(),
    });
    assert.equal(details.all().filter((n) => n.tagName === "button").length, 0);
    assert.equal(details.all().filter((n) => n.tagName === "details").length, 0);
  });
});

describe("source section", () => {
  test("a closed section keeps its summary current and draws its rows when it is opened", () => {
    const FLICKS = 705_600_000;
    const project = {
      rate: 48000,
      tracks: [
        {
          id: "t",
          name: "Host",
          clips: [0, 1, 2].map((n) => ({ id: `c${n}`, start: n * 48000 })),
        },
      ],
    };
    const data = {
      clips: [0, 1, 2].map((n) => ["t", `c${n}`, n * FLICKS, (n + 1) * FLICKS, false]),
      used: [[0, 3 * FLICKS]],
      cut: [],
      unused: [],
      parts: { c0: [1, 3], c1: [2, 3], c2: [3, 3] },
    };
    const details = new FakeNode("details");
    details.append(new FakeNode("summary"));
    details.open = false;
    const section = createSourceSection({ details, jump() {} });
    const rows = () => details.all().filter((n) => n.className === "source-row").length;
    const found = { clip: { id: "c1" }, media: { name: "Host.wav" } };
    section.update(found, data, project);
    assert.equal(rows(), 0);
    assert.notEqual(details.querySelector("summary").children[0].textContent, "");
    details.open = true;
    for (const fn of details.listeners.toggle) fn();
    assert.equal(rows(), 2);
    // Open, it follows the selection at once.
    section.update({ ...found, clip: { id: "gone" } }, data, project);
    assert.equal(rows(), 3);
  });
});

describe("track inspector level readouts", () => {
  test("gain and pan are read-only and follow current shared state", () => {
    const track = {
      id: "t",
      name: "Host",
      kind: "speech",
      speaker: "",
      clips: [],
      gain_db: -3,
      pan: -0.25,
      mute: false,
      solo: false,
      bus: null,
    };
    const state = { project: { tracks: [track], buses: [] }, loudness: {} };
    const root = new FakeNode("details");
    const changes = [];
    const view = buildTrackSections({
      target: { track },
      editor: { change: (edit) => changes.push(edit) },
      place: () => root,
      latest: () => state,
    });
    view.update(state);
    const gain = root.all().find((node) => node.attrs["data-level"] === "gain");
    const pan = root.all().find((node) => node.attrs["data-level"] === "pan");
    assert.ok(gain && pan, "gain and pan must be display-only outputs");
    assert.equal(gain.tagName, "output");
    assert.equal(pan.tagName, "output");
    assert.equal(gain.textContent, formatDb(-3));
    assert.match(pan.textContent, /25/);
    assert.deepEqual(Object.keys(gain.listeners), []);
    assert.deepEqual(Object.keys(pan.listeners), []);
    assert.equal(root.all().filter((node) => node.type === "number").length, 0);
    view.update({
      ...state,
      project: { ...state.project, tracks: [{ ...track, gain_db: 6, pan: 0.5 }] },
    });
    assert.equal(gain.textContent, formatDb(6));
    assert.match(pan.textContent, /50/);
    const mute = root.all().find((node) => node.attrs["data-state"] === "mute");
    const solo = root.all().find((node) => node.attrs["data-state"] === "solo");
    for (const output of [mute, solo]) {
      assert.equal(output.tagName, "output");
      assert.deepEqual(Object.keys(output.listeners), []);
      assert.equal(output.textContent, t("ui.inspector.state.off"));
    }
    view.update({
      ...state,
      project: { ...state.project, tracks: [{ ...track, mute: true, solo: true }] },
    });
    assert.equal(mute.textContent, t("ui.inspector.state.on"));
    assert.equal(solo.textContent, t("ui.inspector.state.on"));
    assert.deepEqual(changes, []);
  });
});
