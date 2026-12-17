import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const ui = fileURLToPath(new URL("..", import.meta.url));
const chrome = [
  process.env.CHROME,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

let server;
let port;
before(async () => {
  server = createServer((req, res) => {
    if (req.url.startsWith("/api/locales/")) {
      const lang = req.url.endsWith("/fi") ? "fi" : "en";
      res.writeHead(200, { "content-type": "application/json" });
      res.end(readFileSync(join(ui, `../src/kuulas/locales/${lang}.json`)));
      return;
    }
    const path = normalize(join(ui, new URL(req.url, "http://x").pathname));
    if (!path.startsWith(ui) || !existsSync(path)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(readFileSync(path));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});
after(() => server.close());

test("transcript follow button is clickable and scrolls back to the playhead word", async () => {
  assert.ok(chrome, "Chrome required");
  const { stdout } = await run(chrome, [
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--window-size=1280,820",
    "--virtual-time-budget=5000",
    "--dump-dom",
    `http://127.0.0.1:${port}/tests/browser/transcript-follow.html`,
  ]);
  const result = JSON.parse(stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)[1]);
  assert.ok(result.scrollHeight > result.clientHeight, JSON.stringify(result));
  assert.equal(result.hitIsButton, true, JSON.stringify(result));
  assert.ok(result.scrollBeforeClick > 100, JSON.stringify(result));
  assert.ok(result.scrollAfterClick < result.scrollBeforeClick, JSON.stringify(result));
  // Always there, in the heading row, pressed while it follows (owner 2026-12-17).
  assert.equal(result.visibleAtStart, true, JSON.stringify(result));
  assert.equal(result.inHeading, true, JSON.stringify(result));
  assert.equal(result.pressedAtStart, "true", JSON.stringify(result));
  assert.equal(result.pressedAfterScroll, "false", JSON.stringify(result));
  assert.equal(result.pressedAfterClick, "true", JSON.stringify(result));
  // its word follows the language (it stood in English in the Finnish app)
  assert.equal(result.finnish, "Seuraa toistoa", JSON.stringify(result));
});
