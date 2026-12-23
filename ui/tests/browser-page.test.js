// The shared launcher of the browser regressions (browser-page.js), against a stand-in for
// Chrome: what counts is the page Chrome printed, never how or when Chrome quits.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { dumpPage, openPage } from "./browser-page.js";

const folder = mkdtempSync(join(tmpdir(), "kuulas-fake-chrome-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const DOM = '<html><body><pre id="result">{"a":"x &amp; &lt;y&gt;"}</pre></body></html>';

function fakeChrome(name, body) {
  const path = join(folder, name);
  writeFileSync(path, `#!${process.execPath}\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("a page that was printed counts when Chrome then exits with an error", async () => {
  // 2026-12-23: 16 of 18 failures on a busy Mac were this ("Teardown watchdog expired").
  const chrome = fakeChrome(
    "watchdog",
    `console.log(${JSON.stringify(DOM)}); process.exitCode = 2;`,
  );
  assert.deepEqual(await dumpPage("http://x/", { chrome }), { a: "x & <y>" });
});

test("a page that was printed counts at once when Chrome hangs, and Chrome is stopped", async () => {
  const note = join(folder, "hang.json");
  const chrome = fakeChrome(
    "hang",
    `process.on("SIGTERM", () => {});
     const profile = process.argv.find((a) => a.startsWith("--user-data-dir=")).slice(16);
     require("node:fs").writeFileSync(${JSON.stringify(note)}, JSON.stringify({ pid: process.pid, profile }));
     console.log(${JSON.stringify(DOM)}); setInterval(() => {}, 1000);`,
  );
  const began = performance.now();
  assert.deepEqual(await dumpPage("http://x/", { chrome, timeout: 60000 }), { a: "x & <y>" });
  assert.ok(performance.now() - began < 30000, "waited for Chrome to quit");
  const { pid, profile } = JSON.parse(readFileSync(note, "utf8"));
  assert.equal(alive(pid), false, "Chrome was left running");
  assert.equal(existsSync(profile), false, "Chrome's profile folder was left behind");
});

test("a page that never wrote its result fails and says what Chrome said", async () => {
  const chrome = fakeChrome(
    "empty",
    `console.error("Uncaught TypeError: boom");
     console.log('<html><body><pre id="result"></pre></body></html>');`,
  );
  await assert.rejects(dumpPage("http://x/", { chrome }), /wrote no result[\s\S]*boom/);
});

test("an error in the page itself is what the failure says", async () => {
  const dom = '<html><pre id="result">{"harnessError":"TypeError: hit is null"}</pre></html>';
  const chrome = fakeChrome("broken", `console.log(${JSON.stringify(dom)});`);
  await assert.rejects(dumpPage("http://x/", { chrome }), /hit is null/);
});

test("the page gets the same window every time, no warning bar of Chrome's in it", async () => {
  // A fresh profile slides in a bar about --no-sandbox: 556, 539 and 547 px were left of
  // 613, another height each time, and what a test clicked was out of view.
  const chrome = fakeChrome(
    "flags",
    `console.log('<html><pre id="result">' + JSON.stringify(process.argv.slice(2)) + "</pre></html>");`,
  );
  const flags = await dumpPage("http://x/", { chrome, size: "900,500", budget: 1500 });
  for (const flag of ["--test-type", "--window-size=900,500", "--virtual-time-budget=1500"])
    assert.ok(flags.includes(flag), `${flag} is missing`);
});

test("a Chrome that prints nothing fails: at its exit, or at the time limit", async () => {
  const quits = fakeChrome("quits", "process.exitCode = 3;");
  await assert.rejects(dumpPage("http://x/", { chrome: quits }), /exited with 3/);
  const silent = fakeChrome("silent", "setInterval(() => {}, 1000);");
  await assert.rejects(dumpPage("http://x/", { chrome: silent, timeout: 300 }), /in 0.3 s/);
});

test("without Chrome the browser regressions fail, never skip", async () => {
  await assert.rejects(dumpPage("http://x/", { chrome: undefined }), /no Chrome found/);
});

test("the real Chrome runs a page of the tests", async () => {
  const rows = await openPage("menu-shortcut.html", { size: "800,700" });
  assert.equal(rows.length, 2);
});
