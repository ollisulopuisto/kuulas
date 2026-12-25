// Preview mix: which stretch a press takes, what is sent, and the course of it (mix, hear, compare,
// change the edit, close) against a fake server and transport.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { migrateForm } from "../automix-model.js";
import { escapeAction, runEscape } from "../escape.js";
import { DEFAULT_KEYMAP } from "../keymap-default.js";
import { activeLoop, loopBand } from "../loop-range.js";
import { createMixPreview } from "../mix-preview.js";
import {
  barView,
  DEFAULT_SECONDS,
  markedRange,
  pressAction,
  previewBody,
  wantedRange,
} from "../mix-preview-model.js";
import { serverPatch } from "../store.js";
import { createTransport } from "../transport.js";

const RATE = 48000;
const s = (seconds) => seconds * RATE;
const t = (key, values = {}) => `${key}${JSON.stringify(values)}`;

const server = (over = {}) => ({
  available: true,
  current: true,
  range: [s(60), s(90)],
  asked: [s(60), s(90)],
  reason: null,
  listening: false,
  ...over,
});
const bar = (over = {}) => ({
  range: [s(60), s(90)],
  asked: [s(60), s(90)],
  job: null,
  percent: 0,
  note: "",
  ...over,
});

describe("which stretch", () => {
  const where = (over) =>
    wantedRange({
      selected: null,
      preview: null,
      playhead: 0,
      length: s(600),
      rate: RATE,
      ...over,
    });

  test("what is marked or selected, cut at the end of the edit", () => {
    assert.deepEqual(where({ selected: [s(60), s(90)] }), [s(60), s(90)]);
    assert.deepEqual(where({ selected: [s(590), s(700)] }), [s(590), s(600)]);
  });

  test("nothing marked: half a minute from the playhead, whole frames", () => {
    assert.deepEqual(where({ playhead: s(100) + 0.4 }), [s(100), s(100 + DEFAULT_SECONDS)]);
  });

  test("near the end: the last half minute; a short edit: all of it; none: nothing", () => {
    assert.deepEqual(where({ playhead: s(595) }), [s(570), s(600)]);
    assert.deepEqual(where({ playhead: s(5), length: s(10) }), [0, s(10)]);
    assert.equal(where({ length: 0 }), null);
  });

  test("the playhead still on the last stretch: that one again, not a new one", () => {
    assert.deepEqual(where({ preview: server(), playhead: s(70) }), [s(60), s(90)]);
    assert.deepEqual(where({ preview: server(), playhead: s(95) }), [s(95), s(125)]);
  });
});

describe("what a press does", () => {
  test("no bar: make one", () => {
    assert.equal(pressAction({ bar: null, preview: server(), marks: null }), "make");
  });
  test("mixing: wait", () => {
    assert.equal(pressAction({ bar: bar({ job: "j" }), preview: null, marks: null }), "wait");
  });
  test("ready: the other side", () => {
    assert.equal(pressAction({ bar: bar(), preview: server(), marks: null }), "flip");
    assert.equal(pressAction({ bar: bar(), preview: server(), marks: [s(60), s(90)] }), "flip");
  });
  test("marks elsewhere: another stretch", () => {
    assert.equal(pressAction({ bar: bar(), preview: server(), marks: [0, s(9)] }), "make");
  });
  test("the edit changed there, or it is another window's preview: mix again", () => {
    const old = server({ current: false, reason: "edited" });
    assert.equal(pressAction({ bar: bar(), preview: old, marks: null }), "again");
    const other = server({ range: [0, s(5)] });
    assert.equal(pressAction({ bar: bar(), preview: other, marks: null }), "again");
  });
  test("marks are a pair in order", () => {
    assert.deepEqual(markedRange({ inPoint: 0, outPoint: 5 }), [0, 5]);
    assert.equal(markedRange({ inPoint: 5, outPoint: 5 }), null);
    assert.equal(markedRange({ inPoint: 5, outPoint: null }), null);
  });
});

describe("what is sent", () => {
  test("the dialog's loudness, and no ad spot or finished file", () => {
    const form = { ...migrateForm(null), targetLufs: "-14", adBreak: "10:00" };
    assert.deepEqual(previewBody({}, form, [1, 2]), { range: [1, 2], target_lufs: -14 });
  });
  test("what Kuulas already did is told to the automixer, as from the dialog", () => {
    const settings = {
      option_specs: [
        {
          key: "balance_speakers_max_db",
          kind: "number",
          default: 6,
          min: 0,
          max: 6,
          group: "speech",
        },
        { key: "speech_lev", kind: "bool", default: true, group: "speech" },
      ],
      done_in_kuulas: {},
      resolved: { options: { speech_lev: false } },
      balance_cap: 2.5,
      capabilities: {},
    };
    assert.deepEqual(previewBody(settings, migrateForm(null), [1, 2]).options, {
      balance_speakers_max_db: 2.5,
      speech_lev: false,
    });
  });
});

describe("the bar", () => {
  test("closed, mixing, ready, old", () => {
    assert.equal(barView(null, server(), RATE, t), null);
    const mixing = barView(bar({ job: "j", percent: 40 }), null, RATE, t);
    assert.equal(mixing.state, "mixing");
    assert.equal(mixing.note, t("ui.preview.mixing", { percent: 40 }));
    assert.match(mixing.text, /1:00–1:30/);
    assert.equal(barView(bar({ job: "j", note: "Paused" }), null, RATE, t).note, "Paused");
    const ready = barView(bar(), server({ listening: true }), RATE, t);
    assert.deepEqual([ready.state, ready.mixed, ready.note], ["ready", true, ""]);
    const old = barView(bar(), server({ current: false, reason: "edited" }), RATE, t);
    assert.deepEqual([old.state, old.note], ["stale", t("ui.preview.stale")]);
    const gone = barView(bar(), server({ current: false, reason: "missing" }), RATE, t);
    assert.equal(gone.note, t("ui.preview.missing"));
  });
});

describe("the loop", () => {
  const state = { previewBar: bar(), playhead: s(70), loop: false };
  test("the stretch loops while the bar is open, whichever side plays", () => {
    assert.deepEqual(activeLoop(state), [s(60), s(90)]);
    assert.equal(activeLoop({ ...state, previewBar: null }), null);
  });
  test("playing from elsewhere is not pulled back into it", () => {
    assert.equal(activeLoop(state, s(90)), null);
    assert.equal(activeLoop({ ...state, playhead: s(10) }), null);
  });
  test("the ruler's band stays on the stretch wherever the playhead is", () => {
    assert.deepEqual(loopBand({ ...state, playhead: 0 }), [s(60), s(90)]);
    assert.equal(loopBand({ playhead: 0 }), null);
  });
});

describe("Esc", () => {
  test("closes the bar before it touches the marks, after a text field", () => {
    const input = { inTextField: false, inPoint: 1, outPoint: 2, previewBar: true };
    assert.equal(escapeAction(input), "close_preview");
    assert.equal(escapeAction({ ...input, inTextField: true }), "blur");
    assert.equal(escapeAction({ ...input, previewBar: false }), "clear");
    const done = [];
    runEscape(input, {
      closePreview: () => done.push("close"),
      focusTimeline: () => done.push("focus"),
    });
    assert.deepEqual(done, ["close", "focus"]);
  });
});

test("the server's answer is put in the state", () => {
  assert.deepEqual(serverPatch({ mix_preview: server() }).mixPreview, server());
});

// -- the course of it ------------------------------------------------------------------------

/** A server that mixes when told to, and the page's state around the real controller. */
function setup(over = {}) {
  let state = { previewBar: null, mixPreview: null, playing: false, playhead: s(70), ...over };
  const log = [];
  const errors = [];
  const failed = [];
  const remote = { preview: null, job: null, refuse: null };
  const getState = () => state;
  const setState = (patch) => {
    state = { ...state, ...patch };
  };
  const answer = () => ({ mix_preview: remote.preview });
  const api = {
    automixerSettings: async () => ({}),
    mixPreview: async (body) => {
      log.push(["mix", body.range]);
      if (remote.refuse) throw remote.refuse;
      const at = body.range;
      const have = remote.preview;
      if (have?.current && have.range[0] === at[0] && have.range[1] === at[1])
        return { jobs: [], range: at };
      remote.job = { id: `j${log.length}`, state: "running", progress: 0.4, range: at };
      return { jobs: [remote.job.id], range: at };
    },
    getJobs: async () => ({ jobs: remote.job ? [remote.job] : [] }),
    cancelJob: async (id) => {
      log.push(["cancel", id]);
      remote.job = { ...remote.job, state: "cancelled" };
    },
    getState: async () => answer(),
    mixPreviewListen: async (on) => {
      log.push(["listen", on]);
      remote.preview = { ...remote.preview, listening: on };
      return answer();
    },
  };
  let mixer = null;
  const transport = createTransport({
    post: async (action, at, until, _skip, options) => {
      if (action !== "stop") await mixer.beforePlay(at, until);
      log.push([action, at, options?.loop ?? null]);
      return { playing: action === "play" || (action === "seek" && state.playing), position: at };
    },
    getState,
    setState,
    onError: (e) => errors.push(e),
  });
  const steps = [];
  mixer = createMixPreview({
    api,
    getState,
    setState,
    apply: (r) => setState(serverPatch(r)),
    transport,
    selected: () => markedRange(state) ?? over.selected ?? null,
    length: () => s(600),
    rate: () => RATE,
    form: () => migrateForm(null),
    isRecording: () => over.recording === true,
    onError: (e) => errors.push(e),
    onFailed: (job) => failed.push(job),
    // Each wait runs the next step of the test: what the user or the job does meanwhile.
    wait: async () => {
      const step = steps.shift();
      if (step) await step();
      else throw new Error("the job never ended");
    },
  });
  const finish = (more = {}) => {
    const range = remote.job.range;
    remote.job = { ...remote.job, state: "completed" };
    remote.preview = server({ range, asked: range, ...more });
  };
  const say = () => log.splice(0);
  return { mixer, transport, remote, steps, finish, say, getState, setState, errors, failed };
}

const RANGE = [s(60), s(90)];
const marked = { inPoint: s(60), outPoint: s(90) };

describe("the course of a preview", () => {
  test("one press mixes the marked stretch and plays the mix there, in a loop", async () => {
    const h = setup(marked);
    h.steps.push(() => {
      assert.equal(h.getState().previewBar.percent, 40);
      h.finish();
    });
    await h.mixer.press();
    assert.deepEqual(h.say(), [
      ["mix", RANGE],
      ["listen", true],
      ["play", s(60), RANGE],
    ]);
    assert.equal(h.getState().mixPreview.listening, true);
    assert.deepEqual(h.errors, []);
  });

  async function heard(over = marked) {
    const h = setup(over);
    h.steps.push(() => h.finish());
    await h.mixer.press();
    h.say();
    return h;
  }

  test("the next press is the edit, the next the mix, without stopping", async () => {
    const h = await heard();
    h.setState({ playhead: s(75) });
    await h.mixer.press();
    await h.mixer.press();
    assert.deepEqual(h.say(), [
      ["listen", false],
      ["listen", true],
    ]);
  });

  test("a press while stopped plays the other side from the playhead", async () => {
    const h = await heard();
    h.setState({ playing: false, playhead: s(75) });
    await h.mixer.press();
    assert.deepEqual(h.say(), [
      ["listen", false],
      ["play", s(75), RANGE],
    ]);
  });

  test("it stops what plays first: the tracks are not read while something plays", async () => {
    const h = setup({ ...marked, playing: true });
    h.steps.push(() => h.finish());
    await h.mixer.press();
    assert.deepEqual(
      h.say().map(([what]) => what),
      ["stop", "mix", "listen", "play"],
    );
  });

  test("playing elsewhere when it is done: nothing jumps, the bar is ready", async () => {
    const h = setup(marked);
    h.steps.push(() => {
      h.setState({ playing: true, playhead: s(200) });
      h.finish();
    });
    await h.mixer.press();
    assert.deepEqual(h.say(), [["mix", RANGE]]);
    assert.equal(h.getState().previewBar.job, null);
  });

  test("playing the edit in the stretch when it is done: the mix takes over there", async () => {
    const h = setup(marked);
    h.steps.push(async () => {
      await h.transport.play(s(65));
      h.finish();
    });
    await h.mixer.press();
    assert.deepEqual(h.say(), [
      ["mix", RANGE],
      ["play", s(65), RANGE],
      ["listen", true],
    ]);
  });

  test("edited there meanwhile: it is not played, a press mixes it again", async () => {
    const h = setup(marked);
    h.steps.push(() => h.finish({ current: false, reason: "edited" }));
    await h.mixer.press();
    assert.deepEqual(h.say(), [["mix", RANGE]]);
    h.steps.push(() => h.finish());
    await h.mixer.press();
    assert.deepEqual(h.say()[0], ["mix", RANGE]);
  });

  test("playing or seeking elsewhere takes the edit back, and its loop does not hold", async () => {
    const h = await heard();
    await h.transport.seek(s(200));
    assert.deepEqual(h.say(), [
      ["listen", false],
      ["play", s(200), null],
    ]);
    await h.transport.stop();
    h.say();
    await h.transport.play(s(300));
    assert.deepEqual(h.say(), [["play", s(300), null]]);
  });

  test("a stretch played once that ends past the preview is the edit too", async () => {
    const h = await heard();
    await h.transport.preview(s(80), s(89), null);
    assert.deepEqual(h.say(), [["play", s(80), null]]);
    await h.transport.preview(s(80), s(95), null);
    assert.deepEqual(h.say(), [
      ["listen", false],
      ["play", s(80), null],
    ]);
  });

  test("closing gives the edit back; the same stretch then opens at once", async () => {
    const h = await heard();
    await h.mixer.close();
    assert.equal(h.getState().previewBar, null);
    assert.deepEqual(h.say(), [["listen", false]]);
    h.setState({ playing: false });
    await h.mixer.press();
    assert.deepEqual(h.say(), [
      ["mix", RANGE],
      ["listen", true],
      ["play", s(60), RANGE],
    ]);
  });

  test("closing while it mixes cancels the job", async () => {
    const h = setup(marked);
    h.steps.push(() => h.mixer.close());
    await h.mixer.press();
    const did = h.say();
    assert.deepEqual(did.slice(0, 1), [["mix", RANGE]]);
    assert.equal(did[1][0], "cancel");
    assert.equal(did.length, 2);
    assert.deepEqual([h.failed, h.errors], [[], []]);
  });

  test("a failed mix and a refusal close the bar and say why", async () => {
    const h = setup(marked);
    h.steps.push(() => {
      h.remote.job = { ...h.remote.job, state: "failed" };
    });
    await h.mixer.press();
    assert.equal(h.getState().previewBar, null);
    assert.equal(h.failed.length, 1);
    h.remote.refuse = new Error("busy");
    await h.mixer.press();
    assert.equal(h.getState().previewBar, null);
    assert.deepEqual(h.errors, [h.remote.refuse]);
  });

  test("nothing happens while a recording runs", async () => {
    const h = setup({ ...marked, recording: true });
    await h.mixer.press();
    assert.deepEqual(h.say(), []);
  });
});

describe("the key", () => {
  test("has a modifier: a slip of one finger must not start a mix (owner 2026-12-25)", () => {
    const { keys } = DEFAULT_KEYMAP.find((entry) => entry.id === "transport.preview_mix");
    assert.deepEqual(keys, { mac: "Shift+E", other: "Shift+E" });
  });
});
