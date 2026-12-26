/**
 * What one picture may cost at most, so that a laptop draws 30 of them in a second.
 *
 * It holds for a town that goes on living, at medium quality on a screen of 1440 x 900 at twice the
 * sharpness, for all passes together. The first picture of a town costs more, because every map of
 * shadows is drawn anew. `docs/architecture.md` says how to stay below it.
 */

import type { Cost } from './shares.ts';

export const BUDGET: Cost = { triangles: 3e6, calls: 260 };

/** The window of a laptop, in pixels of the page, and pixels of the screen for each of them. */
export const LAPTOP = { width: 1440, height: 900, sharpness: 2, quality: 'medium' } as const;

/** Says by how much a picture is too expensive, or null if it is not. */
export function overBudget({ triangles, calls }: Cost): string | null {
  const over: string[] = [];
  if (triangles > BUDGET.triangles)
    over.push(`${(triangles / 1e6).toFixed(2)} million triangles of ${BUDGET.triangles / 1e6}`);
  if (calls > BUDGET.calls) over.push(`${calls} draw calls of ${BUDGET.calls}`);
  return over.length > 0 ? over.join(' and ') : null;
}
