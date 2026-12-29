import { definition } from '../src/objects/raft-edge/index';
import { versionsAtSea } from './sea';

/** Fenders, a ladder, bollards, and a line with a ring, in this order. */
export const recipes = versionsAtSea(
  'raft-edge',
  definition,
  [0, 1, 2, 3].map((variant) => ({ variant })),
);
