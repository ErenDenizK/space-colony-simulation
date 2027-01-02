/** The door that burned, upright in its frame, and sand that is always ready in front of it. */

import type { Rgb } from '../../look.ts';
import type { Point } from '../shape.ts';
import type { Draw } from './kinds.ts';
import {
  CHAR,
  IRON,
  PALE,
  RUST,
  SOOT,
  STEEL,
  SUNK,
  beam,
  cast,
  painted,
  plate,
  vessel,
} from './parts.ts';

const SAND: Rgb = [0.42, 0.29, 0.16];

export const fire: Draw = (shape, random) => {
  shape.at(0, 0, 0.25);
  cast(shape).box([0, -SUNK, -0.72], [1.7, SUNK + 0.2, 0.5], 0.05);
  // Burned away at the top, and through at one place.
  const [back, front] = [-0.78, -0.68];
  painted(shape, SOOT, 0.1);
  const half = 0.56;
  const tops = [1.62, 1.9, 2.14, 2.02, 2.22, 2.28];
  for (let i = 0; i < 5; i += 1) {
    const left = -half + (i * 2 * half) / 5;
    const right = left + (2 * half) / 5 - 0.025;
    plate(
      shape,
      [
        [left, 0.18],
        [right, 0.18],
        [right, tops[i + 1]! - 0.05],
        [(left + right) / 2, tops[i]! - random.between(0.02, 0.2)],
        [left, tops[i]!],
      ],
      back,
      front,
    );
  }
  painted(shape, CHAR, 0.1);
  plate(
    shape,
    [
      [-0.78, -SUNK],
      [-0.62, -SUNK],
      [-0.63, 1.2],
      [-0.7, 1.42],
      [-0.78, 1.3],
    ],
    back - 0.05,
    front + 0.05,
  );
  plate(
    shape,
    [
      [0.62, -SUNK],
      [0.78, -SUNK],
      [0.78, 2.3],
      [0.66, 2.36],
      [0.62, 2.2],
    ],
    back - 0.05,
    front + 0.05,
  );
  // The steel has stayed.
  painted(shape, RUST, 0.3);
  for (const y of [0.55, 1.25]) shape.box([0.14, y, front + 0.015], [0.86, 0.08, 0.04], 0.008);
  painted(shape, STEEL, 0.5).bar([-0.42, 0.95, front + 0.07], [-0.42, 1.2, front + 0.07], 0.028, 8);
  // Buckets with sand in a row, on a board.
  painted(shape, CHAR).box([0, 0.2, 0.25], [3.1, 0.07, 0.42], 0.01);
  for (const x of [-1.35, 0, 1.35]) shape.box([x, -SUNK, 0.25], [0.1, SUNK + 0.21, 0.36], 0.01);
  for (let i = 0; i < 6; i += 1) {
    const x = -1.3 + i * 0.52;
    painted(shape, RUST, 0.35);
    vessel(shape, [x, 0.27, 0.25], [0.13, 0.19], 0.34, SAND, 0.94, 0.28);
    painted(shape, IRON, 0.35);
    shape.cord(
      Array.from({ length: 9 }, (_, k): Point => {
        const turn = (k / 8) * Math.PI;
        return [
          x + 0.19 * Math.cos(turn),
          0.58 + 0.1 * Math.sin(turn),
          0.25 + 0.16 * Math.sin(turn),
        ];
      }),
      0.014,
      5,
    );
  }
  // Shovels lean on the frame's own rail.
  painted(shape, IRON)
    .bar([1.05, -SUNK, -0.72], [1.05, 1.15, -0.72], 0.035, 6)
    .bar([1.6, -SUNK, -0.72], [1.6, 1.15, -0.72], 0.035, 6)
    .bar([1.0, 1.12, -0.72], [1.65, 1.12, -0.72], 0.035, 6);
  for (const x of [1.18, 1.45]) {
    painted(shape, PALE).bar([x, 0.2, -0.45], [x, 1.55, -0.76], 0.026, 6);
    painted(shape, STEEL, 0.4);
    beam(shape, [x, -0.04, -0.395], [x, 0.3, -0.47], [0.23, 0.03]);
  }
  return { width: 3.3, depth: 1.45, height: 2.36 };
};
