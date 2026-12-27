import { definition } from '../src/objects/weed-rack/index';
import { versionsAtSea } from './sea';

/** Just hung and dripping, half dry, and nearly empty beside its sacks, in this order. */
export const recipes = versionsAtSea(
  'weed-rack',
  definition,
  [0, 1, 2].map((variant) => ({ variant })),
);
