import type { ColonyObject, Motion, ObjectDefinition, ParameterValues } from '../src/contract';
import { definition as cot } from '../src/objects/cot/index';
import { definition as cover } from '../src/objects/cover/index';

interface BedRecipe {
  id: string;
  definition: ObjectDefinition;
  seed: number;
  values: ParameterValues;
  footing: 'deck';
  fine: true;
  motions?: (built: ColonyObject) => Record<string, Motion>;
  describe: (built: ColonyObject) => { lamps: []; rooms: Record<string, number> };
}

const inOneRoom = (names: readonly string[]) => () => ({
  lamps: [] as [],
  rooms: Object.fromEntries(names.map((name) => [name, 0])),
});

/** Slope of the head end of a bed for the ill. `Bed.raised` has to say the same. */
export const RAISED = 0.3;

/**
 * The folding bed, flat and with the head end up, and its blanket in four colors. The joints of a
 * blanket are called `cover-0` to `cover-60`, in the order of `Household.cover`. In `calm` it lies as
 * over somebody who sleeps.
 */
export const recipes: BedRecipe[] = [
  ...[0, RAISED].map((raised, i): BedRecipe => ({
    id: i === 0 ? 'cot' : 'cot-raised',
    definition: cot,
    seed: 1,
    values: { raised },
    footing: 'deck',
    fine: true,
    describe: inOneRoom(['soft', 'hard']),
  })),
  ...[0, 1, 2, 3].map((wool): BedRecipe => ({
    id: `cover-${wool}`,
    definition: cover,
    seed: 1,
    values: { wool },
    footing: 'deck',
    fine: true,
    motions: ({ update }) => ({ calm: { seconds: 1, loops: true, pose: () => update!(9) } }),
    describe: inOneRoom(['wool']),
  })),
];
