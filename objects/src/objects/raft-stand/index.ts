import { Group } from 'three';
import type { ObjectDefinition } from '../../contract';
import { dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addFrame } from './frame';
import { addHawse, addSwinging } from './hawse';
import { FLOOR, PIVOT, RAIL } from './plan';
import { addWatch } from './watch';
import { addWinch } from './winch';

/** One long breath of the sea, in seconds. */
const BREATH = 11;

/**
 * The winch of the sea anchor, and the watch above it. A line goes down from here into deep water that
 * hardly moves, to a great cone of cloth, and so the wind does not carry the town out of the light.
 *
 * The origin is the deck of the raft below the post of its rail in the corner. +z leads out over the
 * water, and both foremost rails follow the edges of the raft.
 */
export const definition: ObjectDefinition = {
  id: 'raft-stand',
  title: 'Watch over the sea anchor',
  radiusMeters: 6,
  heightMeters: FLOOR + RAIL,
  atSea: { origin: 'edge' },
  shots: {
    close: { position: [5.6, 3.4, 6.4], target: [0.1, 1.5, -1.3], fovDegrees: 46 },
    eye: { position: [-1, FLOOR + 1.65, -2.9], target: [0.1, FLOOR + 0.95, 0.2], fovDegrees: 56 },
    seat: {
      position: [-1.2, FLOOR + 1.6, -0.9],
      target: [1.5, FLOOR + 0.45, -2.8],
      fovDegrees: 50,
    },
    winch: { position: [-3.6, 1.7, 0.6], target: [0, 1.0, -1.9], fovDegrees: 44 },
    brake: { position: [3.6, 1.7, -4.4], target: [0.4, 1.0, -2.2], fovDegrees: 44 },
    nose: { position: [2.3, 2.9, 3.2], target: [0.1, 2.0, 0.5], fovDegrees: 44 },
    water: { position: [-3.4, -1.2, 5.5], target: [0.4, 0.4, 0], fovDegrees: 50 },
    forty: { position: [16, 5, 36], target: [0, 1, -1], fovDegrees: 14 },
  },
  build: (context) => {
    const parts = new PartBin();
    addFrame(parts, context.random);
    addWinch(parts);
    addHawse(parts);
    addWatch(parts);
    const swinging = new PartBin();
    addSwinging(swinging, context.random);

    // Whatever swings is built in place, and turns around the ring that holds the tube.
    const swing = new Group();
    swing.name = 'swing';
    swing.position.copy(PIVOT);
    const inside = dressSea(swinging, context);
    inside.position.copy(PIVOT).negate();
    swing.add(inside);
    const root = dressSea(parts, context);
    root.add(swing);
    return {
      root,
      motions: {
        pull: {
          seconds: BREATH,
          loops: true,
          pose: (seconds) => {
            const turn = (seconds / BREATH) * Math.PI * 2;
            swing.rotation.z =
              0.02 * Math.sin(turn) + 0.008 * Math.sin(2 * turn + 1) - 0.008 * Math.sin(1);
            swing.rotation.x = 0.012 * Math.sin(turn + 0.8) - 0.012 * Math.sin(0.8);
          },
        },
      },
    };
  },
};
