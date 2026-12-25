// ui/snap.js
// Snapping a time to a grid or to nearby points. Plain ES module, no DOM, no imports.

/**
 * Snaps frame to the nearest point within radius frames (inclusive).
 * Ties break in favor of the smaller point.
 * Returns null when none is in range, points is empty or missing,
 * or radius is not a finite number >= 0.
 */
export function snapToPoints(frame, points, radius) {
  if (typeof frame !== "number" || !Number.isFinite(frame)) {
    return null;
  }
  if (!Array.isArray(points) || points.length === 0) {
    return null;
  }
  if (typeof radius !== "number" || !Number.isFinite(radius) || radius < 0) {
    return null;
  }

  let bestPoint = null;
  let minDistance = Infinity;

  for (const p of points) {
    if (typeof p !== "number" || !Number.isFinite(p)) {
      continue;
    }
    const dist = Math.abs(p - frame);
    if (dist <= radius) {
      if (dist < minDistance) {
        minDistance = dist;
        bestPoint = p;
      } else if (dist === minDistance && p < bestPoint) {
        bestPoint = p;
      }
    }
  }

  return bestPoint;
}
