// ui/track-order.js
// Track order manipulation. Plain ES module, no DOM, no imports.

/**
 * Moves track id to specified index, clamped to 0..order.length - 1.
 * Throws Error for unknown id.
 * Pure and returns a new array. Does not mutate order.
 */
export function moveToIndex(order, id, index) {
  if (!Array.isArray(order)) {
    throw new Error("Invalid order");
  }
  const currentIndex = order.indexOf(id);
  if (currentIndex === -1) {
    throw new Error(`Unknown track id: ${id}`);
  }

  const targetIndex = Math.max(0, Math.min(order.length - 1, index));
  if (targetIndex === currentIndex) {
    return [...order];
  }

  const result = [...order];
  result.splice(currentIndex, 1);
  result.splice(targetIndex, 0, id);
  return result;
}
