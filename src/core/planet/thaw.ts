/**
 * Between which distances from its star a world would have water that flows, with the air that it has.
 *
 * It asks the same climate as the colony does (`physics.ts`), at many distances, so it also knows
 * that air freezes out where it is too cold, and that a thick one keeps a far world warm.
 */

import { exp, log } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';
import { derivePlanet } from './physics.ts';

/** Water boils or freezes at once below this pressure, in bar: its triple point. */
const LEAST_BAR = 0.00612;
const FREEZES_KELVIN = 273.15;
/** Water boils here at one bar. */
const BOILS_KELVIN = 372.8;
/** Gas constant over the heat that turns water into steam, in 1/kelvin (from memory, 40.7 kJ/mol). */
const STEAM = 8.314 / 40_700;
/** Distances that are asked, as logarithms around one astronomical unit, and how finely. */
const ASKED = { from: 0.005, to: 60, steps: 48, halvings: 8 };

export interface Thaw {
  /** In astronomical units. */
  readonly innerAu: number;
  readonly outerAu: number;
}

/** How far the water is from flowing: below 0 it is ice, above 1 it is steam, between them it flows. */
function flowsAt(parameters: PlanetParameters, orbitAu: number): number {
  const { site } = derivePlanet({ ...parameters, orbitAu });
  if (site.pressureBar < LEAST_BAR) return -1;
  const boils = 1 / (1 / BOILS_KELVIN - STEAM * log(site.pressureBar));
  return (site.temperatureKelvin - FREEZES_KELVIN) / Math.max(boils - FREEZES_KELVIN, 0.01);
}

/** The widest such belt around the star of this world, or null where water flows at no distance. */
export function findThaw(parameters: PlanetParameters): Thaw | null {
  if (!derivePlanet(parameters).star) return null;
  const [low, high] = [log(ASKED.from), log(ASKED.to)];
  const at = (i: number): number => exp(low + ((high - low) * i) / ASKED.steps);
  const flows = (orbit: number): boolean => {
    const share = flowsAt(parameters, orbit);
    return share >= 0 && share <= 1;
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
