/** Which gases lie on the ground instead of in the air: where, and whether as ice or as a liquid. */

import type { PlanetParameters } from './parameters.ts';
import { GAS_NAMES, type GasName, type PlanetFacts, frostPressureBar } from './physics.ts';

/** From this much on, in bar, it can be seen on the ground (estimate: a few millimeters). */
const SEEN_BAR = 0.001;

/** Triple points, in kelvin. Above them, a gas that leaves the air becomes a liquid. */
const MELTS_AT: Record<GasName, number> = {
  co2: 216.6,
  n2: 63.15,
  o2: 54.36,
  h2: 13.8,
  ch4: 90.69,
};

export interface FallenGas {
  gas: GasName;
  /** How much of it lies there, and how much is left in the air. */
  bar: number;
  leftBar: number;
  isLiquid: boolean;
  /** Whether it lies at the settlement too, or only on the side that never sees the star. */
  isHere: boolean;
}

/** Every gas that has fallen out of the air, the largest amount first. */
export function fallenGases(parameters: PlanetParameters, facts: PlanetFacts): FallenGas[] {
  return GAS_NAMES.filter((gas) => facts.frozenBar[gas] > SEEN_BAR)
    .map((gas) => {
      // Of a gas that falls out, as much is left as the coldest place allows. So the pressure
      // tells how cold it is there, even where only the mean of the planet is known.
      const leftBar = facts.air[gas] * facts.surfacePressureBar;
      return {
        gas,
        bar: facts.frozenBar[gas],
        leftBar,
        isLiquid: leftBar > frostPressureBar(gas, MELTS_AT[gas]),
        isHere:
          !parameters.tidallyLocked ||
          frostPressureBar(gas, facts.site.temperatureKelvin) <= leftBar * 1.01,
      };
    })
    .sort((a, b) => b.bar - a.bar);
}
