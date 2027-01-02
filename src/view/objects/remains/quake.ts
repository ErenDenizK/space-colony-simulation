/** A wall that a quake has split, and the heavy timber with which people hold it up until today. */

import type { Rgb } from '../../look.ts';
import type { Draw } from './kinds.ts';
import { IRON, SOOT, SUNK, beam, cast, painted, plate, tone } from './parts.ts';

const PLANK: Rgb = [0.25, 0.165, 0.095];
const OLD_PLANK: Rgb = [0.15, 0.105, 0.07];

/** How high and how far to the right the crack is at each corner, in meters. No two of its steps are alike. */
const CRACK = [
  [0, 0.17],
  [0.24, 0.07],
  [0.38, 0.11],
  [0.71, -0.08],
  [0.83, -0.02],
  [1.16, -0.1],
  [1.3, 0.04],
  [1.62, 0.01],
  [1.79, 0.15],
  [1.98, 0.12],
  [2.24, 0.27],
] as const;
/** How far one half has sunk, in meters. */
const DROP = 0.07;

export const quake: Draw = (shape, random) => {
  const back = -1;
  // The wall has broken from its foot to its top, and one half has sunk a little.
  CRACK.slice(1).forEach(([top, to], i) => {
    const [low, from] = CRACK[i]!;
    const [open, wider] = [low, top].map((y) => 0.02 + 0.032 * y);
    const isLast = i === CRACK.length - 2;
    // Each course ends somewhere else, as if it were toothed into the wall of the house.
    const [left, right] = [-1.5 + 0.13 * (i % 2), 1.38 + 0.12 * (i % 2)];
    cast(shape, random.between(0.72, 0.86));
    const foot = i === 0 ? -SUNK : low;
    plate(
      shape,
      [
        [left, foot],
        [from - open!, foot],
        [to - wider!, isLast ? top - 0.16 : top],
        [left + (isLast ? 0.3 : 0), top],
      ],
      back,
      back + 0.16,
    );
    const base = i === 0 ? -SUNK : low - DROP;
    plate(
      shape,
      [
        [from + open!, base],
        [right, base],
        [right - (isLast ? 0.55 : 0), top - DROP - (isLast ? 0.05 : 0)],
        [to + wider!, top - DROP],
      ],
      back,
      back + 0.19,
    );
  });
  painted(shape, SOOT, 0).box([0.08, -SUNK, back + 0.03], [0.6, SUNK + 2, 0.04], 0);
  painted(shape, IRON, 0.4);
  for (const [x, y] of [
    [0.02, 0.62],
    [0.1, 1.3],
    [0.17, 1.86],
  ] as const) {
    beam(
      shape,
      [x - 0.3, y, back + 0.235],
      [x + 0.32, y - 0.06, back + 0.235],
      [0.075, 0.03],
      [0, 1, 0],
    );
    for (const side of [-0.28, 0.3])
      shape.box([x + side, y - 0.1, back + 0.2], [0.07, 0.17, 0.09], 0);
  }
  // Each shore: a plate on the wall, a sole on the ground, two props, and a wedge that drives them tight.
  for (const x of [-1.05, 1.08]) {
    painted(shape, tone(PLANK, random.between(0.9, 1.1)));
    shape.box([x, -SUNK, back + 0.28], [0.26, 2.62, 0.12], 0.015);
    shape.box([x, -SUNK, 0.27], [0.36, SUNK + 0.1, 1.5], 0.02);
    painted(shape, tone(PLANK, 1.25));
    beam(shape, [x, -0.25, 1], [x, 2.12, back + 0.3], [0.17, 0.17]);
    beam(shape, [x, -0.25, 0.59], [x, 1.12, back + 0.3], [0.15, 0.15]);
    painted(shape, OLD_PLANK).box([x, 0.08, 0.93], [0.3, 0.2, 0.14], 0.02);
    for (const side of [-1, 1])
      beam(
        shape,
        [x + side * 0.115, 0.2, 0.05],
        [x + side * 0.115, 1.34, -0.42],
        [0.12, 0.04],
        [0, 0, 1],
      );
    painted(shape, IRON, 0.35);
    shape.bar([x, -SUNK, 1.03], [x, 0.42, 1.03], 0.03, 6);
  }
  painted(shape, tone(PLANK, 0.85));
  // A brace ties the two together.
  beam(shape, [-1.2, 0.3, 0.72], [1.24, 0.85, 0.32], [0.15, 0.05], [0, 1, 0]);
  // What fell down lies where it fell.
  cast(shape, 0.9).at(0.15, -0.06, 0.45, 0.5).box([0, 0, 0], [0.5, 0.34, 0.36], 0.05);
  cast(shape, 0.8).at(-0.38, -0.05, 0.62, -0.4).box([0, 0, 0], [0.27, 0.2, 0.24], 0.05);
  cast(shape, 1).at(0.52, -0.04, 0.8, 1.1).box([0, 0, 0], [0.2, 0.14, 0.17], 0.04);
  return { width: 3, depth: 2.1, height: 2.35 };
};
