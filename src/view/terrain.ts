/** The ground belongs to the core, so that the rules and the picture know the same land. */

import { Terrain as Ground } from '../core/land/terrain.ts';
import type { Look } from './look.ts';

export * from '../core/land/terrain.ts';
/** The ground of a planet together with all that the picture knows about its look. */
export const Terrain = Ground;
export type Terrain = Ground<Look>;
