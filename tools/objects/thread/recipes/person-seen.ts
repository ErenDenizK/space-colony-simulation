/** The look `seen` of people outside. See `src/view/figures.ts`. */

import { definition } from '../../../../objects/src/objects/person-looks/seen';
import { walkersOf } from '../walkers.ts';

export const recipes = walkersOf('seen', definition);
