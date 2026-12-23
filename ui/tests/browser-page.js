// Runs a page of tests/browser/ in a real Chrome and returns what it wrote, as JSON, into
// <pre id="result">. Needs Chrome or Chromium (set CHROME to point at one); without it the
// tests fail, never skip (docs/PLAN.md, no skipped tests).
//
// The printed page is the answer. How Chrome quits is not: on a busy Mac it printed the
// page and then hung or exited with 2 ("Teardown watchdog expired"), and 16 good answers
// were reported as failures in one run (2026-12-23). So Chrome is killed as soon as the
// page is in, with its helpers, and it gets a profile of its own.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ui = fileURLToPath(new URL("..", import.meta.url));
const found = [
  process.env.CHROME,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((path) => path && existsSync(path));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
// Only a real fault waits this long: a page takes 1-3 s, 30 s was too short under load.
const TIMEOUT_MS = 120000;

let origin;
function serve() {
  origin ??= new Promise((resolve) => {
    const server = createServer((req, res) => {
      const { pathname } = new URL(req.url, "http://x");
      const lang = pathname.match(/^\/api\/locales\/(en|fi)$/)?.[1];
      const path = lang
        ? join(ui, `../src/kuulas/locales/${lang}.json`)
        : normalize(join(ui, pathname));
      if ((!lang && !path.startsWith(ui)) || !existsSync(path)) {
        res.writeHead(404).end();
        return;
      }
      const type = lang ? "application/json" : types[extname(path)];
      res.writeHead(200, { "content-type": type ?? "application/octet-stream" });
      res.end(readFileSync(path));
    });
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`));
    server.unref(); // it never keeps a finished test file running
  });
  return origin;
}

function stop(child) {
  try {
    process.kill(-child.pid, "SIGKILL"); // the group: Chrome's helper processes too
  } catch {
    child.kill("SIGKILL");
  }
}

function printed(url, chrome, { size, budget, timeout }, profile) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      chrome,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--no-first-run",
        "--test-type", // no bar about --no-sandbox: it slides in and shortens the page
        "--use-mock-keychain",
        `--user-data-dir=${profile}`,
        `--window-size=${size}`,
        `--virtual-time-budget=${budget}`,
        "--dump-dom",
        url,
      ],
      { detached: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    let dom = "";
    let said = "";
    let error;
    const limit = setTimeout(() => {
      error = `printed no page in ${timeout / 1000} s`;
      stop(child);
    }, timeout);
    child.stdout.setEncoding("utf8").on("data", (text) => {
      dom += text;
      if (dom.trimEnd().endsWith("</html>")) stop(child);
    });
    child.stderr.setEncoding("utf8").on("data", (text) => {
      said += text;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(limit);
      if (dom.trimEnd().endsWith("</html>")) resolve({ dom, said });
      else reject(new Error(`Chrome ${error ?? `exited with ${code}, no page`}: ${url}\n${said}`));
    });
  });
}

export async function dumpPage(url, options = {}) {
  const chrome = "chrome" in options ? options.chrome : found;
  if (!chrome)
    throw new Error("no Chrome found: install Chrome/Chromium or set CHROME to its path");
  const profile = mkdtempSync(join(tmpdir(), "kuulas-chrome-"));
  try {
    const settings = { size: "800,700", budget: 4000, timeout: TIMEOUT_MS, ...options };
    const { dom, said } = await printed(url, chrome, settings, profile);
    const text = dom.match(/<pre id="result"[^>]*>([\s\S]*?)<\/pre>/)?.[1];
    if (!text) throw new Error(`the page wrote no result: ${url}\n${said}`);
    const result = JSON.parse(
      text
        .replaceAll("&quot;", '"')
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&"),
    );
    if (result?.harnessError) throw new Error(`the page failed: ${url}\n${result.harnessError}`);
    return result;
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

/** The result of tests/browser/<page>. ``size``: the window, "width,height"; ``budget``:
 *  the page's own (virtual) time in ms before its DOM is read. */
export async function openPage(page, options) {
  return dumpPage(`${await serve()}/tests/browser/${page}`, options);
}
