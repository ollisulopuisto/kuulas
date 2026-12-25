// Where a waveform clips after gain (WP57). Pure, no DOM.

/**
 * -0.1 dBFS: a peak above it counts as clipping. A future setting (default
 * stays here); the painter and the tooltip both take it from this constant.
 */
export const CLIP_LIMIT_DB = -0.1;

/**
 * Which drawn columns clip; the gain may differ per column (an envelope). `data` is min/max pairs per column, `dbPerColumn` the total gain of
 * each. Returns `over` (Uint8Array, 1 where the column's peak after gain is
 * above the limit) and `maxOver` (dB above full scale of the loudest, else 0).
 */
export function columnOvers(data, dbPerColumn, limitDb = CLIP_LIMIT_DB) {
  const count = dbPerColumn.length;
  const over = new Uint8Array(count);
  const limit = 10 ** (limitDb / 20);
  let max = 0;
  let lastDb = Number.NaN;
  let gain = 1;
  for (let column = 0; column < count; column += 1) {
    const db = dbPerColumn[column];
    if (db !== lastDb) {
      gain = 10 ** (db / 20);
      lastDb = db;
    }
    const level = Math.max(Math.abs(data[2 * column]), Math.abs(data[2 * column + 1])) * gain;
    if (level > limit) over[column] = 1;
    if (level > max) max = level;
  }
  return { over, maxOver: max > 1 ? 20 * Math.log10(max) : 0 };
}

/**
 * The words for a clipped clip: "+2.1 dB over" (above full scale), or "At the
 * clipping limit" when the peak is over -0.1 dBFS but not over 0. `t` is
 * i18n's t, `format` a one-decimal number formatter.
 */
export function overLabel(maxOver, t, format) {
  if (!(maxOver > 0)) return t("ui.clip.at_limit");
  return t("ui.clip.over", { db: format(maxOver) });
}
