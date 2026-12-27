// The motion language (owner, 2026-10-18): one setting turns every cue into
// a full animation, a subtle one, or a static highlight with the same meaning.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { CUES, cueFor, MOTION_MODES, motionMode, motionOff } from "../motion.js";

describe("motionMode", () => {
  test("default full; the OS asking for reduced motion makes the default off", () => {
    assert.deepEqual(MOTION_MODES, ["full", "subtle", "off"]);
    assert.equal(motionMode(null, false), "full");
    assert.equal(motionMode(null, true), "off");
  });

  test("an explicit choice wins over the OS; junk falls back to the default", () => {
    assert.equal(motionMode("subtle", true), "subtle");
    assert.equal(motionMode("off", false), "off");
    assert.equal(motionMode("wobbly", false), "full");
  });
});

describe("cueFor", () => {
  test("every cue has a duration token, an easing token and a static fallback", () => {
    for (const [name, cue] of Object.entries(CUES)) {
      assert.match(cue.duration, /^--dur-/, name);
      assert.match(cue.easing, /^--ease-/, name);
      assert.ok(cue.still.length > 10, `${name} needs a static alternative`);
      assert.ok(cue.ms >= 90 && cue.ms <= 600, `${name}: ${cue.ms} ms is not gentle`);
    }
  });

  test("full animates, subtle shortens and drops movement, off gives the still highlight", () => {
    const full = cueFor("undo-flash", "full");
    assert.equal(full.animate, true);
    const subtle = cueFor("ripple-close", "subtle");
    assert.equal(subtle.animate, true);
    assert.equal(subtle.move, false, "subtle never moves things, only fades");
    assert.ok(subtle.ms < CUES["ripple-close"].ms);
    const off = cueFor("undo-flash", "off");
    assert.equal(off.animate, false);
    assert.equal(off.still, CUES["undo-flash"].still);
  });

  test("nothing animates while playing except the playhead", () => {
    assert.equal(cueFor("candidate-pulse", "full", { playing: true }).animate, false);
    assert.equal(cueFor("playhead-ease", "full", { playing: true }).animate, false);
  });

  test("an unknown cue is a still no-op", () => {
    assert.deepEqual(cueFor("nope", "full"), { animate: false, move: false, ms: 0, still: "" });
  });
});

describe("Animation off", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  // Rules with their selectors; @media and @keyframes heads fall away with the inner blocks.
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
    ([, selector, body]) => ({ selector: selector.trim(), body }),
  );

  test("stops every animation and transition: a --dur token (0 when off) or a rule for off", () => {
    const off = rules
      .filter((rule) => rule.selector.includes('[data-motion="off"]'))
      .map((rule) => rule.selector)
      .join("\n");
    const loose = [];
    for (const { selector, body } of rules) {
      for (const [, name, value] of body.matchAll(/(?<![\w-])(animation|transition):([^;]*)/g)) {
        if (value.trim() === "none" || value.includes("var(--dur-")) continue;
        // The strip gets no data-move of its own when animation is off (candidate-strip.js).
        if (selector.includes("[data-move=")) continue;
        const target = selector
          .split(/[\s,]+/)
          .pop()
          .split(":")[0];
        if (!off.includes(target)) loose.push(`${selector} { ${name}:${value} }`);
      }
    }
    assert.deepEqual(loose, []);
  });

  test("the app's own code asks the setting, not only the system", () => {
    const dir = new URL("../", import.meta.url);
    const asking = readdirSync(dir)
      .filter((name) => name.endsWith(".js"))
      .filter((name) =>
        readFileSync(new URL(name, dir), "utf8").includes("(prefers-reduced-motion"),
      );
    assert.deepEqual(asking, ["app.js"]); // where the setting's default comes from
  });

  test("motionOff reads the mode in force", () => {
    assert.equal(motionOff({ dataset: { motion: "off" } }), true);
    assert.equal(motionOff({ dataset: { motion: "full" } }), false);
    assert.equal(motionOff(undefined), false);
  });
});
