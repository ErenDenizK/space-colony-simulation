/** Sizes of one bay of the breakwater. Its origin is the still water below its middle. */
import { type SeaPlace } from '../../kit/sea';
import { v3 } from '../raft-stand/pieces';

export const placeOf = (spray: number): SeaPlace => ({ water: 0, windward: v3(0, 0, 1), spray });

export const TANK = { y: -0.02, z: 0.85, radius: 0.52, half: 2.13 } as const;
/** The boom behind the net, and the floats that carry it. */
export const BOOM = { y: 0.335, z: -1.15, radius: 0.055, half: 2.27 } as const;
export const FLOAT = { radius: 0.3, y: -0.02, at: [-1.2, 1.2] } as const;
/** Bamboo that keeps the boom off the tank. */
export const SPAR = { at: [-1.9, 0, 1.9], radius: 0.042 } as const;
/** The net: half of its length, and where it begins and ends across. */
export const NET = { half: 2.0, front: 0.36, back: -0.83 } as const;
