import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Owner 2026-12-14: hovering the Follow chip did not say Shift+P or Alt+P, so the keys stayed
// unknown. A control that runs a command names that command's key in its tooltip (Selkeä).
for (const lang of ["en", "fi"]) {
  const catalog = JSON.parse(
    readFileSync(new URL(`../../src/kuulas/locales/${lang}.json`, import.meta.url)),
  );
  test(`${lang}: the Follow chip names its toggle key and the show-playhead key`, () => {
    assert.match(catalog["ui.view.follow_chip_title"], /\{key:view\.follow\}/);
    assert.match(catalog["ui.view.follow_chip_title"], /\{key:view\.show_playhead\}/);
  });
  test(`${lang}: the playhead arrow names the show-playhead key`, () => {
    assert.match(catalog["ui.view.follow_arrow"], /\{key:view\.show_playhead\}/);
  });
}
