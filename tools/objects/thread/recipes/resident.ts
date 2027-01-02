/**
 * People at home, in the order of `RESIDENTS` in `src/view/objects/people.ts`. Their bodies have
 * joints, which `src/view/indoors.ts` moves.
 */

import { residents } from '../../../../objects/recipes/resident';
import { FINISH } from '../../../../src/view/objects/model.ts';
import type { Recipe } from '../recipe.ts';

export const recipes: Recipe[] = residents(FINISH);
