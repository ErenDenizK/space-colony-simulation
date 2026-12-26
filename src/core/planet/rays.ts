/**
 * What stops the rays from the sky: air, walls, soil, and magnetic fields. Every wall has one
 * thickness here, for the steady rays between the stars and for the storms of the star alike.
 */

import { exp, power } from '../math.ts';

/** Share of all hours that builders, miners, and engineers spend outside (invented). */
export const HOURS_OUTSIDE = 0.2;
/** The same for everyone else: children, cooks, growers, nurses (invented). */
export const HOURS_OUTSIDE_OTHERS = 0.03;

/** Soil on every house, in meters. A constant until houses are covered one by one (invented). */
export const HOUSE_COVER = 2;
/**
 * The cover of homes at a site. Nobody hangs soil under a balloon. At sea, tanks of sea water on
 * the roofs do the same.
 */
export function coverAt(kind: 'ground' | 'floating' | 'sea'): number {
  return kind === 'floating' ? 0 : HOUSE_COVER;
}

/** What the bare wall of a house weighs, in grams on each square centimeter (invented). */
const WALL_GRAMS = 10;
/** One meter of loose soil, in grams on each square centimeter. */
const SOIL_GRAMS = 160;

/** Mass between a person at home and the air outside, in grams on each square centimeter. */
export function shelterGrams(coverMeters: number): number {
  return WALL_GRAMS + SOIL_GRAMS * coverMeters;
}

/**
 * Share of cosmic rays that comes through a cover. The first 30 centimeters stop hardly any,
 * because the rays break into showers there (theoretical; fits the 1 to 1.6 meters that studies
 * of Mars ask for). Two meters let 18% through.
 */
export function throughCover(grams: number): number {
  return exp(-(grams * grams) / (grams + 60) / 165);
}

/** Share of the dose on open ground that reaches someone who is outside for a share of the time. */
export function doseShare(hoursOutside: number, coverMeters: number): number {
  return hoursOutside + (1 - hoursOutside) * throughCover(shelterGrams(coverMeters));
}

/** Rest energy of a proton, in millions of electron volts. */
const PROTON_MEV = 938;

/** Air or soil that stops as many protons as a field with this cutoff, in g/cm² (derived). */
export function fieldGrams(cutoffGigavolts: number): number {
  const momentum = 1000 * cutoffGigavolts;
  const energy = Math.sqrt(momentum * momentum + PROTON_MEV * PROTON_MEV) - PROTON_MEV;
  return 0.0022 * power(Math.max(energy, 1e-9), 1.77);
}

/** Dose of a strong flare of the Sun at Earth's distance, with no cover at all, in mSv. */
const BARE_FLARE = 1500;

/**
 * Dose of a star's storm of particles behind a cover, in millisieverts. `hit` is 1 for a strong
 * flare of the Sun at Earth's distance. A field and a cover stop the same slow protons, so the
 * two do not multiply. The 1500 are from memory and good to a factor of three.
 */
export function flareDose(hit: number, grams: number, cutoffGigavolts: number): number {
  const field = fieldGrams(cutoffGigavolts);
  const cover = 1 + Math.sqrt(grams * grams + field * field) / 2;
  return (BARE_FLARE * hit) / (cover * cover);
}

/** Minutes from the first fast particles to the rest, at Earth's distance (30 to 90 reported). */
const WARNING_MINUTES = 60;
/** Minutes to get home from work outside, and length of a storm (both invented). */
const WAY_HOME_MINUTES = 30;
const STORM_MINUTES = 360;

/**
 * Share of a storm that someone outside gets before the door closes behind them. Near a star the
 * warning is short, because the rest of the particles is not far behind.
 */
export function caughtShare(orbitAu: number): number {
  const late = Math.max(0, WAY_HOME_MINUTES - WARNING_MINUTES * orbitAu);
  return 0.04 + late / STORM_MINUTES;
}
