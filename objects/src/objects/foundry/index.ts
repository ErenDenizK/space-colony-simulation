import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../kit/hall/dress';
import { entrance } from '../../kit/hall/entrance';
import { withMotions } from '../../../../buildings/motion';
import { addBack } from './back';
import { addFins } from './fins';
import { DOOR, FRONT, MOUTH } from './form';
import { addHearth, FIRE } from './hearth';
import { addHoist, addOre } from './hoist';
import { addTail } from './tail';
import { addTower } from './tower';
import { addGround, addStock } from './yard';

const FIRELIGHT = new Color(1, 0.42, 0.12);
const PORCH = new Color(1, 0.76, 0.48);

/**
 * Where ore becomes metal. It rides up on the left, melts in a crate that is heavier than all
 * others, and leaves on the right as plates on a rail. The heat goes out through a comb of pale
 * blades, because thin air carries nothing away.
 */
export const definition: ObjectDefinition = {
  id: 'foundry',
  title: 'Foundry',
  radiusMeters: 13.4,
  heightMeters: 10,
  shots: {
    sixty: { position: [-22, 4, 54], target: [0, 4, 0], fovDegrees: 30 },
    front: { position: [0, 2.2, 30], target: [0, 4.2, 0], fovDegrees: 46 },
    close: { position: [1.6, 1.75, 9.6], target: [-1.9, 2.7, 1], fovDegrees: 56 },
    fire: { position: [-1.2, 1.7, 6.2], target: [-1.8, 1.95, 0], fovDegrees: 56 },
    right: { position: [20, 3.4, 12], target: [3, 3.4, 0], fovDegrees: 46 },
    left: { position: [-19, 5, 13], target: [-4, 4, 0], fovDegrees: 46 },
    back: { position: [8, 6, -24], target: [0, 4, 0], fovDegrees: 44 },
    behind: { position: [-4.2, 2.1, -16], target: [-0.8, 3.4, -3], fovDegrees: 54 },
  },
  parameters: {
    ore: { label: 'Ore', min: 0, max: 1, step: 0.05, initial: 0.9 },
    stock: { label: 'Stock', min: 0, max: 1, step: 0.05, initial: 0.8 },
    ride: { label: 'Skip', min: 0, max: 1, step: 0.05, initial: 0.55 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.7 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.55 },
    lit: { label: 'Fire', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random } = context;
    const { ore = 0.9, stock = 0.8, ride = 0.55, wear = 0.7, dust = 0.55, lit = 1 } = values;
    const parts = new PartBin();
    addTower(parts, footing);
    addHearth(parts);
    addTail(parts);
    addFins(parts, 7);
    addHoist(parts, footing, ride, random);
    addOre(parts, footing, ore, random);
    addStock(parts, stock, random);
    addGround(parts, footing, random);
    addBack(parts, footing, random);
    const door = entrance(parts, {
      at: [DOOR.x, DOOR.front],
      depth: DOOR.depth,
      width: DOOR.width,
      bottom: DOOR.bottom,
      top: DOOR.top,
      footing,
      way: 'steps',
      wayDepth: 0.85,
    });
    const glow = lit * (1.4 + 2.6 * nightness);
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      // Slag is glass, and it was poured this morning.
      bare: { slag: 0.34 },
      rooms: {
        room: {
          lamp: FIRE,
          color: FIRELIGHT,
          intensity: lit * (2.6 + 0.8 * nightness),
          reach: 0.8,
        },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.28 * nightness * lit },
      },
      glows: {
        melt: [new Color(1, 0.74, 0.34), glow * 1.5],
        hot: [new Color(1, 0.4, 0.09), glow],
        ember: [new Color(0.72, 0.1, 0.02), glow * 0.8],
        glow: [new Color(1, 0.8, 0.56), glow],
      },
    });
    const lamps: Lamp[] = [
      {
        position: new Vector3(MOUTH.x + 0.1, 2.2, FRONT + 0.1),
        target: new Vector3(MOUTH.x + 0.2, 0.3, FRONT + 5),
        halfAngle: 1.2,
        color: FIRELIGHT,
        intensity: 22 * lit,
        sizeMeters: 1.2,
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
