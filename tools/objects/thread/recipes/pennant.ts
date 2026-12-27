/** A streamer that flies in the wind, and one that hangs without it. */

import { definition } from '../../../../buildings/pennant/index';
import type { Recipe } from '../recipe.ts';

const make = (id: string, lift: number): Recipe => ({
  id,
  definition,
  seed: 1,
  values: { lift, moment: 0, wear: 0.4, dust: 0.3 },
  footing: 'soil',
  describe: () => ({ lamps: [] }),
});

export const recipes: Recipe[] = [make('pennant', 0.75), make('pennant-calm', 0)];
