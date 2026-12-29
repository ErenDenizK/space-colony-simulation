import { Mesh } from 'three';
import type { ColonyObject, Motion, ObjectDefinition, ParameterValues } from '../src/contract';
import { FIGURE_COUNT } from '../src/objects/living/figures';
import { definition } from '../src/objects/living/index';

/** Groups that take the colors of whoever is shown. */
const DYED = ['skin', 'hair', 'top', 'trousers'] as const;

/** The finishes of the page, handed in by the file there, because nothing here knows the page. */
type Finishes<T> = Readonly<Record<(typeof DYED)[number], T>>;

interface ResidentRecipe<T> {
  id: string;
  definition: ObjectDefinition;
  seed: number;
  values: ParameterValues;
  footing: 'soil';
  fine: true;
  motions: (built: ColonyObject) => Record<string, Motion>;
  describe: (built: ColonyObject) => {
    lamps: [];
    rooms: Record<string, number>;
    dyed: Record<string, T>;
  };
}

/**
 * The twenty people at home, under the names and numbers that they already have. A `Household` from
 * `src/body/life/life.ts` poses them live. Whoever has no place there holds still in `calm`.
 */
export const residents = <T>(finish: Finishes<T>): ResidentRecipe<T>[] =>
  Array.from({ length: FIGURE_COUNT }, (_, version) => ({
    id: `resident-${version}`,
    definition,
    seed: 1,
    values: { version, gravity: 3.7, stool: 0 },
    footing: 'soil',
    fine: true,
    motions: ({ update }) => ({ calm: { seconds: 1, loops: true, pose: () => update!(9) } }),
    describe: ({ root }) => {
      const names = root.children.filter((part) => part instanceof Mesh).map(({ name }) => name);
      return {
        lamps: [],
        rooms: Object.fromEntries(names.map((name) => [name, 0])),
        dyed: Object.fromEntries(
          DYED.filter((name) => names.includes(name)).map((name) => [name, finish[name]]),
        ),
      };
    },
  }));
