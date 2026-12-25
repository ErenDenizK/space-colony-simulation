import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../objects/src/contract';
import { PartBin } from '../../objects/src/kit/shapes';
import { dress } from '../hall-parts/dress';
import { addEnd, LAMPS } from './ends';
import { addSpan } from './span';

const WARM = new Color(1, 0.76, 0.48);

/**
 * A covered way between two floating decks. One end turns on pins, the other rolls on a track, and
 * two rails run along both sides, one of them for children.
 */
export const definition: ObjectDefinition = {
  id: 'gangway',
  title: 'Gangway',
  radiusMeters: 9.6,
  heightMeters: 4.4,
  shots: {
    sixty: { position: [55, 5, 20], target: [0, 1.6, 0], fovDegrees: 24 },
    side: { position: [16, 2.2, 0], target: [0, 1.8, 0], fovDegrees: 62 },
    close: { position: [2.4, 1.75, 14], target: [0, 1.6, 6], fovDegrees: 50 },
    roller: { position: [6, 1.5, 6.6], target: [0.8, 1.4, 5], fovDegrees: 48 },
    pin: { position: [6, 1.2, -6.2], target: [0.8, 1.4, -5], fovDegrees: 48 },
    inside: { position: [0, 2.95, 7.4], target: [0, 2.3, -5], fovDegrees: 64 },
  },
  parameters: {
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.3 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness } = context;
    const { wear = 0.3, dust = 0, lit = 1 } = values;
    const parts = new PartBin();
    addSpan(parts);
    for (const side of [-1, 1] as const) addEnd(parts, footing, side);
    const root = dress(parts, context, {
      dust,
      wear,
      rooms: {},
      glows: { glow: [new Color(1, 0.8, 0.54), lit * (1 + 2 * nightness)] },
    });
    const lamps: Lamp[] = LAMPS.map((position) => ({
      position,
      target: position.clone().add(new Vector3(0, -2, 0)),
      halfAngle: 1.35,
      color: WARM,
      intensity: 4 * lit,
      sizeMeters: 0.3,
    }));
    return { root, lamps };
  },
};
