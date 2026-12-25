/** What lies under the crust: how deep the rock is still solid. */

import type { PlanetFacts } from './physics.ts';

/** Rock like that of Io or the Moon begins to flow at about this heat (theoretical, rounded). */
const MOLTEN_KELVIN = 1300;
/** Deeper than this, molten rock is no news for a town. Under Earth, it is ten times as deep. */
const NEAR_KILOMETERS = 10;

const NUMBERS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/**
 * Depth at which the rock is molten, in kilometers, if all heat seeps up through solid rock.
 * Lava that rises through cracks would carry a part of the heat and leave a thicker crust.
 */
export function moltenKilometers(surfaceKelvin: number, kelvinPerKilometer: number): number {
  return Math.max(0, MOLTEN_KELVIN - surfaceKelvin) / Math.max(kelvinPerKilometer, 1e-6);
}

/** One sentence about the molten rock below, or null where it lies too deep to matter. */
export function describeBelow({
  moltenKilometers: depth,
  site,
}: Pick<PlanetFacts, 'moltenKilometers' | 'site'>): string | null {
  if (depth > NEAR_KILOMETERS || site.kind === 'floating') return null;
  const whole = Math.max(1, Math.round(depth));
  const down =
    depth < 0.75
      ? 'Less than a kilometer down'
      : `${NUMBERS[whole - 1]} ${whole === 1 ? 'kilometer' : 'kilometers'} down`;
  return `${down}, the rock is molten.`;
}
