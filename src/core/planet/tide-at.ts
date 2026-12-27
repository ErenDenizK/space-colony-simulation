/**
 * How far the sea falls at one place. A trial.
 *
 * `tideMeters` in `neighbors.ts` tells the most that it falls anywhere on a locked world. The oval of
 * the water points at the other body, so the place counts: its angle from the line between the two.
 */

import { cos, DEGREES, sin, TAU } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';

const JUPITER = 1.898e27;
const SUN = 1.989e30;
const EARTH = 5.972e24;
const AU = 1.496e11;
/** Moments of one turn that are looked at. */
const MOMENTS = 720;

/**
 * Meters between the highest and the lowest water of one turn, for water that follows at once (the
 * tide of the equilibrium, second degree). A locked world sways by twice its eccentricity and comes
 * nearer and goes farther. Less where little sea can follow, as in `tideMeters`.
 */
export function tideAtSite(parameters: PlanetParameters, radiusKilometers: number): number {
  const p = parameters;
  const isMoon = p.giantMassJupiter > 0;
  if (!isMoon && !p.tidallyLocked) return 0;
  const radius = radiusKilometers * 1000;
  const heavy = isMoon ? p.giantMassJupiter * JUPITER : p.starMassSolar * SUN;
  const away = isMoon ? p.giantDistanceKm * 1000 : p.orbitAu * AU;
  const oval = isMoon ? p.moonEccentricity : p.eccentricity;
  const [north, east] = isMoon ? [p.siteAngleDegrees, p.siteTurnDegrees] : [0, p.siteAngleDegrees];
  const near = radius / away;
  const bulge = (heavy / (p.massEarth * EARTH)) * near * near * near * radius;
  let [low, high] = [Infinity, -Infinity];
  for (let k = 0; k < MOMENTS; k += 1) {
    const turn = (k / MOMENTS) * TAU;
    const c = cos(north * DEGREES) * cos(east * DEGREES - 2 * oval * sin(turn));
    const height = bulge * (1 + 3 * oval * cos(turn)) * 0.5 * (3 * c * c - 1);
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  return (high - low) * p.waterCoverage;
}
