import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../kit/hall/dress';
import { entrance } from '../../kit/hall/entrance';
import { withMotions } from '../../../../buildings/motion';
import { addBack } from './back';
import { addCrane } from './crane';
import { DOOR, MOUTH } from './form';
import { addGround } from './ground';
import { addShell, createTransom } from './shell';
import { addShop, ROOM_LAMP } from './shop';
import { addYard } from './yard';

const WARM = new Color(1, 0.73, 0.44);
const PORCH = new Color(1, 0.76, 0.48);

/**
 * A hall that stands open like a raised lid. A rail runs out of its mouth, and what is broken goes
 * in on it and comes out again whole.
 */
export const definition: ObjectDefinition = {
  id: 'workshop',
  title: 'Workshop',
  radiusMeters: 12.8,
  heightMeters: 8.1,
  shots: {
    sixty: { position: [-24, 5, 52], target: [0, 3.6, 0], fovDegrees: 30 },
    front: { position: [0, 2.2, 31], target: [0, 3.4, 0], fovDegrees: 44 },
    close: { position: [3.4, 1.8, 13.5], target: [-0.7, 2.7, 2], fovDegrees: 52 },
    room: { position: [-0.4, 1.8, 8.4], target: [-0.6, 2.1, -1], fovDegrees: 60 },
    rack: { position: [-6.6, 1.8, 9.6], target: [-9.3, 1.6, 1], fovDegrees: 48 },
    right: { position: [17, 3.4, 13], target: [2.5, 3, 0], fovDegrees: 44 },
    back: { position: [3, 2.4, -20], target: [-0.5, 2.4, 0], fovDegrees: 44 },
    rear: { position: [-15, 6, -17], target: [-1, 2.6, 0], fovDegrees: 40 },
    behind: { position: [-1.2, 1.9, -17], target: [-0.6, 2.3, -5], fovDegrees: 48 },
  },
  parameters: {
    stock: { label: 'Stock', min: 0, max: 1, step: 0.05, initial: 0.8 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.65 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.55 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random, surfaces } = context;
    const { stock = 0.8, wear = 0.65, dust = 0.55, lit = 1 } = values;
    const parts = new PartBin();
    addShell(parts);
    addCrane(parts);
    addShop(parts, random);
    addYard(parts, footing, stock, random);
    addGround(parts, footing, random);
    addBack(parts, footing);
    const door = entrance(parts, {
      at: [DOOR.x, DOOR.front],
      depth: DOOR.depth,
      width: DOOR.width,
      bottom: DOOR.bottom,
      top: DOOR.top,
      footing,
      way: 'steps',
      free: ['right'],
      tool: 'bottles',
      wayDepth: 0.85,
    });

    const glow = lit * (1.6 + 3 * nightness);
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      rooms: {
        room: {
          lamp: ROOM_LAMP,
          color: WARM,
          intensity: lit * (1.35 + 0.25 * nightness),
          reach: 2.6,
        },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.28 * nightness * lit },
      },
      glows: { glow: [new Color(1, 0.8, 0.56), glow], shine: [new Color(1, 0.84, 0.6), glow] },
    });
    root.add(createTransom(surfaces, lit * (0.3 + 0.7 * nightness)));

    const lamps: Lamp[] = [
      {
        // Just inside the gate, where neither the rover nor the lintel is in its way.
        position: new Vector3(MOUTH.x - 1.4, 4.35, MOUTH.z - 0.35),
        target: new Vector3(MOUTH.x - 1, 0, 11),
        halfAngle: 1.2,
        color: WARM,
        intensity: 24 * lit,
        sizeMeters: 0.9,
      },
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
