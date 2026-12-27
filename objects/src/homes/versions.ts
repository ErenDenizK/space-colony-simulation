/**
 * Which homes a tool has to make ready, and what each is called. Like `plan.ts`, it can be used
 * from the simulation's side as it is.
 */

import type { HomePlan, HomeWay, Weight } from './plan.ts';

/** The builders in `src/objects/`. A crate is `src/objects/house`, which came with its own six. */
export type BuiltWay = Exclude<HomeWay, 'crate'>;

/** One home that a tool can make ready for the page. */
export interface HomeVersion {
  /** Such as `home-coil-landed-ice-heavy-1`. */
  id: string;
  way: BuiltWay;
  values: Record<string, number>;
  footing: 'soil' | 'deck';
  seed: number;
}

const WEIGHTS: readonly Weight[] = ['light', 'usual', 'heavy'];
/** Seeds of a version, so that a street does not repeat one home. */
const SEEDS = [7, 23, 41] as const;
/** How many of them each way gets. Coils fill whole towns. */
const SHAPES: Record<BuiltWay, number> = { coil: 3, strata: 2, eaves: 2, hull: 2 };

/** What a home with this plan is called, without the number of its shape. */
export function homeName({ way, hands, matter, weight, frigid }: HomePlan): string {
  // Ice always stands for frozen ground, and a hull hangs in air that is neither.
  const ground = way === 'hull' ? [] : [matter === 'ice' ? 'ice' : frigid ? 'frozen' : 'soil'];
  return ['home', way, hands, ...ground, weight].join('-');
}

/** The version for the house with this number in the order of building. */
export const homeId = (plan: HomePlan & { way: BuiltWay }, number: number): string =>
  `${homeName(plan)}-${number % SHAPES[plan.way]}`;

/** The numbers that a builder in `src/objects/home-*` takes. */
export const homeValues = ({
  hands,
  matter,
  weight,
  frigid,
}: HomePlan): Record<string, number> => ({
  hands: hands === 'born' ? 1 : 0,
  matter: matter === 'ice' ? 1 : 0,
  weight: WEIGHTS.indexOf(weight),
  frigid: frigid ? 1 : 0,
  lit: 1,
});

const GROUNDS: readonly Pick<HomePlan, 'matter' | 'frigid'>[] = [
  { matter: 'soil', frigid: false },
  { matter: 'soil', frigid: true },
  { matter: 'ice', frigid: true },
];

/** Every home that `planHome` can ask for, apart from crates. */
export function homeVersions(): HomeVersion[] {
  return (['coil', 'strata', 'eaves', 'hull'] as const).flatMap((way) =>
    (['landed', 'born'] as const).flatMap((hands) =>
      GROUNDS.filter(
        ({ frigid }) =>
          // In the air there is no ground, and settlers ram soil only where all of it is dry.
          !frigid || !(way === 'hull' || (way === 'strata' && hands === 'landed')),
      ).flatMap((ground) =>
        WEIGHTS.flatMap((weight) =>
          SEEDS.slice(0, SHAPES[way]).map((seed, i): HomeVersion => {
            const plan = { way, hands, weight, ...ground };
            return {
              id: homeId(plan, i),
              way,
              values: homeValues(plan),
              footing: way === 'hull' ? 'deck' : 'soil',
              seed,
            };
          }),
        ),
      ),
    ),
  );
}
