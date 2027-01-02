/** Hangs the smog of a methane world into the haze of the picture. */

import { lerp } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { bentLeft } from './grains.ts';
import type { Medium, Rgb } from './look.ts';

/** Mean cosine of the angle by which a grain turns light aside (theoretical, from Titan's). */
const FORWARD: Rgb = [0.6, 0.62, 0.64];
const CHANNELS = [0, 1, 2] as const;

const each = (value: (channel: 0 | 1 | 2) => number): Rgb => CHANNELS.map(value) as unknown as Rgb;

/**
 * Smog as the air tables need it: a thinner haze that scatters evenly to all sides.
 *
 * Light meets a grain of Titan's smog many times, and most of the time it hardly turns. The tables
 * count each of these meetings as a loss, so the ground would get a tenth of its light. Leaving out
 * the part that goes straight on changes nothing else (the similarity relation of radiative
 * transfer). With it, the tables agree with a Monte Carlo of the same smog to about a tenth.
 */
export function evenSmog({ smog }: PlanetFacts): { opticalDepth: Rgb; albedo: Rgb } {
  const { opticalDepth, scattered } = smog;
  const turned = each((c) => 1 - scattered[c] * FORWARD[c]);
  return {
    opticalDepth: each((c) => opticalDepth[c] * turned[c]),
    albedo: each((c) => (scattered[c] * (1 - FORWARD[c])) / turned[c]),
  };
}

/**
 * Adds the smog to dust and mist. The picture knows one haze, so the two are mixed by how much
 * light each of them stops. Depth and color are those that `deriveSmog` works out.
 */
export function withSmog(haze: Medium, facts: PlanetFacts, gasHeight: number): Medium {
  const { smog, site } = facts;
  if (smog.opticalDepth[1] <= 0) return haze;
  const overhead = site.smogAbove / smog.opticalDepth[1];
  const { opticalDepth, albedo } = evenSmog(facts);
  const mine = each((c) => opticalDepth[c] * overhead);
  const other = each((c) => haze.extinction[c] * haze.scaleHeight);
  const share = each((c) => mine[c] / Math.max(mine[c] + other[c], 1e-12));
  const scaleHeight = lerp(haze.scaleHeight, gasHeight * smog.spread, share[1]);
  return {
    scaleHeight,
    extinction: each((c) => (mine[c] + other[c]) / scaleHeight),
    albedo: each((c) => lerp(haze.albedo[c], albedo[c], share[c])),
    forward: each((c) => lerp(haze.forward[c], 0, share[c])),
    bent: bentLeft(haze.bent, 1 - share[1]),
  };
}
