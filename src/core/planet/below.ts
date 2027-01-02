/** What lies under the crust: how deep the rock, or the ice, is still solid. */

import { log } from '../math.ts';
import type { PlanetFacts } from './physics.ts';

/** Rock like that of Io or the Moon begins to flow at about this heat (theoretical, rounded). */
const MOLTEN_KELVIN = 1300;
/** Deeper than this, molten rock is no news for a town. Under Earth, it is ten times as deep. */
const NEAR_KILOMETERS = 10;

/** Ice melts here. It conducts 567 W/m divided by its temperature (Klinger 1980, from memory). */
const THAW_KELVIN = 273;
const ICE_CONDUCTS = 567;

const NUMBERS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/**
 * Depth at which the rock is molten, in kilometers, if all heat seeps up through solid rock.
 * Lava that rises through cracks would carry a part of the heat and leave a thicker crust.
 */
export function moltenKilometers(surfaceKelvin: number, kelvinPerKilometer: number): number {
  return Math.max(0, MOLTEN_KELVIN - surfaceKelvin) / Math.max(kelvinPerKilometer, 1e-6);
}

type Ground = Pick<
  PlanetFacts,
  'moltenKilometers' | 'site' | 'farRock' | 'surfaceKelvin' | 'heatFromBelow'
>;

/**
 * What melts first below a town, and how many kilometers down, or null where the heat is too weak
 * to matter. Where ice reaches deeper than the first drop of water, that water comes before any
 * rock. Ice under its own weight melts a little colder than at 273 K, which is left out.
 */
export function findMolten(facts: Ground): { what: 'rock' | 'ice'; kilometers: number } | null {
  const { moltenKilometers: depth, site, farRock, surfaceKelvin, heatFromBelow } = facts;
  if (depth > NEAR_KILOMETERS || site.kind !== 'ground') return null;
  if (!farRock) return { what: 'rock', kilometers: depth };
  const thaw =
    (ICE_CONDUCTS * log(Math.max(1, THAW_KELVIN / surfaceKelvin))) / heatFromBelow / 1000;
  return thaw < farRock.kilometers ? { what: 'ice', kilometers: thaw } : null;
}

/** One sentence about what is molten below, or null where it lies too deep to matter. */
export function describeBelow(facts: Ground): string | null {
  const molten = findMolten(facts);
  if (!molten) return null;
  const { what, kilometers: depth } = molten;
  const whole = Math.max(1, Math.round(depth));
  const down =
    depth < 0.75
      ? 'Less than a kilometer down'
      : `${NUMBERS[whole - 1]} ${whole === 1 ? 'kilometer' : 'kilometers'} down`;
  return what === 'rock' ? `${down}, the rock is molten.` : `${down}, the ice turns to water.`;
}
