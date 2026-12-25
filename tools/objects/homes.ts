/**
 * Which of the homes in `objects/` are made ready for the page.
 *
 * The page takes the nearest of these for any other one that a colony plans.
 */

import {
  homeVersions,
  type BuiltWay,
  type HomeVersion,
} from '../../objects/src/homes/versions.ts';

/**
 * The shapes of each way to build, so that a street does not repeat one home. The versions in
 * `objects/` differ by their seed alone, and that changes nothing that an eye could find: the corners of
 * two coils lie in the same places to the millimeter. These numbers move walls and windows.
 *
 * Every coil gets a closed foot. On frozen ground it can also stand on short feet with arches between
 * them, so that its warmth does not thaw the soil. To the eye, such a house hovers, and dry loose soil
 * below the floor keeps the warmth in as well.
 */
const SHAPES: Readonly<Record<BuiltWay, readonly Readonly<Record<string, number>>[]>> = {
  coil: [
    { size: 0.96, windows: 1, frigid: 0 },
    { size: 1.06, windows: 2, frigid: 0 },
  ],
  strata: [
    { length: 0.75, windows: 3 },
    { length: 0.25, windows: 2 },
  ],
  eaves: [
    { length: 1, panes: 1 },
    { length: 2, panes: 2 },
  ],
  hull: [
    { size: 1, windows: 1 },
    { size: 2, windows: 2 },
  ],
};

/**
 * The first group holds what our own planets ask for. The second follows from 1,000 planets of the
 * generator: with it, nine in ten get a home of the right matter whose weight is one step off at
 * most. Frozen soil shows only at the feet of a house, so elsewhere warm soil stands in for it.
 */
const MADE: ReadonlySet<string> = new Set([
  // Mars, and the planet without a star.
  'home-coil-landed-frozen-light',
  'home-strata-born-frozen-light',
  'home-coil-landed-ice-heavy',
  'home-strata-born-ice-heavy',
  // TRAPPIST-1e, Maren, and Titan.
  'home-eaves-landed-soil-usual',
  'home-eaves-born-soil-usual',
  'home-eaves-landed-soil-light',
  'home-eaves-born-soil-light',
  'home-eaves-landed-ice-light',
  'home-eaves-born-ice-light',
  // Venus.
  'home-hull-landed-usual',
  'home-hull-born-usual',

  'home-eaves-landed-soil-heavy',
  'home-eaves-born-soil-heavy',
  'home-eaves-landed-ice-usual',
  'home-eaves-born-ice-usual',
  'home-coil-landed-ice-light',
  'home-strata-born-ice-light',
  'home-coil-landed-soil-usual',
  'home-coil-born-soil-usual',
  'home-coil-born-ice-usual',
  'home-strata-landed-soil-usual',
  'home-strata-born-soil-usual',
]);

/** The homes that are worth the time to make them, and their bytes. */
export const MADE_HOMES: readonly HomeVersion[] = homeVersions().flatMap((version) => {
  const [, name, shape] = /^(.*)-(\d+)$/.exec(version.id)!;
  const values = MADE.has(name!) && SHAPES[version.way][Number(shape)];
  return values ? [{ ...version, values: { ...version.values, ...values } }] : [];
});
