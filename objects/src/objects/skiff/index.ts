import type { ObjectDefinition } from '../../contract';
import { shade } from '../../kit/palette';
import { dressSea, SEA } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { weedMesh } from '../weed-rack/kelp';
import { edgeAt } from './form';
import { mooring, sausage } from './gear';
import { mooringPost, v3 } from './hull';
import { OWNERS } from './owners';

const variantOf = (value = 0): number =>
  Math.max(0, Math.min(OWNERS.length - 1, Math.round(value)));

/**
 * The small boat in the lee of a raft, for each variant that of somebody else: a weed cutter, a diver
 * who mends hulls, a family, and one that belongs to all and is only kept for the day when another one
 * is lost. The bow is at +z, and the origin is the still water. Two lines lead to posts on the beam of
 * a raft, whose outer edge lies 0.95 m toward +x and 2.3 m up.
 */
export const definition: ObjectDefinition = {
  id: 'skiff',
  title: 'Skiff',
  radiusMeters: 2.6,
  heightMeters: 0.8,
  atSea: { origin: 'water' },
  shots: {
    close: { position: [-2.9, 1.9, 2.9], target: [0, 0.35, 0.05], fovDegrees: 42 },
    stern: { position: [-2.2, 1.6, -3.6], target: [0, 0.3, -0.1], fovDegrees: 42 },
    side: { position: [-6, 0.9, 0], target: [0, 0.35, 0], fovDegrees: 42 },
    above: { position: [2.0, 4.0, -0.4], target: [0, 0.2, 0], fovDegrees: 50 },
    inside: { position: [-0.9, 1.5, -1.9], target: [0.05, 0.2, 0.2], fovDegrees: 48 },
    detail: { position: [-1.7, 1.0, -0.2], target: [-0.45, 0.4, 0.2], fovDegrees: 40 },
    forty: { position: [-37, 7, 14], target: [0, 0.4, 0], fovDegrees: 14 },
  },
  parameters: {
    variant: { label: 'Whose', min: 0, max: OWNERS.length - 1, step: 1, initial: 0 },
  },
  build: (context, { variant }) => {
    const parts = new PartBin();
    const weed = new PartBin();
    OWNERS[variantOf(variant)]!(parts, weed, context.random);
    const [bow, stern] = [1.86, -2.199];
    mooringPost(parts, v3(0, edgeAt(bow) - 0.012, bow));
    mooringPost(parts, v3(0.34, 0.516, stern), 0.105, 0.0175);
    // Led far ahead and far astern, the lines let her rise and fall without leaving her place.
    mooring(parts, v3(0, edgeAt(bow) + 0.04, bow), 3.3, 0.42);
    mooring(parts, v3(0.34, 0.567, stern), -3.3, 0.4);
    const { random } = context;
    sausage(parts, { z: 0.98, length: 0.5, radius: 0.135, tone: shade(SEA.oldRope, 0.95) }, random);
    sausage(
      parts,
      { z: -1.12, length: 0.46, radius: 0.125, tone: shade(SEA.oldRope, 0.8) },
      random,
    );
    const root = dressSea(parts, context);
    const plants = weedMesh(weed, context);
    if (plants) root.add(plants);
    return { root };
  },
};
