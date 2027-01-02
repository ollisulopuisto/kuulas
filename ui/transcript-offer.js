// The transcript dock's transcribe view (pure): every recording of the project once, with what
// the background jobs (WP79) are doing with it and which engine made the existing transcript.

const ACTIVE = new Set(["queued", "running"]);
const FAILED = new Set(["failed", "cancelled", "interrupted"]);
// Which state wins when a recording has several jobs: work in flight, then the newest failure.
const RANK = { running: 3, queued: 2, failed: 1 };

/** The small auth status shown beside the transcript dock's Colab action. */
export function colabAuthState(status) {
  if (status == null) return "checking";
  if (status.error) return "unavailable";
  return status.signed_in ? "signed_in" : "sign_in";
}

/** Recording id -> { status, job } for the job that matters most right now. */
function jobsByMedia(jobs) {
  const byMedia = new Map();
  for (const job of jobs) {
    if (job.kind !== "transcribe" || !Array.isArray(job.media)) continue;
    const status = ACTIVE.has(job.state) ? job.state : FAILED.has(job.state) ? "failed" : null;
    if (!status) continue;
    for (const id of job.media) {
      const known = byMedia.get(id);
      if (!known || RANK[status] >= RANK[known.status]) byMedia.set(id, { status, job });
    }
  }
  return byMedia;
}

/**
 * One recording's part of a job in flight. The worker runs a job's recordings in turn and
 * names the one it is on (`job.current`): the ones after it wait, the ones before it are
 * done, and only the current one has the job's line. A job naming none is shown whole.
 */
function partOf(job, status, id) {
  const whole = {
    status,
    progress: job.progress ?? 0,
    message: job.message ?? "",
    indeterminate: Boolean(job.indeterminate),
  };
  const index = job.media.indexOf(id);
  const at = job.current == null ? -1 : job.media.indexOf(job.current);
  if (status !== "running" || at < 0 || index < 0) return whole;
  if (index > at) return { status: "queued", progress: 0, message: "" };
  if (index < at) return { status: "running", progress: 1, message: "", finished: true };
  const own = (job.progress ?? 0) * job.media.length - at;
  return { ...whole, progress: Math.min(1, Math.max(0, own)) };
}

/** The engines that run on this computer, in the order they are offered. */
export const LOCAL_ENGINES = Object.freeze(["whisper", "orukeet", "tinyasr"]);

/** The short engine name of an existing transcript: one of LOCAL_ENGINES or "colab". */
export function engineOf(engine = {}) {
  if (engine.backend === "colab") return "colab";
  if (LOCAL_ENGINES.includes(engine.tool)) return engine.tool;
  return "whisper";
}

/** The local engine when nobody chose one; the same as local_engines.DEFAULT on the server. */
export const DEFAULT_ENGINE = "whisper";

/** The transcribe() options behind one engine choice (one of LOCAL_ENGINES or "colab"). */
export function engineOptions(engine) {
  if (engine === "colab") return { backend: "colab" };
  return { localEngine: LOCAL_ENGINES.includes(engine) ? engine : DEFAULT_ENGINE };
}

/**
 * The transcription jobs that ended since `known` ({ id: state } of the poll before): they were
 * queued or running and are now completed or failed. A cancel is the user's own act and says
 * nothing, and another computer's job is not this window's to announce.
 */
export function finishedJobs(known, jobs) {
  return jobs.filter(
    (job) =>
      job.kind === "transcribe" &&
      !job.foreign &&
      (job.state === "completed" || job.state === "failed") &&
      ["queued", "running"].includes(known.get(job.id)),
  );
}

/**
 * `media`: [{ id, name }] the recordings in use; `transcribed`: the ids that have words;
 * `jobs`: /api/jobs; `transcriptInfo`: { id: { engine } } of the existing transcripts.
 * -> { rows: [{ id, name, status: "transcribed"|"none"|"queued"|"running"|"aligning"|"failed", engine,
 *      progress, jobId, message, error, cancelled }] in project order,
 *     done: how many have a transcript,
 *     startable: ids the missing-run covers (none or failed),
 *     rerunnable: ids an everything-run covers (nothing in flight) }.
 */
export function runRows({ media, transcribed, jobs, transcriptInfo = {} }) {
  const done = new Set(transcribed);
  const byMedia = jobsByMedia(jobs);
  const rows = media.map((item) => {
    const found = byMedia.get(item.id);
    const active = found?.status === "queued" || found?.status === "running";
    const part = active ? partOf(found.job, found.status, item.id) : null;
    // A recording the job is done with is in the project while the job goes on with the next.
    if (part && !(part.finished && done.has(item.id))) {
      // WP88: the words are in; an align job is correcting their times.
      const aligning = found.job.backend === "colab-align" && done.has(item.id);
      return {
        id: item.id,
        name: item.name,
        status: aligning ? "aligning" : part.status,
        engine: done.has(item.id) ? engineOf(transcriptInfo[item.id]?.engine) : null,
        progress: part.progress,
        indeterminate: Boolean(part.indeterminate),
        backend: found.job.backend ?? null,
        jobId: found.job.id ?? null,
        message: part.message,
        error: "",
        cancelled: false,
      };
    }
    if (done.has(item.id)) {
      return {
        id: item.id,
        name: item.name,
        status: "transcribed",
        engine: engineOf(transcriptInfo[item.id]?.engine),
        progress: 0,
        backend: null,
        jobId: null,
        message: "",
        error: "",
        cancelled: false,
      };
    }
    return {
      id: item.id,
      name: item.name,
      status: found?.status ?? "none",
      engine: null,
      progress: found?.job.progress ?? 0,
      backend: found?.job.backend ?? null,
      jobId: found?.job.id ?? null,
      message: found?.job.message ?? "",
      error: found?.status === "failed" ? (found.job.error?.text ?? "") : "",
      cancelled: found?.job.state === "cancelled",
    };
  });
  // A job's line is the job's, not each recording's: a run for several files at once (Colab)
  // names one of them, so it goes on the job's first row only.
  const lined = new Set();
  for (const row of rows) {
    if (!row.jobId || !row.message) continue;
    if (lined.has(row.jobId)) row.message = "";
    else lined.add(row.jobId);
  }
  const startable = rows
    .filter((row) => row.status === "none" || row.status === "failed")
    .map((row) => row.id);
  const rerunnable = rows
    .filter((row) => !["queued", "running", "aligning"].includes(row.status))
    .map((row) => row.id);
  return {
    rows,
    done: rows.filter((row) => row.status === "transcribed" || row.engine != null).length,
    startable,
    rerunnable,
  };
}

/** The recordings that still have no transcript: the old offer shape, from runRows. */
export function offerRows({ media, transcribed, jobs }) {
  const done = new Set(transcribed);
  const { rows } = runRows({ media, transcribed, jobs });
  const missing = rows.filter((row) => !done.has(row.id));
  const startable = missing
    .filter((row) => row.status === "none" || row.status === "failed")
    .map((row) => row.id);
  return { rows: missing, all: startable.length >= 2 ? startable : null };
}

/** Is any row waiting on a job (the dock then keeps asking /api/jobs)? */
export const anyActive = (rows) => rows.some((row) => ACTIVE.has(row.status));
