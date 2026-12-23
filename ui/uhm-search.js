// "Find uhms from audio" (WP56): make sure the model is here, start the listening job and
// follow it to its end with one notice that can cancel it. The server commits what is
// found; this only reports. No DOM, so the flow is tested in Node.
const POLL_MS = 400;

/**
 * `ensureModel()` -> truthy when the model may be used (the dialog's answer).
 * `notice(text, kind, options)`, `done()` (redraw the project and the candidates),
 * `showError(error)`, `wait(ms)`. -> { run(), busy() }.
 */
export function createUhmSearch({
  api,
  t,
  ensureModel,
  notice,
  done,
  showError,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let busy = false;

  function finished(job) {
    if (job.state === "cancelled") return notice(t("ui.uhm.cancelled"), "ok");
    if (job.state === "failed") return notice(job.error?.text ?? "", "error");
    const { added = 0, skipped = [] } = job.result ?? {};
    if (skipped.length > 0) {
      return notice(t("ui.uhm.skipped", { count: added, names: skipped.join(", ") }), "warn");
    }
    return notice(t("ui.uhm.found", { count: added }), "ok", { undo: added > 0 });
  }

  async function follow(id) {
    const cancel = async () => {
      try {
        await api.cancelJob(id);
      } catch (error) {
        showError(error);
      }
    };
    const listening = (progress) =>
      notice(t("ui.uhm.listening", { percent: Math.round(100 * progress) }), "ok", {
        sticky: true,
        action: { label: t("ui.export.cancel"), run: () => void cancel() },
      });
    listening(0);
    for (;;) {
      const job = (await api.getJobs()).jobs.find((item) => item.id === id);
      if (!job) return;
      if (job.state === "completed") await done();
      if (["completed", "failed", "cancelled"].includes(job.state)) {
        finished(job);
        return;
      }
      listening(job.progress ?? 0);
      await wait(POLL_MS);
    }
  }

  async function run() {
    if (busy) return;
    busy = true;
    try {
      if (!(await ensureModel())) return;
      const { jobs } = await api.findFilledPauses();
      await follow(jobs[0]);
    } catch (error) {
      showError(error);
    } finally {
      busy = false;
    }
  }

  return { run, busy: () => busy };
}
