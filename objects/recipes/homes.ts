import type { Footing, ObjectDefinition, ParameterValues, ColonyObject } from '../src/contract';
import type { HomeDescription, HomeModule } from '../src/homes/description';
import { homeVersions, type BuiltWay } from '../src/homes/versions';

/** The shape of `Recipe` in `tools/objects/thread/recipe.ts`, as far as a home needs it. */
export interface HomeRecipe {
  id: string;
  definition: ObjectDefinition;
  seed: number;
  values: ParameterValues;
  footing: Footing;
  describe: (built: ColonyObject) => Omit<HomeDescription, 'door'>;
}

/** All versions of one way to build. Each way has a file of its own, so that it is made alone. */
export const recipesFor = (way: BuiltWay, { definition, describeHome }: HomeModule): HomeRecipe[] =>
  homeVersions()
    .filter((version) => version.way === way)
    .map(({ id, values, footing, seed }) => ({
      id,
      definition,
      seed,
      values,
      footing,
      describe: (built) => {
        // The page asks for more than a point where a door is, so it finds that one by itself.
        const { door: _door, ...rest } = describeHome(built, values, footing);
        return rest;
      },
    }));
