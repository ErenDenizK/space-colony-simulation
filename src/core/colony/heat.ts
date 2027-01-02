/** Warmth that reactors throw away, and that pipes carry into the houses. */

import { clamp } from '../math.ts';
import { REACTOR_KILOWATTS } from './content.ts';

/** Kilowatts of heat that one reactor gives off, three times its power (derived). */
const SPARE_KILOWATTS = 3 * REACTOR_KILOWATTS;
/** Share of a house's warmth that pipes can bring (invented). The rest is needed at the doors. */
const THROUGH_PIPES = 0.85;

/** How many reactors have to run at full power for the heat that the pipes carry. */
export function reactorsToHeat(needed: number): number {
  return (THROUGH_PIPES * Math.max(0, needed)) / SPARE_KILOWATTS;
}

/**
 * Heating that is still left for the generators, in kilowatts. Only about a quarter of the heat in
 * a reactor becomes power, and a town can live on the rest.
 */
export function heatingLeft(needed: number, reactors: number): number {
  if (needed <= 0) return needed;
  return needed * (1 - THROUGH_PIPES * clamp((reactors * SPARE_KILOWATTS) / needed, 0, 1));
}
