/** How much water a planet can hold before nothing is left of its land. */

import { exp, power, smoothstep } from '../math.ts';

/**
 * How surely water covers all the land, from 0 to 1, by the share of water in the mass of the
 * planet. Earth has 0.023% above ground. Land can stay dry up to about 0.2%, whatever the planet weighs, if its plates move
 * (Cowan and Abbot 2014, theoretical, read in an excerpt). The width is invented.
 */
export function landlessShare(waterShare: number): number {
  return smoothstep(0.001, 0.003, waterShare);
}

/**
 * Pressure of steam over open water, in bar. Water boils where this is as much as the air presses.
 * After Buck 1996, from memory of the formula. It gives 1.013 bar at 100 °C and misses tables by
 * less than 1% up to 120 °C.
 */
export function steamBar(kelvin: number): number {
  const celsius = kelvin - 273.15;
  return 0.0061121 * exp((18.678 - celsius / 234.5) * (celsius / (257.14 + celsius)));
}

/** Coverage from which on no shore is worth looking for. */
const NO_SHORE = 0.985;

/** Whether the open sea leaves no land. On ice, people can stand, so it does not count. */
export function isLandless(water: string, waterCoverage: number): boolean {
  return water === 'sea' && waterCoverage >= NO_SHORE;
}

/**
 * Whether ice covers everything, so that no land looks out of it. Then the ice is the ground: there
 * is no shore to live on, and the town stands on the sheet itself.
 */
export function isAllIce(water: string, waterCoverage: number): boolean {
  return water === 'ice' && waterCoverage >= NO_SHORE;
}

/** What lies between a town and the nearest rock, where the rock is too deep for any drill. */
export interface FarRock {
  through: 'air' | 'ice' | 'sea';
  kilometers: number;
}

/** Density of deep water and ice under their own weight, in grams per cubic centimeter. */
const DEEP_WATER = 1.15;

/**
 * Thickness of a shell that holds all the water of a planet, in kilometers. A flat layer would
 * be far too thick on a small world. With Titan's 30% of water it gives 518 km, where the
 * gravity that Cassini felt speaks for about 500 (JPL, read in an excerpt).
 */
export function shellKilometers(
  radiusKilometers: number,
  waterShare: number,
  gramsPerCubicCentimeter: number,
): number {
  const rock = 1 - (waterShare * gramsPerCubicCentimeter) / DEEP_WATER;
  return radiusKilometers * (1 - power(Math.max(0, rock), 1 / 3));
}

/**
 * How far the nearest rock is, or null where it lies in reach. Without rock there is no ore, so
 * this one function decides for all rules whether a town can win metal.
 */
export function findFarRock(world: {
  altitudeKilometers: number;
  water: string;
  waterCoverage: number;
  iceBedrock: boolean;
  shellKilometers: number;
}): FarRock | null {
  const { altitudeKilometers, water, waterCoverage, iceBedrock, shellKilometers: deep } = world;
  if (altitudeKilometers > 0) return { through: 'air', kilometers: altitudeKilometers };
  if (iceBedrock) return { through: 'ice', kilometers: deep };
  if (waterCoverage < NO_SHORE || (water !== 'sea' && water !== 'ice')) return null;
  return { through: water, kilometers: deep };
}
