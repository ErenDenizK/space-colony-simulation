import * as home from '../../../../objects/src/objects/home-coil/index';
import { homeRecipes } from '../homes.ts';

/**
 * The third plan of the coil that fills the towns of Mars: a long house, so that a street has three
 * outlines and not two. It has a file of its own because a change to the list of all homes would make
 * each of them again.
 */
const like = homeRecipes('coil', home).find(
  ({ id }) => id === 'home-coil-landed-frozen-light-0',
)!;

export const recipes = [
  {
    ...like,
    id: 'home-coil-landed-frozen-light-2',
    seed: 41,
    values: { ...like.values, shape: 2 },
  },
];
