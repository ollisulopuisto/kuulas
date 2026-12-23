import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MUSIC_HUE, SPEAKER_HUES, trackEdge, trackHues, trackTag } from "../paint.js";

const track = (id, kind = "speech", speaker = "") => ({ id, kind, speaker, clips: [] });

test("speech tracks take the speaker hues in order, music its own", () => {
  const hues = trackHues({
    tracks: [track("a"), track("m", "music"), track("b"), track("z")],
  });
  assert.equal(hues.get("a"), 0);
  assert.equal(hues.get("m"), MUSIC_HUE);
  // Music does not use up a speaker hue: the next speech track is 1, not 2.
  assert.equal(hues.get("b"), 1);
  assert.equal(hues.get("z"), 2);
});

test("tracks of the same speaker share one hue", () => {
  const hues = trackHues({
    tracks: [
      track("a1", "speech", "p-anna"),
      track("v", "speech", "p-ville"),
      track("a2", "speech", "p-anna"),
    ],
  });
  assert.equal(hues.get("a1"), hues.get("a2"));
  assert.equal(hues.get("v"), 1);
});

test("hues cycle after the last speaker hue", () => {
  const tracks = Array.from({ length: SPEAKER_HUES + 1 }, (_, i) => track(`t${i}`));
  assert.equal(trackHues({ tracks }).get(`t${SPEAKER_HUES}`), 0);
});

test("no project gives an empty map", () => {
  assert.equal(trackHues(null).size, 0);
});

test("the transcript, the headers and the inspector take a track's colour from one rule", () => {
  // Owner's screenshot 2026-12-22: the transcript counted from 1, so Tuija had Tuukka's colour.
  const project = {
    tracks: [
      { id: "a", kind: "speech", speaker: "Olli" },
      { id: "b", kind: "speech", speaker: "Tuija" },
      { id: "m", kind: "music" },
    ],
  };
  assert.equal(trackEdge(project, "a"), "var(--track-0-edge)");
  assert.equal(trackEdge(project, "b"), "var(--track-1-edge)");
  assert.equal(trackEdge(project, "m"), "var(--track-music-edge)");
  assert.equal(trackEdge(project, "gone"), "var(--border-strong)");
  assert.deepEqual(trackTag(project, "b"), {
    fill: "var(--track-1-label)",
    text: "var(--track-1-body)",
  });
  assert.equal(trackTag(project, "m").fill, "var(--track-music-label)");
  assert.equal(trackTag(project, "gone").text, "var(--text)");
  const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
  for (const name of [...Array(SPEAKER_HUES).keys(), "music"])
    assert.ok(css.includes(`--track-${name}-edge:`), `--track-${name}-edge`);
  for (const file of ["transcript.js", "tracks.js", "inspector.js"]) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.ok(source.includes("trackEdge("), file);
    assert.doesNotMatch(source, /--track-\$\{/, `${file} builds the colour itself`);
  }
});
