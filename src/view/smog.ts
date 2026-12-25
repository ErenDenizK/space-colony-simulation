/** Hangs the smog of a methane world into the haze of the picture. */

import { lerp } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Medium, Rgb } from './look.ts';

/** How strongly the grains send light on in the same direction (theoretical, from Titan's). */
const FORWARD: Rgb = [0.6, 0.62, 0.64];

/**
 * Adds the smog to dust and mist. The picture knows one haze, so the two are mixed by how much
 * light each of them stops. Depth and color are those that `deriveSmog` works out.
 */
export function withSmog(haze: Medium, facts: PlanetFacts, gasHeight: number): Medium {
  const { smog, site } = facts;
  const green = smog.opticalDepth[1];
  if (green <= 0) return haze;
  const overhead = site.smogAbove / green;
  const channels = [0, 1, 2] as const;
  const mine = channels.map((c) => smog.opticalDepth[c] * overhead);
  const other = channels.map((c) => haze.extinction[c] * haze.scaleHeight);
  const share = channels.map((c) => mine[c]! / Math.max(mine[c]! + other[c]!, 1e-12));
  const scaleHeight = lerp(haze.scaleHeight, gasHeight * smog.spread, share[1]!);
  const mixed = (values: Rgb, smogs: Rgb): Rgb =>
    channels.map((c) => lerp(values[c], smogs[c], share[c]!)) as unknown as Rgb;
  return {
    scaleHeight,
    extinction: channels.map((c) => (mine[c]! + other[c]!) / scaleHeight) as unknown as Rgb,
    albedo: mixed(haze.albedo, smog.scattered),
    forward: mixed(haze.forward, FORWARD),
  };
}
