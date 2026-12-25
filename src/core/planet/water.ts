/** How much water a planet can hold before nothing is left of its land. */

import { smoothstep } from '../math.ts';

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
