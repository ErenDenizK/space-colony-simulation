import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PALETTE, shade } from '../../kit/palette';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../../../buildings/hall-parts/dress';
import { crateSolid } from '../../../../buildings/hall-parts/trim';
import { withMotions } from '../../../../buildings/motion';
import { addCare, addTap } from './care';
import { CLEAN, DIRTY, DOOR, SIGHT } from './form';
import { addMelter, MELT_LAMP } from './melter';
import { addGauge, addSight } from './sight';
import { addBoard, addLadder, addTank } from './tank';

const WARM = new Color(1, 0.72, 0.42);
const PORCH = new Color(1, 0.76, 0.48);
/** The band of a tank says from afar what is in it: water to drink, or water with sand in it. */
const BLUE = new Color(0x46728c);
/** The straps that carry the board behind, and the lit gauge above the crates. */
const BOARD = 1;
const GAUGE = 4;
const SILT = new Color(0x8d6748);
export const SIGHT_LAMP = new Vector3(SIGHT.x, SIGHT.y, SIGHT.front - 0.25);

/**
 * Dirty ice goes in on the left, clean water comes out on the right. The tanks wear coats of several
 * courses that are tied at the neck. A brown band stands for water that still has to settle, a blue
 * one for water to drink, and a window in front and a board behind show how much there is.
 */
export const definition: ObjectDefinition = {
  id: 'water-plant',
  title: 'Water plant',
  radiusMeters: 10.4,
  heightMeters: 7,
  shots: {
    sixty: { position: [-20, 4, 55], target: [0, 2.8, 0], fovDegrees: 26 },
    front: { position: [0, 2, 23], target: [0, 2.9, 0], fovDegrees: 46 },
    close: { position: [5.6, 1.75, 9.2], target: [3.2, 2.5, 0], fovDegrees: 52 },
    ice: { position: [-10.6, 1.9, 8.6], target: [-5.2, 1.3, 0], fovDegrees: 50 },
    tap: { position: [10.4, 1.7, 6.4], target: [6.6, 1.3, 0], fovDegrees: 50 },
    back: { position: [-4, 5, -20], target: [0, 2.6, 0], fovDegrees: 44 },
  },
  parameters: {
    level: { label: 'Water', min: 0.1, max: 1, step: 0.05, initial: 0.68 },
    ice: { label: 'Ice', min: 0, max: 1, step: 0.05, initial: 0.8 },
    cans: { label: 'Cans', min: 0, max: 6, step: 1, initial: 5 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.5 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random } = context;
    const { level = 0.68, ice = 0.8, cans = 5, wear = 0.4, dust = 0.5, lit = 1 } = values;
    const parts = new PartBin();
    const crate = crateSolid(
      [DOOR.x, (DOOR.bottom + DOOR.top) / 2 - 0.6],
      [DOOR.width + 0.1, DOOR.top - DOOR.bottom + 1.3],
      0.39,
      [DOOR.front - DOOR.depth, DOOR.front],
    );
    const sight = crateSolid(
      [SIGHT.x, SIGHT.y],
      [SIGHT.width + 0.1, SIGHT.height + 0.1],
      SIGHT.radius + 0.05,
      [SIGHT.back, SIGHT.front],
    );
    addTank(
      parts,
      footing,
      CLEAN,
      {
        color: PALETTE.canvas,
        sign: BLUE,
        against: [sight, crate],
        bags: [0.02, 0.14],
        mended: 2,
        boards: [BOARD, GAUGE],
      },
      random,
    );
    addTank(
      parts,
      footing,
      DIRTY,
      {
        color: shade(PALETTE.ballast, 1.08),
        sign: SILT,
        against: [crate],
        bags: [0.2],
        mended: -1,
      },
      random,
    );
    addLadder(parts, CLEAN, 0.7);
    addBoard(parts, CLEAN, BOARD / CLEAN.straps, level);
    addGauge(parts, CLEAN, GAUGE / CLEAN.straps, level);
    addSight(parts, CLEAN, level);
    addMelter(parts, ice, random);
    const door = addCare(parts, footing);
    const tap = addTap(parts, Math.round(cans));

    const glow = lit * (1 + 2 * nightness);
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      rooms: {
        sight: { lamp: SIGHT_LAMP, color: new Color(0.5, 0.85, 1), intensity: lit * 0.5 },
        melt: { lamp: MELT_LAMP, color: WARM, intensity: lit * (0.8 + 0.2 * nightness) },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.28 * nightness * lit },
      },
      glows: {
        water: [new Color(0.09, 0.4, 0.95), glow * 0.8],
        air: [new Color(0.5, 0.42, 0.3), glow * 0.35],
        warm: [new Color(1, 0.5, 0.2), glow * 0.7],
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
      {
        position: tap,
        target: tap.clone().add(new Vector3(0.1, -2, 0.5)),
        halfAngle: 1.1,
        color: PORCH,
        intensity: 3 * lit,
        sizeMeters: 0.25,
      },
    ];
    return withMotions({ root, lamps }, { door: door.leaf.motion });
  },
};
