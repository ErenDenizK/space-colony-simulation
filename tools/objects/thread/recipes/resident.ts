/** People at home. `src/view/objects/people.ts` lists them, and gives each their colors. */

import { definition, DYED } from '../../../../objects/src/objects/resident/index';
import type { ColonyObject } from '../../../../objects/src/contract';
import { FINISH, type Finish } from '../../../../src/view/objects/model.ts';
import { RESIDENTS } from '../../../../src/view/objects/people.ts';
import type { Description, Recipe } from '../recipe.ts';

/** The lamps of the house light all of it. */
function describe({ root }: ColonyObject): Description {
  const names = root.children.map(({ name }) => name);
  const dyed: Record<string, Finish> = {};
  for (const name of DYED) if (names.includes(name)) dyed[name] = FINISH[name];
  return { lamps: [], rooms: Object.fromEntries(names.map((name) => [name, 0])), dyed };
}

export const recipes: Recipe[] = RESIDENTS.map((_, version) => ({
  id: `resident-${version}`,
  definition,
  seed: 1,
  values: { version, lit: 1 },
  footing: 'soil',
  fine: true,
  describe,
}));
