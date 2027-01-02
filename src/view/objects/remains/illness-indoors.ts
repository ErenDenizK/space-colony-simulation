/** What an illness left where nobody lies outside: the whole sickroom, carried out through the lock. */

import type { Rgb } from '../../look.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import {
  block,
  curtain,
  drip,
  IRON,
  LINEN,
  painted,
  pose,
  rod,
  STEEL,
  SUNK,
  TEAL,
  tone,
  type Pose,
} from './parts.ts';

const WHITE: Rgb = [0.62, 0.63, 0.6];
const TICKING: Rgb = [0.46, 0.42, 0.34];
const STAIN: Rgb = [0.13, 0.065, 0.035];
const FEVER: Rgb = [0.5, 0.03, 0.02];
/** Half the width and half the length of a bed, in meters. */
const [HALF_WIDE, HALF_LONG] = [0.37, 0.96];

/** A bare bed that stands on its foot end, with its legs to the wall and its head up. */
function bed(shape: Shape, own: Pose): void {
  painted(shape, WHITE, 0.45);
  for (const side of [-1, 1])
    rod(
      shape,
      own,
      [side * HALF_WIDE, -HALF_LONG - SUNK, 0],
      [side * HALF_WIDE, HALF_LONG, 0],
      0.028,
    );
  for (const end of [-1, 1]) {
    const [y, high] = [end * HALF_LONG, end > 0 ? 0.42 : 0.24];
    for (const side of [-1, 1])
      rod(shape, own, [side * HALF_WIDE, y, -0.24], [side * HALF_WIDE, y, high], 0.028);
    for (const z of [0, high]) rod(shape, own, [-HALF_WIDE, y, z], [HALF_WIDE, y, z], 0.026);
    for (const side of [-0.13, 0.13]) rod(shape, own, [side, y, 0], [side, y, high], 0.016, 4);
  }
  painted(shape, STEEL, 0.4);
  for (let i = 0; i < 7; i += 1) {
    const y = ((i + 0.5) / 3.5 - 1) * HALF_LONG;
    rod(shape, own, [-HALF_WIDE, y, 0], [HALF_WIDE, y, 0], 0.012, 3);
  }
}

/** The chart that hung at a bed. Its red line is a fever that went up, and did not come down. */
function chart(shape: Shape, own: Pose): void {
  painted(shape, IRON);
  block(shape, own, [0, 0, 0], [0.34, 0.42, 0.02]);
  painted(shape, tone(LINEN, 1.3));
  block(shape, own, [0, -0.01, 0.014], [0.3, 0.36, 0.012]);
  painted(shape, FEVER);
  const line = [
    [-0.13, -0.12],
    [-0.07, 0],
    [-0.03, -0.05],
    [0.04, 0.09],
    [0.08, 0.04],
    [0.13, 0.13],
  ] as const;
  shape.cord(
    line.map(([x, y]) => own([x, y, 0.024])),
    0.011,
    4,
  );
}

/** A mattress, rolled up and tied, with its end to the street. */
function mattress(shape: Shape, [x, y, z]: Point, light: number): void {
  const [radius, front] = [0.2, z + 0.72];
  painted(shape, tone(TICKING, light), 0.05).bar([x, y, z], [x, y, front], radius, 12);
  painted(shape, STAIN, 0.05);
  for (const [at, wide] of [
    [0.1, 0.16],
    [0.5, 0.06],
  ] as const)
    shape.bar([x, y, z + at], [x, y, z + at + wide], radius + 0.005, 12);
  const spiral = Array.from({ length: 13 }, (_, i): Point => {
    const [turn, out] = [i * 1.05, 0.02 + 0.013 * i];
    return [x + out * Math.sin(turn), y + out * Math.cos(turn), front + 0.004];
  });
  shape.cord(spiral, 0.011, 3);
}

/** The screen that stood between two beds, folded up until it just stands. */
function screen(shape: Shape, at: Point): void {
  const [wide, high] = [0.5, 1.62];
  for (const [i, turn] of [0.5, -0.5].entries()) {
    const middle = (i - 0.5) * wide * Math.cos(turn);
    shape.at(at[0] + middle, at[1], at[2], turn);
    painted(shape, WHITE, 0.45);
    for (const side of [-1, 1])
      shape.bar([(side * wide) / 2, -SUNK, 0], [(side * wide) / 2, high, 0], 0.02, 6);
    for (const y of [0.22, high]) shape.bar([-wide / 2, y, 0], [wide / 2, y, 0], 0.016, 5);
    curtain(shape, [0.03 - wide / 2, high - 0.02, 0], wide / 2 - 0.03, high - 0.28);
  }
  shape.at(0, 0, 0);
}

export const illnessIndoors: Draw = (shape) => {
  // No two lean alike, as they were carried out in a hurry.
  for (const [x, roll, lean] of [
    [-1.18, -0.04, -0.2],
    [-0.37, 0.05, -0.24],
    [0.42, -0.05, -0.18],
    [1.2, 0.03, -0.23],
  ] as const) {
    const own = pose([x, 0.94, -0.62], 0, lean, roll);
    bed(shape, own);
    chart(shape, (p) => own([p[0], p[1] + 0.3, p[2] + 0.04]));
  }
  screen(shape, [-1.14, 0, 0.3]);
  for (const [x, y, light] of [
    [0.72, 0.18, 1],
    [1.14, 0.18, 0.8],
    [0.93, 0.54, 1.15],
  ] as const)
    mattress(shape, [x, y, 0.2], light);
  // The two stands lean on each other, and nobody took the bottles off.
  drip(shape, pose([-0.42, 0, 0.42], 0.2, 0, -0.1));
  drip(shape, pose([0.14, 0, 0.34], -0.2, 0, 0.12));
  // Basins that stood beside the beds, one in the other.
  for (let i = 0; i < 4; i += 1) {
    painted(shape, i % 2 ? TEAL : WHITE, 0.5);
    const at: Point = [-0.12, -0.02 + i * 0.07, 0.84];
    shape.lathe(
      [
        [0, 0],
        [0.12, 0],
        [0.2, 0.13],
        [0.215, 0.13],
        [0.185, 0.12],
        [0.11, 0.02],
        [0, 0.02],
      ],
      10,
      at,
    );
  }
  return { width: 3.3, depth: 2.15, height: 2 };
};
