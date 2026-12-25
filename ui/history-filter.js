/**
 * History list filtering and highlight segmentation (T65).
 */

export function filterSteps(steps, query) {
  if (!query || typeof query !== "string" || !query.trim()) {
    return steps;
  }

  const words = query.trim().toLocaleLowerCase("fi").split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return steps;
  }

  return steps.filter((step) => {
    const label = String(step?.label || "").toLocaleLowerCase("fi");
    return words.every((word) => label.includes(word));
  });
}
