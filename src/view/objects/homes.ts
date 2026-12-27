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
import { ANNEX, LONG, TOWER, type Outline, type Wish } from '../wishes.ts';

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

/** Whether the walls of a version are soil that something binds, and so take dust in for good. */
export const isEarthen = (variant: number): boolean =>
  ['coil', 'strata'].includes(BUILT[(variant % HOUSES.length) - CRATES]?.way ?? 'hull');

/** How wrong a house would look that differs in one of these from what was planned. */
const MISFIT: Readonly<Record<string, number>> = { hands: 8, matter: 6, frigid: 2, weight: 1 };

/** The plans behind the last number of an id. Those who were born here build two of the three. */
const PLANS: Readonly<Record<'landed' | 'born', readonly Outline[]>> = {
  landed: [TOWER, ANNEX, LONG],
  born: [TOWER, LONG],
};
const outlineOf = (id: string): Outline | undefined =>
  PLANS[id.includes('-born-') ? 'born' : 'landed'][Number(id.slice(id.lastIndexOf('-') + 1))];

type Planned = HomePlan & { way: BuiltWay };
type Ready = (typeof BUILT)[number] & { variant: number };

/** All that are ready of the way in which a home is planned, and those that come closest to it. */
function relativesOf(plan: Planned): { fits: Ready[]; shapes: Ready[] } {
  const wanted = homeValues(plan);
  const misfit = (values: Readonly<Record<string, number>>): number =>
    Object.entries(MISFIT).reduce(
      (sum, [name, weight]) => sum + weight * Math.abs(values[name]! - wanted[name]!),
      0,
    );
  const fits = BUILT.map((home, i) => ({ ...home, variant: CRATES + i })).filter(
    ({ way }) => way === plan.way,
  );
  const least = Math.min(...fits.map(({ values }) => misfit(values)));
  return { fits, shapes: fits.filter(({ values }) => misfit(values) === least) };
}

/** The outlines that are ready for a plan. A town can wish for no other. */
export const outlinesFor = (plan: Planned): Outline[] =>
  relativesOf(plan).shapes.flatMap(({ id }) => outlineOf(id) ?? []);

/**
 * The version of the house with this number in the order of building. A `wish` says which plan it
 * should have, and whether it should be low.
 */
export function homeVariant(plan: Planned, number: number, wish?: Wish): number {
  const { fits, shapes } = relativesOf(plan);
  if (fits.length === 0) return number % CRATES;
  if (!wish) return shapes[number % shapes.length]!.variant;
  const like = (homes: readonly Ready[]): number | undefined =>
    homes.find(({ id }) => outlineOf(id) === wish.outline)?.variant;
  // Homes for a heavier world have lower walls and hold here all the more.
  const wanted = homeValues(plan);
  const low = fits.filter(
    ({ values }) =>
      values.hands === wanted.hands &&
      values.matter === wanted.matter &&
      values.weight === wanted.weight! + 1,
  );
  return (wish.low ? like(low) : undefined) ?? like(shapes) ?? shapes[number % shapes.length]!.variant;
}
