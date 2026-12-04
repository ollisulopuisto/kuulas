import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const locale = (lang) => JSON.parse(read(`../../src/kuulas/locales/${lang}.json`));

describe("closing the window while a transcription runs", () => {
  test("the page answers the desktop's question and reports the choice back", () => {
    const app = read("../app.js");
    assert.match(app, /globalThis\.kuulasQuitAsk = async/);
    assert.match(app, /pywebview\?\.api\?\.quit_window\(answer === "cancel"\)/);
    // Staying is the cancel button: Esc and a stray Enter change nothing.
    assert.match(app, /value: "stay"[^}]*cancel: true/);
  });

  test("the desktop exposes what the page calls", () => {
    const desktop = read("../../src/kuulas/desktop.py");
    assert.match(desktop, /def quit_window\(self, cancel: bool\)/);
    assert.match(desktop, /window\.events\.closing \+= bridge\.closing/);
    assert.match(desktop, /kuulasQuitAsk/);
  });

  test("every text of the question exists in both languages", () => {
    for (const lang of ["en", "fi"]) {
      const messages = locale(lang);
      for (const key of ["title", "body", "stay", "cancel_jobs", "background"])
        assert.ok(messages[`ui.quit.${key}`], `${lang} ui.quit.${key}`);
      assert.match(messages["ui.quit.body"], /\{names\}/, `${lang} body names the jobs`);
    }
  });
});

describe("the order of the buttons the dialog is given", () => {
  test("the primary one is last in both questions", () => {
    const app = read("../app.js");
    const quit = app.match(/value: "stay"[\s\S]*?value: "background"[^}]*primary: true/);
    assert.ok(quit, "stay, cancel, then background (primary)");
    const dialog = read("../confirm-dialog.js");
    assert.match(
      dialog,
      /value: "cancel"[^}]*cancel: true[\s\S]*value: "confirm"[^}]*primary: true/,
    );
  });
});
