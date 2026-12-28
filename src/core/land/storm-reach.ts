/** How high the worst storm of a planet climbs its beaches. */

import { clamp, hypot, smoothstep } from '../math.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { LIQUID_METHANE, OPEN_SEA_FETCH_METERS, SEA_WATER, windSea } from '../planet/waves.ts';

/** Wind of a full storm, in units of the wind on a calm day (invented). */
export const STORM_WIND = 1.8;
/** How much of a storm's sea still arrives from far away on a calm day (invented). */
export const OLD_SWELL = 0.035;
export const OLD_SWELL_LIMIT_METERS = 0.35;
/** Slope of the beach for which people work out how far a storm reaches, in meters per meter. */
const USUAL_BEACH = 0.1;

/** How far waves run up a beach above the water that they have pushed there, in meters. */
export function swashOf(height: number, length: number, beach: number): number {
  const root = Math.sqrt(height * length);
  // Steep waves on a flat beach have spent themselves before they arrive.
  const steep = smoothstep(
    0.2,
    0.45,
    beach / Math.sqrt(Math.max(height, 1e-6) / Math.max(length, 1e-6)),
  );
  return 0.5 * root * Math.sqrt(0.563 * beach * beach + 0.004) * steep + 0.034 * root * (1 - steep);
}

/**
 * How high above the still sea the waves of a storm reach on a beach of some slope, in meters. Only
 * one in fifty climbs higher (Stockdon and others 2006, from memory).
 */
export function runUp(height: number, length: number, beach: number): number {
  return 1.1 * (0.35 * beach * Math.sqrt(height * length) + swashOf(height, length, beach));
}

/** How high a storm climbs an open beach, in meters above the still water. */
export function stormReach(
  kind: 'none' | 'water' | 'methane',
  facts: PlanetFacts,
  /** Depth of the storm as a share of the worst that is usual here. */
  share = 1,
): number {
  if (kind === 'none') return 0;
  const { site, gravity, stormOpticalDepth } = facts;
  // The same rule as `windIn` in the picture: a storm below a depth of 0.1 counts for less.
  const full = clamp(stormOpticalDepth / Math.max(stormOpticalDepth, 0.1), 0, 1.25);
  const { significantHeightMeters, peakWavelengthMeters } = windSea({
    windMetersPerSecond: site.windMetersPerSecond * (1 + (STORM_WIND - 1) * full * share),
    gravity,
    airDensity: site.airDensity,
    fetchMeters: OPEN_SEA_FETCH_METERS,
    liquid: kind === 'methane' ? LIQUID_METHANE : SEA_WATER,
  });
  const old = Math.min(significantHeightMeters * OLD_SWELL, OLD_SWELL_LIMIT_METERS);
  return runUp(hypot(significantHeightMeters, old), peakWavelengthMeters || 30, USUAL_BEACH);
}
