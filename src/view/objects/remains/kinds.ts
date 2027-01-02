/** What can be left of something that a town has lived through, each told by other things. */

import type { RandomStream } from '../../../core/random.ts';
import type { Shape } from '../shape.ts';

export const REMAIN_KINDS = [
  'quake',
  'hunger',
  'illness',
  'flare',
  'fire',
  'storm',
  'emptied',
  'council',
  'death',
  'burned-stores',
] as const;
export type RemainKind = (typeof REMAIN_KINDS)[number];

/** The ground that any of them takes at most, in meters. Its back is the side of the wall. */
export const REMAIN_GROUND = { width: 3.4, depth: 2.2 } as const;

/** The room that a drawn thing takes, around its middle on the ground, in meters. */
export interface Extent {
  width: number;
  depth: number;
  height: number;
}

export type Draw = (shape: Shape, random: RandomStream) => Extent;
export type Drawings = Readonly<Record<RemainKind, Draw>>;
