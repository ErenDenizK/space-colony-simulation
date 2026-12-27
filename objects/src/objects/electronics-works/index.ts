import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../kit/hall/dress';
import { entrance } from '../../kit/hall/entrance';
import { withMotions } from '../../../../buildings/motion';
import { addAir } from './air';
import { addBack } from './back';
import { addCleanRoom, ROOM_LAMP } from './clean-room';
import { DOOR, SLIT } from './form';
import { addShell } from './shell';

const WHITE = new Color(0.94, 0.98, 1);
const PORCH = new Color(1, 0.86, 0.66);

/**
 * The cleanest house of the town. It stands on soft feet, breathes through five filters, and shows
 * its work through one long, narrow window.
 */
export const definition: ObjectDefinition = {
  id: 'electronics-works',
  title: 'Electronics works',
  radiusMeters: 9.3,
  heightMeters: 6,
  shots: {
    sixty: { position: [20, 5, 56], target: [0, 3, 0], fovDegrees: 24 },
    front: { position: [0, 2.3, 25], target: [0, 2.8, 0], fovDegrees: 42 },
    close: { position: [-1.6, 1.75, 9.6], target: [-1.2, 2.2, 2], fovDegrees: 52 },
    room: { position: [-2.4, 2.1, 6.4], target: [-2.2, 2.1, 0], fovDegrees: 56 },
    left: { position: [-14, 3, 10], target: [-2.5, 2.8, 0], fovDegrees: 44 },
    door: { position: [9.4, 1.8, 10], target: [6, 2.2, 1.5], fovDegrees: 46 },
    rear: { position: [11, 6, -14], target: [-0.5, 2.6, 0], fovDegrees: 42 },
    behind: { position: [-1.5, 2.1, -15.5], target: [-0.4, 2.7, -3], fovDegrees: 52 },
  },
  parameters: {
    people: { label: 'People', min: 0, max: 5, step: 1, initial: 4 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.1 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.25 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random } = context;
    const { people = 4, wear = 0.1, dust = 0.25, lit = 1 } = values;
    const parts = new PartBin();
    addShell(parts, footing);
    addAir(parts, footing);
    addBack(parts, footing);
    addCleanRoom(parts, people, random);
    const door = entrance(parts, {
      at: [DOOR.x, DOOR.front],
      depth: DOOR.depth,
      width: DOOR.width,
      bottom: DOOR.bottom,
      top: DOOR.top,
      floor: DOOR.floor,
      footing,
      way: 'steps',
      wayDepth: 0.95,
      free: ['right'],
      tool: 'pump',
    });

    const glow = lit * (1.7 + 2.6 * nightness);
    const room = {
      lamp: ROOM_LAMP,
      color: WHITE,
      intensity: lit * (1.75 - 0.3 * nightness),
      reach: 4.4,
      roughness: 0.6,
    };
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      rooms: {
        room,
        people: { ...room, roughness: 0.85 },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.28 * nightness * lit },
      },
      glows: {
        glow: [new Color(1, 0.88, 0.7), glow],
        shine: [new Color(0.95, 0.98, 1), glow],
        cyan: [new Color(0.12, 0.6, 1), glow * 0.35],
        ember: [new Color(1, 0.42, 0.14), glow * 0.6],
      },
    });

    const lamps: Lamp[] = [
      ...[-2.4, 2.0].map((x): Lamp => ({
        position: new Vector3(SLIT.x + x, 3.3, 1.2),
        target: new Vector3(SLIT.x + x, 0, 6.4),
        halfAngle: 1.05,
        color: WHITE,
        intensity: 6 * lit,
        sizeMeters: 0.3,
      })),
      {
        position: door.lamp,
        target: door.target,
        halfAngle: 1.2,
        color: PORCH,
        intensity: 1.3 * lit,
        sizeMeters: 0.2,
      },
    ];
    return withMotions({ root, lamps }, { door: door.leaf.motion });
  },
};
