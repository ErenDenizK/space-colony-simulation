/** The past of a value, and how much room it needs as a line. */

export type Past = readonly { readonly day: number; readonly value: number }[];

/** Values that hardly differ look calm, and not like a mountain. As a share of their size. */
const LEAST_SPAN = 0.2;

/**
 * What the lower and the upper edge stand for. Most values begin at nothing, and the upper edge is
 * at least `least`. Those below zero, such as a cold, have no such ground, so there the edges are
 * what they have been, and so they are where the line has to fit.
 */
export function rangeOf(pasts: readonly Past[], least = 0): readonly [number, number] {
  let low = Infinity;
  let high = -Infinity;
  for (const past of pasts)
    for (const { value } of past) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  if (low === Infinity || low >= 0) return [0, Math.max(1e-6, least, high)];
  const missing = Math.max(0, LEAST_SPAN * Math.max(-low, high, 1e-6) - (high - low)) / 2;
  return [low - missing, high + missing];
}

/** A value between two that are known. */
export function valueAt(past: Past, day: number): number {
  const next = after(past, day);
  const a = past[Math.max(0, next - 1)]!;
  const b = past[Math.min(next, past.length - 1)]!;
  if (b.day <= a.day || day <= a.day) return a.value;
  return a.value + ((b.value - a.value) * (day - a.day)) / (b.day - a.day);
}

/** How many of the values are known up to a day. */
export function after(past: Past, day: number): number {
  let from = 0;
  let to = past.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (past[middle]!.day <= day) from = middle + 1;
    else to = middle;
  }
  return from;
}
