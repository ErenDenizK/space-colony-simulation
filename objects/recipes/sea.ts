import type { ColonyObject, Footing, ObjectDefinition, ParameterValues } from '../src/contract';

type Point = [x: number, y: number, z: number];

/** The parts of `Description` in `tools/objects/thread/recipe.ts` that a thing at sea may need. */
export interface SeaDescription {
  lamps: { at: Point; room: number }[];
  windows?: { center: Point; width: number; height: number; heading: number; room: number }[];
  /** Room of each group that lamps light, and of each that shines with them, by the name of its mesh. */
  rooms?: Record<string, number>;
  shining?: Record<string, number>;
}

/** The shape of `Recipe` in `tools/objects/thread/recipe.ts`, as far as a thing at sea needs it. */
export interface SeaRecipe {
  id: string;
  definition: ObjectDefinition;
  seed: number;
  values: ParameterValues;
  footing: Footing;
  fine?: boolean;
  describe: (built: ColonyObject) => SeaDescription;
}

/**
 * One recipe for each set of values, called `name` and a number from 0. These numbers are the variants
 * of a placement in the page.
 */
export const versionsAtSea = (
  name: string,
  definition: ObjectDefinition,
  versions: readonly ParameterValues[],
  describe: SeaRecipe['describe'] = () => ({ lamps: [] }),
): SeaRecipe[] =>
  versions.map((values, i) => ({
    id: `${name}-${i}`,
    definition,
    seed: i + 1,
    values,
    footing: 'deck',
    describe,
  }));
