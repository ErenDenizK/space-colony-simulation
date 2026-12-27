/**
 * The versions of a house that are ready, and which of them comes closest to what somebody planned.
 *
 * `objects/` can draw more homes than the page is worth, and `tools/objects/homes.ts` says which of
 * them are made. A plan for any other one gets its nearest relative, so nothing is
 * missing when a home has been designed and not made yet.
 */

import manifest from 'virtual:objects';
import { CRATES as SHAPES, GROWN_WORLDS, grownId } from '../../../objects/src/homes/grown.ts';
import type { HomePlan } from '../../../objects/src/homes/plan.ts';
import { homeValues, homeVersions, type BuiltWay } from '../../../objects/src/homes/versions.ts';

/** Number of versions of the house that came folded in the hold of the first ship. */
export const CRATES = 6;

const BUILT = homeVersions().filter(({ id }) => id in manifest);

/** All versions of a house, as the catalog counts them. */
export const HOUSES: readonly string[] = [
  ...Array.from({ length: CRATES }, (_, i) => `house-${i}`),
  ...BUILT.map(({ id }) => id),
];

/** What people added to each crate: in every kind of world, once and twice. */
export const GROWN_IDS: readonly string[] = GROWN_WORLDS.flatMap((world) =>
  ([1, 2] as const).flatMap((stage) => SHAPES.map((_, crate) => grownId(world, stage, crate))),
);

/**
 * How deep a home stands in the ground, in meters, below the place where its mesh ends. Walls of
 * earth go on below the ground. The floor of a coil lies 28 cm up, so its steps end up in the soil.
 */
const DUG: Partial<Record<BuiltWay, number>> = { coil: 0.2, strata: 0.15 };

/** How deep the version of the house with this number stands in the ground, in meters. */
export const dugDepth = (variant: number): number =>
  DUG[BUILT[(variant % HOUSES.length) - CRATES]?.way ?? 'hull'] ?? 0;

/** How wrong a house would look that differs in one of these from what was planned. */
const MISFIT: Readonly<Record<string, number>> = { hands: 8, matter: 6, frigid: 2, weight: 1 };

/** One home in so many was planned by somebody who did not do it as everybody does. */
const OWN_WAY = 3;
/**
 * Ways to build whose two shapes look alike from the street, because only their walls differ by a tenth.
 * The other ways differ in length and roof, so a street of them needs nothing more.
 */
const LOOKS_ALIKE: ReadonlySet<BuiltWay> = new Set(['coil', 'strata']);

/**
 * The version of the house with this number in the order of building. Most follow the plan as
 * closely as they can. In a street that would show two shapes only, now and then one has walls as high
 * as people build them where things weigh a little more or less. It never forgets what the ground
 * and the cold ask for.
 */
export function homeVariant(plan: HomePlan & { way: BuiltWay }, number: number): number {
  const wanted = homeValues(plan);
  const misfit = (values: Readonly<Record<string, number>>): number =>
    Object.entries(MISFIT).reduce(
      (sum, [name, weight]) => sum + weight * Math.abs(values[name]! - wanted[name]!),
      0,
    );
  const fits = BUILT.map((home, i) => ({ ...home, variant: CRATES + i })).filter(
    ({ way }) => way === plan.way,
  );
  if (fits.length === 0) return number % CRATES;
  const least = Math.min(...fits.map(({ values }) => misfit(values)));
  const closest = fits.filter(({ values }) => misfit(values) === least);
  if (number % OWN_WAY === OWN_WAY - 1 && LOOKS_ALIKE.has(plan.way)) {
    // Every coil is made with the same closed foot, so it stands on frozen soil as on warm soil.
    const same = plan.way === 'coil' ? ['hands', 'matter'] : ['hands', 'matter', 'frigid'];
    const others = fits.filter(
      ({ values }) =>
        same.every((name) => values[name] === wanted[name]) &&
        Math.abs(values.weight! - wanted.weight!) === 1,
    );
    if (others.length > 0) return others[Math.floor(number / OWN_WAY) % others.length]!.variant;
  }
  return closest[number % closest.length]!.variant;
}
