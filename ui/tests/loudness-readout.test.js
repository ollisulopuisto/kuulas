import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  contextualReadout,
  createLoudnessLoader,
  levelKey,
  readoutText,
  trackReadout,
} from "../loudness-readout.js";

const ready = (tracks, head = "h1") => ({ head, status: "ready", tracks });

describe("trackReadout", () => {
  test("nothing known or a failed measure shows nothing", () => {
    assert.equal(trackReadout(null, "t1").phase, "none");
    assert.equal(trackReadout({ head: "h", status: "failed", tracks: {} }, "t1").phase, "none");
  });

  test("a value with its target is tinted by the loudness rule", () => {
    const r = trackReadout(ready({ t1: { integrated: -21.3, target: -19 } }), "t1");
    assert.deepEqual(
      { phase: r.phase, state: r.state, stale: r.stale },
      { phase: "value", state: "notice", stale: false },
    );
    assert.equal(trackReadout(ready({ t1: { integrated: -20, target: -19 } }), "t1").state, "ok");
    assert.equal(trackReadout(ready({ t1: { integrated: -30, target: -19 } }), "t1").state, "warn");
  });

  test("no target: the value shows untinted", () => {
    const r = trackReadout(ready({ t1: { integrated: -21.3, target: null } }), "t1");
    assert.equal(r.phase, "value");
    assert.equal(r.state, "none");
  });

  test("a silent track (no integrated value) shows nothing", () => {
    assert.equal(
      trackReadout(ready({ t1: { integrated: null, target: -19 } }), "t1").phase,
      "none",
    );
  });

  test("a track the server did not report (no clips) shows nothing once ready", () => {
    assert.equal(trackReadout(ready({}), "t9").phase, "none");
  });

  test("while measuring: dots when there is no value yet, the old value marked stale", () => {
    assert.equal(trackReadout({ head: "h", status: "pending", tracks: {} }, "t1").phase, "pending");
    const r = trackReadout(
      { head: "h", status: "pending", tracks: { t1: { integrated: -19, target: -19 } } },
      "t1",
    );
    assert.equal(r.phase, "value");
    assert.equal(r.stale, true);
  });
});

describe("readoutText", () => {
  const num = (v, { digits = 0 } = {}) => v.toFixed(digits).replace("-", "−");
  const t = (key, vars) =>
    key === "ui.loudness.readout"
      ? `${vars.value} / ${vars.target} LUFS`
      : key === "ui.loudness.readout_no_target"
        ? `${vars.value} LUFS`
        : key;

  test("value with one decimal, a whole-number target without", () => {
    const r = trackReadout(ready({ t1: { integrated: -21.34, target: -19 } }), "t1");
    assert.equal(readoutText(r, num, t), "−21.3 / −19 LUFS");
  });

  test("a fractional target keeps its decimal", () => {
    const r = trackReadout(ready({ t1: { integrated: -21.34, target: -18.5 } }), "t1");
    assert.equal(readoutText(r, num, t), "−21.3 / −18.5 LUFS");
  });

  test("no target, pending, none", () => {
    const r = trackReadout(ready({ t1: { integrated: -21.34, target: null } }), "t1");
    assert.equal(readoutText(r, num, t), "−21.3 LUFS");
    assert.equal(readoutText({ phase: "pending" }, num, t), "…");
    assert.equal(readoutText({ phase: "none" }, num, t), "");
  });
});

// A manual clock: timers run when the test says so.
function clock() {
  const timers = new Map();
  let next = 1;
  return {
    setTimer: (fn, ms) => {
      timers.set(next, { fn, ms });
      return next++;
    },
    clearTimer: (id) => timers.delete(id),
    fire: () => {
      const all = [...timers.values()];
      timers.clear();
      for (const timer of all) timer.fn();
    },
    pending: () => timers.size,
    delays: () => [...timers.values()].map((t) => t.ms),
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

const body = (id, integrated) => ({ tracks: [{ track_id: id, integrated, target_lufs: -19 }] });

describe("createLoudnessLoader", () => {
  function make(fetchCurve) {
    const c = clock();
    const patches = [];
    const loader = createLoudnessLoader({
      fetchCurve,
      onChange: (p) => patches.push(p),
      delayMs: 700,
      setTimer: c.setTimer,
      clearTimer: c.clearTimer,
    });
    return { c, patches, loader };
  }
  const last = (patches) => patches[patches.length - 1];

  test("nothing is asked until the project has settled, and edits restart the wait", () => {
    let calls = 0;
    const { c, loader } = make(() => {
      calls += 1;
      return Promise.resolve(body("t1", -20));
    });
    loader.settle("h1");
    loader.settle("h2");
    loader.settle("h3");
    assert.equal(calls, 0);
    assert.equal(c.pending(), 1);
    c.fire();
    assert.equal(calls, 1);
  });

  test("pending is announced at once, ready with the tracks keyed by id", async () => {
    const { c, patches, loader } = make(() => Promise.resolve(body("t1", -20.4)));
    loader.settle("h1");
    assert.equal(last(patches).loudness.status, "pending");
    c.fire();
    await new Promise((r) => setImmediate(r));
    const got = last(patches).loudness;
    assert.equal(got.status, "ready");
    assert.equal(got.head, "h1");
    assert.deepEqual(got.tracks.t1, { integrated: -20.4, target: -19 });
  });

  test("a stale answer is dropped and its request cancelled", async () => {
    const first = deferred();
    const second = deferred();
    const queue = [first, second];
    const signals = [];
    const { c, patches, loader } = make((signal) => {
      signals.push(signal);
      return queue.shift().promise;
    });
    loader.settle("h1");
    c.fire();
    loader.settle("h2");
    assert.equal(signals[0].aborted, true);
    c.fire();
    second.resolve(body("t1", -18));
    first.resolve(body("t1", -30));
    await new Promise((r) => setImmediate(r));
    const got = last(patches).loudness;
    assert.equal(got.head, "h2");
    assert.equal(got.tracks.t1.integrated, -18);
  });

  test("a head seen before is served from the cache without asking again", async () => {
    let calls = 0;
    const { c, patches, loader } = make(() => {
      calls += 1;
      return Promise.resolve(body("t1", -20));
    });
    loader.settle("h1");
    c.fire();
    await new Promise((r) => setImmediate(r));
    loader.settle("h2");
    c.fire();
    await new Promise((r) => setImmediate(r));
    loader.settle("h1"); // undo
    assert.equal(c.pending(), 0);
    assert.equal(calls, 2);
    assert.equal(last(patches).loudness.head, "h1");
    assert.equal(last(patches).loudness.status, "ready");
  });

  test("a failure shows nothing, is not cached and is asked again only after a back-off", async () => {
    let calls = 0;
    const { c, patches, loader } = make(() => {
      calls += 1;
      return Promise.reject(new Error("boom"));
    });
    const flush = () => new Promise((r) => setImmediate(r));
    loader.settle("h1");
    c.fire();
    await flush();
    assert.equal(last(patches).loudness.status, "failed");
    // Every store change settles again: none of them may ask at once (each ask
    // used to start an analysis process; owner's ps, 2026-10-20).
    for (let i = 0; i < 20; i += 1) loader.settle("h1");
    assert.equal(calls, 1);
    const waits = [];
    for (let i = 0; i < 4; i += 1) {
      waits.push(c.delays()[0]);
      c.fire();
      await flush();
    }
    assert.equal(calls, 5);
    assert.deepEqual(waits, [5000, 10000, 20000, 40000]);
  });

  test("an edit after a failure waits out the back-off too", async () => {
    let calls = 0;
    const { c, loader } = make(() => {
      calls += 1;
      return Promise.reject(new Error("boom"));
    });
    loader.settle("h1");
    c.fire();
    await new Promise((r) => setImmediate(r));
    loader.settle("h2");
    assert.deepEqual(c.delays(), [5000]); // the back-off's retry, no new ask
    c.fire();
    assert.equal(calls, 2);
  });

  test("a success resets the back-off", async () => {
    let fail = true;
    const { c, loader } = make(() =>
      fail ? Promise.reject(new Error("boom")) : Promise.resolve(body("t1", -20)),
    );
    const flush = () => new Promise((r) => setImmediate(r));
    loader.settle("h1");
    c.fire();
    await flush();
    fail = false;
    c.fire(); // the retry succeeds
    await flush();
    loader.settle("h2");
    assert.deepEqual(c.delays(), [700]);
  });

  test("settling on the head already shown or being asked changes nothing", async () => {
    const { c, patches, loader } = make(() => Promise.resolve(body("t1", -20)));
    loader.settle("h1");
    c.fire();
    await new Promise((r) => setImmediate(r));
    const n = patches.length;
    loader.settle("h1");
    assert.equal(patches.length, n);
    assert.equal(c.pending(), 0);
  });

  test("no head (no project) is ignored", () => {
    const { c, patches, loader } = make(() => Promise.resolve(body("t1", -20)));
    loader.settle(null);
    assert.equal(patches.length, 0);
    assert.equal(c.pending(), 0);
  });
});

test("contextual loudness distinguishes missing and pending stale measurements", () => {
  const t = (key, args) => (args ? `${args.value} / ${args.target} LUFS` : key);
  const f = String;
  assert.equal(contextualReadout(null, "t", f, t), "ui.loudness.unavailable");
  assert.equal(
    contextualReadout({ status: "pending", tracks: {} }, "t", f, t),
    "ui.loudness.pending",
  );
  assert.match(
    contextualReadout(
      { status: "pending", tracks: { t: { integrated: -22, target: -19 } } },
      "t",
      f,
      t,
    ),
    /-22 \/ -19 LUFS · ui.loudness.updating/,
  );
});

describe('the headers\' measure stays light (owner 2026-12-14: "cpu still killing us")', () => {
  test("the loader waits two seconds after the last edit by default", () => {
    const delays = [];
    const loader = createLoudnessLoader({
      fetchCurve: () => Promise.resolve({ tracks: [] }),
      onChange: () => {},
      setTimer: (_fn, ms) => {
        delays.push(ms);
        return delays.length;
      },
      clearTimer: () => {},
    });
    loader.settle("h1");
    assert.deepEqual(delays, [2000]);
  });

  test("the request leaves the mix out: the headers read only the tracks", async () => {
    const { readFileSync } = await import("node:fs");
    const api = readFileSync(new URL("../api.js", import.meta.url), "utf8");
    assert.match(api, /getLoudnessCurve = \(signal\) => json\("\/api\/loudness-curve\?mix=0"/);
  });
});

describe('cuts do not measure again (owner 2026-12-14: "I cut every track from start to end")', () => {
  const clip = (over = {}) => ({
    id: "c1",
    media: "m1",
    start: 0,
    offset: 0,
    length: 48000,
    gain_db: 0,
    pan: 0,
    fade_in: 0,
    fade_out: 0,
    muted: false,
    envelope: [],
    ...over,
  });
  const project = (clips, track = {}) => ({
    rate: 48000,
    tracks: [
      {
        id: "t1",
        name: "Olli",
        kind: "speech",
        speaker: "",
        bus: null,
        gain_db: 0,
        pan: 0,
        mute: false,
        solo: false,
        automation: [],
        mono: true,
        clips,
        ...track,
      },
    ],
    buses: [],
  });
  const base = project([clip(), clip({ id: "c2", start: 96000, offset: 96000 })]);

  test("reads the clips once per project: the playhead asks 30 times a second", () => {
    let read = 0;
    const counted = {
      get media() {
        read++;
        return "m1";
      },
    };
    const project = { rate: 48000, tracks: [{ id: "t1", clips: [counted] }] };
    const key = levelKey(project);
    const once = read;
    for (let i = 0; i < 30; i++) assert.equal(levelKey(project), key);
    assert.equal(read, once);
    assert.equal(levelKey(null), null);
  });
  test("a cut, a split, a move, a trim and a deleted clip keep the key", () => {
    const key = levelKey(base);
    const split = project([
      clip({ length: 24000 }),
      clip({ id: "c3", start: 24000, offset: 24000, length: 24000 }),
      clip({ id: "c2", start: 96000, offset: 96000 }),
    ]);
    assert.equal(levelKey(split), key);
    const moved = project([clip({ start: 1000 }), clip({ id: "c2", start: 50000, offset: 96000 })]);
    assert.equal(levelKey(moved), key);
    assert.equal(levelKey(project([clip()])), key);
    assert.equal(levelKey(project([clip({ length: 100 }), clip({ id: "c2", fade_in: 480 })])), key);
    assert.equal(levelKey(project([clip(), clip({ id: "c2", muted: true })])), key);
  });

  test("renaming, muting or soloing a track keeps the key", () => {
    const key = levelKey(base);
    const clips = base.tracks[0].clips;
    assert.equal(levelKey(project(clips, { name: "Kari", mute: true, solo: true })), key);
  });

  test("a track or clip gain, an envelope, automation, new material or a target change it", () => {
    const key = levelKey(base);
    const clips = base.tracks[0].clips;
    assert.notEqual(levelKey(project(clips, { gain_db: -3 })), key);
    assert.notEqual(levelKey(project(clips, { automation: [[0, -6]] })), key);
    assert.notEqual(levelKey(project(clips, { mono: false })), key);
    assert.notEqual(levelKey(project(clips, { target_lufs: -16 })), key);
    assert.notEqual(levelKey(project([clip({ gain_db: 4 }), clips[1]])), key);
    assert.notEqual(levelKey(project([clip({ envelope: [[0, -3]] }), clips[1]])), key);
    assert.notEqual(levelKey(project([...clips, clip({ id: "c4", media: "m2" })])), key);
    const second = { ...base, tracks: [...base.tracks, { ...base.tracks[0], id: "t2" }] };
    assert.notEqual(levelKey(second), key);
  });

  test("no project, no key", () => {
    assert.equal(levelKey(null), null);
  });

  test("the app settles the loader on the level key, not on every head", async () => {
    const { readFileSync } = await import("node:fs");
    const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
    assert.match(app, /loudnessLoader\.settle\(levelKey\(getState\(\)\.project\)\)/);
  });
});
