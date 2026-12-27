import type { ObjectDefinition } from '../../contract';
import { atEdge, dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addBitts } from './bitts';
import { addFenders } from './fenders';
import { addLadder } from './ladder';
import { addLifeline } from './lifeline';

const VARIANTS = [addFenders, addLadder, addBitts, addLifeline] as const;
const variantOf = (value = 0): number => Math.max(0, Math.min(3, Math.round(value)));

/**
 * What people keep at the edge of a raft, one thing for each variant: a pair of fenders, a ladder down
 * to the water, a pair of bollards with a line made fast, and a line, a boat hook, and a ring for whoever
 * falls in. The origin is the deck at the outer edge of the beam. The ladder stands in a gate of the
 * rail, and the others in the middle between two posts.
 */
export const definition: ObjectDefinition = {
  id: 'raft-edge',
  title: 'Edge of a raft',
  radiusMeters: 2.2,
  heightMeters: 1.6,
  atSea: { origin: 'edge', isInGate: ({ variant }) => variantOf(variant) === 1 },
  shots: {
    close: { position: [2.1, 0.6, 3.4], target: [0, -0.5, 0], fovDegrees: 42 },
    deck: { position: [1.6, 1.65, -3.2], target: [0, 0.3, 0], fovDegrees: 46 },
    water: { position: [-2.6, -1.3, 4.2], target: [0, -0.7, 0], fovDegrees: 42 },
    fast: { position: [-1.0, 1.0, -0.9], target: [-0.45, 0.1, -0.1], fovDegrees: 34 },
    front: { position: [0, 0.2, 6], target: [0, -0.3, 0], fovDegrees: 40 },
    forty: { position: [14, 4, 37], target: [0, 0, 0], fovDegrees: 14 },
  },
  parameters: {
    variant: { label: 'What', min: 0, max: 3, step: 1, initial: 0 },
    spray: { label: 'Spray', min: 0, max: 1, step: 0.05, initial: 0.7 },
  },
  build: (context, { variant, spray = 0.7 }) => {
    const parts = new PartBin();
    VARIANTS[variantOf(variant)]!(parts, atEdge(spray), context.random);
    return { root: dressSea(parts, context) };
  },
};
