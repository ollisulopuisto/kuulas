// Layout and pointer regressions for the overlay track headers (header redesign,
// 2026-11-18), run in a real browser: the real tracks.js and style.css in
// tests/browser/headers.html. Needs Chrome or Chromium (set CHROME to point at one);
// without it the suite fails, never skips (docs/PLAN.md, no skipped tests).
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
const MIN_NAME_PX = 28;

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

async function measure(query) {
  assert.ok(chrome, "no Chrome found: install Chrome/Chromium or set CHROME to its path");
  const url = `http://127.0.0.1:${port}/tests/browser/headers.html?${query}`;
  const { stdout: dom } = await run(
    chrome,
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      "--window-size=800,700",
      "--virtual-time-budget=4000",
      "--dump-dom",
      url,
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  const text = dom.match(/<pre id="result">([\s\S]*?)<\/pre>/)[1];
  return JSON.parse(text.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
}

test("Chrome or Chromium is installed for the browser regressions", () => {
  assert.ok(chrome, "no Chrome found: install Chrome/Chromium or set CHROME to its path");
});
const overlap = (a, b) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

for (const density of ["comfortable", "compact"]) {
  test(`${density} density: names show whole in pills over transparent lanes`, async () => {
    const { names, bus } = await measure(`density=${density}`);
    const grouped = Object.values(names).filter((item) => item.grouped);
    const plain = Object.values(names).filter((item) => !item.grouped);
    assert.equal(grouped.length, 2);
    assert.equal(plain.length, 2);
    for (const item of [...grouped, ...plain]) {
      // Full names, never an ellipsis (his standing call).
      assert.ok(item.untruncated, `name truncated at ${item.width}px`);
      assert.ok(item.width >= MIN_NAME_PX, `name pill ${item.width}px`);
      // The lane shows through around the card; the strip is the drag handle.
      assert.ok(item.headerTransparent, "the header row hides the waveform");
      assert.ok(item.strip.width >= 24 && item.strip.width <= 36, `strip ${item.strip.width}px`);
    }
    assert.ok(bus.name.width >= MIN_NAME_PX, `bus name ${bus.name.width}px`);
    // Bus members sit further right than ungrouped tracks.
    assert.ok(grouped[0].left > plain[0].left, "grouped names are not indented");
  });
  test(`${density} density: the stored lane inset reaches the name pill's right edge`, async () => {
    const { insets } = await measure(`density=${density}`);
    const items = Object.values(insets);
    assert.ok(
      items.some((item) => item.grouped),
      "a grouped track is measured",
    );
    assert.ok(
      items.some((item) => !item.grouped),
      "an ungrouped track is measured",
    );
    for (const item of items)
      assert.equal(item.stored, item.pillRight, `inset ${item.stored} != pill ${item.pillRight}`);
  });
  // Owner 2026-12-14: a pill at the left, not a band across the timeline (BUGS 142).
  test(`${density}: the bus is a pill at the left with persistent M/S and gain when open`, async () => {
    const { bus } = await measure(`density=${density}&busopen=1`);
    assert.ok(bus.card.width < bus.header.width / 2);
    assert.equal(bus.controlsDisplay, "flex");
    assert.equal(bus.solo, true);
    assert.equal(bus.gainVisible, true);
    assert.ok(bus.gainBox.width >= 30);
    assert.equal(bus.panDisplay, "none");
    assert.equal(bus.stripDisplay, "contents");
    assert.ok(bus.card.height <= bus.header.height);
  });
  test(`${density} density: double-clicking a grouped and an ungrouped name renames it`, async () => {
    for (const open of ["Bob", "Last"]) {
      const result = await measure(`density=${density}&open=${open}`);
      assert.equal(result.nameHit, "track-name");
      assert.equal(result.renameField, true);
    }
  });
}

test("the lane grip's hover shows the teal edge and the grip pill", async () => {
  const { gripHover } = await measure("density=comfortable");
  const hover = gripHover.find((rule) => rule.selector === ".lane-grip:hover");
  const pill = gripHover.find((rule) => rule.selector === ".lane-grip:hover::after");
  assert.ok(hover, "a .lane-grip:hover rule exists");
  assert.match(hover.css, /--signal-preview/, "the hovered grip edge is the preview teal");
  assert.ok(pill, "the grip pill ::after exists");
  assert.match(pill.css, /width:\s*26px/, "pill width mirrors drag-handle.js");
  assert.match(pill.css, /height:\s*12px/, "pill height mirrors drag-handle.js");
  assert.match(pill.css, /border-radius:\s*6px/, "pill is fully rounded");
  assert.match(pill.css, /repeating-linear-gradient/, "the pill carries grip bars");
});

test("the expanded card carries the approved flyout treatment (owner, 2026-11-20)", async () => {
  const result = await measure("density=comfortable&treatment=Bob");
  assert.equal(result.harnessError, undefined);
  const t = result.treatment;
  // Opaque, colour-keyed, shadowed.
  assert.ok(t.cardBg.startsWith("rgb("), `card fill not opaque: ${t.cardBg}`);
  assert.equal(t.cardBorderWidth, "4px");
  assert.equal(t.cardBorderColour, t.colour, "outline is not the track colour");
  assert.notEqual(t.cardShadow, "none", "no drop shadow");
  // Header band with the colour dot, text one size larger than a resting pill.
  assert.notEqual(t.nameBg, "rgba(0, 0, 0, 0)", "the name band is see-through");
  assert.equal(t.nameDot, t.colour, "the band dot is not the track colour");
  assert.ok(t.nameFont > t.collapsedNameFont, "the open name is not larger");
  // Pointer notch aimed at the tab.
  assert.equal(t.notch, t.colour, "no track-colour notch at the tab");
  // 48 px buttons: M, S and the wide mute, same actions as the strip.
  assert.equal(t.bigDisplay, "flex");
  assert.equal(t.bigCount, 3, "M, S and the wide mute");
  for (const size of t.bigSizes) assert.ok(size.height >= 48, `button ${size.height}px tall`);
  assert.ok(t.bigSizes[0].width >= 48 && t.bigSizes[1].width >= 48, "M/S under 48 px wide");
  // TASO / PANO labels in caps.
  assert.equal(result.gainCaptionTransform, "uppercase");
  assert.equal(result.panCaptionTransform, "uppercase");
  // Same actions, mirrored state: the big mute fires the track mute edit and
  // the pressed flags follow the project (M and the wide mute together).
  assert.deepEqual(result.bigMuteCall.slice(0, 2), ["change", "set_track"]);
  assert.deepEqual(result.bigPressedAfter, ["true", "false", "true"]);
});

test("a fast press at Solo's original centre runs only Solo (Devin, #233)", async () => {
  const result = await measure(`density=comfortable&intent=Bob`);
  assert.equal(result.intentImmediate, "none", "hover opens the card at once, without intent");
  // The strip is persistent and nothing shifts, so the press lands on Solo
  // itself: nothing to swallow, nothing to forward.
  assert.equal(result.hitInControls, false, "the in-flight press misses the collapsed strip");
  assert.equal(result.pressSwallowed, false, "the press needs no redirect");
  assert.deepEqual(
    result.calls,
    [["change", "solo", true]],
    "the in-flight press ran anything but an exclusive Solo",
  );
  assert.deepEqual(
    result.callsAfter,
    [
      ["change", "solo", true],
      ["change", "solo", true],
    ],
    "the deliberate Solo click failed",
  );
  // Shift survives: a Shift press is a non-exclusive Solo.
  assert.equal(result.shiftSwallowed, false, "the Shift press needs no redirect");
  assert.deepEqual(
    result.shiftCalls,
    [["change", "solo", false]],
    "the Shift press lost its modifier or ran something else",
  );
  assert.notEqual(result.intentAfter, "none", "the card closes while the pointer rests");
});

test("the card's pan dial never reveals the stray fixed readout (Devin, #233)", async () => {
  const result = await measure(`density=comfortable&pan=Bob`);
  assert.equal(result.panOutputDisplay, "none", "the pan readout shows in the card");
});

test("the card's pan dial is 60 px, beside the buttons; the level rail has its own row", async () => {
  const { pan } = await measure(`density=comfortable&pan=Bob`);
  assert.equal(pan.dialW, 60);
  assert.equal(pan.dialH, 60);
  assert.equal(pan.buttonH, 48, "the buttons keep their size");
  assert.ok(pan.dialClearOfButtons, "the dial does not overlap the buttons");
  assert.ok(pan.gainBelowButtons, "the level sits under the buttons row");
  assert.ok(pan.gainFullWidth, "the level rail spans the card");
});

for (const [lane, above] of [
  [80, false],
  [129, false],
  [130, true],
  [240, true],
]) {
  test(`${lane}px lane: the name pill is ${above ? "above" : "right of"} the control pill`, async () => {
    const { namePos } = await measure(`density=comfortable&lane=${lane}&namepos=Alice`);
    assert.equal(namePos.above, above, JSON.stringify(namePos));
    assert.equal(namePos.right, !above, JSON.stringify(namePos));
  });
}

for (const lane of [80, 140, 240]) {
  test(`${lane}px lane: the pinned popover leaves the resize grip alone`, async () => {
    const result = await measure(`density=comfortable&lane=${lane}&open=Bob`);
    assert.ok(result.flyout, "the popover opens from the disclosure");
    assert.equal(result.controlsOpen, true, "pinning keeps the card expanded");
    assert.equal(result.gripHit, true, "the grip is what a pointer hits at its centre");
    assert.equal(overlap(result.flyout, result.grip), false);
    assert.deepEqual(result.calls, [["setLaneHeight", "t2", null]], "double-click resets the lane");
  });
}

// The name becomes the open card's header band on every lane height (owner, 2026-12-02): it
// stretches across the card and sits at the card's top, whether it rested beside the control
// pill (80 px) or above it (name-top lanes, 130 px and up).
for (const [lane, nameTop] of [
  [80, false],
  [140, true],
  [240, true],
]) {
  test(`${lane}px lane: the name becomes the card's header band on open`, async () => {
    const { nameStay } = await measure(`density=comfortable&lane=${lane}&namestay=Alice`);
    assert.equal(nameStay.nameTop, nameTop, `expected nameTop=${nameTop}`);
    assert.ok(
      nameStay.openName.width > nameStay.collapsedName.width + 20,
      `the band did not stretch on open: ${JSON.stringify(nameStay)}`,
    );
    // The band heads the card's right column: level with the strip's top, right of the strip.
    assert.ok(
      Math.abs(nameStay.openName.top - nameStay.openStrip.top) < 1,
      `the band is not level with the strip's top: ${JSON.stringify(nameStay)}`,
    );
    assert.ok(
      nameStay.openName.left >= nameStay.openStrip.left + nameStay.openStrip.width - 0.5,
      `the band is not right of the strip: ${JSON.stringify(nameStay)}`,
    );
  });
}

for (const density of ["comfortable", "compact"]) {
  test(`${density} density: the hover rule - intent, grace, pin, no gap trigger`, async () => {
    const result = await measure(`density=${density}&hover=Bob`);
    assert.equal(result.harnessError, undefined);
    // Opens only after ~120 ms on the strip, never at once.
    assert.equal(result.openAt60, false, "the card opens without the intent delay");
    assert.equal(result.openAt200, true, "the card never opens over the strip");
    // Open while the pointer is anywhere inside the expanded card.
    assert.equal(result.openInsideCard, true, "the card closes while the pointer rests in it");
    // ~250 ms close grace.
    assert.equal(result.openAfterLeave100, true, "the card closes without its close grace");
    assert.equal(result.openAfterLeave400, false, "the card never closes after the pointer left");
    // The card gaps and the area past the pill are not a trigger.
    assert.equal(result.openFromGap, false, "the card opens from a gap past the pill");
    // The name pill is not a hover trigger (owner, 2026-11-19); its click still pins.
    assert.equal(result.openFromName, false, "hovering the name pill opens the card");
    assert.equal(result.pinnedAfterLeave, true, "a name click does not pin the card open");
    assert.equal(result.openAfterOutsideClick, false, "clicking elsewhere does not unpin");
    assert.equal(result.openAfterEsc, false, "Escape does not unpin");
    // Double-click renames, and must not leave the card pinned.
    assert.equal(result.renameStillWorks, true, "double-click no longer renames");
    assert.equal(result.pinnedByDblclick, false, "a rename double-click pinned the card");
    // No layout shift under the pointer: the strip does not move when the card opens.
    assert.equal(result.noShift, true, "the strip moves when the card opens");
  });
}

test("Escape on a pinned header is consumed before the global key dispatcher", async () => {
  // Devin review on #240: the dispatcher (document, bubble phase) would also
  // run goHome on the same press, clearing the clip selection and marks.
  const result = await measure("esc=1");
  assert.equal(result.harnessError, undefined);
  assert.equal(result.pinned, true, "the name click did not pin the card");
  assert.equal(result.unpinned, true, "Escape did not unpin the card");
  assert.equal(
    result.globalAfterPinnedEsc,
    0,
    "the pinned-header Escape leaked to the global key dispatcher",
  );
  assert.equal(
    result.globalAfterPlainEsc,
    1,
    "a plain Escape no longer reaches the global key dispatcher",
  );
  // Round 2: with the controls flyout open over a pinned card, the same
  // press dismisses the flyout too.
  assert.equal(result.flyoutOpen, true, "the disclosure did not open the flyout");
  assert.equal(result.flyoutAfterEsc, false, "Escape left the controls flyout open");
  assert.equal(result.pinnedAfterFlyoutEsc, false, "Escape did not unpin the card");
});

test("a compact lane hides the read-only state column but keeps the hover rule", async () => {
  const result = await measure(`density=compact&lane=32&hover=Bob`);
  assert.equal(result.openAt200, true, "the compact card never opens");
});

test("inline rename keeps the name pill's position and size", async () => {
  const result = await measure("rename=1");
  assert.deepEqual(result.renameBox, result.renameBefore);
  assert.equal(result.renameSelected, true);
  assert.equal(result.renameClosed, true);
  assert.deepEqual(result.renameCalls, [
    ["change", "set_track", { track_id: "t1", name: "New name" }],
  ]);
});
for (const query of ["key=Escape", "value=%20%20", "value=Alice"]) {
  test(`inline rename makes no edit for ${query}`, async () => {
    const result = await measure(`rename=1&${query}`);
    assert.equal(result.renameClosed, true);
    assert.deepEqual(result.renameCalls, []);
  });
}

for (const density of ["comfortable", "compact"]) {
  test(`${density}: bus controls stay above its first member header`, async () => {
    const { bus, names } = await measure(`density=${density}`);
    const first = names.Alice;
    assert.ok(
      bus.card.top + bus.card.height <= first.header.top,
      "bus card overlaps the first member",
    );
  });
}

for (const density of ["comfortable", "compact"]) {
  test(`${density}: expanded bus card stays within the bus row`, async () => {
    const { bus, names } = await measure(`density=${density}&busopen=1`);
    assert.ok(
      bus.card.top + bus.card.height <= names.Alice.header.top,
      `expanded bus ends ${bus.card.top + bus.card.height}, member begins ${names.Alice.header.top}`,
    );
  });
}

for (const lane of [40, 80, 120]) {
  test(`${lane}px: track strips stay within their own lanes`, async () => {
    const { names } = await measure(`lane=${lane}`);
    for (const item of Object.values(names))
      assert.ok(
        item.strip.top + item.strip.height <= item.header.top + item.header.height,
        `strip ends ${item.strip.top + item.strip.height}, lane ends ${item.header.top + item.header.height}`,
      );
  });
}

test("bus strip controls dispatch solo members, mute, fold and gain edits", async () => {
  const result = await measure("busactions=1");
  assert.deepEqual(result.calls, [
    ["change", "solo", false],
    ["change", "solo", false],
    ["change", "set_bus"],
    ["toggleBus", "b1"],
    ["change", "set_bus"],
  ]);
});

test("a single-track bus keeps its separate strip and fold control", async () => {
  const result = await measure("single=1");
  assert.ok(result.bus.card.width < result.bus.header.width / 2);
  assert.ok(result.bus.card.top + result.bus.card.height <= result.names.Alice.header.top);
  const chevron = result.bus.boxes.find((box) => box.class === "bus-chevron");
  assert.notEqual(chevron.display, "none");
});

test("a press on the bus row beside the pill falls through to the timeline", async () => {
  const { bus } = await measure("");
  assert.equal(bus.rowHitsHeader, false);
  assert.ok(bus.header.height <= 32);
});

test("bus gain stays hidden in the resting basic strip", async () => {
  const { bus } = await measure("single=1");
  assert.equal(bus.controlsDisplay, "none");
  assert.equal(bus.solo, true);
});

test("bus controls use track header intent and leave grace", async () => {
  const result = await measure("bushover=1");
  assert.equal(result.busResting, false);
  assert.equal(result.busEarly, false);
  assert.equal(result.busAfterIntent, true);
  assert.equal(result.busAfterLeave, false);
});

test("Escape dismisses explicit bus controls once, then reaches timeline marks", async () => {
  const result = await measure("busescape=1");
  assert.equal(result.busFirstEscKeptMarks, true);
  assert.equal(result.busSecondEscClearedMarks, true);
});
