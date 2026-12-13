// Title Case in the Mac's English menu bar (Selkeä, Mac section; owner 2026-12-12). The
// names are stored in sentence case; the native menu shows them in Title Case, the way
// Apple's own apps do ("Fit Timeline"). The window's menu, the palette, tooltips and all
// Finnish text stay in sentence case.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { titleCase } from "../title-case.js";

describe("titleCase", () => {
  const cases = [
    ["New project…", "New Project…"],
    ["Save a named version", "Save a Named Version"],
    // Short prepositions, articles and conjunctions stay small inside the name.
    ["Remove missing projects from the list", "Remove Missing Projects from the List"],
    ["Export transcript as text", "Export Transcript as Text"],
    ["Group the selected tracks into a new bus", "Group the Selected Tracks into a New Bus"],
    ["Transcribe the track locally with Whisper", "Transcribe the Track Locally with Whisper"],
    // ...but not as the first or last word, or after a colon or a middle dot.
    ["Go to", "Go To"],
    ["Clipboard: open a project…", "Clipboard: Open a Project…"],
    ["Whisper · more accurate", "Whisper · More Accurate"],
    // Particles of a phrasal verb are capitalised (Apple: "Back Up", "Zoom Out").
    ["Back up now", "Back Up Now"],
    ["Move track up", "Move Track Up"],
    // Words that already hold a capital stay as they are.
    ["Export subtitles (SRT)", "Export Subtitles (SRT)"],
    ["Reset track and bus gains to 0 dB", "Reset Track and Bus Gains to 0 dB"],
    ["Show Inspector", "Show Inspector"],
    // Brackets, hyphens and slashes: each part is a word.
    ["Export mix (no automixer)", "Export Mix (No Automixer)"],
    ["Two-finger scroll: zooms / scrolls", "Two-Finger Scroll: Zooms / Scrolls"],
    ["Loop on / off", "Loop On / Off"],
    // The in and out points are names, not prepositions.
    ["Export in/out range", "Export In/Out Range"],
    ["Fit the selection or in-out range", "Fit the Selection or In-Out Range"],
    ["Set in point", "Set In Point"],
    ["Go to the in point", "Go to the In Point"],
    ["Clear in and out points", "Clear In and Out Points"],
    ["Candidate from in to out", "Candidate from In to Out"],
    ["Find in the transcript", "Find in the Transcript"],
    // Units after a number stay as they are.
    ["Back 1 s", "Back 1 s"],
    ["Forward 10 ms", "Forward 10 ms"],
    [
      "Pre-roll before recording: off / 10 s / 30 s / 2 min",
      "Pre-Roll Before Recording: Off / 10 s / 30 s / 2 min",
    ],
    ["Slow listening speed 0.25×", "Slow Listening Speed 0.25×"],
    ["Hide other speakers' words in focus mode", "Hide Other Speakers' Words in Focus Mode"],
    ["What's new", "What's New"],
    ["", ""],
  ];
  for (const [input, want] of cases) {
    test(`${JSON.stringify(input)} -> ${JSON.stringify(want)}`, () => {
      assert.equal(titleCase(input), want);
    });
  }

  test("is idempotent", () => {
    for (const [input] of cases) assert.equal(titleCase(titleCase(input)), titleCase(input));
  });
});

describe("the English menus", () => {
  test("every English menu name reads well in Title Case (no unit or name is broken)", async () => {
    const { MENU } = await import("../menu-model.js");
    const en = JSON.parse(
      readFileSync(new URL("../../src/kuulas/locales/en.json", import.meta.url), "utf8"),
    );
    const labels = new Set();
    const walk = (items) => {
      for (const e of items ?? []) {
        if (e.labelKey) labels.add(en[e.labelKey]);
        if (e.items) walk(e.items);
        else if (e.id) labels.add(en[`cmd.${e.id}`]);
      }
    };
    for (const top of MENU) {
      labels.add(en[top.labelKey]);
      walk(top.items);
    }
    const broken = [...labels].filter(
      (l) => typeof l !== "string" || / \d+(\.\d+)? [A-Z][a-z]?\b/.test(titleCase(l)),
    );
    assert.deepEqual(broken, []);
  });
});
