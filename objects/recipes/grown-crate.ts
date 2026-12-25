import { CRATES, GROWN_WORLDS, grownId } from '../src/homes/grown';
import { definition, describeGrown } from '../src/objects/grown-crate/index';
import type { HomeRecipe } from './homes';

/** What was added to each of the six houses from the ship, in each kind of world, twice. */
export const recipes: HomeRecipe[] = GROWN_WORLDS.flatMap((name, world) =>
  ([1, 2] as const).flatMap((stage) =>
    CRATES.map((shape, crate) => {
      const values = { ...shape, stage, world };
      return {
        id: grownId(name, stage, crate),
        definition,
        seed: crate + 1,
        values,
        // The page builds its houses on soil, on decks too.
        footing: 'soil' as const,
        describe: (built) => {
          const { lamps, rooms, shining } = describeGrown(built, values, 'soil');
          return { lamps, windows: [], stands: [], rooms, shining };
        },
      };
    }),
  ),
);
