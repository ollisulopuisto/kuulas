// The JKL shuttle ladder.

export const LADDER = [1, 1.5, 2, 3, 5];

function nextLadder(speed, sign) {
  if (sign * speed <= 0) return sign * LADDER[0];
  const step = LADDER.find((s) => s > Math.abs(speed)) ?? LADDER.at(-1);
  return sign * step;
}

/** The new signed speed after `key` ("j" backward, "k" stop, "l" forward); K is 0. */
export function press(speed, key) {
  if (key === "k") return 0;
  if (key === "l") return nextLadder(speed, 1);
  if (key === "j") return nextLadder(speed, -1);
  throw new Error(`unknown shuttle key: ${key}`);
}

/**
 * The speed chip's text ("2", "−1.5" through `format`, the UI's number formatter), or null
 * when the chip stays hidden: nothing playing, or playing at plain 1x.
 */
export function chipSpeed(speed, playing, format) {
  if (!playing || speed === 1) return null;
  return format(speed, { digits: Number.isInteger(speed) ? 0 : 1 });
}
