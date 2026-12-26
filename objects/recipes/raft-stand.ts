import { definition } from '../src/objects/raft-stand/index';
import { versionsAtSea } from './sea';

/** The visitor's eye is on it, so its first mesh is finer. */
export const recipes = versionsAtSea('raft-stand', definition, [{}]).map((recipe) => ({
  ...recipe,
  fine: true,
}));
