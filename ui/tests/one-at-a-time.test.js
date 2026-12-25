import assert from "node:assert/strict";
import { test } from "node:test";
import { oneAtATime } from "../one-at-a-time.js";

/** An `ask` whose answers come when the test says so. */
function held() {
  const waiting = [];
  const ask = () => new Promise((resolve) => waiting.push(resolve));
  return { ask, waiting };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a run of edits asks twice, not once each: the running one and the newest", async () => {
  const { ask, waiting } = held();
  const refresh = oneAtATime(ask);
  const calls = [refresh(), refresh(), refresh(), refresh()];
  assert.equal(waiting.length, 1);
  waiting[0]();
  await settled();
  assert.equal(waiting.length, 2);
  // Every caller waits for the last one: an answer from before their call would be old.
  let done = false;
  const all = Promise.all(calls.slice(1)).then(() => {
    done = true;
  });
  await settled();
  assert.equal(done, false);
  waiting[1]();
  await all;
  assert.equal(waiting.length, 2);
});

test("asks again after the last one is done", async () => {
  const { ask, waiting } = held();
  const refresh = oneAtATime(ask);
  const first = refresh();
  waiting[0]();
  await first;
  const second = refresh();
  assert.equal(waiting.length, 2);
  waiting[1]();
  await second;
});
