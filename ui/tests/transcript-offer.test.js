// The transcript dock's "Transcription missing" list: one row per untranscribed recording.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  colabAuthState,
  engineOptions,
  finishedJobs,
  offerRows,
  runRows,
} from "../transcript-offer.js";

const media = [
  { id: "a", name: "Anna.wav" },
  { id: "b", name: "Ben.wav" },
  { id: "c", name: "Cleo.wav" },
];
const job = (extra) => ({ kind: "transcribe", state: "running", progress: 0.4, ...extra });

describe("Colab auth status", () => {
  test("distinguishes loading, signed in, sign-in needed, and unavailable", () => {
    assert.equal(colabAuthState(null), "checking");
    assert.equal(colabAuthState({ signed_in: true }), "signed_in");
    assert.equal(colabAuthState({ signed_in: false }), "sign_in");
    assert.equal(colabAuthState({ error: "offline" }), "unavailable");
  });
});

describe("offerRows", () => {
  test("every untranscribed recording gets a row, with an All row for two or more", () => {
    const { rows, all } = offerRows({ media, transcribed: ["b"], jobs: [] });
    assert.deepEqual(
      rows.map((row) => [row.id, row.status]),
      [
        ["a", "none"],
        ["c", "none"],
      ],
    );
    assert.deepEqual(all, ["a", "c"]);
  });

  test("a single missing recording has no All row", () => {
    const { rows, all } = offerRows({ media, transcribed: ["a", "b"], jobs: [] });
    assert.equal(rows.length, 1);
    assert.equal(all, null);
  });

  test("nothing missing: no rows", () => {
    assert.deepEqual(offerRows({ media, transcribed: ["a", "b", "c"], jobs: [] }), {
      rows: [],
      all: null,
    });
  });

  test("a running or queued job for a recording replaces its buttons by progress", () => {
    const jobs = [
      job({ media: ["a"], backend: "colab" }),
      job({ media: ["b", "c"], state: "queued", progress: 0 }),
    ];
    const { rows, all } = offerRows({ media, transcribed: [], jobs });
    assert.deepEqual(
      rows.map((row) => [row.id, row.status, row.progress]),
      [
        ["a", "running", 0.4],
        ["b", "queued", 0],
        ["c", "queued", 0],
      ],
    );
    assert.equal(rows[0].backend, "colab");
    assert.equal(all, null);
  });

  test("All covers only the recordings with no job", () => {
    const { all } = offerRows({ media, transcribed: [], jobs: [job({ media: ["a"] })] });
    assert.deepEqual(all, ["b", "c"]);
  });

  test("a failed job keeps the buttons and carries its error", () => {
    const jobs = [job({ media: ["a"], state: "failed", error: { text: "no GPU" } })];
    const { rows } = offerRows({ media, transcribed: ["b", "c"], jobs });
    assert.equal(rows[0].status, "failed");
    assert.equal(rows[0].error, "no GPU");
  });

  test("finished and unrelated jobs are ignored", () => {
    const jobs = [
      job({ media: ["a"], state: "completed" }),
      { kind: "export", state: "running", progress: 0.5 },
      job({ media: undefined }),
    ];
    const { rows } = offerRows({ media, transcribed: ["b", "c"], jobs });
    assert.equal(rows[0].status, "none");
  });

  test("a running job wins over an older failed one", () => {
    const jobs = [
      job({ media: ["a"], state: "failed", error: { text: "x" } }),
      job({ media: ["a"], state: "running" }),
    ];
    assert.equal(offerRows({ media, transcribed: ["b", "c"], jobs }).rows[0].status, "running");
  });
});

test("a transcribed recording stays out of the offer even while a rerun job is in flight", () => {
  const { rows, all } = offerRows({
    media,
    transcribed: ["a", "b"],
    jobs: [job({ media: ["a"] })],
  });
  assert.deepEqual(
    rows.map((row) => row.id),
    ["c"],
  );
  assert.equal(all, null);
});

test("active rows retain job identity and waiting message for cancel", () => {
  const { rows } = offerRows({
    media,
    transcribed: [],
    jobs: [job({ id: "local-2", state: "queued", media: ["b"], message: "waiting" })],
  });
  assert.equal(rows[1].jobId, "local-2");
  assert.equal(rows[1].message, "waiting");
});

describe("runRows", () => {
  const info = {
    a: { engine: { backend: "local", tool: "whisper" } },
    b: { engine: { backend: "local", tool: "orukeet" } },
  };

  test("every recording once, in project order, transcribed ones with their engine", () => {
    const { rows, done, startable, rerunnable } = runRows({
      media,
      transcribed: ["a", "b"],
      jobs: [],
      transcriptInfo: info,
    });
    assert.deepEqual(
      rows.map((row) => [row.id, row.status, row.engine]),
      [
        ["a", "transcribed", "whisper"],
        ["b", "transcribed", "orukeet"],
        ["c", "none", null],
      ],
    );
    assert.equal(done, 2);
    assert.deepEqual(startable, ["c"]);
    assert.deepEqual(rerunnable, ["a", "b", "c"]);
  });

  test("a job that cannot tell how far it is says so for the recording it is on only", () => {
    const jobs = [
      job({
        media: ["a", "b", "c"],
        current: "b",
        progress: 1 / 3,
        indeterminate: true,
        message: "Downloading the Whisper model: 35%",
      }),
    ];
    const { rows } = runRows({ media, transcribed: [], jobs });
    assert.deepEqual(
      rows.map((row) => [row.id, row.indeterminate, row.message]),
      [
        ["a", false, ""],
        ["b", true, "Downloading the Whisper model: 35%"],
        ["c", false, ""],
      ],
    );
  });

  test("a Colab transcript is labelled colab whatever the tool was", () => {
    const { rows } = runRows({
      media: [{ id: "a", name: "Anna.wav" }],
      transcribed: ["a"],
      jobs: [],
      transcriptInfo: { a: { engine: { backend: "colab", tool: "whisper" } } },
    });
    assert.equal(rows[0].engine, "colab");
  });

  test("a missing transcript info still labels the row whisper", () => {
    const { rows } = runRows({
      media: [{ id: "a", name: "Anna.wav" }],
      transcribed: ["a"],
      jobs: [],
      transcriptInfo: {},
    });
    assert.equal(rows[0].engine, "whisper");
  });

  test("a job in flight on a transcribed recording shows the job, keeps the engine, blocks reruns", () => {
    const { rows, done, startable, rerunnable } = runRows({
      media,
      transcribed: ["a", "b"],
      jobs: [job({ media: ["a"] })],
      transcriptInfo: info,
    });
    assert.deepEqual(
      rows.map((row) => [row.id, row.status, row.engine, row.progress]),
      [
        ["a", "running", "whisper", 0.4],
        ["b", "transcribed", "orukeet", 0],
        ["c", "none", null, 0],
      ],
    );
    assert.equal(done, 2);
    assert.deepEqual(startable, ["c"]);
    assert.deepEqual(rerunnable, ["b", "c"]);
  });

  test("a failed recording is startable again and keeps its error", () => {
    const { rows, startable } = runRows({
      media,
      transcribed: [],
      jobs: [job({ media: ["b"], state: "failed", error: { text: "boom" } })],
    });
    assert.equal(rows[1].status, "failed");
    assert.equal(rows[1].error, "boom");
    assert.deepEqual(startable, ["a", "b", "c"]);
  });
});

describe("one job, its recordings one at a time (owner 2026-12-11)", () => {
  // The worker runs a job's recordings in turn; every row showed "Transcribing..." with the
  // job's bar and its "[2/3] Ben.wav" line, so the recordings looked as if they ran at once.
  const jobs = [
    job({ id: "j", media: ["a", "b", "c"], current: "b", progress: 0.5, message: "[2/3] Ben.wav" }),
  ];
  const rows = runRows({ media, transcribed: [], jobs }).rows;

  test("only the recording the worker is on is running, with the line and its own bar", () => {
    assert.equal(rows[1].status, "running");
    assert.equal(rows[1].message, "[2/3] Ben.wav");
    assert.ok(Math.abs(rows[1].progress - 0.5) < 1e-9, "half of Ben, not half the job");
  });

  test("the ones after it wait, with no bar and no line", () => {
    assert.equal(rows[2].status, "queued");
    assert.equal(rows[2].progress, 0);
    assert.equal(rows[2].message, "");
  });

  test("the ones before it are done in the job, a full bar until the job brings them in", () => {
    assert.equal(rows[0].status, "running");
    assert.equal(rows[0].progress, 1);
    assert.equal(rows[0].message, "");
  });

  test("one whose words are in is transcribed, and its row cancels nothing any more", () => {
    const [first, second] = runRows({ media, transcribed: ["a"], jobs }).rows;
    assert.equal(first.status, "transcribed");
    assert.equal(first.jobId, null);
    assert.equal(second.status, "running");
  });

  test("all three still carry the job, so cancelling any row cancels it", () => {
    assert.deepEqual(
      rows.map((row) => row.jobId),
      ["j", "j", "j"],
    );
  });

  test("a job that names no current recording has the job's bar on every row, its line once", () => {
    // Owner 2026-12-17: a Colab run (one run for all files) showed "Uploading Take 1-Tuija.wav"
    // on the Olli and Antto rows too. The line is the job's: it goes on its first row only.
    const old = runRows({
      media,
      transcribed: [],
      jobs: [job({ id: "k", media: ["a", "b"], message: "x" })],
    }).rows;
    assert.deepEqual(
      old.slice(0, 2).map((row) => [row.status, row.progress, row.message]),
      [
        ["running", 0.4, "x"],
        ["running", 0.4, ""],
      ],
    );
  });
});

describe("engineOptions", () => {
  test("maps the card's choice to transcribe() options", () => {
    assert.deepEqual(engineOptions("whisper"), { localEngine: "whisper" });
    assert.deepEqual(engineOptions("orukeet"), { localEngine: "orukeet" });
    assert.deepEqual(engineOptions("tinyasr"), { localEngine: "tinyasr" });
    assert.deepEqual(engineOptions("colab"), { backend: "colab" });
  });
});

describe("finishedJobs", () => {
  const job = (id, state, extra = {}) => ({
    id,
    kind: "transcribe",
    state,
    foreign: false,
    ...extra,
  });
  const known = new Map([
    ["a", "running"],
    ["b", "queued"],
    ["c", "completed"],
    ["d", "running"],
  ]);

  test("a job that was running and is completed or failed now is announced", () => {
    const done = finishedJobs(known, [job("a", "completed"), job("b", "failed")]);
    assert.deepEqual(
      done.map((item) => item.id),
      ["a", "b"],
    );
  });

  test("a job that was already finished, new, cancelled or still running is not", () => {
    assert.deepEqual(finishedJobs(known, [job("c", "completed")]), []);
    assert.deepEqual(finishedJobs(known, [job("z", "completed")]), []);
    assert.deepEqual(finishedJobs(known, [job("d", "cancelled")]), []);
    assert.deepEqual(finishedJobs(known, [job("a", "running")]), []);
  });

  test("an export or another computer's job is not a transcription to announce", () => {
    assert.deepEqual(finishedJobs(known, [job("a", "completed", { kind: "export" })]), []);
    assert.deepEqual(finishedJobs(known, [job("a", "completed", { foreign: true })]), []);
  });
});

// WP88: a Colab transcript comes first with Whisper's own times; an align job then corrects
// them. Meanwhile the recording is transcribed and says that its times are being corrected.
test("a transcribed recording whose times are being corrected says so", () => {
  const { rows, done, startable, rerunnable } = runRows({
    media: [{ id: "a", name: "Olli.wav" }],
    transcribed: ["a"],
    jobs: [
      {
        id: "j2",
        kind: "transcribe",
        backend: "colab-align",
        state: "running",
        media: ["a"],
        progress: 0.4,
        message: "Aligning",
      },
    ],
    transcriptInfo: { a: { engine: { backend: "colab" } } },
  });
  assert.equal(rows[0].status, "aligning");
  assert.equal(rows[0].engine, "colab");
  assert.equal(rows[0].jobId, "j2");
  assert.equal(done, 1);
  assert.deepEqual(startable, []);
  assert.deepEqual(rerunnable, []);
});

test("a failed correction leaves the recording transcribed", () => {
  const { rows } = runRows({
    media: [{ id: "a", name: "Olli.wav" }],
    transcribed: ["a"],
    jobs: [{ id: "j2", kind: "transcribe", backend: "colab-align", state: "failed", media: ["a"] }],
  });
  assert.equal(rows[0].status, "transcribed");
});
