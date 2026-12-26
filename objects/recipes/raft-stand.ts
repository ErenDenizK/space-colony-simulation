import { definition } from '../src/objects/raft-stand/index';
import { versionsAtSea } from './sea';

/** There is only one, because the town has only one sea anchor. */
export const recipes = versionsAtSea('raft-stand', definition, [{}]);
