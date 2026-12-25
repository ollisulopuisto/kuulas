/**
 * Logic for dimming and hiding transcript words based on track focus.
 */

export function wordState(word, focusIds, hide = false) {
  if (!focusIds || focusIds.length === 0) {
    return "normal";
  }
  const focusSet = focusIds instanceof Set ? focusIds : new Set(focusIds);
  if (word && focusSet.has(word.track)) {
    return "normal";
  }
  return hide ? "hidden" : "dim";
}
