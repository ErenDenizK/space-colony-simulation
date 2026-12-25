/**
 * What the cloud below a floating town is made of, as far as an eye can tell from above.
 *
 * Droplets of one size send light back in colored rings around the shadow of whoever looks: a
 * glory, as passengers see it around the shadow of their airplane. How wide the rings are follows from
 * the size of the droplets alone. Venus Express saw one on the clouds of Venus and found droplets of
 * 1.2 micrometers by it (Markiewicz et al. 2014). Drops of water in clouds on Earth have about 10.
 */

import type { PlanetFacts } from '../core/planet/physics.ts';

/** Wavelengths of red, green, and blue light, in micrometers. */
const WAVELENGTHS = [0.62, 0.54, 0.46] as const;
/**
 * The ring is brightest where the second Bessel function has its first peak, at 3.05 over the size
 * of the droplet against the wavelength (theoretical, van de Hulst 1957).
 */
const RING = 3.05;
/** How much brighter than the cloud around it the ring is. Measured ones reach a tenth to a third. */
const STRENGTH = 0.2;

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
