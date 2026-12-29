/**
 * What the cloud below a floating town is made of, as far as an eye can tell from above.
 *
 * Droplets of one size send light back in colored rings around the shadow of whoever looks: a
 * glory, as passengers see it around the shadow of their airplane. How wide the rings are follows from
 * the size of the droplets alone. Venus Express saw one on the clouds of Venus and found droplets of
 * 1.2 micrometers by it (Markiewicz et al. 2014). Drops of water in clouds on Earth have about 10.
 */

import { lerp, smoothstep } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';

/** Wavelengths of red, green, and blue light, in micrometers. */
const WAVELENGTHS = [0.62, 0.54, 0.46] as const;
/**
 * The ring is brightest where the second Bessel function has its first peak, at 3.05 over the size
 * of the droplet against the wavelength (theoretical, van de Hulst 1957).
 */
const RING = 3.05;
/** How much brighter than the cloud around it the ring is. Photographs show a tenth to a third (from memory). */
const STRENGTH = 0.34;

/** Below this, clouds are crystals, and crystals make no glory. Drops stay liquid down to it. */
const COLDEST_DROPS = 236;

/** Radius of the droplets on top of the deck, in micrometers, or 0 where it is made of crystals. */
export function dropletMicrometers({ clouds, site }: PlanetFacts): number {
  if (clouds === 'acid') return 1.2;
  return site.temperatureKelvin > COLDEST_DROPS ? 10 : 0;
}

/** Angle from the middle of a glory to its first ring for each color, in radians, and its strength. */
export function gloryOf(micrometers: number): [number, number, number, number] {
  if (micrometers <= 0) return [1, 1, 1, 0];
  const [red, green, blue] = WAVELENGTHS.map(
    (wavelength) => (RING * wavelength) / (2 * Math.PI * micrometers),
  ) as [number, number, number];
  return [red, green, blue, STRENGTH];
}

/**
 * Haze around a floating town, as a share of what lies farther off, and the distances from the town
 * between which it thickens, in meters (invented). Real haze is patchy as well, and through an even
 * one nobody would see how deep the clouds lie.
 */
export const CLEAR_AIR = { share: 0.4, from: 1500, to: 9000 } as const;

/**
 * The share near the town when the air loses `thicker` times as much light as on a calm day. A storm
 * over a closed deck is thicker cloud, and most of it stays below the town.
 */
export const clearShare = (thicker: number): number =>
  CLEAR_AIR.share * Math.pow(Math.max(thicker, 1), -0.6);

/** The same for an eye at this distance from the town, where so much is left near it. */
export function clearnessAt(away: number, share: number): number {
  const { from, to } = CLEAR_AIR;
  return lerp(share, 1, smoothstep(from, to, away));
}
