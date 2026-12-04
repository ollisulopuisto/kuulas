// The editing commands: B, X, Backspace and the rest of the sheet's edit keys.
// Each one is a plan (edit-plans.js) sent through the editor; `can()` asks the same
// plan whether there is anything to do. Keys live in keymap-default.js, never here.

import { busOfFocus } from "./bus-collapse.js";
import { busRolePlan, matchRolePlan, reapplyRolePlan, trackRolePlan } from "./bus-role.js";
import { busSoloEdits } from "./bus-solo.js";
import { assignTarget, CART_SLOTS, cartEntry } from "./cart-model.js";
import { expandGroups, groupClipsPlan, mergeClipsPlan, ungroupClipsPlan } from "./clip-groups.js";
import { CLIPBOARD_VIEWS, keepCount, pasteChoice } from "./clipboard.js";
import {
  addTrackPlan,
  automationClearPlan,
  automationDeletePointPlan,
  busMutePlan,
  changedTracks,
  closeGapPlan,
  copyPlan,
  createBurst,
  cutPlan,
  deleteEmptyTracksPlan,
  deletePlan,
  envelopeDeletePointPlan,
  envelopeResetPlan,
  fadePlan,
  gainPlan,
  groupBusPlan,
  liftCutPlan,
  moveTrackPlan,
  mutePlan,
  newBusPlan,
  nudgePlan,
  openedRegionClip,
  pasteEntry,
  pastePlan,
  quickMutePlan,
  removeClipsPlan,
  removeFromBusPlan,
  removePlan,
  resetGainsPlan,
  soloPlan,
  splitPlan,
  trackMovePlan,
  trackMutePlan,
  trimPlan,
  ungroupPlan,
} from "./edit-plans.js";
import { idleReason } from "./edit-reasons.js";
import { frameToTime } from "./format.js";
import { rememberCut } from "./ghost-marker.js";
import { patchSolo } from "./provisional.js";
import { toggleScopeMode } from "./range-scope.js";
import { selectAllIds } from "./selection.js";
import { clipboardReveal } from "./sidebar-model.js";
import { cycleKindPlan } from "./track-kind.js";

/**
 * `app`: getState, patch(statePatch), edit(change) (the editor's change), toast(text,
 * { undo }), now(), copy(body) (-> Promise: the clipboard copy), refreshClipboard(),
 * seriesShelf(id, on) (the series shelf, docs/design/CLIPBOARD-SHELVES.md).
 * `t` translates, `formatSeconds(seconds)` writes a number of seconds.
 */
export function registerEditCommands(registry, { app, t, formatSeconds }) {
  const burst = createBurst();
  const def = (id, run, can, why = null) =>
    registry.register(id, run, { can, hintKey: `cmd.${id}.hint`, why });
  // An edit key says why it did nothing (edit-reasons.js) instead of failing silently.
  const explain = (id) => (state) => idleReason(id, state);
  const hasProject = (state) => Boolean(state?.project);

  /** The edits that use up the marked range. */
  const RANGE_SPENT_OPS = new Set([
    "clipboard_cut",
    "clipboard_lift_cut",
    "ripple_delete",
    "cut_range",
  ]);

  /** The edits that close the gap: they leave a splice at the start of the range. */
  const RIPPLE_OPS = new Set(["clipboard_cut", "ripple_delete", "cut_range"]);

  function toastFor(plan, before, response) {
    if (!plan.toast) return;
    // A plan may change its message once the answer is in: a cut whose clipboard copy
    // failed, a paste that lacked recordings (edit-plans.js).
    const variant = plan.toast.variant?.(response) ?? null;
    const values = { ...plan.toast.values, ...variant?.values };
    if (values.seconds !== undefined) values.seconds = formatSeconds(values.seconds);
    if (plan.toast.tracks) {
      values.count = changedTracks(before, response.project).length;
      if (values.count === 0) return app.toast(t("ui.edit.toast.nothing"), { undo: false });
    }
    let message = t(variant?.key ?? plan.toast.key, values);
    if (plan.pasteRange && response?.clipboard?.placed > 0) {
      const { start, end, rate } = plan.pasteRange;
      message += ` · ${t("ui.edit.paste_marked", { start: frameToTime(start, rate), end: frameToTime(end, rate) })}`;
    }
    app.toast(message, { undo: variant?.undo !== false });
  }

  function send(plan) {
    const before = app.getState().project;
    // Undo brings back the marks this edit is about to use up (range-memory.js).
    if (RANGE_SPENT_OPS.has(plan.op)) app.rememberRange?.();
    app.edit({
      op: plan.op,
      args: plan.args,
      label: t(plan.label.key),
      coalesce: plan.coalesce,
      combine: plan.combine,
      provisional: plan.provisional,
      done: (response) => {
        toastFor(plan, before, response);
        if (plan.op === "open_gated_region") {
          const sourceClip = plan.args.clip_id
            ? before?.tracks
                ?.flatMap((track) => track.clips)
                .find((clip) => clip.id === plan.args.clip_id)
            : null;
          const id = openedRegionClip(
            response.project,
            plan.args.track_id,
            plan.args.at,
            sourceClip,
            before?.tracks?.find((track) => track.id === plan.args.track_id)?.gate,
          );
          app.patch({
            ...(id ? { selection: new Set([id]) } : {}),
            implicitRangeTarget: null,
          });
        }
        // The range is spent: its marks and the selection would only be left drawn on the
        // timeline (owner, 2026-10-18). Soft delete keeps them: the gap is still the range.
        // A ripple cut leaves a splice at the range's start: the cursor goes there, so P (play from
        // before the cursor) plays the join (owner, 2026-10-18). Lift-cut leaves a gap, not a splice.
        if (RIPPLE_OPS.has(plan.op) && Number.isFinite(plan.args?.start)) {
          app.seek?.(plan.args.start);
        }
        if (RANGE_SPENT_OPS.has(plan.op)) {
          // The splice (the range's start) is remembered as the hidden ghost, so a lone O or
          // I soon after extends from it (ghost-marker.js, marks.js placeMark). A new cut
          // replaces the old ghost. Its own patch: the range-clearing one below stays last.
          if (Number.isFinite(plan.args?.start)) {
            app.patch({
              ghost: rememberCut(plan.args.start),
              guessedMarks: { in: null, out: null },
            });
          }
          app.patch({
            inPoint: null,
            outPoint: null,
            timeArea: null,
            rangeTracks: new Set(),
            selection: new Set(),
          });
        }
        // A cut adds an entry; a paste may follow a rename elsewhere: look again.
        if (plan.op.startsWith("clipboard_")) {
          if (
            (plan.op === "clipboard_cut" || plan.op === "clipboard_lift_cut") &&
            response?.clipboard?.ok
          ) {
            app.patch({
              ...clipboardReveal(app.getState()),
              clipboardView: "project",
              clipboardFilter: "",
              clipboardSelected: response.clipboard.entry,
            });
          }
          app.refreshClipboard?.();
        }
      },
    });
  }

  /** A range command with "selected tracks only" and no track selected says why it did nothing. */
  const refuse = (plan) => app.toast(t(plan.refuse.key), { undo: false });

  /** Register `id` as "send the plan this builds from the state". */
  const planned = (id, build) =>
    def(
      id,
      () => {
        const plan = build(app.getState());
        // A refusal is told, not run: the registry counts it as "did not run".
        if (plan?.refuse) {
          refuse(plan);
          return { refused: true };
        }
        if (plan) send(plan);
        return undefined;
      },
      (state) => build(state) !== null,
      explain(id),
    );

  planned("edit.group", groupClipsPlan);
  planned("edit.ungroup", ungroupClipsPlan);
  planned("edit.merge", mergeClipsPlan);
  planned("edit.split", (s) => splitPlan(s));
  planned("edit.split_all", (s) => splitPlan(s, { all: true }));
  planned("edit.delete", deletePlan);
  planned("edit.remove_clips", removeClipsPlan);
  planned("track.add", (s) => addTrackPlan(s, "speech", { t }));
  planned("track.delete_empty", deleteEmptyTracksPlan);
  planned("track.reset_gains", resetGainsPlan);
  planned("track.add_music", (s) => addTrackPlan(s, "music", { t }));
  planned("edit.remove", (s) => removePlan(s));
  planned("edit.remove_track", (s) => removePlan(s, { thisTrackOnly: true }));
  planned("edit.cut", (s) => cutPlan(s, { t }));
  planned("edit.cut_track", (s) => cutPlan(s, { thisTrackOnly: true, t }));
  planned("edit.lift_cut", (s) => liftCutPlan(s, { t }));
  planned("edit.close_gap_all", closeGapPlan);

  // The clipboard (WP46). Mod+C copies and changes nothing in the project. The paste keys
  // all use the newest entry (or the one picked in the Clipboard tab) at the play cursor:
  // Mod+V inserts, Alt+Mod+V overwrites, both on the tracks the panel's choice names
  // (the entry's own tracks unless "current track" is chosen); Shift+Mod+V inserts on
  // the current track whatever the choice.
  def(
    "edit.copy",
    () => {
      const plan = copyPlan(app.getState(), t);
      if (!plan) return;
      if (plan.refuse) return refuse(plan);
      void app.copy(plan.body).then((ok) => {
        if (ok) {
          app.patch({
            ...clipboardReveal(app.getState()),
            clipboardView: "project",
            clipboardFilter: "",
            clipboardSelected: null,
          });
          app.toast(t(plan.toast.key, plan.toast.values), { undo: false });
        }
      });
    },
    (s) => copyPlan(s, t) !== null,
    explain("edit.copy"),
  );
  // Play-preview of the picked (else newest) entry: a temporary project on the server, so
  // no edit, no undo step and the real project is not touched.
  def(
    "edit.preview_clipboard",
    () => {
      const entry = pasteEntry(app.getState());
      if (!entry) return;
      void app.previewClipboard(entry.id).then((answer) => {
        if (answer && !answer.started) {
          app.toast(t("ui.clipboard.preview_nothing"), { undo: false });
        }
      });
    },
    (s) => hasProject(s) && pasteEntry(s) !== null,
  );
  // The only way entries leave the clipboard besides deleting one by hand (WP65): keep the
  // newest N of this project's, N from the Clipboard tab's field (100 by default).
  def(
    "edit.clear_old_clipboard",
    () => void app.clearOldClipboard(keepCount(app.getState())),
    (s) => hasProject(s) && (s.clipboard?.length ?? 0) > 0,
  );
  // The Share star of the picked (else newest) entry: marked entries show in the Shared view
  // of every project (WP65). Not an edit: the clipboard is not project state.
  def(
    "edit.share_clipboard",
    () => {
      const entry = pasteEntry(app.getState());
      if (entry) void app.shareClipboard(entry.id, !entry.shared);
    },
    (s) => hasProject(s) && pasteEntry(s) !== null,
  );
  // The picked (else newest) entry onto the series shelf, or off it when it is there
  // (docs/design/CLIPBOARD-SHELVES.md). Only in a series. Not an edit.
  def(
    "edit.series_shelf_clipboard",
    () => {
      const state = app.getState();
      const entry = pasteEntry(state);
      if (!entry) return;
      const on = (state.clipboardSeries?.entries ?? []).some((item) => item.id === entry.id);
      void app.seriesShelf(entry.id, !on);
    },
    (s) => hasProject(s) && Boolean(s.project?.series?.id) && pasteEntry(s) !== null,
  );
  // Put the picked (else first) entry one place up or down the list: the keyboard and menu
  // twin of dragging it (BUGS #115). The first entry is what Paste reads when none is picked.
  for (const [id, step] of [
    ["clipboard.move_up", -1],
    ["clipboard.move_down", 1],
  ]) {
    def(
      id,
      () => {
        const state = app.getState();
        const list = state.clipboard ?? [];
        const entry = pasteEntry(state);
        if (!entry) return;
        const at = list.findIndex((item) => item.id === entry.id);
        const to = at + step;
        if (to < 0 || to >= list.length) return;
        // Moving down puts it before the entry after the next one, or last.
        const before = step < 0 ? list[to].id : (list[to + 1]?.id ?? null);
        void app.moveClipboard(entry.id, before);
      },
      (s) => {
        const list = s.clipboard ?? [];
        const entry = hasProject(s) ? pasteEntry(s) : null;
        const at = entry ? list.findIndex((item) => item.id === entry.id) : -1;
        return at >= 0 && at + step >= 0 && at + step < list.length;
      },
    );
  }
  // The cart (owner, 2026-10-23): a bare digit plays the entry that holds slot n while the
  // Clipboard tab has the keys (while recording it will also be put on the timeline), and a
  // number is given from the entry's chip or Playback > Cart. Neither is an edit. The global
  // Alt+n play keys are gone (owner, 2026-11-17): number keys act inside their panel only.
  for (let n = 1; n <= CART_SLOTS; n += 1) {
    def(
      `clipboard.play_slot_${n}`,
      () => {
        const entry = cartEntry(app.getState(), n);
        // An empty slot says so but counts as not run: a probe must not tick the
        // two-step panel-keys lesson (Devin, 2026-11-17).
        if (!entry) {
          app.toast(t("ui.cart.empty", { slot: n }), { undo: false });
          return { refused: true };
        }
        void app.previewClipboard(entry.id);
      },
      (s) => hasProject(s),
    );
    def(
      `clipboard.cart_assign_${n}`,
      () => {
        const entry = assignTarget(app.getState());
        if (entry) void app.setCartSlot(entry.id, n);
      },
      (s) => hasProject(s) && assignTarget(s) !== null,
    );
  }
  // The tab's views and the picker for any project's clipboard.
  for (const view of CLIPBOARD_VIEWS) {
    def(
      `clipboard.view_${view}`,
      () => app.showClipboard(view),
      (s) => hasProject(s),
    );
  }
  def(
    "clipboard.open_project",
    () => app.openClipboardProject(),
    (s) => hasProject(s),
  );
  // Copy to other window (owner, 2026-10-23): what is selected is copied first, as Mod+C
  // does; with nothing to copy, the picked (else newest) entry goes. Either way the entry
  // lands on the clipboard of a project open in another window. The paste is made there.
  def(
    "clipboard.send_to_window",
    async () => {
      const plan = copyPlan(app.getState(), t);
      if (plan?.refuse) return refuse(plan);
      if (plan && !(await app.copy(plan.body))) return;
      const entry = pasteEntry(app.getState());
      if (entry) await app.sendToWindow(entry);
    },
    // Greyed out (but in the menu) until another project window is open (app.js keeps
    // `otherWindows` current: null in a browser, else how many).
    (s) =>
      hasProject(s) && s.otherWindows > 0 && (copyPlan(s, t) !== null || pasteEntry(s) !== null),
  );
  // Paste overwrites by default (owner, 2026-10-20): what is under the pasted clips is
  // trimmed, split or removed and nothing later moves. The insert forms move later material.
  planned("edit.paste", (s) => pastePlan(s, { mode: "overwrite", target: pasteChoice(s).target }));
  planned("edit.paste_insert", (s) =>
    pastePlan(s, { mode: "insert", target: pasteChoice(s).target }),
  );
  planned("edit.paste_track", (s) => pastePlan(s, { mode: "overwrite", target: "current" }));
  // The other forms, fixed whatever the panel's choice says. Menu and palette, no keys.
  planned("edit.paste_same", (s) => pastePlan(s, { mode: "overwrite", target: "same" }));
  planned("edit.paste_insert_track", (s) => pastePlan(s, { mode: "insert", target: "current" }));
  planned("edit.paste_insert_same", (s) => pastePlan(s, { mode: "insert", target: "same" }));
  planned("clip.mute", mutePlan);
  planned("clip.quick_mute", quickMutePlan);
  planned("clip.fade", fadePlan);
  planned("clip.envelope_delete_point", envelopeDeletePointPlan);
  planned("clip.envelope_reset", envelopeResetPlan);
  planned("track.automation_delete_point", automationDeletePointPlan);
  planned("track.automation_clear", automationClearPlan);
  planned("edit.trim_start", (s) => trimPlan(s, "start"));
  planned("edit.trim_end", (s) => trimPlan(s, "end"));
  planned("edit.nudge_left", (s) => nudgePlan(s, -1));
  planned("edit.nudge_right", (s) => nudgePlan(s, 1));
  planned("edit.move_up", (s) => moveTrackPlan(s, -1));
  planned("edit.move_down", (s) => moveTrackPlan(s, 1));
  planned("track.mute", trackMutePlan);
  planned("track.move_up", (s) => trackMovePlan(s, -1));
  planned("track.move_down", (s) => trackMovePlan(s, 1));
  for (const additive of [false, true]) {
    const suffix = additive ? "solo_add" : "solo";
    for (const kind of ["track", "bus"]) {
      const id = `${kind}.${suffix}`;
      const busId = (s) => (kind === "bus" ? busOfFocus(s) : s.focusBus);
      def(
        id,
        () => {
          const state = app.getState();
          const bus = busId(state);
          if (bus) {
            for (const edit of busSoloEdits(state, bus, additive))
              app.edit({ ...edit, provisional: (p) => patchSolo(p, edit.args.track_id, false) });
          } else {
            const plan = soloPlan(state, !additive);
            if (plan) send(plan);
          }
        },
        (s) => {
          const bus = busId(s);
          return bus
            ? (s.project?.tracks ?? []).some((track) => track.bus === bus)
            : kind === "track" && soloPlan(s, !additive) !== null;
        },
        explain(id),
      );
    }
  }
  planned("track.cycle_kind", cycleKindPlan);
  planned("bus.mute", busMutePlan);
  planned("bus.ungroup", ungroupPlan);
  planned("bus.role_speech", (s) => busRolePlan(s, "speech"));
  planned("bus.role_music", (s) => busRolePlan(s, "music"));
  planned("bus.role_none", (s) => busRolePlan(s, null));
  planned("bus.reapply_role", reapplyRolePlan);
  planned("track.match_role", matchRolePlan);
  planned("track.role_speech", (s) => trackRolePlan(s, "speech"));
  planned("track.role_music", (s) => trackRolePlan(s, "music"));
  planned("track.remove_from_bus", removeFromBusPlan);

  // Creating a bus: once the server has answered, the new one (always the last) gets the
  // focus and its name field (F2's), so naming it is the next thing typed.
  const plannedBus = (id, build) =>
    def(
      id,
      () => {
        const plan = build(app.getState());
        if (!plan) return;
        app.edit({
          op: plan.op,
          args: plan.args,
          label: t(plan.label.key),
          done: (response) => {
            const created = response?.project?.buses?.at(-1);
            if (!created) return;
            app.patch({ focusBus: created.id, focusTrack: null });
            app.focusName();
          },
        });
      },
      (state) => build(state) !== null,
      explain(id),
    );
  plannedBus("track.group_into_bus", groupBusPlan);
  plannedBus("track.new_bus", newBusPlan);

  // Gain's key is read when the key is pressed, so a pause starts a new undo step.
  const gain = (direction) => (s) => gainPlan(s, direction, burst.key(app.now()));
  for (const [id, direction] of [
    ["clip.gain_up", 1],
    ["clip.gain_down", -1],
  ]) {
    def(
      id,
      () => {
        const plan = gain(direction)(app.getState());
        if (plan) send(plan);
      },
      // `can` must not start a burst: ask with a fixed key.
      (s) => gainPlan(s, direction, "can") !== null,
      explain(id),
    );
  }

  const selectAll = (allTracks) => ({
    run: () => {
      const state = app.getState();
      app.patch({ selection: expandGroups(state.project, selectAllIds(state, allTracks)) });
    },
    can: (s) => selectAllIds(s, allTracks).length > 0,
  });
  def(
    "edit.select_all_track",
    selectAll(false).run,
    selectAll(false).can,
    explain("edit.select_all_track"),
  );
  def("edit.select_all", selectAll(true).run, selectAll(true).can, explain("edit.select_all"));

  // E, the Edit menu item and the status chip: all tracks <-> selected tracks only (WP83).
  def("range.scope_toggle", () => app.patch(toggleScopeMode(app.getState())), hasProject);

  // A plan built outside a command (a clipboard entry dropped on the timeline) goes the same way.
  return { send };
}
