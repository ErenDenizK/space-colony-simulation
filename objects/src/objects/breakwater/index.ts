import { Group } from 'three';
import type { ColonyObject, ObjectDefinition } from '../../contract';
import { dressSea } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addBay, BAYS } from './bay';
import { placeOf } from './plan';

/** From one wave to the next, in seconds, and how much later each bay feels it, as an angle. */
const WAVE = { seconds: 7, later: 0.35, roll: 0.05, heave: 0.05 };

/**
 * A floating bar that takes the edge off the waves before they work the joints between the rafts. Three
 * bays hang together like links, because one stiff bar would break. In each, an old tank of the ship
 * meets the wave, a net full of weed wears it out, and a boom on cast floats keeps the net spread.
 *
 * The origin is the still water below its middle. Waves come from +z, and its length lies along x.
 */
export const definition: ObjectDefinition = {
  id: 'breakwater',
  title: 'Breakwater',
  radiusMeters: 7.4,
  heightMeters: 1,
  atSea: { origin: 'water' },
  parameters: {
    variant: { label: 'Worn', min: 0, max: 1, step: 1, initial: 0 },
    spray: { label: 'Spray', min: 0, max: 1, step: 0.05, initial: 0.9 },
  },
  shots: {
    close: { position: [6.2, 3.6, 7.6], target: [0.6, 0, 0], fovDegrees: 46 },
    deck: { position: [2.5, 4.2, -8], target: [0.4, 0, 0], fovDegrees: 60 },
    float: { position: [3.6, 1.6, -4], target: [1.2, 0.1, -0.6], fovDegrees: 46 },
    joint: { position: [3.6, 1.3, 3.2], target: [2.3, 0.1, 0.5], fovDegrees: 44 },
    end: { position: [-10, 1.2, 3], target: [-5, 0.1, 0], fovDegrees: 44 },
    forty: { position: [14, 6, 38], target: [0, 0, 0], fovDegrees: 24 },
  },
  build: (context, { variant = 0, spray = 0.9 }): ColonyObject => {
    const root = new Group();
    const place = placeOf(spray);
    const bays = BAYS.map((x, i) => {
      const parts = new PartBin();
      addBay(parts, { bay: i, isWorn: Math.round(variant) === 1, place }, context.random);
      const bay = dressSea(parts, context);
      bay.name = `bay-${i}`;
      bay.position.x = x;
      root.add(bay);
      return bay;
    });
    return {
      root,
      motions: {
        ride: {
          seconds: WAVE.seconds,
          loops: true,
          pose: (seconds) => {
            bays.forEach((bay, i) => {
              // The waves come a little from one side.
              const turn = (seconds / WAVE.seconds) * Math.PI * 2 - i * WAVE.later;
              bay.rotation.x = WAVE.roll * Math.sin(turn);
              bay.position.y = WAVE.heave * Math.sin(turn + 0.9);
            });
          },
        },
      },
    };
  },
};
