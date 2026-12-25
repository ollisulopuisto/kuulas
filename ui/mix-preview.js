// Preview mix, the running part: one press asks the server to mix the stretch, follows the job and
// plays the result in place of the edit; the next presses switch between the two. The rules are in
// mix-preview-model.js. The bar is `previewBar` in the state: { range, asked, job, percent, note }
// (`job` is null when nothing is being mixed).
//
// The preview is heard only inside its stretch: its file has nothing else, and the user goes on
// editing with the bar open. `beforePlay` is asked before every start and seek, and takes the
// edit back when it lands elsewhere.

import { inside, markedRange, pressAction, previewBody, wantedRange } from "./mix-preview-model.js";

export const POLL_MS = 250;
const OVER = new Set(["failed", "cancelled"]);

/**
 * `selected()` is the marked or selected stretch, or null; `length()` and `rate()` the edit's;
 * `form()` the Export mix dialog's remembered fields; `apply(answer)` puts a server answer in the
 * state; `transport` { play, stop, ensureLoop }; `onFailed(job)` tells why a mix failed.
 */
export function createMixPreview({
  api,
  getState,
  setState,
  apply,
  transport,
  selected,
  length,
  rate,
  form,
  isRecording,
  onError,
  onFailed,
  wait = () => new Promise((resolve) => setTimeout(resolve, POLL_MS)),
}) {
  // Closing (or a new stretch) makes what is on its way for the old one void.
  let turn = 0;
  const patchBar = (patch) => {
    const bar = getState().previewBar;
    if (bar) setState({ previewBar: { ...bar, ...patch } });
  };

  async function listen(on) {
    try {
      apply(await api.mixPreviewListen(on));
      return true;
    } catch (error) {
      onError(error);
      apply(await api.getState()); // refused: the bar shows what is true now
      return false;
    }
  }

  /** The mix (or the edit) sounds now: where it plays already, else from the stretch's start. */
  async function hear(on, from = null) {
    const bar = getState().previewBar;
    if (!bar || !(await listen(on))) return;
    const { playing, playhead } = getState();
    if (playing && inside(bar.range, playhead)) return transport.ensureLoop();
    return transport.play(from ?? (inside(bar.range, playhead) ? playhead : bar.range[0]));
  }

  async function ready() {
    const { mixPreview, playing, playhead, previewBar } = getState();
    if (!previewBar || !mixPreview?.current || isRecording()) return;
    // Something else is being listened to: the bar says the mix is there, nothing jumps.
    if (playing && !inside(previewBar.range, playhead)) return;
    await hear(true, previewBar.range[0]);
  }

  async function follow(id, mine) {
    for (;;) {
      const job = (await api.getJobs()).jobs.find((item) => item.id === id);
      if (mine !== turn) return;
      if (!job || OVER.has(job.state)) {
        setState({ previewBar: null });
        if (job?.state === "failed") onFailed(job);
        return;
      }
      if (job.state === "completed") {
        apply(await api.getState());
        if (mine !== turn) return;
        patchBar({ job: null });
        await ready();
        return;
      }
      const percent = Math.min(99, Math.round((job.progress ?? 0) * 100));
      const note = job.paused || job.state === "queued" ? (job.message ?? "") : "";
      const bar = getState().previewBar;
      if (bar.percent !== percent || bar.note !== note) patchBar({ percent, note });
      await wait();
    }
  }

  async function make(range) {
    turn += 1;
    const mine = turn;
    // Reading the tracks waits while something plays (priority.py), so it stops here.
    if (getState().playing) await transport.stop();
    setState({ previewBar: { range, asked: range, job: "", percent: 0, note: "" } });
    try {
      const body = previewBody(await api.automixerSettings(), form(), range);
      if (mine !== turn) return;
      const { jobs, range: mixed } = await api.mixPreview(body);
      const job = jobs[0] ?? null;
      if (mine !== turn) {
        if (job) await api.cancelJob(job);
        return;
      }
      patchBar({ range: mixed, job });
      if (job) return await follow(job, mine);
      apply(await api.getState());
      await ready();
    } catch (error) {
      if (mine !== turn) return;
      setState({ previewBar: null });
      onError(error);
    }
  }

  return {
    /** The range a press would mix now, or null when there is nothing to mix. */
    wanted: () =>
      wantedRange({
        selected: selected(),
        preview: getState().mixPreview,
        playhead: getState().playhead,
        length: length(),
        rate: rate(),
      }),
    async press() {
      if (isRecording()) return;
      const { previewBar: bar, mixPreview: preview, ...state } = getState();
      const what = pressAction({ bar, preview, marks: markedRange(state) });
      if (what === "flip") return hear(!preview.listening);
      if (what === "again") return make(bar.asked);
      if (what === "make") {
        const range = this.wanted();
        if (range) return make(range);
      }
    },
    choose: (mixed) => hear(mixed),
    again() {
      const bar = getState().previewBar;
      return bar && bar.job === null ? make(bar.asked) : undefined;
    },
    /** Close the bar: a mix that is being made is cancelled, one that plays gives way to the edit. */
    async close() {
      const { previewBar: bar, mixPreview } = getState();
      if (!bar) return;
      turn += 1;
      setState({ previewBar: null });
      if (bar.job) await api.cancelJob(bar.job).catch(onError);
      if (mixPreview?.listening) await listen(false);
    },
    /** Before a play, seek or scrub to `at` (to `until`): outside the stretch the edit plays. */
    async beforePlay(at, until = null) {
      const { mixPreview } = getState();
      if (typeof at !== "number" || !mixPreview?.listening) return;
      const { range } = mixPreview;
      if (!inside(range, at) || (until ?? 0) > range[1]) await listen(false);
    },
  };
}
