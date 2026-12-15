// The side-panel tab strip (owner, 2026-12-15): one icon per tab, every tab the same size at
// every width, and the open tab's name and key beside the icons, never inside a tab. The labels
// used to come and go inside the tabs as the strip measured itself, so the tabs changed width and
// the strip jumped. A bare digit means nothing (owner, 2026-10-22: "Tarkastin 1 2 3 4 5"), so the
// key is always the whole shown combo, "⌘1" on mac and "Ctrl+1" elsewhere.

/** Tooltip: the tab's name and its keys, "History (Ctrl+5)". */
export const tabTitle = (name, combos) =>
  combos.length > 0 ? `${name} (${combos.join(", ")})` : name;

/** The key shown on the tab: the first shown combo whole, modifier included ("" if unbound). */
export const tabHint = (shown) => shown[0] ?? "";

/**
 * A tab's accessible name when it can carry a count badge: "Candidates (3)" while the badge
 * shows, the bare name at zero, matching the toolbar rail's "label (badge)" announcement.
 */
export const tabAccessibleName = (name, count) => (count > 0 ? `${name} (${count})` : name);
