// Installing Earshot and keeping it current (src/kuulas/earshot_setup.py): one flow for the
// button in Mix with the automixer, the command and the notice after Kuulas itself has been
// updated. The server knows the version this Kuulas was made with; this asks, starts the job,
// follows it to its end with one notice that can cancel it, and says how it went. No DOM.
const POLL_MS = 700;
const TOLD_KEY = "earshot-update-told";

/**
 * `api`: earshot(), installEarshot(), getJobs(), cancelJob(id). `notice(text, kind, options)`,
 * `showError(error)`, `prefs` (get, set), `wait(ms)`.
 * -> { run(), offer(), busy(), onChange(callback) }.
 */
export function createEarshotSetup({
  api,
  t,
  notice,
  showError,
  prefs,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let busy = false;
  const listeners = [];
  const changed = (value) => {
    busy = value;
    for (const listener of listeners) listener(busy);
  };

  /** -> { ok, text }: how the job ended, in words. */
  async function follow(id, text) {
    const cancel = () => void api.cancelJob(id).catch(showError);
    notice(text, "ok", {
      sticky: true,
      action: { label: t("ui.export.cancel"), run: cancel },
    });
    for (;;) {
      const job = (await api.getJobs()).jobs.find((item) => item.id === id);
      if (!job) return { ok: false, text: "" };
      if (job.state === "completed") {
        return { ok: true, text: t("ui.earshot.ready", { version: job.result?.version ?? "" }) };
      }
      if (job.state === "failed") return { ok: false, text: job.error?.text ?? "" };
      if (job.state === "cancelled") return { ok: false, text: t("ui.earshot.cancelled") };
      await wait(POLL_MS);
    }
  }

  /** Install it, or update it when it is older; says so when there is nothing to do.
   * -> { ok, text }, the words also shown as a notice. */
  async function run() {
    if (busy) return { ok: false, text: t("error.earshot.busy") };
    changed(true);
    let end = { ok: false, text: "" };
    try {
      const { state, version, wanted } = await api.earshot();
      if (state === "current") {
        end = { ok: true, text: t("ui.earshot.current", { version }) };
      } else {
        const { job } = await api.installEarshot();
        end = await follow(
          job,
          t(state === "missing" ? "ui.earshot.installing" : "ui.earshot.updating", {
            version: wanted,
          }),
        );
      }
      notice(end.text, end.ok ? "ok" : "warn");
    } catch (error) {
      showError(error);
      end = { ok: false, text: error?.message ?? "" };
    } finally {
      changed(false);
    }
    return end;
  }

  /** At start: an older Earshot than this Kuulas was made with is told once per version,
   * with a button. A missing one is not: the mix dialog suggests it. */
  async function offer() {
    const { state, version, wanted } = await api.earshot();
    if (state !== "outdated" || prefs.get(TOLD_KEY) === wanted) return;
    prefs.set(TOLD_KEY, wanted);
    notice(t("ui.earshot.offer", { version, wanted }), "ok", {
      sticky: true,
      action: { label: t("ui.earshot.update"), run: () => void run() },
    });
  }

  return { run, offer, busy: () => busy, onChange: (callback) => listeners.push(callback) };
}
