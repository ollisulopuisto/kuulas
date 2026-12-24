// The HTTP API (src/kuulas/server.py). Every call returns parsed JSON, or
// throws an Error whose message is the server's own text in the UI language
// (the server picks it from Accept-Language, which the browser sends).

import { t } from "./i18n.js";

export class ApiError extends Error {
  constructor(message, status, body, extra = {}) {
    super(message);
    this.status = status;
    this.body = body;
    // `path` and `code` are set when the answer itself was bad (not JSON), so the notice can say which request.
    Object.assign(this, extra);
  }
}

async function request(path, options = {}) {
  const headers = typeof options.body === "string" ? { "Content-Type": "application/json" } : {};
  const response = await fetch(path, {
    ...options,
    headers: { ...headers, ...options.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(body.error?.text ?? response.statusText, response.status, body);
  }
  return response;
}

// An answer that is not JSON (an empty body, an error page) would otherwise reach the user as the
// browser's own words, Safari's "The string did not match the expected pattern.": name the request.
async function parsed(path, response) {
  try {
    return await response.json();
  } catch {
    throw new ApiError(
      t("ui.error.bad_answer", { path, status: response.status }),
      response.status,
      null,
      { path, code: "bad_json" },
    );
  }
}

const json = async (path, options) => parsed(path, await request(path, options));
const post = (path, body) => json(path, { method: "POST", body: JSON.stringify(body) });

export const getState = () => json("/api/state");
/** Play the mix, or the edit again: the state, with render.listening (409 when stale). */
export const renderListen = (on) => post("/api/render-listen", { on });
/** This project's remembered view (kept outside the project): { view: object | null }. */
export const getBuild = () => json("/api/build");
/** View > Language: { setting: "auto" | "en" | "fi", language } (the server's own view). */
export const getLanguage = () => json("/api/language");
export const putLanguage = (setting) =>
  json("/api/language", { method: "PUT", body: JSON.stringify({ setting }) });
/** Preferences > Audio buffer: { mode: "low" | "auto" | "safe", blocksize }. */
export const getBuffer = () => json("/api/engine/buffer");
export const putBuffer = (mode) =>
  json("/api/engine/buffer", { method: "PUT", body: JSON.stringify({ mode }) });
/** Help > Log level: { level, setting, levels, from_environment }. */
export const getLogLevel = () => json("/api/log-level");
export const putLogLevel = (level) => post("/api/log-level", { level });
/** Help > Record a performance report: { state: idle | running | done | failed, seconds,
 * elapsed, samples, report (the file, relative to home), error }. */
export const getProfile = () => json("/api/profile");
export const startProfile = (seconds) => post("/api/profile", { action: "start", seconds });
export const stopProfile = () => post("/api/profile", { action: "stop" });
export const getViewMemory = () => json("/api/view-memory");
/** `keepalive` lets the write finish while the page is being left. */
export const putViewMemory = (view, { now = false } = {}) =>
  json(`/api/view-memory${now ? "?now=true" : ""}`, {
    method: "PUT",
    body: JSON.stringify({ view }),
    keepalive: true,
  });
// View > Show mic leak (WP89): the words keep the copies other mics picked up, and the
// positions the panel sends to cut_words count them too. Set by app.js from the preference.
let wordLeaks = false;
export function setWordLeaks(on) {
  wordLeaks = on === true;
}
export const getWords = (leaks = wordLeaks) => json(leaks ? "/api/words?leaks=1" : "/api/words");
/** Words matching `q` that the edit does not play: { hits: [{ media, first, last, start, end, status, partly, before, match, after, spk, at?, track? }] }. */
/** What putting a removed stretch back would do: { media, first, last | start, end, track_ids?, at? } -> the plan (src/kuulas/put_back.py). */
export const putBackPlan = (body) => post("/api/put-back/plan", body);
export const searchMaterial = (q) => json(`/api/material-search?q=${encodeURIComponent(q)}`);
// Recording (WP12a): the recorder is its own program; the server is its viewer and remote.
/** { available, recording, ours, take, position_frames, disk, notices, pending,
 * live_transcript_available, live_transcript_enabled, ... } */
export const getRecordStatus = (channels = 1) =>
  json(`/api/record/status?channels=${Math.max(1, Math.round(Number(channels)) || 1)}`);
/** { devices: [{ index, name, channels, default }] } (starts the recorder if need be). */
export const getRecordDevices = () => json("/api/record/devices");
/** { device: {index, name} | null, channels: [{channel, track_id (null: new track), name}], at } */
export const startRecording = (body) => post("/api/record/start", body);
/** Pre-roll (WP12c): listen to the input, keeping the last seconds in memory only, nothing on
 * disk. { device, channels: [numbers], preroll_s }. Repeated, it keeps the recorder armed. */
export const armRecording = (body) => post("/api/record/arm", body);
/** Stop listening and drop the buffer. */
export const disarmRecording = () => post("/api/record/disarm", {});
/** { mode: "two_step" | "one_click" | "hold", held_ms }: the server refuses a stop without one. */
export const stopRecording = (body) => post("/api/record/stop", body);
/** Put takes left by a crash on the timeline: the state, plus { imported, pending }. */
export const importTakes = (takes) => post("/api/record/import", { takes });
/** Put a take back where it was recorded, on new tracks: the state, plus { restored }. */
export const restoreTake = (take) => post("/api/record/restore", { take });
/** The take-so-far's words (owner, 2026-11-01): all of them, or matching `q` - searchable
 * DURING the take ("did I say this already"). { live, flushing, words: [{ track, w, s, e }] },
 * s/e in flicks; `flushing`: the take is over but its last words are still landing. */
export const getLiveTranscript = (q = null) =>
  json(
    q ? `/api/record/live-transcript?q=${encodeURIComponent(q)}` : "/api/record/live-transcript",
  );
/** Turn live transcription on or off for the take that is recording now. */
export const setLiveTranscript = (enabled) =>
  post("/api/record/live-transcript", { enabled: Boolean(enabled) });
/** The session's statistics (WP70): { stats, groups: [{ title, rows: [[label, value]] }], text }. */
export const getStats = () => json("/api/stats");
export const getWhatsNew = (after) =>
  json(after ? `/api/whats-new?after=${encodeURIComponent(after)}` : "/api/whats-new");
/** The music report of the open edit (WP25): { rows: [...] }, built from a snapshot.
 * `query`: reportQuery() (music-report-model.js); with a span it is the selection's report. */
export const musicReport = (query = "format=json") => json(`/api/music-report?${query}`);
/** File > Locate media… (WP39): { missing: [{ id, name, size }], partial: [{ id, name, can_complete }] }. */
export const getMediaStatus = () => json("/api/media/status");
/** Look under a folder by SHA-256: { found: [{ id, name, path }], still_missing, partial }. */
export const locateMedia = (folder) => post("/api/media/locate", { folder });
/** Clip > Locate / Relink media…: import `path` and say what replacing `media_id` by it means. */
export const replaceCheck = (mediaId, path) =>
  post("/api/media/replace-check", { media_id: mediaId, path });
/** File > Send a copy… (WP32): what each choice would carry: { none, used, all: { bytes, ... }, offline }. */
export const getSendCopyPlan = () => json("/api/send-copy/plan");
/** Write the copy: { path, copy, media, carried, relink, unavailable, bytes }. */
export const sendCopy = (body) => post("/api/send-copy", body);
/** Short-term loudness per track, with each track's integrated LUFS and target (WP49). Takes
 * seconds on a long programme: always asked in the background; `signal` cancels. `mix=0`: the
 * headers read only the tracks, and the mix would decode every track again after every edit
 * (owner 2026-12-14). */
export const getLoudnessCurve = (signal) => json("/api/loudness-curve?mix=0", { signal });
/** The frames Tab stops at in one mode (edges, transients, words): { points: [frame] }. */
export const getEditPoints = (mode, track = null) =>
  json(`/api/edit-points?mode=${mode}${track ? `&track=${encodeURIComponent(track)}` : ""}`);
/** What cutting these words (refs: { track, clip, index }) would also remove from other tracks. */
export const cutPreview = (words) => post("/api/cut-preview", { words });
/** Replace one contiguous transcript range (a new transcript revision, one undo step). */
export const correctWords = (media, start, end, w) =>
  json("/api/words", {
    method: "PUT",
    body: JSON.stringify({ media, start, end, w }),
  });
/**
 * Queue transcription of these media; answers { jobs: [job id] }. `backend` "local" (one job per
 * recording; `force`: also music-only recordings, which the server refuses) or "colab" (ONE job, the audio is uploaded to Google: ask first, see app.js).
 */
export const localModel = () => json("/api/transcribe/local-model");
export const installLocalModel = () => post("/api/transcribe/local-model/install", {});
export const transcribe = (
  mediaIds,
  { backend = "local", local_engine, model, language, force = false } = {},
) =>
  post("/api/transcribe", {
    media_ids: mediaIds,
    backend,
    local_engine,
    model,
    language,
    force,
  });
/** The Colab transcription command: { settings (as stored), resolved (defaults filled in) }. */
export const colabSettings = () => json("/api/settings/colab");
export const saveColabSettings = (settings) =>
  json("/api/settings/colab", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
/** Is Colab signed in to Google, and how is a sign-in going: { signed_in, state, url, lines, error }. */
export const colabSignin = () => json("/api/colab/signin");
/** Start the Google sign-in (opens the browser; answers the same status). */
export const startColabSignin = () => post("/api/colab/signin", {});
/** Give the code Google shows to the waiting sign-in. The code is not kept. */
export const sendColabCode = (code) => post("/api/colab/signin/code", { code });
export const cancelColabSignin = () => json("/api/colab/signin", { method: "DELETE" });
export const getJobs = () => json("/api/jobs");
/** What the background transcription jobs did since the last call, told once:
 * { notices: [{ kind: "ok" | "error", text, job }] } (WP79). */
export const jobNotices = () => json("/api/jobs/notices");
/** Start every interrupted background transcription again: { restarted: [job id] }. */
export const restartInterrupted = () => post("/api/jobs/restart-interrupted", {});
/** One edit: the whole project comes back. `coalesce` merges a drag into one undo step. */
export const edit = ({ op, args, label = null, coalesce = null }) =>
  post("/api/edit", { op, args, label, coalesce });
/** A file the server offers for download: { blob, disposition } (Content-Disposition). */
export async function download(path) {
  const response = await request(path);
  return {
    blob: await response.blob(),
    disposition: response.headers.get("Content-Disposition"),
  };
}
/** Queue the one job that renders every region to its own file; answers { jobs: [job id] }. */
export const exportRegions = (options = {}) => post("/api/export-regions", options);
/** Queue the export of every track (`options.format`: a format id, default WAV); answers
 * { jobs: [job id] }. */
export const exportTracks = (options = {}) => post("/api/export-tracks", options);
/** Queue the export of the mix as one file (`options.format`); answers { jobs: [job id] }. */
/** Queue the mix with the automixer (WP68): { target_lufs, ad_spot?, ad_duration? }; answers
 * { jobs: [job id] }. */
/** What Auto-Silence with these options would close, per track; changes nothing. Answers
 * { jobs: [job id] }; the finished job's `result` is { tracks: [{ name, close_s, stretches, now_s }] }. */
export const autoSilencePreview = (options = {}) => post("/api/auto-silence/preview", options);
// The Auto-Silence live preview panel (silence-panel.js). Measure once: { ready, jobs, key }.
export const silenceMeasure = () => post("/api/silence/measure", {});
/** The closed ranges these options give, and the engine plays them (409: measure first):
 * { tracks: [{ track_id, name, ranges, close_s, stretches, total_s, now_s }], key }. */
export const silenceRanges = (options, seq) => post("/api/silence/ranges", { ...options, seq });
/** Commit what the preview shows (one undo step); answers the state. */
export const silenceAccept = (options, key, seq) =>
  post("/api/silence/accept", { ...options, key, seq });
/** Close the panel: the engine plays the project again, nothing is committed. */
export const silenceClose = (seq) => post("/api/silence/close", { seq });
/** Learn the options from the selected clips (muted = silence): { jobs: [job id] }; the job's
 * `result` is { tracks, options, learned, clamped, learned_margin_db, key }. Commits nothing. */
export const silenceLearn = (clipIds, options = {}) =>
  post("/api/silence/learn", { ...options, clip_ids: clipIds });
/** Set music level: a job that measures the speech and the music beds; changes nothing. */
export const musicLevelMeasure = (options = {}) => post("/api/music-level/measure", options);
/** Duck music: a cancellable speech analysis job; the result is passed to the one-step command. */
export const duckMusicMeasure = (options = {}) => post("/api/duck-music/measure", options);
/** Level blocks: a job that measures each speaker's blocks and loud spots; changes nothing. */
export const blockLevelMeasure = (options = {}) => post("/api/block-level/measure", options);
export const automix = (options = {}) => post("/api/automix", options);
/** What the automixer has printed: { running, lines, started } (the newest run, kept after it). */
export const automixLive = () => json("/api/automix/live");
/** The automixer command: { settings (as stored), resolved (defaults filled in) }. */
export const automixerSettings = () => json("/api/settings/automixer");
/** The installed audio plug-ins: { plugins: [{ name, format, path }] } (scanned once;
 * `refresh` scans again). */
export const plugins = (refresh = false) => json(`/api/plugins${refresh ? "?refresh=1" : ""}`);
/** "Test connection" for Run on another Mac: `remote` is the dialog's fields (saved or not);
 * answers { ok, checks: [{ id, ok, warn, detail, missing? }] }. */
export const testAutomixerRemote = (remote) =>
  post("/api/settings/automixer/remote-test", { remote });
export const saveAutomixerSettings = (settings) =>
  json("/api/settings/automixer", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
/** What the export dialog starts from: { mix, tracks (the last settings or null), folder,
 * remembered, edit, project (the project's path) }. */
export const exportSettings = () => json("/api/export-settings");
export const exportFolder = () => json("/api/export-folder");
/** File > New project… in a plain browser: make `<parent>/<name>.kuulas` and open it in a new
 * tab; answers { path }. */
export const newProject = (body) => post("/api/project/new", body);
/** File > Open project… in a plain browser: open the project at `body.path` in a new tab. */
export const openProject = (body) => post("/api/project/open", body);
export const exportMix = (options = {}) => post("/api/export-mix", options);
/** The formats the server can write: [{ id, label, ext, lossless }], WAV first. */
export const exportFormats = () => json("/api/export-formats");
export const cancelJob = (id) => json(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE" });
export const command = (name, args = {}) => post("/api/command", { name, args });
// Cut candidates (WP18). Deciding, applying and marking are commands (one undo step each);
// the list and the preview data only read. `state`: "open" | "cut" | "kept" or null for all.
export const getCandidates = (state = null) =>
  json(`/api/candidates${state ? `?state=${encodeURIComponent(state)}` : ""}`);
/** Uhms from the audio (WP56): the model's state, its download, and the listening job. */
export const filledPauseModel = () => json("/api/filled-pauses/model");
export const installFilledPauseModel = () => post("/api/filled-pauses/model/install", {});
export const findFilledPauses = () => post("/api/filled-pauses/find", {});
export const getCandidatePreview = (id, mode = "soft") =>
  json(`/api/candidates/${encodeURIComponent(id)}/preview?mode=${encodeURIComponent(mode)}`);
// The clipboard (WP46). Cut and paste are edits (edit() with clipboard_cut / clipboard_paste);
// copying changes no project, so it has its own route. Each answer carries `entries`.
export const getClipboard = () => json("/api/clipboard");
export const recordCartEnd = (clipIds) => post("/api/record/cart/end", { clip_ids: clipIds });
export const recordCartLog = (entryId) => post("/api/record/cart", { entry_id: entryId });
export const getMaterial = () => json("/api/material");
export const copyMaterial = (id) => post(`/api/material/${encodeURIComponent(id)}/copy`, {});
export const setClipboardCart = (id, slot) =>
  post(`/api/clipboard/${encodeURIComponent(id)}/cart`, { slot });
export const moveClipboardEntry = (id, before) =>
  post(`/api/clipboard/${encodeURIComponent(id)}/move`, { before });
export const copyToClipboard = (body) => post("/api/clipboard/copy", body);
export const previewClipboardEntry = (id, limit = true, cartTrim = 0) =>
  post(`/api/clipboard/${encodeURIComponent(id)}/preview`, {
    limit,
    cart_trim: cartTrim,
  });
// The chip's Stop while the timeline plays: only the mixed-in preview ends.
export const stopClipboardPreview = () => post("/api/clipboard/preview/stop", {});
export const pinClipboardEntry = (id, pinned) =>
  post(`/api/clipboard/${encodeURIComponent(id)}/pin`, { pinned });
export const renameClipboardEntry = (id, name) =>
  post(`/api/clipboard/${encodeURIComponent(id)}/rename`, { name });
export const deleteClipboardEntry = (id) =>
  json(`/api/clipboard/${encodeURIComponent(id)}`, { method: "DELETE" });
/** The shared store: { entries }. Marking is post(.../share): { entries, shared }. */
export const getClipboardShared = () => json("/api/clipboard/shared");
export const shareClipboardEntry = (id, shared) =>
  post(`/api/clipboard/${encodeURIComponent(id)}/share`, { shared });
/** The recent projects ({ projects }) and one project's clipboard, read-only ({ project, entries }). */
export const getClipboardProjects = () => json("/api/clipboard/projects");
export const getClipboardProject = (path) =>
  json(`/api/clipboard/project?path=${encodeURIComponent(path)}`);
/** Copy an entry of the shared store or another project into this project: { entry, entries }. */
export const adoptClipboardEntry = (entry, fromProject = "") =>
  post("/api/clipboard/adopt", { entry, from_project: fromProject });
/** Drop this project's oldest entries, keeping the newest `keep`: { removed, entries }. */
export const clearOldClipboard = (keep) => post("/api/clipboard/clear-old", { keep });
/** A page of steps, newest first: { nodes, head, more, can_undo, can_redo }; each node has
 * `checkpoint` ({ name, kind, copy, created } or null); `saved` lists only the saved versions. */
export const getHistory = ({ limit = 100, before = null, saved = false } = {}) =>
  json(
    `/api/history?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ""}${saved ? "&saved=1" : ""}`,
  );
/** Read-only clip geometry for a history step: { clips: [{ track, clip, start, end }] }. */
export const getHistoryPreview = (node) => json(`/api/history/${encodeURIComponent(node)}/preview`);
/** Add a step equal to an older one (nothing is lost); answers like undo, plus `context`. */
export const restore = (node) => post("/api/restore", { node });
export const undo = () => json("/api/undo", { method: "POST" });
export const redo = () => json("/api/redo", { method: "POST" });
/**
 * `skip` (play only): frame ranges [a, b) the engine jumps over, crossfaded.
 * `options` (play only): { speed, preserve_pitch }, the tape speed (negative is backward).
 */
export const transport = (action, at = null, until = null, skip = null, options = null) =>
  post("/api/transport", {
    action,
    at,
    until,
    ...(skip === null ? {} : { skip }),
    ...(options ?? {}),
  });

/**
 * Upload browser files (picker or drop); the server imports them and reports each.
 * `options`: mode, order, track_naming, start_frame (the placement; see import_plan.py).
 */
export const uploadFiles = (files, options = {}) => {
  const form = new FormData();
  for (const file of files) form.append("files", file, file.name);
  for (const [key, value] of Object.entries(options)) form.append(key, String(value));
  return importReport(() => json("/api/upload", { method: "POST", body: form }));
};

/** A browser's take for a narration placeholder (WP43): uploaded and put in its place. */
export const uploadTake = (placeholderId, file) => {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("placeholder_id", placeholderId);
  return json("/api/placeholder-take", { method: "POST", body: form });
};

/** Link files in place by path (the desktop window's dialogs and drops): no upload. */
export const importPaths = (paths, options = {}) =>
  importReport(() => post("/api/import", { paths, copy: false, ...options }));

async function importReport(send) {
  try {
    return await send();
  } catch (error) {
    // A failed import still says why, file by file.
    if (error instanceof ApiError && error.body?.report)
      return { report: error.body.report, failed: error };
    throw error;
  }
}

/** A peak tile as a Float32Array of interleaved min/max (the browser caches it by ETag). */
export async function peakTile(media, level, tile) {
  const response = await request(`/api/peaks/${encodeURIComponent(media)}/${level}/${tile}`);
  return new Float32Array(await response.arrayBuffer());
}

export function liveUrl(location = globalThis.location) {
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/live`;
}

export const getTransport = () => json("/api/transport");

/** Every drifting or free clip with its offset in frames: what the timeline's badges draw (R51). */
export const getSync = () => json("/api/sync");
/** What a moving sync command (resync, resync_from, send_home) would do; changes nothing. */
export const syncPreview = (name, args = {}) => post("/api/sync/preview", { name, args });
/** The history step that put a clip out of sync: { cause: { label, op, track_id, created } | null }. */
export const getSyncCause = (clipId) => json(`/api/sync-cause/${encodeURIComponent(clipId)}`);

/** Where a recording is used in the edit (the inspector's Source section); `signal` cancels. */
export const getSourceMap = (sha256, signal) =>
  json(`/api/source-map?media=${encodeURIComponent(sha256)}`, { signal });

// -- series: settings shared by the episodes of a show (docs/design/SERIES.md) ----------
/** { list, link, found, differs, music, project }; `autoSilence`: the page's options now. */
export const seriesStatus = (autoSilence) =>
  post("/api/series/status", { auto_silence: autoSilence ?? null });
/** Save as series defaults: { project, ..., series: status }. */
export const seriesSave = (body) => post("/api/series/save", body);
/** Apply series settings (one undo step): { project, ..., series, settings }. */
export const seriesApply = () => post("/api/series/apply", {});
export const seriesAttach = (seriesId) => post("/api/series/attach", { series_id: seriesId });
export const seriesDetach = () => post("/api/series/detach", {});
export const seriesRename = (name) => post("/api/series/rename", { name });
/** A new project from a series: { path }; `open` starts a browser tab on it. */
export const seriesNewEpisode = (body) => post("/api/series/new-episode", body);
export const seriesMusicAdd = (clipIds, name = "") =>
  post("/api/series/music/add", { clip_ids: clipIds, name });
export const seriesMusicClipboard = () => post("/api/series/music/clipboard", {});
/** { project, ..., placed: { placed, missing, skipped } } */
export const seriesMusicPlace = () => post("/api/series/music/place", {});
// The Clipboard's series shelf (docs/design/CLIPBOARD-SHELVES.md): { link, found, entries }.
export const getSeriesShelf = () => json("/api/series/shelf");
export const seriesShelfAdd = (entryId) => post("/api/series/shelf/add", { entry_id: entryId });
export const seriesShelfRemove = (entryId) =>
  post("/api/series/shelf/remove", { entry_id: entryId });
/** Copy a series entry into this project's clipboard: { entry, entries }. */
export const seriesShelfAdopt = (entryId) => post("/api/series/shelf/adopt", { entry_id: entryId });

export const partVersions = (range) => json(`/api/part-versions?${new URLSearchParams(range)}`);
export const previewPartVersion = (body) => post("/api/part-versions/preview", body);
export const restorePartVersion = (body) => post("/api/part-versions/restore", body);
