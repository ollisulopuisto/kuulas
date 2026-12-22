// The core-loop onboarding panel: a paged card (owner, 2026-11-30: one page of the most
// important stuff, then a page per aspect). Page 1 is the editing loop - Space, the range
// drag, I, O, Shift+Cmd+Space (rehearse), X, Backspace, P, Cmd+Z, Cmd+K - each row ticked
// when its command really runs (registry.onRun) or its gesture really happens, not on a
// bare keypress.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { commandIcon } from "../command-icons.js";
import {
  CORE_LOOP,
  complete,
  editFeed,
  emptyCoreLoop,
  noteRun,
  PAGE_COUNT,
  readCoreLoop,
  showsOnLaunch,
  TOTAL,
  triedCount,
  writeCoreLoop,
} from "../core-loop-model.js";
import { comboParts, createCoreLoopPanel } from "../core-loop-panel.js";
import * as i18n from "../i18n.js";
import { DEFAULT_KEYMAP } from "../keymap-default.js";

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const idsOn = (page) => CORE_LOOP.filter((row) => row.page === page).map((row) => row.id);

/** Next, until the page that holds this row. */
const turnTo = (root, id) => {
  const { page } = CORE_LOOP.find((row) => row.id === id);
  for (let i = 1; i < page; i += 1) buttonByLabel(root, "ui.coreloop.next").click();
};

describe("the rows", () => {
  test("fill six pages in the order of the work, ten rows at most on one", () => {
    assert.equal(PAGE_COUNT, 6);
    assert.equal(TOTAL, 40);
    assert.equal(new Set(CORE_LOOP.map((row) => row.id)).size, TOTAL, "an id is used once");
    for (let page = 1; page <= PAGE_COUNT; page++)
      assert.ok(idsOn(page).length > 0 && idsOn(page).length <= 10, `page ${page}`);
    assert.deepEqual(idsOn(1).slice(0, 6), ["space", "areadrag", "in", "out", "preview", "cut"]);
    assert.deepEqual(idsOn(2), ["pickwords", "cutwords", "deletewords", "correctword"]);
    assert.deepEqual(idsOn(4), ["musicrole", "autosilence", "automix", "duck", "loudness"]);
    // Owner 2026-12-22: fades and both ways to mute belong with the clips.
    for (const id of ["mute", "altmute", "fade"]) assert.ok(idsOn(3).includes(id), id);
  });

  test("every row and page has its words in both languages", () => {
    for (const lang of ["en", "fi"]) {
      const words = JSON.parse(read(`../../src/kuulas/locales/${lang}.json`));
      for (const row of CORE_LOOP)
        for (const key of [row.id, `${row.id}.hint`])
          assert.ok(words[`ui.coreloop.row.${key}`], `${lang} ${key}`);
      for (let page = 1; page <= PAGE_COUNT; page++)
        for (const key of [page, `${page}.intro`])
          assert.ok(words[`ui.coreloop.page.${key}`], `${lang} page ${key}`);
    }
  });

  test("every row is a keymap command, or a gesture app.js feeds", () => {
    const known = new Set(DEFAULT_KEYMAP.map((entry) => entry.id));
    const app = read("../app.js") + read("../core-loop-model.js");
    for (const row of CORE_LOOP)
      for (const id of row.steps?.flat() ?? [row.command])
        assert.ok(known.has(id) || app.includes(`"${id}"`), `${row.id}: ${id}`);
  });

  test("an edit counts however it was made: the music role, a fade", () => {
    const feed = (op, args) => editFeed({ op, args });
    assert.equal(feed("set_track", { track_id: "a", kind: "music" }), "track.is_music");
    assert.equal(feed("set_track", { track_id: "a", kind: "speech" }), null);
    assert.equal(feed("set_clip", { clip_id: "c", fade_out: 480 }), "clip.faded");
    assert.equal(feed("set_clip", { clip_id: "c", fade_out: 0 }), null);
    assert.equal(feed("cut_range", {}), null);
    assert.equal(noteRun(emptyCoreLoop(), "track.is_music").ticked, "musicrole");
    assert.equal(noteRun(emptyCoreLoop(), "clip.fade").ticked, "fade");
  });

  test("every row names a real command or gesture feed", () => {
    const commands = Object.fromEntries(CORE_LOOP.map((row) => [row.id, row.command ?? null]));
    assert.equal(commands.space, "transport.play");
    assert.equal(commands.areadrag, "timeline.range_paint");
    assert.equal(commands.in, "mark.in");
    assert.equal(commands.out, "mark.out");
    assert.equal(commands.preview, "transport.rehearse");
    assert.equal(commands.cut, "edit.remove");
    assert.equal(commands.delete, "edit.delete");
    assert.equal(commands.play, "transport.play_before");
    assert.equal(commands.undo, "edit.undo");
    assert.equal(commands.palette, "palette.open");
    assert.equal(commands.marquee, "timeline.marquee_select");
    assert.equal(commands.clickselect, "timeline.click_select");
    assert.equal(commands.moveclip, "timeline.clip_move");
    assert.equal(commands.selecttrack, "edit.select_all_track");
    assert.equal(commands.group, "edit.group");
    assert.equal(commands.selfforward, "select.forward_all_tracks_from_clips");
    assert.equal(commands.fit, "view.fit_selection");
    assert.equal(commands.fitall, "view.fit");
    assert.equal(commands.zoomtoggle, "view.toggle");
    assert.equal(commands.focus, "view.focus");
    assert.equal(commands.copy, "edit.copy");
    assert.equal(commands.paste, "edit.paste");
    assert.equal(commands.split, "edit.split");
    assert.equal(commands.mute, "clip.mute");
    assert.equal(commands.candidate, "candidate.mark");
    assert.equal(commands.shortcuts, "help.keys");
    // The gesture rows carry literal chips instead of a keymap combo.
    const chips = Object.fromEntries(CORE_LOOP.map((row) => [row.id, row.chips ?? null]));
    assert.deepEqual(chips.areadrag, ["drag"]);
    assert.deepEqual(chips.marquee, ["Alt", "drag"]);
    assert.deepEqual(chips.clickselect, ["click"]);
    assert.deepEqual(chips.moveclip, ["Mod", "drag"]);
    assert.deepEqual(chips.selfforward, ["Mod", "Alt", "click"]);
  });

  test("the steps rows: panelkeys, one-key nudge, any-panel openpanel", () => {
    const panelkeys = CORE_LOOP.find((row) => row.id === "panelkeys");
    assert.ok(panelkeys.steps[0].includes("panel.show_markers"), "open a panel");
    assert.ok(panelkeys.steps[0].includes("panel.show_clipboard"));
    assert.ok(panelkeys.steps[1].includes("marker.jump_3"), "a bare number acts");
    assert.ok(panelkeys.steps[1].includes("clipboard.play_slot_7"));
    assert.deepEqual(panelkeys.example, { panel: "panel.show_markers", key: "3" });
    const nudge = CORE_LOOP.find((row) => row.id === "nudge");
    assert.deepEqual(nudge.steps, [["edit.nudge_left", "edit.nudge_right"]]);
    assert.equal(nudge.combo, "edit.nudge_left");
    assert.deepEqual(nudge.extraKeys, ["ArrowRight"]);
    const openpanel = CORE_LOOP.find((row) => row.id === "openpanel");
    assert.ok(openpanel.steps[0].includes("panel.show_material"));
    assert.equal(openpanel.combo, "panel.show_inspector");
    assert.deepEqual(openpanel.extraKeys, ["...", "6"]);
  });
});

describe("noteRun: a row ticks when its command runs", () => {
  test("every row ticks from its command, steps or gesture feed, exactly once", () => {
    let state = emptyCoreLoop();
    const tick = (id) => {
      const step = noteRun(state, id);
      state = step.state;
      return step.ticked;
    };
    for (const row of CORE_LOOP) {
      if (row.id === "panelkeys") {
        assert.equal(tick("panel.show_inspector"), null, "first half is not a tick");
        assert.equal(tick("marker.jump_1"), "panelkeys");
        continue;
      }
      const feed = row.command ?? row.steps[0][0];
      assert.equal(tick(feed), row.id, row.id);
    }
    assert.equal(triedCount(state), TOTAL);
    assert.ok(complete(state));
  });

  test("the panelkeys row ticks only after both halves ran, in any order", () => {
    let state = emptyCoreLoop();
    let step = noteRun(state, "panel.show_clipboard");
    assert.equal(step.ticked, null);
    assert.deepEqual(step.state.steps, { panelkeys: [0] });
    assert.equal(triedCount(step.state), 0);
    step = noteRun(step.state, "clipboard.play_slot_3");
    assert.equal(step.ticked, "panelkeys");
    assert.deepEqual(step.state.steps, {});
    // The number first also completes it.
    state = noteRun(emptyCoreLoop(), "marker.jump_2").state;
    assert.deepEqual(state.steps, { panelkeys: [1] });
    assert.equal(noteRun(state, "panel.show_markers").ticked, "panelkeys");
  });

  test("the nudge row ticks from either arrow, the openpanel row from any panel key", () => {
    assert.equal(noteRun(emptyCoreLoop(), "edit.nudge_right").ticked, "nudge");
    assert.equal(noteRun(emptyCoreLoop(), "edit.nudge_left").ticked, "nudge");
    // panelkeys comes first in the model: a panel key goes to it while it is open.
    let state = noteRun(emptyCoreLoop(), "panel.show_markers").state;
    state = noteRun(state, "marker.jump_1").state;
    assert.equal(noteRun(state, "panel.show_history").ticked, "openpanel");
  });

  test("a tab click is not a step: only the panel commands count", () => {
    const state = emptyCoreLoop();
    const step = noteRun(state, "panel.next");
    assert.equal(step.state, state);
    assert.equal(step.ticked, null);
  });

  test("half-done steps persist through the prefs round-trip", () => {
    const prefs = new Map();
    const store = {
      getJson: (key, fallback) => (prefs.has(key) ? prefs.get(key) : fallback),
      setJson: (key, value) => prefs.set(key, value),
    };
    writeCoreLoop(store, noteRun(emptyCoreLoop(), "panel.show_markers").state);
    const back = readCoreLoop(store);
    assert.deepEqual(back.steps, { panelkeys: [0] });
    assert.equal(noteRun(back, "marker.jump_1").ticked, "panelkeys");
  });

  test("junk stored steps are dropped, and a stored-done row keeps no steps", () => {
    const junk = {
      getJson: () => ({ tried: [], hidden: false, steps: { panelkeys: [0, 7, -1, "x", 0] } }),
    };
    assert.deepEqual(readCoreLoop(junk).steps, { panelkeys: [0] });
    const done = { getJson: () => ({ tried: ["panelkeys"], steps: { panelkeys: [0] } }) };
    assert.deepEqual(readCoreLoop(done).steps, {});
  });

  test("an unrelated command changes nothing, not even the object", () => {
    const state = emptyCoreLoop();
    const step = noteRun(state, "app.export");
    assert.equal(step.state, state);
    assert.equal(step.ticked, null);
  });

  test("a row already ticked does not tick again", () => {
    const first = noteRun(emptyCoreLoop(), "mark.in");
    const second = noteRun(first.state, "mark.in");
    assert.equal(second.state, first.state);
    assert.equal(second.ticked, null);
    assert.equal(triedCount(second.state), 1);
  });

  test("the input is never mutated, even frozen", () => {
    const frozen = Object.freeze({ tried: Object.freeze([]), hidden: false });
    const step = noteRun(frozen, "edit.remove");
    assert.deepEqual(frozen.tried, []);
    assert.deepEqual(step.state.tried, ["cut"]);
  });
});

describe("remembering the panel", () => {
  const store = (initial) => {
    const data = new Map(initial === undefined ? [] : [["core.loop", JSON.stringify(initial)]]);
    return {
      getJson: (key, fallback) => (data.has(key) ? JSON.parse(data.get(key)) : fallback),
      setJson: (key, value) => data.set(key, JSON.stringify(value)),
    };
  };

  test("nothing stored is a fresh panel: shown, nothing tried", () => {
    const state = readCoreLoop(store());
    assert.deepEqual(state, { tried: [], hidden: false, chipHidden: false, steps: {} });
    assert.ok(showsOnLaunch(state));
  });

  test("a round trip keeps tried rows, the hidden flag and the put-away chip", () => {
    const prefs = store();
    const state = { tried: ["in", "play"], hidden: true, chipHidden: true, steps: {} };
    writeCoreLoop(prefs, state);
    assert.deepEqual(readCoreLoop(prefs), state);
  });

  test("junk stored is not a crash and not a tick: unknown ids and duplicates drop out", () => {
    const state = readCoreLoop(
      store({ tried: ["in", "nope", "in", 3], hidden: "yes", chipHidden: 1 }),
    );
    assert.deepEqual(state, { tried: ["in"], hidden: false, chipHidden: false, steps: {} });
    assert.equal(triedCount(state), 1);
  });

  test("hidden stays hidden; a finished loop does not reopen on the next launch", () => {
    assert.ok(!showsOnLaunch({ tried: [], hidden: true }));
    assert.ok(!showsOnLaunch({ tried: CORE_LOOP.map((row) => row.id), hidden: false }));
    assert.ok(showsOnLaunch({ tried: ["in"], hidden: false }));
  });
});

describe("comboParts: one chip per key", () => {
  beforeEach(() => {
    i18n.setCatalogs({
      en: { "key.space": "Space", "key.ctrl": "Ctrl", "key.shift": "Shift", "key.alt": "Alt" },
      fi: {},
    });
    i18n.setLanguageNow("en");
  });

  test("Shift+Mod+Space is three chips, glyph order on a Mac", () => {
    assert.deepEqual(comboParts("Shift+Mod+Space", "mac"), ["⇧", "⌘", "Space"]);
  });

  test("the same combo names the modifiers elsewhere, modifier first as formatCombo does", () => {
    assert.deepEqual(comboParts("Shift+Mod+Space", "other"), ["Ctrl", "Shift", "Space"]);
  });

  test("a plain letter is one chip, uppercased", () => {
    assert.deepEqual(comboParts("I", "mac"), ["I"]);
    assert.deepEqual(comboParts("p", "other"), ["P"]);
  });

  test("no combo is no chips", () => {
    assert.deepEqual(comboParts(null, "mac"), []);
    assert.deepEqual(comboParts("", "mac"), []);
  });

  test("the plus key keeps its chip, alone and with a modifier", () => {
    assert.deepEqual(comboParts("+", "mac"), ["+"]);
    assert.deepEqual(comboParts("Mod++", "mac"), ["⌘", "+"]);
    assert.deepEqual(comboParts("Mod++", "other"), ["Ctrl", "+"]);
  });
});

// A minimal element stub, the same idea as part-versions-dialog.test.js: the panel keeps
// references to the nodes it builds, so no querySelector is needed.
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attrs = {};
    this.events = {};
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    const classes = new Set();
    this.classList = {
      add: (...names) => {
        for (const n of names) classes.add(n);
      },
      remove: (...names) => {
        for (const n of names) classes.delete(n);
      },
      contains: (n) => classes.has(n),
      toggle: (n, force) => {
        const on = force ?? !classes.has(n);
        if (on) classes.add(n);
        else classes.delete(n);
      },
    };
  }
  set className(value) {
    this.classList.add(...String(value).split(" ").filter(Boolean));
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes) {
    this.children = nodes;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  addEventListener(name, run) {
    this.events[name] = run;
  }
  click() {
    this.events.click?.();
  }
  find(pred) {
    return this.findAll(pred)[0] ?? null;
  }
  findAll(pred, into = []) {
    for (const child of this.children) {
      if (pred(child)) into.push(child);
      child.findAll?.(pred, into);
    }
    return into;
  }
}

globalThis.document = { createElement: (tag) => new El(tag) };

const t = (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key);

function makePanel({ keys = {}, undoCombo = "Mod+Z" } = {}) {
  const root = new El("section");
  root.hidden = true; // the index.html section starts hidden
  root.after = (box) => {
    // The "Tips n/5" chip the panel puts next to the card, and the x that puts it away.
    root.chipBox = box;
    [root.chip, root.chipClose] = box.children;
  };
  const calls = { hidden: 0, restarted: 0, chipClosed: 0 };
  const panel = createCoreLoopPanel({
    root,
    t,
    platform: "mac",
    keyOf: (id) => keys[id] ?? null,
    undoCombo,
    onHide: () => {
      calls.hidden += 1;
    },
    onRestart: () => {
      calls.restarted += 1;
    },
    onChipClose: () => {
      calls.chipClosed += 1;
    },
  });
  return { panel, root, calls };
}

const buttonByLabel = (root, label) =>
  root.find((c) => c.tagName === "BUTTON" && c.textContent === label);
const rowsOn = (root) => root.findAll((c) => c.classList.contains("cl-row"));

// matchMedia and timers stubbed per test: reduced motion on or off, the leave timer by hand.
function withMotion(reduced, run) {
  const prevMedia = globalThis.matchMedia;
  const prevTimeout = globalThis.setTimeout;
  const timers = [];
  globalThis.matchMedia = () => ({ matches: reduced });
  globalThis.setTimeout = (fn) => {
    timers.push(fn);
    return timers.length;
  };
  try {
    run(() => {
      while (timers.length) timers.shift()();
    });
  } finally {
    globalThis.matchMedia = prevMedia;
    globalThis.setTimeout = prevTimeout;
  }
}

describe("the Tips chip", () => {
  test("hiding with reduced motion swaps the card for the chip at once", () => {
    withMotion(true, () => {
      const { panel, root, calls } = makePanel();
      panel.update({ tried: ["in", "out"], hidden: false, steps: {} });
      panel.show();
      buttonByLabel(root, "ui.coreloop.hide").click();
      assert.ok(root.hidden);
      assert.ok(!root.classList.contains("cl-leaving"));
      assert.equal(root.chipBox.hidden, false);
      assert.equal(calls.hidden, 1);
      assert.match(root.chip.textContent, /^ui\.coreloop\.chip \{"tried":2,"total":/);
    });
  });

  test("hiding with motion shrinks first, then the chip shows", () => {
    withMotion(false, (flush) => {
      const { panel, root } = makePanel();
      panel.show();
      buttonByLabel(root, "ui.coreloop.hide").click();
      assert.ok(root.classList.contains("cl-leaving"));
      assert.equal(root.hidden, false, "the card stays until the shrink ends");
      assert.equal(root.chipBox.hidden, true);
      flush();
      assert.ok(root.hidden);
      assert.ok(!root.classList.contains("cl-leaving"));
      assert.equal(root.chipBox.hidden, false);
    });
  });

  test("the chip click grows the card back and hides the chip", () => {
    withMotion(false, (flush) => {
      const { panel, root } = makePanel();
      panel.show();
      buttonByLabel(root, "ui.coreloop.hide").click();
      flush();
      root.chip.click();
      assert.equal(root.hidden, false);
      assert.equal(root.chipBox.hidden, true);
      assert.ok(root.classList.contains("cl-entering"));
      flush();
      assert.ok(!root.classList.contains("cl-entering"));
    });
  });

  test("with reduced motion the chip click opens the card with no animation class", () => {
    withMotion(true, () => {
      const { panel, root } = makePanel();
      panel.show();
      buttonByLabel(root, "ui.coreloop.hide").click();
      root.chip.click();
      assert.equal(root.hidden, false);
      assert.ok(!root.classList.contains("cl-entering"));
    });
  });

  test("a hidden launch shows the chip alone; the progress follows the state", () => {
    const { panel, root } = makePanel();
    panel.update({ tried: ["in"], hidden: true, steps: {} });
    panel.showChip();
    assert.ok(root.hidden);
    assert.equal(root.chipBox.hidden, false);
    panel.update({ tried: ["in", "out", "cut"], hidden: true, steps: {} });
    assert.match(root.chip.textContent, /"tried":3/);
  });

  test("the chip's x puts the chip away and says so; opening the card brings it back", () => {
    const { panel, root, calls } = makePanel();
    panel.update({ tried: ["in"], hidden: true, steps: {} });
    panel.showChip();
    assert.equal(root.chipBox.hidden, false);
    assert.match(root.chipClose.attrs["aria-label"], /cmd\.help\.core_loop/);
    root.chipClose.click();
    assert.equal(root.chipBox.hidden, true);
    assert.ok(root.hidden);
    assert.equal(calls.chipClosed, 1);
    panel.show();
    assert.equal(root.hidden, false);
    buttonByLabel(root, "ui.coreloop.hide").click();
    assert.equal(root.chipBox.hidden, false);
  });

  test("Done on the last page also leaves the chip; show() and hide() clear it", () => {
    const { panel, root } = makePanel();
    panel.show();
    for (let i = 1; i < PAGE_COUNT; i += 1) buttonByLabel(root, "ui.coreloop.next").click();
    buttonByLabel(root, "ui.coreloop.done").click();
    assert.equal(root.chipBox.hidden, false);
    panel.show();
    assert.equal(root.chipBox.hidden, true);
    panel.hide();
    assert.ok(root.hidden);
    assert.equal(root.chipBox.hidden, true);
  });
});

describe("the panel", () => {
  test("renders page 1 first: the loop rows with the user's keys, the title and the intro", () => {
    const { root } = makePanel({
      keys: { "mark.in": "I", "mark.out": "O", "transport.rehearse": "Shift+Mod+Space" },
    });
    const rows = rowsOn(root);
    assert.equal(rows.length, 10);
    assert.deepEqual(
      rows.map((r) => r.dataset.row),
      ["space", "areadrag", "in", "out", "preview", "cut", "delete", "play", "undo", "palette"],
    );
    const rehearse = rows[4];
    const chips = rehearse.find((c) => c.classList.contains("cl-keys")).children;
    assert.deepEqual(
      chips.map((k) => k.textContent),
      ["⇧", "⌘", "Space"],
    );
    const title = root.find((c) => c.tagName === "H2");
    assert.equal(title.textContent, "ui.coreloop.page.1");
  });

  test("gesture rows show literal chips, modifiers as platform glyphs", () => {
    const { root } = makePanel();
    turnTo(root, "marquee");
    const chipsOf = (id) =>
      root
        .find((c) => c.dataset.row === id)
        .find((c) => c.classList.contains("cl-keys"))
        .children.map((k) => k.textContent);
    assert.deepEqual(chipsOf("marquee"), ["⌥", "drag"]);
    assert.deepEqual(chipsOf("clickselect"), ["click"]);
    assert.deepEqual(chipsOf("moveclip"), ["⌘", "drag"]);
    assert.deepEqual(chipsOf("selfforward"), ["⌘", "⌥", "click"]);
  });

  test("the nudge row shows its combo plus the other arrow", () => {
    const { root } = makePanel({ keys: { edit: null, "edit.nudge_left": "Mod+ArrowLeft" } });
    turnTo(root, "nudge");
    const nudge = root.find((c) => c.dataset.row === "nudge");
    assert.deepEqual(
      nudge.find((c) => c.classList.contains("cl-keys")).children.map((k) => k.textContent),
      ["⌘", "←", "→"],
    );
  });

  test("the panelkeys row shows the pattern: the panel key, an arrow, the bare number", () => {
    const { root } = makePanel({ keys: { "panel.show_markers": "Mod+3" } });
    turnTo(root, "panelkeys");
    const row = root.find((c) => c.dataset.row === "panelkeys");
    const keys = row.find((c) => c.classList.contains("cl-keys"));
    assert.deepEqual(
      keys.children.map((k) => k.textContent),
      ["⌘", "3", "→", "3"],
    );
    assert.match(row.find((c) => c.classList.contains("cl-hint")).textContent, /"panel":"⌘3"/);
    const openpanel = root.find((c) => c.dataset.row === "openpanel");
    assert.deepEqual(
      openpanel.find((c) => c.classList.contains("cl-keys")).children.map((k) => k.textContent),
      ["...", "6"],
      "an unbound example combo is no chips, just the extras",
    );
  });

  test("the pager walks the pages; Back is disabled on page 1; Done on the last hides", () => {
    const { root } = makePanel();
    assert.ok(buttonByLabel(root, "ui.coreloop.back").disabled);
    assert.equal(root.findAll((c) => c.classList.contains("cl-pager-dot")).length, PAGE_COUNT);
    assert.equal(root.findAll((c) => c.classList.contains("on")).length >= 1, true);
    for (let page = 2; page <= PAGE_COUNT; page++) {
      buttonByLabel(root, "ui.coreloop.next").click();
      assert.equal(rowsOn(root).length, idsOn(page).length);
      assert.equal(root.find((c) => c.tagName === "H2").textContent, `ui.coreloop.page.${page}`);
    }
    const done = buttonByLabel(root, "ui.coreloop.done");
    assert.ok(done, "the last page's forward button says Done");
    assert.ok(!buttonByLabel(root, "ui.coreloop.next"));
    done.click();
    assert.ok(root.hidden);
    // Back still walks back while open.
    root.hidden = false;
    buttonByLabel(root, "ui.coreloop.back").click();
    assert.equal(
      root.find((c) => c.tagName === "H2").textContent,
      `ui.coreloop.page.${PAGE_COUNT - 1}`,
    );
  });

  test("paging keeps the tried state on the rows", () => {
    const { panel, root } = makePanel();
    panel.update({ tried: ["marquee", "in"], hidden: false, steps: {} });
    assert.ok(root.find((c) => c.dataset.row === "in").classList.contains("done"));
    turnTo(root, "marquee");
    assert.ok(root.find((c) => c.dataset.row === "marquee").classList.contains("done"));
  });

  test("Start over reports back; firstPage returns to the loop page", () => {
    const { panel, root, calls } = makePanel();
    buttonByLabel(root, "ui.coreloop.next").click();
    buttonByLabel(root, "ui.coreloop.restart").click();
    assert.equal(calls.restarted, 1);
    panel.firstPage();
    assert.equal(root.find((c) => c.tagName === "H2").textContent, "ui.coreloop.page.1");
    assert.equal(rowsOn(root).length, 10);
  });

  test("a command with no key shows its button's icon", () => {
    const { root } = makePanel();
    turnTo(root, "duck");
    const row = root.find((c) => c.dataset.row === "duck");
    const chips = row.find((c) => c.classList.contains("cl-keys")).children;
    assert.deepEqual(
      chips.map((k) => k.dataset.icon),
      [commandIcon("app.duck_music").icon],
    );
  });

  test("a remapped key shows as remapped", () => {
    const { root } = makePanel({ keys: { "edit.remove": "Alt+X" } });
    const cut = root.find((c) => c.dataset.row === "cut");
    const chips = cut.find((c) => c.classList.contains("cl-keys")).children;
    assert.deepEqual(
      chips.map((k) => k.textContent),
      ["⌥", "X"],
    );
  });

  test("update marks tried rows done and counts the progress", () => {
    const { panel, root } = makePanel();
    panel.update({ tried: ["in", "cut"], hidden: false });
    const rows = rowsOn(root);
    assert.ok(rows[2].classList.contains("done"), "in");
    assert.ok(!rows[3].classList.contains("done"), "out");
    assert.ok(rows[5].classList.contains("done"), "cut");
    const progress = root.find((c) => c.classList.contains("cl-progress"));
    assert.match(progress.textContent, /"tried":2/);
    assert.match(progress.textContent, /"total":40/);
  });

  test("flash marks the row that just ticked, on its page; an off-page row is a no-op", () => {
    const { panel, root } = makePanel();
    panel.flash("preview");
    const row = root.find((c) => c.dataset.row === "preview");
    assert.ok(row.classList.contains("flash"));
    panel.flash("copy"); // a later page: not rendered, nothing to flash
    assert.equal(
      root.find((c) => c.dataset.row === "copy"),
      null,
    );
  });

  test("refresh rebuilds only when a shown combo changed: a modifier press keeps focus", () => {
    const keys = { "edit.remove": "X" };
    const { panel, root } = makePanel({ keys });
    panel.show();
    panel.update({ tried: ["cut"], hidden: false });
    const before = root.find((c) => c.dataset.row === "cut");
    panel.refresh(); // a Shift press refreshes the keys, but no combo changed
    assert.equal(
      root.find((c) => c.dataset.row === "cut"),
      before,
    );
    assert.ok(root.find((c) => c.dataset.row === "cut").classList.contains("done"));
    keys["edit.remove"] = "Alt+X"; // a remap does change a combo
    panel.refresh();
    const after = root.find((c) => c.dataset.row === "cut");
    assert.notEqual(after, before);
    assert.deepEqual(
      after.find((c) => c.classList.contains("cl-keys")).children.map((k) => k.textContent),
      ["⌥", "X"],
    );
    assert.ok(after.classList.contains("done"), "the state goes back on after a rebuild");
  });

  test("refresh on a hidden panel is a no-op", () => {
    const { panel, root } = makePanel();
    panel.refresh();
    assert.ok(root.hidden);
  });

  test("show and hide toggle the section; Hide tips reports back once per click", () => {
    const { panel, root, calls } = makePanel();
    assert.ok(root.hidden);
    panel.show();
    assert.ok(!root.hidden);
    buttonByLabel(root, "ui.coreloop.hide").click();
    assert.equal(calls.hidden, 1);
    panel.hide();
    assert.ok(root.hidden);
  });

  test("the undo key in the cut row's hint comes from the keymap, not a hardcoded Cmd+Z", () => {
    const { root } = makePanel({ undoCombo: "Mod+Shift+Z" });
    const cut = root.find((c) => c.dataset.row === "cut");
    const hint = cut.find((c) => c.classList.contains("cl-hint"));
    assert.match(hint.textContent, /"undo":"⇧⌘Z"/);
  });
});

describe("the mount point and styles", () => {
  test("index.html mounts the panel in the timeline stack, hidden at first", () => {
    const html = read("../index.html");
    assert.match(html, /<section id="core-loop"[^>]*hidden>/);
    assert.ok(html.indexOf('id="timeline-stack"') < html.indexOf('id="core-loop"'));
    assert.ok(html.indexOf('id="core-loop"') < html.indexOf('id="panel-transcript"'));
  });

  test("style.css styles the rows, the done tick, the flash and the pager", () => {
    const css = read("../style.css");
    for (const cls of [
      ".core-loop",
      ".cl-row",
      ".cl-dot",
      ".cl-keys",
      ".cl-progress",
      ".cl-pager",
      ".cl-pager-dot",
    ])
      assert.ok(css.includes(cls), cls);
    assert.match(css, /\.cl-row\.done \.cl-dot/);
    assert.match(css, /\.cl-row\.flash/);
    assert.match(css, /\.cl-pager-dot\.on/);
  });
});
