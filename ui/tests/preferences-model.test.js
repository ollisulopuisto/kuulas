// The Preferences dialog (Cmd+,) as data: which settings it gathers and how a change is applied
// through the setters that already exist (no storage of its own).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  applyField,
  currentValues,
  fieldsOf,
  helpKey,
  knownPane,
  PREFERENCE_FIELDS,
  readoutText,
  SETTINGS_PANES,
  searchSettings,
  stepPane,
} from "../preferences-model.js";

const catalog = (lang) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../../src/kuulas/locales/${lang}.json`, import.meta.url)),
      "utf8",
    ),
  );

function recorder() {
  const calls = [];
  const setters = new Proxy(
    {},
    {
      get:
        (_t, name) =>
        (...args) =>
          calls.push([name, ...args]),
    },
  );
  return { calls, setters };
}

describe("the fields", () => {
  test("each sits in one pane, in the order the pane shows them", () => {
    assert.deepEqual(
      SETTINGS_PANES.map((pane) => [pane.id, ...fieldsOf(pane.id).map((field) => field.id)]),
      [
        ["general", "language", "testUpdates"],
        ["appearance", "theme", "density", "motion"],
        ["record", "stopMode", "preroll"],
        ["listen", "bufferMode", "fast", "playBefore", "clipboardLimit"],
        ["edit", "confirmSync", "showSyncDrift", "quickMute", "musicUnder"],
      ],
    );
    assert.ok(SETTINGS_PANES.length <= 7, "Selkeä: at most seven panes");
  });

  test("choices have options, a range has bounds, every text exists in both catalogs", () => {
    for (const lang of ["en", "fi"]) {
      const words = catalog(lang);
      for (const field of PREFERENCE_FIELDS) {
        assert.ok(words[field.labelKey], `${lang}: ${field.labelKey}`);
        assert.ok(words[helpKey(field)], `${lang}: ${helpKey(field)}`);
        if (field.unit) assert.ok(words[field.labelKey].endsWith(`(${field.unit})`), field.id);
        for (const option of field.options ?? []) {
          assert.ok(words[option.labelKey], `${lang}: ${option.labelKey}`);
        }
      }
      for (const pane of SETTINGS_PANES) assert.ok(words[`ui.prefs.pane.${pane.id}`], pane.id);
    }
    for (const field of PREFERENCE_FIELDS.filter((f) => f.kind === "choice")) {
      assert.ok(field.options.length >= 2, field.id);
    }
    const range = PREFERENCE_FIELDS.find((f) => f.kind === "range");
    assert.ok(range.min < range.max && range.step > 0);
  });
});

describe("currentValues", () => {
  test("reads the state the existing preferences keep", () => {
    const values = currentValues(
      {
        languageChoice: "fi",
        confirmSync: false,
        showSyncDrift: true,
        clipboardLimit: true,
        fast: { fast: 1.35 },
      },
      { stopMode: "hold", preroll: 30 },
      { theme: "dark", density: "compact", motion: "off" },
    );
    assert.deepEqual(values, {
      language: "fi",
      theme: "dark",
      density: "compact",
      motion: "off",
      bufferMode: "auto",
      stopMode: "hold",
      preroll: "30",
      confirmSync: false,
      showSyncDrift: true,
      clipboardLimit: true,
      fast: 1.35,
      playBefore: 3,
      quickMute: 0.5,
      musicUnder: -10,
      testUpdates: false,
    });
  });

  test("play before (P) length: 3 s by default, else the state's", () => {
    assert.equal(currentValues({}, {}).playBefore, 3);
    assert.equal(currentValues({ playBeforeS: 5 }, {}).playBefore, 5);
  });

  test("play before is a 0.5-10 s field with a unit", () => {
    const field = PREFERENCE_FIELDS.find((f) => f.id === "playBefore");
    assert.equal(field.kind, "range");
    assert.deepEqual([field.min, field.max], [0.5, 10]);
    assert.equal(field.unit, "s");
  });

  test("applyField sends play before within bounds only", () => {
    const { calls, setters } = recorder();
    const current = currentValues({}, {});
    assert.equal(applyField("playBefore", "4.5", current, setters), true);
    assert.equal(applyField("playBefore", "15", current, setters), false);
    assert.equal(applyField("playBefore", "0.1", current, setters), false);
    assert.deepEqual(calls, [["playBefore", 4.5]]);
  });

  test("quick mute length: 0.5 s by default, else the state's", () => {
    assert.equal(currentValues({}, {}).quickMute, 0.5);
    assert.equal(currentValues({ quickMuteS: 1.2 }, {}).quickMute, 1.2);
  });

  test("quick mute is a 0.1-2.0 s field with a unit", () => {
    const field = PREFERENCE_FIELDS.find((f) => f.id === "quickMute");
    assert.equal(field.kind, "range");
    assert.deepEqual([field.min, field.max], [0.1, 2]);
    assert.equal(field.unit, "s");
  });

  test("applyField sends quick mute within bounds only", () => {
    const { calls, setters } = recorder();
    const current = currentValues({}, {});
    assert.equal(applyField("quickMute", "0.8", current, setters), true);
    assert.equal(applyField("quickMute", "2.5", current, setters), false);
    assert.equal(applyField("quickMute", "0.05", current, setters), false);
    assert.deepEqual(calls, [["quickMute", 0.8]]);
  });

  test("music level relative to speech: a -30..1 dB slider, -10 by default", () => {
    const field = PREFERENCE_FIELDS.find((f) => f.id === "musicUnder");
    assert.equal(field.kind, "range");
    assert.deepEqual([field.min, field.max, field.unit], [-30, 1, "dB"]);
    assert.equal(currentValues({ musicUnderDb: -14 }, {}).musicUnder, -14);
    const { calls, setters } = recorder();
    const current = currentValues({}, {});
    assert.equal(applyField("musicUnder", "-12", current, setters), true);
    assert.equal(applyField("musicUnder", "1", current, setters), true);
    assert.equal(applyField("musicUnder", "1.1", current, setters), false);
    assert.equal(applyField("musicUnder", "3", current, setters), false);
    assert.equal(applyField("musicUnder", "-10", current, setters), false);
    assert.deepEqual(calls, [
      ["musicUnder", -12],
      ["musicUnder", 1],
    ]);
  });

  test("a slider's value is bare: its unit is in the label", () => {
    const field = (id) => PREFERENCE_FIELDS.find((f) => f.id === id);
    assert.equal(readoutText(field("quickMute"), "0.5"), "0.50");
    assert.equal(readoutText(field("musicUnder"), "-10"), "−10");
    assert.equal(readoutText(field("fast"), "1.35"), "1.35×");
  });

  test("defaults when nothing is set", () => {
    const values = currentValues({}, {});
    assert.equal(values.language, "auto");
    assert.equal(values.confirmSync, true);
    assert.equal(values.showSyncDrift, false);
    assert.equal(values.clipboardLimit, true);
    assert.equal(values.stopMode, "two_step");
  });
});

describe("applyField", () => {
  test("calls the matching setter with a typed value", () => {
    const { calls, setters } = recorder();
    const current = currentValues({}, { stopMode: "two_step", preroll: 60 });
    assert.equal(applyField("language", "fi", current, setters), true);
    assert.equal(applyField("stopMode", "hold", current, setters), true);
    assert.equal(applyField("preroll", "30", current, setters), true);
    assert.equal(applyField("confirmSync", false, current, setters), true);
    assert.equal(applyField("showSyncDrift", true, current, setters), true);
    assert.equal(applyField("clipboardLimit", false, current, setters), true);
    assert.equal(applyField("fast", "1.35", current, setters), true);
    assert.equal(applyField("testUpdates", true, current, setters), true);
    assert.deepEqual(calls, [
      ["language", "fi"],
      ["stopMode", "hold"],
      ["preroll", 30],
      ["confirmSync", false],
      ["showSyncDrift", true],
      ["clipboardLimit", false],
      ["fast", 1.35],
      ["testUpdates", true],
    ]);
  });

  test("an unchanged, unknown or invalid value calls nothing", () => {
    const { calls, setters } = recorder();
    const current = currentValues({}, { stopMode: "two_step", preroll: 60 });
    assert.equal(applyField("language", "auto", current, setters), false);
    assert.equal(applyField("language", "sv", current, setters), false);
    assert.equal(applyField("stopMode", "bogus", current, setters), false);
    assert.equal(applyField("preroll", "45", current, setters), false);
    assert.equal(applyField("fast", "abc", current, setters), false);
    assert.equal(applyField("nope", "x", current, setters), false);
    assert.deepEqual(calls, []);
  });
});

describe("the audio buffer", () => {
  test("start at Auto and apply a valid choice through the setter, never an invalid one", () => {
    assert.equal(currentValues({}, {}).bufferMode, "auto");
    const { calls, setters } = recorder();
    const current = currentValues({}, {});
    assert.equal(applyField("bufferMode", "safe", current, setters), true);
    assert.equal(applyField("bufferMode", "auto", current, setters), false, "unchanged");
    assert.equal(applyField("bufferMode", "turbo", current, setters), false, "not a choice");
    assert.deepEqual(calls, [["bufferMode", "safe"]]);
  });
});

describe("the panes", () => {
  const t = (key) => catalog("en")[key];

  test("open on the one remembered, or the first when it is unknown", () => {
    assert.equal(knownPane("listen"), "listen");
    assert.equal(knownPane("gone"), "general");
    assert.equal(knownPane(null), "general");
  });

  test("a search reads names, help and choices, and needs every word", () => {
    const ids = (query) => searchSettings(query, t).map((field) => field.id);
    assert.deepEqual(ids("suomi"), ["language"]);
    assert.deepEqual(ids("CRACKLES"), ["bufferMode"]);
    assert.deepEqual(ids("sync mark"), ["showSyncDrift"]);
    assert.deepEqual(ids("zebra"), []);
    assert.deepEqual(ids("  "), []);
  });

  test("the arrows step through the panes that have a match, around the ends", () => {
    const matches = [{ pane: "general" }, { pane: "listen" }, { pane: "edit" }];
    assert.equal(stepPane(matches, "general", 1), "listen");
    assert.equal(stepPane(matches, "general", -1), "edit");
    assert.equal(stepPane([{ pane: "edit" }], "edit", 1), null);
  });
});
