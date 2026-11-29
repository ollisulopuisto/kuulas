// The Select commands (WP54): the selection and the in/out range made from one another.
// UI state only (no edit, no undo step); the arithmetic is in selection-ops.js.
// "Which tracks": the painted range's lanes or the selected track headers when there are any
// (range-scope.js, the same answer a range edit uses), else this track, else the selected clips'
// tracks; with none of those, every track.
import { expandGroups } from "./clip-groups.js";
import { resolveScope } from "./range-scope.js";
import { currentTrack, markedRange, selectedClips } from "./selection.js";
import {
  clipsInRange,
  forwardFromClips,
  forwardFromFrame,
  invert,
  rangeFromClips,
  untilFrame,
} from "./selection-ops.js";

export const SELECT_COMMANDS = [
  "select.range_all_tracks",
  "select.clips_in_range",
  "select.range_from_clips",
  "select.forward",
  "select.to_end",
  "select.to_start",
  "select.to_end_all",
  "select.to_start_all",
  "select.forward_from_clips",
  "select.forward_all_tracks_from_clips",
  "select.invert",
  "select.none",
];

const scope = (state) => {
  const resolved = resolveScope(state);
  if (resolved.source === "lanes" || resolved.source === "selected") return resolved.tracks;
  const track = currentTrack(state);
  if (track !== null) return [track];
  const onClips = [...new Set(selectedClips(state).map((entry) => entry.trackId))];
  return onClips.length > 0 ? onClips : null;
};

/** `app`: getState, patch(statePatch). */
export function registerSelectCommands(registry, { app }) {
  const def = (id, run, can) => registry.register(id, run, { can, hintKey: `cmd.${id}.hint` });
  const hasProject = (state) => Boolean(state?.project);
  const selection = (state) => state?.selection ?? new Set();

  const atPlayhead = (state, pick, tracks) =>
    hasProject(state) && Number.isFinite(state.playhead)
      ? pick(state.project, state.playhead, tracks)
      : null;

  // What each command would select, or null when it does not apply: the command runs
  // it and `can()` asks it, so the two cannot disagree.
  const chooser = {
    "select.clips_in_range": (state) => {
      const range = markedRange(state);
      return range ? clipsInRange(state.project, range, scope(state)) : null;
    },
    "select.forward": (state) =>
      hasProject(state) && Number.isFinite(state.playhead)
        ? forwardFromFrame(state.project, state.playhead, scope(state))
        : null,
    // Shift+End / Shift+Home (Hindenburg): from the playhead to the end / the beginning, on the
    // selected tracks (the current track, else the clips' tracks, else all); the _all pair on every
    // track. A key that did nothing used to beep, so each says so in `can()` only when it has clips.
    "select.to_end": (state) => atPlayhead(state, forwardFromFrame, scope(state)),
    "select.to_start": (state) => atPlayhead(state, untilFrame, scope(state)),
    "select.to_end_all": (state) => atPlayhead(state, forwardFromFrame, null),
    "select.to_start_all": (state) => atPlayhead(state, untilFrame, null),
    "select.forward_from_clips": (state) => forwardFromClips(state?.project, selection(state)),
    "select.forward_all_tracks_from_clips": (state) =>
      forwardFromClips(state?.project, selection(state), { allTracks: true }),
    "select.invert": (state) =>
      hasProject(state) ? invert(state.project, selection(state), scope(state)) : null,
  };
  for (const [id, choose] of Object.entries(chooser)) {
    def(
      id,
      () => {
        const state = app.getState();
        app.patch({ selection: expandGroups(state.project, choose(state)) });
      },
      (state) => (choose(state)?.size ?? 0) > 0,
    );
  }

  def(
    "select.range_all_tracks",
    () =>
      app.patch({ rangeTracks: new Set(app.getState().project.tracks.map((track) => track.id)) }),
    (state) => hasProject(state) && state.project.tracks.length > 0 && markedRange(state) !== null,
  );
  def(
    "select.range_from_clips",
    () => {
      const state = app.getState();
      const span = rangeFromClips(state.project, selection(state));
      const tracks = [...new Set(selectedClips(state).map((entry) => entry.trackId))];
      app.patch({ inPoint: span.start, outPoint: span.end, rangeTracks: new Set(tracks) });
    },
    (state) => rangeFromClips(state?.project, selection(state)) !== null,
  );
  def(
    "select.none",
    () => app.patch({ selection: new Set(), rangeTracks: new Set() }),
    (state) => selection(state).size > 0 || (state?.rangeTracks?.size ?? 0) > 0,
  );
}
