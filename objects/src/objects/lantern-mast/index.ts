import { Color, Vector3 } from 'three';
import type { ColonyObject, Lamp, ObjectDefinition } from '../../contract';
import { dressSea, type SeaPlace } from '../../kit/sea';
import { PartBin } from '../../kit/shapes';
import { addBeacon, BEACON_LIGHTS } from './beacon';
import { addLamp, LAMP_LIGHT } from './lamp';
import { LIGHT } from './lantern';

/** On a deck, spray comes over the edge. */
const WINDY: SeaPlace = { water: -2.2, windward: new Vector3(0.45, 0, 0.893), spray: 0.55 };

const variantOf = (value = 0): 0 | 1 => (value >= 0.5 ? 1 : 0);

const LIGHTS = [[LAMP_LIGHT], BEACON_LIGHTS] as const;

/** The light falls on the deck around the mast. */
const lampsOf = (variant: 0 | 1): Lamp[] =>
  LIGHTS[variant].map((at) => {
    const position = new Vector3(...at);
    return {
      position,
      target: position.clone().setY(0),
      halfAngle: 1.15,
      color: new Color(1, 0.72, 0.42),
      intensity: 1.4,
      sizeMeters: 0.16,
    };
  });

/**
 * Lamps on the deck of a raft. Variant 0 stands beside a bridge, with its light over the way toward +x.
 * Variant 1 is higher than a house, stands in an outer corner, and shows boats where home is. The sea
 * lies toward +z.
 */
export const definition: ObjectDefinition = {
  id: 'lantern-mast',
  title: 'Lantern mast',
  radiusMeters: 2,
  heightMeters: 6.2,
  atSea: { origin: 'deck' },
  shots: {
    close: { position: [1.7, 2.1, 2.6], target: [0.1, 1.45, 0], fovDegrees: 50 },
    lantern: { position: [1.1, 2.15, 1.1], target: [0.2, 2.4, 0], fovDegrees: 34 },
    foot: { position: [0.9, 1.4, -1.3], target: [0, 0.75, 0], fovDegrees: 46 },
    whole: { position: [5.2, 2.2, 7.4], target: [0, 3, 0], fovDegrees: 44 },
    head: { position: [1.7, 4.7, 2.2], target: [0, 5.4, 0.3], fovDegrees: 40 },
    base: { position: [1.6, 1.7, 1.9], target: [0, 0.75, -0.1], fovDegrees: 48 },
    forty: { position: [14, 5, 37], target: [0, 2.5, 0], fovDegrees: 20 },
  },
  parameters: { variant: { label: 'What', min: 0, max: 1, step: 1, initial: 0 } },
  build: (context, { variant }): ColonyObject => {
    const parts = new PartBin();
    const which = variantOf(variant);
    (which === 0 ? addLamp : addBeacon)(parts, WINDY);
    return { root: dressSea(parts, context, { flame: [LIGHT, 4] }), lamps: lampsOf(which) };
  },
};
