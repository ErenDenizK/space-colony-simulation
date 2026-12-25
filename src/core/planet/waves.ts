/**
 * Waves that the wind raises on a sea, from their causes.
 *
 * A wind sea grows with the distance that the wind has blown over it, until its waves run as fast
 * as the wind and take up no more. Weak gravity lets them stand higher and dense air pushes
 * harder. Heights and periods follow measured laws of Earth's seas, written without units of
 * their own, so that gravity can change. The step to other air and other liquids is ours.
 *
 * Sources. None of the papers could be opened from here, so the numbers come from memory, and
 * search results that quote them confirmed those marked with (c).
 *
 * - Pierson and Moskowitz 1964: fully grown seas, (c) by Stewart, "Introduction to Physical
 *   Oceanography", section 16.4: height 0.21 U²/g for wind at 19.5 m, or 0.22 U²/g at 10 m, and a
 *   peak at 0.877 g/U.
 * - Hasselmann et al. 1973 (JONSWAP): growth with the fetch, from memory.
 * - Cox and Munk 1954: mean square slope 0.003 + 0.00512 U, (c) by Hwang and Wang 2001.
 * - Monahan and O'Muircheartaigh 1980: whitecaps cover 3.84e-6 U^3.41 of the sea (c).
 * - Miles 1957 and Plant 1982: waves take up energy in proportion to the density of the air
 *   relative to the liquid and to (u/c)², from memory.
 * - Schneck et al. 2026, "Modeling Wind-Driven Waves on Other Planets": press reports name 2.2 m/s
 *   as the least wind on Lake Superior and 0.5 m/s on Titan. Our balance gives 2.7 and 0.3 m/s.
 */

import { PI, clamp, power } from '../math.ts';

/** What a sea is made of, as far as waves feel it. */
export interface Liquid {
  densityKilogramsPerCubicMeter: number;
  /** Viscosity divided by density, in square meters per second. */
  kinematicViscosity: number;
  surfaceTensionNewtonsPerMeter: number;
}

/** Sea water near 20 °C (textbook values). */
export const SEA_WATER: Liquid = {
  densityKilogramsPerCubicMeter: 1025,
  kinematicViscosity: 1.05e-6,
  surfaceTensionNewtonsPerMeter: 0.074,
};

/** Liquid methane near 95 K (textbook values, from memory). */
export const LIQUID_METHANE: Liquid = {
  densityKilogramsPerCubicMeter: 447,
  kinematicViscosity: 4.2e-7,
  surfaceTensionNewtonsPerMeter: 0.017,
};

export interface WaveCauses {
  /** Wind ten meters above the sea. */
  windMetersPerSecond: number;
  /** In meters per second squared. */
  gravity: number;
  /** In kilograms per cubic meter. */
  airDensity: number;
  /** Way that the wind has blown over open water. */
  fetchMeters?: number;
  /** Sea water unless stated. */
  liquid?: Liquid;
}

export interface WindSea {
  /** Mean height of the highest third of the waves, from trough to crest. */
  significantHeightMeters: number;
  /** Length, in deep water, of the waves that carry the most energy. */
  peakWavelengthMeters: number;
  peakPeriodSeconds: number;
}

/** Way over which storms push the water of an open ocean, about the size of a storm (invented). */
export const OPEN_SEA_FETCH_METERS = 1_000_000;

/** Density of Earth's air over that of its sea, for which the laws were measured. */
const EARTH_DENSITY_RATIO = 1.225 / 1025;

/** Height of a fully grown sea in units of U²/g, and its period in units of U/g. */
const GROWN_HEIGHT = 0.22;
const GROWN_PERIOD = 7.35;
/** JONSWAP: height 0.0016 X^(1/2) and period X^0.33 / 3.5 in the same units, for a fetch X g/U². */
const FETCH_HEIGHT = 0.0016;
const FETCH_PERIOD = 1 / 3.5;

/** Share of the wind's speed that counts for its push on the water, squared (textbook). */
const DRAG = 0.0012;
/** Growth of a wave per radian, for u = c and equal densities (Plant 1982). */
const GROWTH = 0.04 / EARTH_DENSITY_RATIO;

/** Density of the air over that of the liquid, relative to Earth. */
function pushOf({ airDensity, liquid = SEA_WATER }: WaveCauses): number {
  return Math.max(airDensity, 0) / liquid.densityKilogramsPerCubicMeter / EARTH_DENSITY_RATIO;
}

/**
 * Least wind that raises waves. Below it, friction inside the liquid eats up the smallest waves,
 * those that surface tension and gravity hold back equally, faster than the wind can feed them.
 */
export function leastWindForWaves(causes: Omit<WaveCauses, 'windMetersPerSecond'>): number {
  const { gravity, airDensity, liquid = SEA_WATER } = causes;
  if (airDensity <= 0) return Infinity;
  const density = liquid.densityKilogramsPerCubicMeter;
  const tension = liquid.surfaceTensionNewtonsPerMeter;
  const waveNumber = Math.sqrt((density * gravity) / tension);
  const speed = Math.sqrt(Math.sqrt((4 * gravity * tension) / density));
  const damping = 4 * liquid.kinematicViscosity * waveNumber * speed;
  return Math.sqrt((damping * density) / (GROWTH * airDensity * DRAG));
}

/** Share of the measured laws that holds near the least wind. The shape of the onset is invented. */
function onset(causes: WaveCauses): number {
  const ratio = leastWindForWaves(causes) / Math.max(causes.windMetersPerSecond, 1e-6);
  return ratio >= 1 ? 0 : 1 - ratio * ratio * ratio * ratio;
}

/** The waves that a steady wind raises. All zero where it is too weak, or where there is no air. */
export function windSea(causes: WaveCauses): WindSea {
  const { windMetersPerSecond: wind, gravity, fetchMeters = OPEN_SEA_FETCH_METERS } = causes;
  const share = onset(causes);
  if (share <= 0 || gravity <= 0 || fetchMeters <= 0)
    return { significantHeightMeters: 0, peakWavelengthMeters: 0, peakPeriodSeconds: 0 };
  // Thin air feeds waves slowly, so they need a longer way for the same height.
  const fetch = (fetchMeters * pushOf(causes) * gravity) / (wind * wind);
  const height = Math.min(GROWN_HEIGHT, FETCH_HEIGHT * Math.sqrt(fetch));
  const period = Math.min(GROWN_PERIOD, FETCH_PERIOD * power(fetch, 0.33));
  const peakPeriodSeconds = (period * wind) / gravity;
  return {
    significantHeightMeters: (share * height * wind * wind) / gravity,
    // Waves in deep water: length = g T² / 2π.
    peakWavelengthMeters: (gravity * peakPeriodSeconds * peakPeriodSeconds) / (2 * PI),
    peakPeriodSeconds,
  };
}

/**
 * Mean square slope of the water, from the longest waves to the smallest ripples. It decides how
 * wide a light is spread on the sea. The part that air density plays is derived: where wind and
 * breaking balance, steepness goes with the root of the push (after Phillips 1985, from memory).
 */
export function meanSquareSlope(causes: WaveCauses): number {
  const wind = Math.max(causes.windMetersPerSecond, 0);
  return clamp(0.003 + 0.00512 * wind * Math.sqrt(pushOf(causes)) * onset(causes), 0.003, 0.16);
}

/** Share of the sea under whitecaps. Other air counts by the power it brings, ρU³ (invented). */
export function whitecapShare(causes: WaveCauses): number {
  const wind = Math.max(causes.windMetersPerSecond, 0) * power(pushOf(causes), 1 / 3);
  return clamp(3.84e-6 * power(wind, 3.41) * onset(causes), 0, 0.4);
}
