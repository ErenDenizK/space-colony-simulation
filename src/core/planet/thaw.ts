/**
 * Between which distances from its star a world would have water that flows, with the air that it has.
 *
 * It asks the same climate as the colony does (`physics.ts`), at many distances, so it also knows
 * that air freezes out where it is too cold, and that a thick one keeps a far world warm.
 */

import { exp, log } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';
import { derivePlanet, isOpenSea } from './physics.ts';

/** Distances that are asked, as logarithms around one astronomical unit, and how finely. */
const ASKED = { from: 0.005, to: 60, steps: 30, halvings: 7 };

export interface Thaw {
  /** In astronomical units. */
  readonly innerAu: number;
  readonly outerAu: number;
}

/** The widest such belt around the star of this world, or null where water flows at no distance. */
export function findThaw(parameters: PlanetParameters): Thaw | null {
  if (!derivePlanet(parameters).star) return null;
  const [low, high] = [log(ASKED.from), log(ASKED.to)];
  const at = (i: number): number => exp(low + ((high - low) * i) / ASKED.steps);
  const flows = (orbitAu: number): boolean => {
    const { surfaceKelvin, surfacePressureBar } = derivePlanet({ ...parameters, orbitAu });
    return isOpenSea(surfaceKelvin, surfacePressureBar);
  };
  const asked = Array.from({ length: ASKED.steps + 1 }, (_, i) => flows(at(i)));
  let best: [number, number] | null = null;
  for (let i = 0; i < asked.length; i += 1) {
    if (!asked[i]) continue;
    const from = i;
    while (asked[i + 1]) i += 1;
    if (!best || i - from > best[1] - best[0]) best = [from, i];
  }
  if (!best) return null;
  /** The edge between a distance at which water flows and one at which it does not. */
  const edge = (within: number, outside: number): number => {
    let [yes, no] = [log(within), log(outside)];
    for (let i = 0; i < ASKED.halvings; i += 1) {
      const middle = (yes + no) / 2;
      if (flows(exp(middle))) yes = middle;
      else no = middle;
    }
    return exp(yes);
  };
  return {
    innerAu: best[0] === 0 ? at(0) : edge(at(best[0]), at(best[0] - 1)),
    outerAu: best[1] === ASKED.steps ? at(best[1]) : edge(at(best[1]), at(best[1] + 1)),
  };
}
