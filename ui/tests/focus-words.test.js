import assert from "node:assert/strict";
import test from "node:test";
import { wordState } from "../focus-words.js";

test("wordState: no focus, one focus id, several, hide on and off", () => {
  const word1 = { track: "t1", w: "hello", s: 0, e: 100 };
  const word2 = { track: "t2", w: "world", s: 100, e: 200 };

  // No focus: null, undefined, empty array -> always "normal"
  assert.equal(wordState(word1, null), "normal");
  assert.equal(wordState(word1, undefined), "normal");
  assert.equal(wordState(word1, []), "normal");
  assert.equal(wordState(word2, [], true), "normal");

  // One focus id
  assert.equal(wordState(word1, ["t1"]), "normal");
  assert.equal(wordState(word2, ["t1"]), "dim");
  assert.equal(wordState(word2, ["t1"], false), "dim");
  assert.equal(wordState(word2, ["t1"], true), "hidden");

  // Several focus ids
  assert.equal(wordState(word1, ["t1", "t3"]), "normal");
  assert.equal(wordState(word2, ["t1", "t3"]), "dim");
  assert.equal(wordState(word2, ["t1", "t3"], true), "hidden");
});
