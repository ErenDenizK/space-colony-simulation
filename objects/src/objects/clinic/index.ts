import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../kit/hall/dress';
import { entrance } from '../../kit/hall/entrance';
import { withMotions } from '../../../../buildings/motion';
import { addArrival, addBeacon } from './arrival';
import { addBack } from './back';
import { BAYS, BEACON, DOOR } from './form';
import { createGallery } from './gallery';
import { addGround } from './ground';
import { Shell } from './shell';
import { addWard, ROOM_LAMP } from './ward';

const DAY = new Color(1, 0.84, 0.64);
const AMBER = new Color(1, 0.62, 0.24);
const PORCH = new Color(1, 0.8, 0.55);

/**
 * A house like a stretcher: its skin is spanned between two long rails with handles at their ends.
 * One rail rises over the wide door and holds the lamp that says that help is here.
 */
export const definition: ObjectDefinition = {
  id: 'clinic',
  title: 'Clinic',
  radiusMeters: 11.5,
  heightMeters: 5.7,
  shots: {
    sixty: { position: [-20, 5, 56], target: [0.5, 2.8, 0], fovDegrees: 28 },
    front: { position: [0.5, 2.2, 30], target: [0.5, 2.6, 0], fovDegrees: 40 },
    close: { position: [-1.6, 1.75, 12.6], target: [-1.2, 1.9, 3], fovDegrees: 50 },
    room: { position: [-0.6, 1.75, 7.4], target: [-0.6, 1.5, 0], fovDegrees: 58 },
    door: { position: [-9.6, 1.8, 13], target: [-6.6, 2.5, 4], fovDegrees: 48 },
    right: { position: [18, 3.2, 14], target: [1, 2.2, 0], fovDegrees: 40 },
    rear: { position: [-14, 5, -18], target: [0, 1.8, 0], fovDegrees: 40 },
    behind: { position: [-2.5, 1.9, -17], target: [1.2, 2.2, -4], fovDegrees: 52 },
  },
  parameters: {
    beds: { label: 'Beds', min: 2, max: 3, step: 1, initial: 3 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.25 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.35 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random, surfaces } = context;
    const { beds = 3, dust = 0.35, wear = 0.25, lit = 1 } = values;
    const parts = new PartBin();
    const shell = new Shell();
    shell.addTo(parts, footing);
    addWard(parts, beds, random);
    addBeacon(parts);
    addArrival(parts, footing);
    addGround(parts, footing, random);
    addBack(parts, footing);
    const door = entrance(parts, {
      at: [DOOR.x, DOOR.front],
      depth: DOOR.depth,
      width: DOOR.width,
      bottom: DOOR.bottom,
      top: DOOR.top,
      floor: DOOR.floor,
      // Wide enough for a stretcher and one person beside it.
      door: { width: 1.62, height: 2.06 },
      footing,
      hood: 0.9,
      way: 'ramp',
      free: ['left'],
      wayDepth: 1.55,
    });

    const glow = lit * (1.6 + 2.6 * nightness);
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      rooms: {
        room: {
          lamp: ROOM_LAMP,
          color: DAY,
          intensity: lit * (1.7 - 0.35 * nightness),
          reach: 4.6,
        },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.3 * nightness * lit },
        halo: {
          lamp: BEACON.clone().setY(BEACON.y - 0.1),
          color: AMBER,
          intensity: lit * (0.5 + 0.6 * nightness),
        },
      },
      glows: {
        glow: [new Color(1, 0.84, 0.62), glow],
        shine: [new Color(1, 0.9, 0.74), glow],
        screen: [new Color(0.55, 1, 0.75), glow * 0.7],
        beacon: [new Color(1, 0.66, 0.26), lit * (2 + 3.4 * nightness)],
      },
    });
    const light = lit * (0.4 + 0.6 * nightness);
    root.add(shell.createSkylight(surfaces, light), createGallery(surfaces, light));

    const lamps: Lamp[] = [
      {
        position: BEACON.clone().setY(BEACON.y - 0.25),
        target: new Vector3(BEACON.x, 0, BEACON.z + 0.4),
        halfAngle: 1.15,
        color: AMBER,
        intensity: 5 * lit,
        sizeMeters: 0.5,
      },
      ...BAYS.map(({ x }): Lamp => ({
        position: new Vector3(x, 2.9, 1.2),
        target: new Vector3(x, 0, 8.6),
        halfAngle: 1.0,
        color: DAY,
        intensity: 4.5 * lit,
        sizeMeters: 0.3,
      })),
      {
        position: door.lamp,
        target: door.target,
        halfAngle: 1.2,
        color: PORCH,
        intensity: 1.2 * lit,
        sizeMeters: 0.2,
      },
    ];
    return withMotions({ root, lamps }, { door: door.leaf.motion });
  },
};
