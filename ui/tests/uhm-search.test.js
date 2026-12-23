import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createUhmSearch } from "../uhm-search.js";

const t = (key, values) => `${key}${values ? JSON.stringify(values) : ""}`;

function setup({ consent = true, states = [], start } = {}) {
  const calls = [];
  const queue = [...states];
  const search = createUhmSearch({
    t,
    api: {
      findFilledPauses:
        start ??
        (async () => {
          calls.push(["start"]);
          return { jobs: ["j1"] };
        }),
      getJobs: async () => ({ jobs: queue.length > 0 ? [{ id: "j1", ...queue.shift() }] : [] }),
      cancelJob: async (id) => calls.push(["cancel", id]),
    },
    ensureModel: async () => consent,
    notice: (text, kind, options) => calls.push(["notice", text, kind, options]),
    done: async () => calls.push(["refresh"]),
    showError: (error) => calls.push(["error", error.message]),
    wait: async () => {},
  });
  return { search, calls };
}
const names = (calls) => calls.map((call) => (call[0] === "notice" ? call[1] : call[0]));

describe("finding uhms from the audio", () => {
  test("nothing starts when the model dialog is closed", async () => {
    const { search, calls } = setup({ consent: false });
    await search.run();
    assert.deepEqual(calls, []);
  });

  test("follows the job, then refreshes and says how many are new", async () => {
    const { search, calls } = setup({
      states: [
        { state: "running", progress: 0.4 },
        { state: "completed", progress: 1, result: { added: 3, dropped: 0, skipped: [] } },
      ],
    });
    await search.run();
    assert.deepEqual(names(calls), [
      "start",
      'ui.uhm.listening{"percent":0}',
      'ui.uhm.listening{"percent":40}',
      "refresh",
      'ui.uhm.found{"count":3}',
    ]);
  });

  test("names the recordings it could not read", async () => {
    const { search, calls } = setup({
      states: [{ state: "completed", result: { added: 0, skipped: ["b.wav"] } }],
    });
    await search.run();
    const last = calls.at(-1);
    assert.equal(last[1], 'ui.uhm.skipped{"count":0,"names":"b.wav"}');
    assert.equal(last[2], "warn");
  });

  test("a failure shows the server's text", async () => {
    const { search, calls } = setup({ states: [{ state: "failed", error: { text: "broke" } }] });
    await search.run();
    assert.deepEqual(calls.at(-1).slice(0, 3), ["notice", "broke", "error"]);
  });

  test("Cancel in the notice cancels the job", async () => {
    const { search, calls } = setup({ states: [{ state: "cancelled" }] });
    await search.run();
    calls.find((call) => call[0] === "notice")[3].action.run();
    assert.ok(calls.some((call) => call[0] === "cancel" && call[1] === "j1"));
    assert.equal(calls.filter((call) => call[0] === "notice").at(-1)[1], "ui.uhm.cancelled");
  });

  test("a second press while it runs starts nothing", async () => {
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let starts = 0;
    const { search } = setup({
      start: async () => {
        starts += 1;
        await gate;
        return { jobs: ["j1"] };
      },
    });
    const first = search.run();
    await Promise.resolve();
    await search.run();
    release();
    await first;
    assert.equal(starts, 1);
    assert.equal(search.busy(), false);
  });

  test("an error on the way is shown and frees the command", async () => {
    const { search, calls } = setup({
      start: async () => {
        throw new Error("offline");
      },
    });
    await search.run();
    assert.deepEqual(calls, [["error", "offline"]]);
    assert.equal(search.busy(), false);
  });
});
