import { definition } from '../src/objects/skiff/index';
import { versionsAtSea } from './sea';

/** Of a weed cutter, of a diver, of a family, and the one that is kept for spare, in this order. */
export const recipes = versionsAtSea(
  'skiff',
  definition,
  [0, 1, 2, 3].map((variant) => ({ variant })),
);
