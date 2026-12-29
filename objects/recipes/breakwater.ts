import { definition } from '../src/objects/breakwater/index';
import { versionsAtSea } from './sea';

/** A sound length, and one that has lost a float. Along a row they take turns. */
export const recipes = versionsAtSea('breakwater', definition, [{ variant: 0 }, { variant: 1 }]);
