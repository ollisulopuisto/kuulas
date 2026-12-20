// Real-browser contract for the dock's clock: at ordinary window widths the playhead time is
// shown whole, never hidden and never cut to "0:" (it was hidden at every width: the column
// it lived in was the sliver beside the speaker names).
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

async function measure(width) {
  const { stdout: dom } = await run(
    chrome,
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      `--window-size=${width},900`,
      "--virtual-time-budget=3000",
      "--dump-dom",
      `http://127.0.0.1:${port}/tests/browser/dock-clock.html`,
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  const text = dom.match(/<pre id="result">([\s\S]*?)<\/pre>/)[1];
  return JSON.parse(text.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
}

for (const width of [1280, 1440, 1700]) {
  test(`the dock clock shows whole at ${width} px`, async () => {
    assert.ok(chrome, "no Chrome found: install Chrome/Chromium or set CHROME to its path");
    const result = await measure(width);
    for (const form of ["minute", "hour"]) {
      assert.equal(result[form].visible, true, `${form} form hidden: ${JSON.stringify(result)}`);
      assert.equal(result[form].clipped, false, `${form} form cut: ${JSON.stringify(result)}`);
    }
  });
}
