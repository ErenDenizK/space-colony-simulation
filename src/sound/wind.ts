/**
 * What the wind makes to hear: rush, ropes, and grains that it throws.
 *
 * Wind is not a sound. It becomes one where it breaks up: at an ear, at an edge, behind a rope. So
 * everything here goes with its pressure, half the density times the square of its speed, and its
 * tone with the speed over the size of the thing. `docs/model.md` names the sources.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { AirSound } from './air.ts';

/** Turns per second and share of each part of a gust. */
type Part = readonly [cycles: number, share: number];

/**
 * The same swings that `objects/src/body/gusts.ts` lets people lean against, and two slower ones,
 * because an ear notices sooner than an eye when something comes back.
 */
const PARTS: readonly Part[] = [
  [0.0113, 0.2],
  [0.0237, 0.24],
  [0.043, 0.24],
  [0.097, 0.22],
  [0.19, 0.17],
  [0.37, 0.1],
  [0.71, 0.055],
];
/** Swing of the gusts on a calm day and in a storm, as there. */
const SWING = [0.32, 0.6] as const;

const fraction = (value: number): number => value - Math.floor(value);
/** A number from 0 to 1 that looks like chance. */
const lot = (a: number, b: number): number =>
  fraction(Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43_758.5453);

/** Speed of the wind against its mean at some second. `place` tells one gust from the next one. */
export function gustAt(seconds: number, place: number, storm: number, gusty = 1): number {
  let sum = 0;
  PARTS.forEach(([cycles, share], i) => {
    const rate = cycles * (0.9 + 0.2 * lot(place, i));
    sum += share * Math.sin(2 * Math.PI * (rate * seconds + lot(place, i + 20)));
  });
  // A storm drives its gusts by itself, whatever the ground does.
  const swing = lerp(SWING[0] * gusty, SWING[1], clamp(storm, 0, 1));
  return Math.max(0.15, 1 + swing * sum * 1.5);
}

/**
 * How much the wind comes in gusts, against Earth. Ground that the day heats and the night cools
 * sends up air in bubbles, and others fall in between. Where no day comes, or a sea holds the
 * warmth, the wind blows evenly (the sign is textbook, the size an estimate).
 */
export const gustiness = (swingKelvin: number): number => clamp(0.35 + swingKelvin / 18, 0.35, 2.2);

/** Wind of a full storm, in units of the wind on a calm day. As for the waves in `sea.ts`. */
const STORM_WIND = 1.8;

export const windIn = (calmMetersPerSecond: number, storm: number): number =>
  calmMetersPerSecond * lerp(1, STORM_WIND, clamp(storm, 0, 1.25));

/** Share of the pressure of the wind that an ear hears as noise (fitted, see below). */
const HEARD_SHARE = 7.3e-4;
const HEARING = 2e-5;

/**
 * Level of the wind at an ear, in decibels. With 5 m/s on Earth it gives 55, between the 40 that a
 * microphone hears inside of its foam and the 75 or so of a bare ear that faces the wind.
 */
export function windLevel(density: number, metersPerSecond: number): number {
  const pressure = 0.5 * density * metersPerSecond * metersPerSecond * HEARD_SHARE;
  return 20 * Math.log10(Math.max(pressure, 1e-12) / HEARING);
}

/** Whirls behind a round thing leave so many times per second, times width over speed. */
const STROUHAL = 0.2;
/** Below this ratio of push to stickiness, the air closes behind a thing without any whirl. */
const LEAST_REYNOLDS = 50;
/** Twigs, pebbles, and edges at which the wind breaks up near an ear, in meters. */
const EDGE_METERS = 0.005;

/** Tone at which most of the rush of the wind lies, in hertz. */
export function windTone(air: Pick<AirSound, 'viscosity'>, metersPerSecond: number): number {
  // In thin air, small things leave no whirls at all, so the rush stays deep.
  const least = (LEAST_REYNOLDS * air.viscosity) / Math.max(metersPerSecond, 1e-3);
  return (STROUHAL * metersPerSecond) / Math.max(EDGE_METERS, least);
}

export interface Song {
  hertz: number;
  /** One meter away, in decibels. */
  decibels: number;
}

/**
 * Level of a rope of 1 cm and 3 m in a wind of 10 m/s on Earth, one meter away. It follows from
 * Curle's formula with a swing of the lift of 0.5 that holds together over five widths (derived).
 */
const ROPE_LEVEL = 64;

/** The tone of a rope or a pole in the wind (Curle 1955: power grows with the sixth power). */
export function ropeSong(
  { viscosity, density, slow }: AirSound,
  metersPerSecond: number,
  widthMeters: number,
): Song {
  const reynolds = (metersPerSecond * widthMeters) / viscosity;
  const sheds = smoothstep(LEAST_REYNOLDS, LEAST_REYNOLDS * 3, reynolds);
  if (sheds <= 0 || metersPerSecond <= 0) return { hertz: 20, decibels: -Infinity };
  return {
    hertz: (STROUHAL * metersPerSecond) / widthMeters,
    decibels:
      ROPE_LEVEL +
      60 * Math.log10(metersPerSecond / 10) +
      20 * Math.log10(density / 1.2) +
      20 * Math.log10(343 / slow) +
      20 * Math.log10(Math.sqrt(widthMeters / 0.01)) +
      20 * Math.log10(sheds),
  };
}

/**
 * Grains against a hood or a helmet in a wind that just throws many, in decibels (estimate). They hit
 * a hand's breadth from the ear, about as loud as light rain on an umbrella.
 */
const GRAIN_LEVEL = 42;

/**
 * Share of the wind that lifts grains which is enough to keep them flying, because their landing
 * kicks up others: 0.8 on Earth and about a tenth to a fifth on Mars (Kok 2010).
 */
const keepsFlying = (density: number): number =>
  clamp(0.8 * Math.pow(density / 1.2, 0.35), 0.15, 0.8);

/**
 * Level of the grains that the wind throws. `usual` compares the mean wind with the one that lifts
 * them, and `gust` the wind of this moment with the mean. They hit just as hard where the air is too
 * thin to be heard itself.
 */
export function grainLevel(
  usual: number,
  gust: number,
  density: number,
  snow: number,
  gusty = 1,
): number {
  // Somewhere upwind, a strong gust has to lift the first ones: twice the mean on Earth, and more
  // where the wind is less even.
  const begun = smoothstep(0.2, 0.36, (usual * (1 + gusty)) / 2);
  const over = (usual * gust) / keepsFlying(density);
  if (over <= 1 || begun <= 0) return -Infinity;
  // The mass that flies goes with the third power of the wind, and its blows with two more.
  const carried = Math.min(over, 4) ** 5 * (1 - 1 / over);
  return GRAIN_LEVEL + 10 * Math.log10(carried * begun) - 9 * snow;
}

/** Cloth of a whole envelope, one meter away, in 3 m/s of Earth's air, in decibels (estimate). */
const FLAP_LEVEL = 66;
/** Level of a fold of cloth that snaps over. It is thrown with the pressure of the wind. */
export const flapLevel = (density: number, metersPerSecond: number): number =>
  FLAP_LEVEL + 20 * Math.log10(Math.max((density / 1.2) * (metersPerSecond / 3) ** 2, 1e-9));
/** How often one does, per second (invented). */
export const flapsPerSecond = (metersPerSecond: number): number =>
  1.4 * smoothstep(0.4, 5, metersPerSecond);
