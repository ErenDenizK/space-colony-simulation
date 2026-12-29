/**
 * Smog that starlight makes out of methane, as on Titan.
 *
 * Ultraviolet light breaks methane high in the air. The pieces join to ever larger grains, which
 * drift down for decades. How much hangs in the air follows from the light, the gases, and the time
 * that a grain needs to fall, so nobody has to type in an orange sky. The form of the relation is
 * ours, and Titan is the one point that it is fitted to. `docs/model.md` lists what checks it.
 */

import { exp, lerp, log, power, smoothstep } from '../math.ts';
import type { AirMix } from './parameters.ts';

/** Red, green, and blue: 650, 550, and 450 nm. */
type Bands = readonly [red: number, green: number, blue: number];

export interface Smog {
  /** Mass of the grains above each square meter of ground. */
  gramsPerSquareMeter: number;
  /** Vertical optical depth down to the ground. */
  opticalDepth: Bands;
  /** Share of the light it stops that it scatters. It swallows the rest, blue above all. */
  scattered: Bands;
  /** Years that a grain needs to reach the ground. */
  fallYears: number;
  /** Height in which it thins out to about a third, relative to the height for gas. */
  spread: number;
}

const NANOMETERS: Bands = [650, 550, 450];

export const NO_SMOG: Smog = {
  gramsPerSquareMeter: 0,
  opticalDepth: [0, 0, 0],
  scattered: [1, 1, 1],
  fallYears: 0,
  spread: 1,
};

const TITAN = {
  /** Starlight relative to Earth's. */
  light: 0.01091,
  /** 4e-14 g per square centimeter and second (Lavvas et al.). */
  gramsPerYear: 0.0126,
  bar: 1.467,
  gravity: 1.352,
  /** Years that its smog takes to fall, from the mass in the air and the mass made (derived). */
  fallYears: 95,
};
/** Optical depth at 550 nm of one gram on a square meter, so that Titan has 4.5 at 531 nm. */
const DEPTH_PER_GRAM = 4.3;
/** Square meters that one gram of grains blackens, by color. Fitted to Titan's color. */
const SWALLOWED_PER_GRAM: Bands = [0.15, 0.4, 1.35];
/** Smog on Titan thins out over 65 km, and gas over 21 km. */
const SPREAD = 3.1;

export interface SmogInputs {
  /** Pressure of each gas, in bar. */
  pressures: AirMix;
  /** Pressure of all gases together, in bar. */
  bar: number;
  /** Starlight relative to Earth's. */
  light: number;
  gravity: number;
  /** Share of the surface under water. */
  waterCoverage: number;
  surfaceKelvin: number;
}

/** Works out how much smog hangs in the air. Without methane or light, there is none. */
export function deriveSmog(inputs: SmogInputs): Smog {
  const { pressures, bar, light, gravity } = inputs;
  if (pressures.ch4 <= 0 || light <= 0 || bar <= 0) return NO_SMOG;
  // Light splits carbon dioxide too, and its oxygen takes the carbon away before it can clump. Smog
  // needs a methane molecule for every five to ten of carbon dioxide (Trainer et al. 2006).
  const perCarbonDioxide = pressures.ch4 / Math.max(pressures.co2, 1e-15);
  const spared =
    smoothstep(0.05, 0.2, perCarbonDioxide) * (perCarbonDioxide / (1 + perCarbonDioxide));
  // A trace of methane already stops all of the light that can break it, so more adds little.
  const caught = pressures.ch4 / (pressures.ch4 + 1e-9);
  // Free oxygen burns the pieces, and hydrogen heals them.
  const unburned = 1 - smoothstep(1e-5, 1e-3, pressures.o2 / bar);
  const unhealed = 1 - 0.9 * smoothstep(0.1, 0.6, pressures.h2 / bar);
  const gramsPerYear =
    TITAN.gramsPerYear * (light / TITAN.light) * caught * spared * unburned * unhealed;
  if (gramsPerYear <= 0) return NO_SMOG;

  // Dense air holds the grains up, and gravity pulls them down (the powers are ours).
  const settling =
    TITAN.fallYears * power(bar / TITAN.bar, 1 / 3) * power(TITAN.gravity / gravity, 2);
  // Where water rains, it washes the air within about a year. Small seas rain on part of the world.
  const washed =
    smoothstep(0.02, 0.4, inputs.waterCoverage) * smoothstep(250, 262, inputs.surfaceKelvin);
  const fallYears = settling * power(1 + settling, -washed);
  // Smog shades the methane below it, so it never grows without end.
  const grams = 2.5 * (Math.sqrt(1 + 0.8 * gramsPerYear * fallYears) - 1);
  // In thin air grains stay small, and small grains stop blue light best.
  const steepness = lerp(3.4, 1.42, smoothstep(-6, -0.5, log(bar) / 2.302585092994046));
  const depth = (nanometers: number): number =>
    DEPTH_PER_GRAM * grams * power(550 / nanometers, steepness);
  const scattered = (band: 0 | 1 | 2): number =>
    Math.max(0.3, 1 - (SWALLOWED_PER_GRAM[band] * grams) / depth(NANOMETERS[band]));
  return {
    gramsPerSquareMeter: grams,
    opticalDepth: [depth(650), depth(550), depth(450)],
    scattered: [scattered(0), scattered(1), scattered(2)],
    fallYears,
    spread: SPREAD,
  };
}

/** Optical depth of smog at any wavelength between 450 and 1000 nm, for comparing with probes. */
export function smogDepthAt(smog: Smog, nanometers: number): number {
  const [red, green, blue] = smog.opticalDepth;
  if (green === 0) return 0;
  const steepness = log(blue / red) / log(650 / 450);
  return green * power(550 / nanometers, steepness);
}

/** Smog hangs higher than gas, so a settlement afloat has more of it overhead than of the air. */
export function smogAbove(smog: Smog, pressureShare: number): number {
  return smog.opticalDepth[1] * (pressureShare > 0 ? power(pressureShare, 1 / smog.spread) : 0);
}

/** What smog does to the warmth of the ground. Both follow from its depth at 550 nm. */
export interface SmogShade {
  /** How far it draws the planet's brightness toward its own, from 0 to 1. */
  veil: number;
  /** Share of the light that it swallows high up. */
  swallowedHigh: number;
}

/** Share of starlight that a planet under thick smog sends back, over all colors. */
export const SMOG_ALBEDO = 0.28;

/**
 * Smog swallows light far above the ground, and only half of that warmth glows downward. The two
 * numbers are fitted to Titan, where smog cools the ground by about 9 K (McKay et al. 1991).
 */
export function shadeOf(smog: Smog): SmogShade {
  const depth = smog.opticalDepth[1];
  if (depth === 0) return { veil: 0, swallowedHigh: 0 };
  return { veil: 1 - exp(-0.5 * depth), swallowedHigh: 1 - exp(-0.165 * depth) };
}
