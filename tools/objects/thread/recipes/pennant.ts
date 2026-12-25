/** A streamer in the wind. Eight moments of one wave make it fly, and one hangs without wind. */

import { definition, MOMENTS } from '../../../../buildings/pennant/index';
import type { Recipe } from '../recipe.ts';

const make = (id: string, lift: number, moment: number): Recipe => ({
  id,
  definition,
  seed: 1,
  values: { lift, moment, wear: 0.4, dust: 0.3 },
  footing: 'soil',
  describe: () => ({ lamps: [] }),
});

export const recipes: Recipe[] = [
  ...Array.from({ length: MOMENTS }, (_, moment) => make(`pennant-${moment}`, 0.75, moment)),
  make('pennant-calm', 0, 0),
];
