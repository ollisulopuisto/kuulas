// Installing and updating Earshot from Kuulas (earshot-setup.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createEarshotSetup } from "../earshot-setup.js";

function setup({ status, states = [], fail = null }) {
  const calls = [];
  const stored = new Map();
  const flow = createEarshotSetup({
    t: (key, params) => `${key}${params ? JSON.stringify(params) : ""}`,
    api: {
      earshot: async () => status,
      installEarshot: async () => {
        if (fail) throw new Error(fail);
        calls.push(["install"]);
        return { job: "j" };
      },
      getJobs: async () => ({ jobs: [{ id: "j", ...states.shift() }] }),
      cancelJob: async (id) => calls.push(["cancel", id]),
    },
    notice: (text, kind, options) => calls.push(["notice", text, kind, options]),
    showError: (error) => calls.push(["error", error.message]),
    prefs: { get: (key) => stored.get(key) ?? null, set: (key, value) => stored.set(key, value) },
    wait: async () => {},
  });
  return { flow, calls, said: () => calls.map((call) => call[1] ?? call[0]) };
}
const old = { state: "outdated", version: "1", wanted: "2" };

test("updates an older one, follows the job and says it is ready", async () => {
  const { flow, said } = setup({
    status: old,
    states: [{ state: "running" }, { state: "completed", result: { version: "2" } }],
  });
  const busy = [];
  flow.onChange((value) => busy.push(value));
  const end = await flow.run();
  assert.equal(end.ok, true);
  assert.deepEqual(said(), [
    "install",
    'ui.earshot.updating{"version":"2"}',
    'ui.earshot.ready{"version":"2"}',
  ]);
  assert.deepEqual(busy, [true, false]);
});

test("a current one is left alone, and said to be current", async () => {
  const { flow, said } = setup({ status: { state: "current", version: "2", wanted: "2" } });
  await flow.run();
  assert.deepEqual(said(), ['ui.earshot.current{"version":"2"}']);
});

test("a failure says why; the button works again after it", async () => {
  const { flow, said } = setup({
    status: { state: "missing", version: "", wanted: "2" },
    states: [{ state: "failed", error: { text: "no network" } }],
  });
  assert.deepEqual(await flow.run(), { ok: false, text: "no network" });
  assert.equal(said().at(-1), "no network");
  assert.equal(flow.busy(), false);
  const refused = setup({ status: old, fail: "a mix is running" });
  assert.equal((await refused.flow.run()).ok, false);
  assert.deepEqual(refused.calls, [["error", "a mix is running"]]);
  assert.equal(refused.flow.busy(), false);
});

test("the notice can cancel it", async () => {
  const { flow, calls } = setup({ status: old, states: [{ state: "cancelled" }] });
  await flow.run();
  calls.find((call) => call[0] === "notice")[3].action.run();
  assert.deepEqual(calls.at(-1), ["cancel", "j"]);
});

test("at start an older one is told once for each version; a missing one never", async () => {
  const { flow, said } = setup({ status: old });
  await flow.offer();
  await flow.offer();
  assert.deepEqual(said(), ['ui.earshot.offer{"version":"1","wanted":"2"}']);
  const missing = setup({ status: { state: "missing", wanted: "2" } });
  await missing.flow.offer();
  assert.deepEqual(missing.calls, []);
});
