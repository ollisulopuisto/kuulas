// Which marks a clip carries at rest, and which wait for the pointer or the selection (owner,
// 2026-12-23: an edited episode "looks more chaotic than it is"). Pure. Spec:
// docs/design/CALM-EDIT.md, "Marks on the clips".
//
// The rule: at rest one state is said once. Who speaks is in the track header and the hue, so
// the clip does not repeat it; silence is the dimmed wave on the darker body. Everything that
// explains more is drawn on the clip in hand: the one pointed at, or the selected ones.

import { AUTO_TAKE_RE } from "./labels.js";

const same = (a, b) =>
  String(a ?? "")
    .trim()
    .toLowerCase() ===
  String(b ?? "")
    .trim()
    .toLowerCase();

/** The clip says something its track header does not: a name of its own, or another person.
 * "Take 1", which a recording gives by itself, is no such name (labels.js reads it the same way). */
export function namesItself(project, track, clip) {
  const name = clip.name?.trim();
  if (name && !AUTO_TAKE_RE.test(name)) return true;
  const personId = project?.media?.find((m) => m.id === clip.media)?.person;
  const person = personId && project.people?.find((p) => p.id === personId)?.name;
  return Boolean(person) && !same(person, track?.name);
}

/**
 * The marks of one clip. `inHand`: pointed at or selected. `syncShown`: View > sync drift is on,
 * so the anchor the drift is measured against has to be findable.
 */
export function clipMarks(clip, { inHand = false, namesItself: own = false, syncShown = false }) {
  return {
    name: inHand || own,
    anchor: inHand || syncShown,
    icon: !inHand ? null : clip.muted ? "mute" : clip.ungated ? "unlock" : null,
    gain: inHand,
  };
}

/**
 * The closed stretches whose ends and padlock are drawn: those under the clip pointed at, or
 * under the only selected clip, so the keyboard reaches them too. Not under every clip of a
 * large selection: that would bring all the marks back at once.
 */
export function explainedRanges(ranges, clips, { hovered = null, selection = new Set() }) {
  const shown = clips.filter(
    (clip) => clip.id === hovered || (selection.size === 1 && selection.has(clip.id)),
  );
  if (shown.length === 0) return [];
  return ranges.filter(([from, to]) =>
    shown.some((clip) => from < clip.start + clip.length && to > clip.start),
  );
}
