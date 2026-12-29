/**
 * What follows from two bodies circling the same center: years, months, and the times at which
 * a ship can fly. All of it is Kepler's laws, except the time that a ship takes to build.
 */

import { PI } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';

/** Days of a year at one astronomical unit from the Sun. */
const JULIAN_YEAR_DAYS = 365.25;
const GRAVITY_CONSTANT = 6.6743e-11;
const JUPITER_KILOGRAMS = 1.898e27;
const EARTH_KILOGRAMS = 5.972e24;
/** Jupiters in one Sun. */
const JUPITERS_PER_SUN = 1047.35;
const KILOMETERS_PER_AU = 149_597_870.7;

/** Nobody builds, fills, and starts the next ship faster than this (invented). */
const YEARS_FOR_A_SHIP = 1.2;
/**
 * Two worlds with nearly the same year hardly ever line up. After this long, a ship takes a
 * slower way instead of waiting for the short one (invented).
 */
const LONGEST_WAIT_YEARS = 12;

/** When ships can come from home, and how long they fly. */
export interface SupplyFacts {
  /** Days from one supply ship to the next. */
  intervalDays: number;
  /** The same in years. */
  intervalYears: number;
  /** Days from one flight window to the next. The interval is a whole number of windows. */
  windowDays: number;
  /** A ship uses every window, every second one, and so on. */
  every: number;
  /** Days on the way: half an ellipse that touches both orbits. */
  flightDays: number;
}

/** Years for one turn around a star, by Kepler's third law. */
export function yearOf(orbitAu: number, starMassSolar: number): number {
  return Math.sqrt((orbitAu * orbitAu * orbitAu) / starMassSolar);
}

/** Years until two worlds stand in the same places to each other again. */
export function windowYears(orbitAu: number, homeAu: number, starMassSolar: number): number {
  const difference = Math.abs(
    1 / yearOf(orbitAu, starMassSolar) - 1 / yearOf(homeAu, starMassSolar),
  );
  return difference * LONGEST_WAIT_YEARS > 1 ? 1 / difference : LONGEST_WAIT_YEARS;
}

/**
 * The rhythm of the ships, or null where nobody comes. Earth and Mars give a window every
 * 2.13 years and a flight of 259 days, as every mission plan has it.
 */
export function deriveSupply(parameters: PlanetParameters): SupplyFacts | null {
  const { homeOrbitAu, orbitAu, starMassSolar } = parameters;
  // The smallest star that shines, as in `physics.ts`.
  if (homeOrbitAu <= 0 || starMassSolar < 0.075) return null;
  const window = windowYears(orbitAu, homeOrbitAu, starMassSolar);
  const every = Math.ceil(YEARS_FOR_A_SHIP / window);
  return {
    intervalDays: every * window * JULIAN_YEAR_DAYS,
    intervalYears: every * window,
    windowDays: window * JULIAN_YEAR_DAYS,
    every,
    flightDays: 0.5 * yearOf((orbitAu + homeOrbitAu) / 2, starMassSolar) * JULIAN_YEAR_DAYS,
  };
}

/** Hours that a moon takes for one turn around its giant. */
export function moonPeriodHours(
  giantMassJupiter: number,
  distanceKm: number,
  moonMassEarth: number,
): number {
  const meters = distanceKm * 1000;
  const mass = giantMassJupiter * JUPITER_KILOGRAMS + moonMassEarth * EARTH_KILOGRAMS;
  const seconds = 2 * PI * Math.sqrt((meters * meters * meters) / (GRAVITY_CONSTANT * mass));
  return seconds / 3600;
}

/**
 * How far out a moon circles, relative to the farthest way that lasts. Above 1, the star pulls
 * it away. The limit is a fit to simulated orbits (theoretical, Domingos et al. 2006, as quoted
 * in https://arxiv.org/abs/1007.4500). Zero without a star, because nothing pulls there.
 */
export function hillShare(parameters: PlanetParameters): number {
  if (parameters.starMassSolar < 0.075) return 0;
  const ratio = parameters.giantMassJupiter / JUPITERS_PER_SUN / parameters.starMassSolar;
  const hill = parameters.orbitAu * KILOMETERS_PER_AU * cubeRoot(ratio / 3);
  const farthest =
    0.4895 * hill * (1 - 1.0305 * parameters.eccentricity - 0.2738 * parameters.moonEccentricity);
  return parameters.giantDistanceKm / Math.max(farthest, 1);
}

/** Cube root by Newton's method, exact to the last digits for the small ratios used here. */
function cubeRoot(value: number): number {
  let root = value > 1 ? value : 1;
  for (let i = 0; i < 60; i += 1) root = (2 * root + value / (root * root)) / 3;
  return root;
}
