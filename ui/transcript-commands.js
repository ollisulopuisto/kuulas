// The transcript's commands (WP7), registered by id like the editor's. Backspace is
// Delete (a soft cut on THIS speaker's track: the words go silent in place and the gap
// stays); X is Cut (the stretch is ripple-deleted on every track, `cut_words`). Keys live
// in keymap-default.js, under the "transcript" context.

import { autoName, clipsInRange, describeClips } from "./clipboard.js";
import { clipboardReveal } from "./sidebar-model.js";
import { wordsAreCurrent } from "./tab-stops.js";
import {
  correctableWordRange,
  cutRange,
  cutWordsPlan,
  deleteWordsPlan,
  muteWordsPlan,
  noSelection,
  ownerTracks,
  selectedIndices,
} from "./transcript-model.js";

/** The selected words, but only while they are the words the server has now. */
export function chosenWords(state) {
  if (!wordsAreCurrent(state)) return [];
  const sel = state.transcriptSelection ?? noSelection();
  return selectedIndices(sel).filter((i) => i < state.words.length);
}

/**
 * `app`: getState, edit(change), toast(text, { undo }), cutWords(indices) -> Promise,
 * correct() (opens the inline edit), openFind() (shows the find bar). `t` translates.
 */
export function registerTranscriptCommands(registry, { app, t }) {
  const def = (id, run, can) => registry.register(id, run, { can, hintKey: `cmd.${id}.hint` });
  const nameOf = (state, track) => {
    const found = state.project?.tracks.find((x) => x.id === track);
    return found?.speaker || found?.name || track;
  };

  // Backspace deletes (gap kept), Shift+Backspace mutes in place; both on the speaker's own track.
  const editWords = (plan, labelKey, toastKey) => () => {
    const state = app.getState();
    const indices = chosenWords(state);
    const edits = plan(state.words, indices);
    if (!edits) return;
    const who = ownerTracks(state.words, indices).map((track) => nameOf(state, track));
    edits.forEach((edit, n) => {
      app.edit({
        op: edit.op,
        args: edit.args,
        label: t(labelKey),
        done: () => {
          if (n === edits.length - 1)
            app.toast(t(toastKey, { count: indices.length, name: who.join(", ") }), {
              undo: true,
            });
        },
      });
    });
  };
  def(
    "transcript.delete_words",
    editWords(deleteWordsPlan, "ui.transcript.label.delete", "ui.transcript.toast.delete"),
    (state) => deleteWordsPlan(state.words ?? [], chosenWords(state)) !== null,
  );
  def(
    "transcript.mute_words",
    editWords(muteWordsPlan, "ui.transcript.label.mute", "ui.transcript.toast.mute"),
    (state) => muteWordsPlan(state.words ?? [], chosenWords(state)) !== null,
  );

  // X: delete the words' stretch on every track and close the gap; the clipboard is left alone
  // (owner, 2026-10-18). Mod+X below is the Cut that keeps what it removes.
  def(
    "transcript.remove_words",
    () => {
      const state = app.getState();
      const indices = chosenWords(state);
      const plan = cutWordsPlan(indices);
      if (!plan) return;
      const range = cutRange(state.words, indices);
      void app.cutWords(plan.args.indices).then((done) => {
        if (!done) return;
        // The cursor goes to the splice, so P plays the join (owner, 2026-10-18).
        if (range) app.seek?.(range.start);
        app.toast(t("ui.transcript.toast.remove", { count: indices.length }), { undo: true });
      });
    },
    (state) => cutWordsPlan(chosenWords(state)) !== null,
  );

  def(
    "transcript.cut_words",
    () => {
      const state = app.getState();
      const indices = chosenWords(state);
      const plan = cutWordsPlan(indices);
      if (!plan) return;
      // X is Cut: the stretch goes to the clipboard first (the same range and every track,
      // as the cut removes), then the words are cut. A failed copy never stops the cut.
      const range = cutRange(state.words, indices);
      const tracks = (state.project?.tracks ?? []).map((track) => track.id);
      const parts = range ? clipsInRange(state.project, tracks, range.start, range.end) : [];
      const name = autoName(describeClips(parts, state.project?.rate ?? 1), t);
      const { words, head, showMicLeak } = state;
      const copying =
        range && tracks.length > 0
          ? app.copy({ ...range, track_ids: tracks, name })
          : Promise.resolve(false);
      void copying.then(async (copied) => {
        if (copied)
          app.patch?.({
            ...clipboardReveal(app.getState()),
            clipboardView: "project",
            clipboardFilter: "",
            clipboardSelected: null,
          });
        // A clipboard round trip can outlast a word-list or mode change. The saved
        // positions then no longer name the audio the user saw and copied.
        const current = app.getState();
        if (
          current.words !== words ||
          current.head !== head ||
          current.showMicLeak !== showMicLeak ||
          !wordsAreCurrent(current)
        )
          return;
        if (!(await app.cutWords(plan.args.indices))) return;
        if (range) app.seek?.(range.start);
        const key = copied ? "ui.transcript.toast.cut" : "ui.transcript.toast.cut_uncopied";
        app.toast(t(key, { count: indices.length }), { undo: true });
      });
    },
    (state) => cutWordsPlan(chosenWords(state)) !== null,
  );

  def(
    "transcript.correct",
    () => app.correct(),
    (state) => {
      if (!state?.words || state.wordsHead !== state.head) return false;
      const sel = state.transcriptSelection ?? noSelection();
      const picked = chosenWords(state);
      const correcting = picked.length ? picked : sel.cursor >= 0 ? [sel.cursor] : [];
      return correctableWordRange(state.words, correcting) !== null;
    },
  );

  // Some recording has words, even when every one of them is muted right now.
  const hasTranscript = (state) =>
    (state?.words?.length ?? 0) > 0 || (state?.transcribed?.length ?? 0) > 0;

  def("transcript.find", () => app.openFind(), hasTranscript);
  def("transcript.find_removed", () => app.openFind({ removed: true }), hasTranscript);
}
