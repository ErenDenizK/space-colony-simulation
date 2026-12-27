/**
 * How high a piece stands above the ground, on its way to the shaders.
 *
 * Some things are made of pieces that stand on each other. Soil and dust climb from the ground, so
 * a piece ten meters up has to know that it is not standing in them. The row of a copy is a whole
 * number, and the height goes with it as what comes after the point.
 */

/** Meters that one whole step of a row stands for. A piece may stand half as high at most. */
export const RAISED_ROW = 256;
const HIGHEST = 0.49 * RAISED_ROW;

/** Row of a copy whose foot stands so many meters above the ground. */
export const raisedRow = (row: number, up = 0): number =>
  row + Math.min(Math.max(up, 0), HIGHEST) / RAISED_ROW;
