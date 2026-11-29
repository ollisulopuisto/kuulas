// Transcribe on Colab (WP78): the pure parts. The dialogs are colab-dialog.js; the job runs on
// the server (src/kuulas/colab_transcribe.py).

import { formatWords, parseWords } from "./automix-model.js";

export const COLAB_MODEL_CHOICES = [
  { value: "whisper", labelKey: "ui.colab.model.whisper" },
  { value: "parakeet-ultra", labelKey: "ui.colab.model.parakeet_ultra" },
  { value: "custom", labelKey: "ui.colab.model.custom" },
];

/** Preserve saved IDs that are not presets, and map the former turbo default forward. */
export function colabModelSelection(value) {
  const choice = String(value ?? "").trim();
  if (!choice || choice === "turbo") return { model: "whisper", customModel: "" };
  if (choice === "custom") return { model: "custom", customModel: "custom" };
  if (COLAB_MODEL_CHOICES.some((item) => item.value === choice)) {
    return { model: choice, customModel: "" };
  }
  return { model: "custom", customModel: choice };
}

/** The user preference (prefs.js, "kuulas.colab.consent") that skips the upload question. */
export const CONSENT_KEY = "colab.consent";

/**
 * Must the user be asked before audio is uploaded? Once per session, unless they chose
 * "Do not ask again" (a stored preference). kuulas never uploads on its own: the question
 * only exists because the user started a Colab transcription.
 */
export const consentNeeded = ({ remembered, session }) => !(remembered || session);

export const rememberedConsent = (prefs) => prefs.get(CONSENT_KEY) === "always";

/** -> whether it was stored (false when storage is blocked: then it is asked each session). */
export const rememberConsent = (prefs) => prefs.set(CONSENT_KEY, "always");

/** The form's texts for the resolved settings GET /api/settings/colab answers. */
export function colabForm(resolved) {
  return {
    command: formatWords(resolved.command),
    cwd: resolved.cwd ?? "",
    extra: formatWords(resolved.extra_args),
    ...colabModelSelection(resolved.model),
    language: resolved.language ?? "",
    noDrive: resolved.no_drive === true,
    align: resolved.align !== false,
  };
}

/** The body for PUT /api/settings/colab: empty fields are left out so the defaults apply. */
export function colabSettingsBody(form) {
  const body = {};
  const command = parseWords(form.command);
  if (command.length > 0) body.command = command;
  if (form.cwd.trim()) body.cwd = form.cwd.trim();
  body.extra_args = parseWords(form.extra);
  body.no_drive = Boolean(form.noDrive);
  body.align = form.align !== false;
  const model = form.model === "custom" ? form.customModel.trim() : form.model.trim();
  if (model) body.model = model === "turbo" ? "whisper" : model;
  if (form.language.trim()) body.language = form.language.trim();
  return body;
}

/**
 * What the notice says about a Colab transcription job (as /api/jobs lists it):
 * { kind, text, sticky, cancel }. `names` are the recordings, for the done message. While the
 * tool has printed no PROGRESS line there is no number, only its last line.
 */
export function colabNotice(job, t, names = "", now = Date.now()) {
  // WP79: every transcription is a background job; a local one has its own words.
  const p = job.backend === "local" ? "ui.transcribe" : "ui.colab";
  if (job.state === "completed") {
    return { kind: "ok", text: t(`${p}.done`, { names }), sticky: false, cancel: false };
  }
  if (job.state === "failed") {
    return { kind: "error", text: job.error?.text ?? "", sticky: false, cancel: false };
  }
  if (job.state === "interrupted") {
    return { kind: "error", text: t("ui.colab.interrupted"), sticky: false, cancel: false };
  }
  if (job.state === "cancelled") {
    return { kind: "ok", text: t(`${p}.cancelled`), sticky: false, cancel: false };
  }
  let text;
  if (job.indeterminate) {
    text = job.message ? t(`${p}.running_line`, { line: job.message }) : t(`${p}.running`);
  } else {
    text = t(`${p}.running_percent`, {
      percent: Math.round((job.progress ?? 0) * 100),
      line: job.message ?? "",
    });
  }
  return { kind: "ok", text: `${text}${quietNote(job, t, now)}`, sticky: true, cancel: true };
}

/** After this many minutes without news from Colab the toast says to look at Colab. */
export const QUIET_HINT_MINUTES = 10;

/**
 * " Last update N min ago." once a minute has passed since the Colab tool last said anything,
 * and the hint to check Colab after QUIET_HINT_MINUTES. "" for a job with no `updated` time.
 */
export function quietNote(job, t, now = Date.now()) {
  const at = typeof job.updated === "string" ? Date.parse(job.updated) : NaN;
  if (!Number.isFinite(at)) return "";
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "";
  const note = ` ${t("ui.colab.last_update", { minutes })}`;
  return minutes >= QUIET_HINT_MINUTES ? `${note} ${t("ui.colab.quiet_hint", { minutes })}` : note;
}

/**
 * The background transcription job (WP79) a reopened window should follow again: the first
 * transcription job that is still waiting or running, or undefined.
 */
export const resumableJob = (jobs) =>
  jobs.find(
    (job) =>
      job.background === true &&
      job.kind === "transcribe" &&
      (job.state === "queued" || job.state === "running"),
  );

/**
 * What the Google sign-in dialog shows for the status GET /api/colab/signin answers
 * ({ signed_in, state, url, lines, error }): the phase, a line of text, which controls are
 * offered and the address to open by hand. `ok` means the transcription may go on.
 */
export function signinView(status, t) {
  const base = {
    message: "",
    url: status.url ?? null,
    lines: status.lines ?? [],
    error: status.error?.text ?? "",
    showStart: false,
    showCode: false,
    showCancel: false,
    ok: false,
  };
  if (status.state === "running") {
    return status.url
      ? {
          ...base,
          phase: "waiting",
          message: t("ui.colab.signin_waiting"),
          showCode: true,
          showCancel: true,
        }
      : { ...base, phase: "starting", message: t("ui.colab.signin_starting"), showCancel: true };
  }
  if (status.signed_in || status.state === "done") {
    return { ...base, phase: "ok", message: t("ui.colab.signin_ok"), ok: true };
  }
  const message = t("ui.colab.signin_state_no");
  if (status.state === "failed") return { ...base, phase: "failed", message, showStart: true };
  return { ...base, phase: "idle", message, showStart: true };
}

/** Only a running sign-in changes by itself, so only then is the status asked for again. */
export const signinPolls = (status) => status.state === "running";
