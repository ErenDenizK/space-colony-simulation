/** How much water a planet can hold before nothing is left of its land. */

import { power, smoothstep } from '../math.ts';

/**
 * Drawn worlds may lose all their land to the sea. This is off until towns can float: it is the
 * one switch to turn when they do.
 */
export const TOWNS_AT_SEA: boolean = false;

/** Water with which about half of all planets still show land. Earth has 0.023% above ground. */
export const HALF_DROWNED = 0.002;

/**
 * How surely water covers all the land, from 0 to 1, by the share of water in the mass of the
 * planet. Land can stay dry up to about 0.2%, whatever the planet weighs, if its plates move
 * (Cowan and Abbot 2014, theoretical, read in an excerpt). The width is invented.
 */
export function landlessShare(waterShare: number): number {
  return smoothstep(0.001, 0.003, waterShare);
}

/** Coverage from which on no shore is worth looking for. */
const NO_SHORE = 0.985;

/** Whether the open sea leaves no land. On ice, people can stand, so it does not count. */
export function isLandless(water: string, waterCoverage: number): boolean {
  return water === 'sea' && waterCoverage >= NO_SHORE;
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
