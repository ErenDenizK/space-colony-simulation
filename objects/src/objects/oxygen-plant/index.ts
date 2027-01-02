import { Color } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../kit/hall/dress';
import { entrance } from '../../kit/hall/entrance';
import { roofPad } from '../../kit/hall/pad';
import { withMotions } from '../../../../buildings/motion';
import { addBall } from './balls';
import { addCells, CELL_LAMPS, WATER } from './cells';
import { BALLS, DOOR } from './form';
import { addBottles, addPipes } from './pipes';
import { addSides } from './sides';

const CLEAR = new Color(1, 0.9, 0.74);
const PORCH = new Color(1, 0.76, 0.48);

/**
 * Splits water. Bubbles rise in a row of columns behind one long window, and what they bring fills
 * three balls that came here folded and are tied down.
 */
export const definition: ObjectDefinition = {
  id: 'oxygen-plant',
  title: 'Oxygen plant',
  radiusMeters: 8.4,
  heightMeters: 6.8,
  shots: {
    sixty: { position: [-20, 4, 55], target: [0, 2.6, 0], fovDegrees: 22 },
    front: { position: [0, 2, 20], target: [0, 2.6, 0], fovDegrees: 44 },
    close: { position: [-0.6, 1.75, 9.8], target: [-2.4, 2.1, 1], fovDegrees: 50 },
    right: { position: [11, 2.2, 10], target: [2.5, 2, 0], fovDegrees: 46 },
    tie: { position: [-9.8, 1.9, 2.6], target: [-4.6, 1.9, -2.6], fovDegrees: 50 },
    left: { position: [-12.5, 2.2, 3.4], target: [-5, 1.7, 1.6], fovDegrees: 44 },
    back: { position: [-5, 5, -18], target: [0, 2.4, 0], fovDegrees: 40 },
  },
  parameters: {
    fill: { label: 'Oxygen', min: 0, max: 3, step: 0.1, initial: 2.4 },
    bottles: { label: 'Bottles', min: 0, max: 8, step: 1, initial: 7 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.35 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.45 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random } = context;
    const { fill = 2.4, bottles = 7, wear = 0.35, dust = 0.45, lit = 1 } = values;
    const parts = new PartBin();
    BALLS.xs.forEach((_, i) =>
      addBall(parts, footing, i, Math.min(1, Math.max(0, fill - i)), random),
    );
    addCells(parts, footing, random);
    addPipes(parts, footing);
    addBottles(parts, footing, Math.round(bottles));
    addSides(parts, footing, Math.min(1, Math.max(0, fill - 2)));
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
    // Cloth on its roof and far down its sides, because this is where people stay longest.
    const middle = (DOOR.top + DOOR.bottom) / 2;
    roofPad(parts, {
      space: (x, y, z) => door.space(x, y + middle, z - DOOR.depth / 2),
      width: DOOR.width,
      height: DOOR.top - DOOR.bottom,
      radius: 0.34,
      from: -DOOR.depth / 2 + 0.12,
      to: DOOR.depth / 2 - 0.2,
      straps: 3,
      drop: 1.35,
    });
    const glow = lit * (1.2 + 2 * nightness);
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      rooms: {
        room: {
          lamp: CELL_LAMPS[1]!,
          color: CLEAR,
          intensity: lit * (0.9 + 0.1 * nightness),
          reach: 1.7,
        },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.28 * nightness * lit },
      },
      glows: {
        cells: [WATER, glow * 0.7],
        bubbles: [new Color(0.9, 1, 1), glow],
        glow: [new Color(1, 0.8, 0.56), glow],
      },
    });
    const lamps: Lamp[] = [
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
