import { definition } from '../src/objects/raft-link/index';
import { versionsAtSea } from './sea';

/** Three whole bridges of different age, and the broken one. */
export const recipes = versionsAtSea(
  'raft-link',
  definition,
  [0, 1, 2, 3].map((variant) => ({ variant })),
);
