/** What turns to gas in the ground when something warm stands on it. */

import { log, smoothstep } from '../math.ts';
import { GAS_NAMES, frostPressureBar, type GasName, type PlanetFacts } from './physics.ts';

/**
 * How much warmer than frozen nitrogen the patches of methane ice lie, in kelvin. Nitrogen cools
 * its own ice as it turns to gas, and in thin air no wind evens that out. On Pluto it leaves about
 * 0.3% of methane in the air (fitted to that one value).
 */
export function warmerMethaneIce(bar: number, frozenNitrogenBar: number): number {
  if (bar <= 0 || frozenNitrogenBar <= 0) return 0;
  return 5 * smoothstep(1e-3, 1e-4, bar);
}

/** Temperature at which liquid methane boils, in kelvin (derived from 90.69 K and 111.7 K). */
export function methaneBoils(bar: number): number {
  return 1 / (1 / 90.69 - log(bar / 0.117) / 1040);
}

/** How far the ground under an insulated floor warms (derived; about the same in any ice). */
const UNDER_A_FLOOR = 22;
/** Share of the vapor that the air can hold from which the ground is damp, as Huygens found it. */
const DAMP = 0.3;

/** What a warm floor would drive out of the ground here, or null where the ground stays firm. */
export function boiledOut(
  facts: PlanetFacts,
): { gas: GasName; kelvin: number; frozen: boolean } | null {
  const { site, surfacePressureBar, air, frozenBar } = facts;
  if (site.kind !== 'ground') return null;
  const kelvin = site.temperatureKelvin;
  for (const gas of GAS_NAMES) {
    // Frozen air lies at the very point at which it turns to gas.
    if (frozenBar[gas] > 1e-3 && frostPressureBar(gas, kelvin + UNDER_A_FLOOR) > surfacePressureBar)
      return { gas, kelvin, frozen: true };
  }
  const vapor = air.ch4 * surfacePressureBar;
  const boils = methaneBoils(surfacePressureBar);
  const damp = kelvin > 88 && vapor > DAMP * frostPressureBar('ch4', kelvin);
  return damp && kelvin < boils && kelvin + UNDER_A_FLOOR > boils - 2
    ? { gas: 'ch4', kelvin: boils, frozen: false }
    : null;
}
