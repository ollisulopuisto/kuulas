// The side-panel tab strip: one fixed-size icon per tab, the open tab's name and key beside the
// icons (owner, 2026-12-15: the labels came and went inside the tabs, so tabs changed width and
// the strip's bottom line jumped). The pure part: the tooltip and hint text.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import * as i18n from "../i18n.js";
import { ICONS } from "../icons.js";
import { formatCombo } from "../keymap-config.js";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { tabAccessibleName, tabHint, tabTitle } from "../side-tabs-model.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const locales = fileURLToPath(new URL("../../src/kuulas/locales/", import.meta.url));
beforeEach(() => {
  const catalog = (lang) => JSON.parse(readFileSync(`${locales}${lang}.json`, "utf8"));
  i18n.setCatalogs({ en: catalog("en"), fi: catalog("fi") });
  i18n.setLanguageNow("en");
});

test("tabTitle is the name with its keys", () => {
  assert.equal(tabTitle("History", ["Alt+5"]), "History (Alt+5)");
  assert.equal(tabTitle("History", ["Alt+5", "F6"]), "History (Alt+5, F6)");
  assert.equal(tabTitle("History", []), "History");
});

test("tabAccessibleName includes the open-count badge only when it shows", () => {
  // The candidates tab's badge is hidden at zero; the accessible name must match what is seen.
  assert.equal(tabAccessibleName("Candidates", 0), "Candidates");
  assert.equal(tabAccessibleName("Candidates", 3), "Candidates (3)");
  assert.equal(tabAccessibleName("Ehdokkaat", 12), "Ehdokkaat (12)");
});

test("tabHint is the whole shown key, modifier included, never a bare digit", () => {
  assert.equal(tabHint(["⌘3"]), "⌘3");
  assert.equal(tabHint(["Ctrl+3", "F6"]), "Ctrl+3");
  assert.equal(tabHint([]), "");
  const keys = ["inspector", "history", "markers", "clipboard", "material", "candidates"].map(
    (name) => DEFAULT_KEYMAP.find((e) => e.id === `panel.show_${name}`).keys.other,
  );
  for (const key of keys) {
    assert.match(tabHint([formatCombo(key, "mac")]), /^⌘\d$/);
    assert.match(tabHint([formatCombo(key, "other")]), /^Ctrl\+\d$/);
  }
});

test("each tab has an icon in the set, and the app no longer shortens the hint", () => {
  const html = read("../index.html");
  for (const tab of ["inspector", "history", "markers", "clipboard", "material", "candidates"]) {
    const m = html.match(new RegExp(`id="tab-${tab}"[^>]*>.*?data-icon="([a-z]+)"`));
    assert.ok(m, tab);
    assert.ok(m[1] in ICONS, m[1]);
  }
  assert.equal((html.match(/class="tab-icon"/g) ?? []).length, 6);
  const app = read("../app.js");
  assert.doesNotMatch(app, /keyHint|dataset\.short\b/);
  assert.doesNotMatch(read("../style.css"), /attr\(data-short\)/);
});

test("Mod+1..Mod+6 are the tab keys, none needing AltGr or Shift+digit", () => {
  const keys = ["inspector", "history", "markers", "clipboard", "material", "candidates"].map(
    (name) => DEFAULT_KEYMAP.find((e) => e.id === `panel.show_${name}`).keys.other,
  );
  assert.deepEqual(keys, ["Mod+1", "Mod+2", "Mod+3", "Mod+4", "Mod+5", "Mod+6"]);
});

test("every tab is one fixed-size icon at every width, nothing measured", () => {
  const css = read("../style.css");
  const rule = (sel) => {
    const at = css.indexOf(`\n${sel} {`);
    assert.ok(at >= 0, `no ${sel} rule`);
    return css.slice(at, css.indexOf("}", at));
  };
  // six fixed columns, one per tab: never wraps or stretches
  assert.match(rule(".side-tabs"), /repeat\(6,\s*var\(--tab-size\)\)/);
  assert.match(rule(".side-tab"), /width:\s*var\(--tab-size\)/);
  assert.match(rule(".side-tab"), /height:\s*var\(--tab-size\)/);
  assert.match(rule(".side-tab"), /flex:\s*none/);
  // no step selectors: the strip never changes shape with its width or the selection
  assert.doesNotMatch(css, /data-tabs=/);
  // the selected tab changes colour and edge, never size (no bold, no padding swap)
  assert.doesNotMatch(rule('.side-tab[aria-selected="true"]'), /font-weight|padding|width/);
  // the count badge sits on the icon's corner and so never widens the tab
  assert.match(rule(".side-tab .count"), /position:\s*absolute/);
  const app = read("../app.js");
  assert.doesNotMatch(app, /layoutTabs|dataset\.tabs/);
});

test("the open tab's name and key sit beside the icons, not in a tab", () => {
  const html = read("../index.html");
  const strip = html.slice(html.indexOf('class="side-tabs"'), html.indexOf('id="side-close"'));
  assert.match(strip, /id="side-title"[^>]*aria-hidden="true"/);
  assert.match(strip, /class="side-title-name"/);
  assert.match(strip, /class="side-title-key"/);
  // after the last tab, so the tabs never move when its text changes
  assert.ok(strip.indexOf('id="side-title"') > strip.indexOf('id="tab-candidates"'));
  const css = read("../style.css");
  const at = css.indexOf("\n.side-title {");
  assert.match(css.slice(at, css.indexOf("}", at)), /min-width:\s*0/);
});

test("the open tab's name has a line of its own above the icons", () => {
  // Owner, 2026-12-16: beside six icons and the close button only "T.." was left.
  const css = read("../style.css");
  const rule = (sel) => {
    const at = css.indexOf(`\n${sel} {`);
    return css.slice(at, css.indexOf("}", at));
  };
  assert.match(rule(".side-tabs"), /display:\s*grid/);
  assert.match(rule(".side-title"), /grid-row:\s*1/);
  assert.match(rule(".side-title"), /grid-column:\s*1\s*\/\s*-2/);
  assert.match(rule(".side-tabs .side-close"), /grid-row:\s*1/);
});

test("every tab keeps its name for screen readers and an aria-hidden icon", () => {
  const html = read("../index.html");
  assert.equal((html.match(/class="tab-label visually-hidden"/g) ?? []).length, 6);
  assert.equal((html.match(/class="tab-key"/g) ?? []).length, 0);
  assert.equal((html.match(/class="tab-icon"[^>]*aria-hidden="true"/g) ?? []).length, 6);
});
