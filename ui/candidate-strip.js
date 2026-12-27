// What a decision does to its row in the Candidates list (Selkeä, Feedback): the row leaves
// the list, so a coloured strip with an icon and words lies over it, stands still while it is
// read, is wiped off to the left and lets the gap close. Thrown away (red, slanted edge) or
// done with (green, straight edge). The strip is there before the server answers, nobody
// waits for it, and it is taken back if the answer is no. Pure; the panel draws, style.css
// (.cand.leaving) moves, and a test keeps the times in the two alike.

export const STRIPS = {
  soft: { family: "thrown", icon: "trash", key: "ui.candidates.strip.soft" },
  ripple: { family: "thrown", icon: "cut", key: "ui.candidates.strip.ripple" },
  kept: { family: "done", icon: "check", key: "ui.candidates.strip.kept" },
};

/** Milliseconds: the words stand still, the wipe, the gap closing 80 ms before the wipe ends. */
export const STRIP_TIMES = { words: 540, wipe: 280, gapAt: 740, gap: 200, total: 940 };

/** "wipe" moves; "fade" (subtle) only fades; "still" (off, or playing) shows and is gone. */
export function stripMotion(mode, { playing = false } = {}) {
  if (mode === "off" || playing) return "still";
  return mode === "subtle" ? "fade" : "wipe";
}

/**
 * The list as it is drawn: `shown` (the listed rows) with the leaving ones where they were.
 * `leaving`: [{ id, following: [ids of the rows after it, in order] }]. A cut moves everything
 * later in time, so the place comes from the neighbours, not from the frames.
 * -> [{ row } | { leave }].
 */
export function withLeaving(shown, leaving) {
  const going = new Set(leaving.map((item) => item.id));
  const list = shown.filter((row) => !going.has(row.id)).map((row) => ({ id: row.id, row }));
  // The latest first: an earlier one may have to go before a later one that is leaving too.
  for (const item of [...leaving].reverse()) {
    const next = item.following.find((id) => list.some((entry) => entry.id === id));
    const at = next === undefined ? list.length : list.findIndex((entry) => entry.id === next);
    list.splice(at, 0, { id: item.id, leave: item });
  }
  return list;
}
