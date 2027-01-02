/** Shelves that a fire bent, and in front of them, in order, all that could be saved. */

import type { Point } from '../shape.ts';
import type { Draw } from './kinds.ts';
import { IRON, LINEN, OCHER, PALE, RUST, SOOT, STEEL, SUNK, beam, painted } from './parts.ts';

export const burnedStores: Draw = (shape, random) => {
  shape.at(0, 0, 0.2);
  painted(shape, SOOT, 0.2);
  const z = -0.82;
  for (const x of [-1.55, -0.1, 1.5])
    for (const dz of [-0.17, 0.17]) {
      const bent = x > 1 ? -0.2 : 0.04;
      shape.cord(
        [
          [x, -SUNK, z + dz],
          [x, 0.9, z + dz],
          [x + bent * 0.4, 1.6, z + dz],
          [x + bent, 2.15, z + dz],
        ],
        0.035,
        6,
      );
    }
  // The higher, the hotter it was, and the more they sag.
  for (const [i, y] of [0.5, 1.05, 1.6, 2.05].entries()) {
    const sag = [0, 0.02, 0.13, 0.26][i]!;
    for (const [from, to] of [
      [-1.55, -0.1],
      [-0.1, i > 2 ? 0.95 : 1.47],
    ] as const)
      for (let part = 0; part < 4; part += 1) {
        const at = (k: number): Point => {
          const fallen = i > 2 && to > 0.5 ? 0.55 * (k / 4) : 0;
          return [from + ((to - from) * k) / 4, y - sag * Math.sin((Math.PI * k) / 4) - fallen, z];
        };
        beam(shape, at(part), at(part + 1), [0.42, 0.045], [0, 0, 1]);
      }
    if (i > 1) continue;
    for (const x of [-1.2, -0.75, 0.35, 0.95]) {
      const [w, h] = [random.between(0.24, 0.4), random.between(0.12, 0.34)];
      shape.box([x, y, z], [w, h, 0.28], 0.06);
    }
  }
  // A table that slopes toward the street, with a cloth and three rows on it.
  const [near, far] = [0.62, -0.18];
  const top = (x: number, share: number, over = 0): Point => [
    x,
    0.5 + 0.36 * share + over,
    near + (far - near) * share,
  ];
  painted(shape, PALE);
  for (const x of [-1.35, 1.35])
    for (const share of [0.08, 0.92]) {
      const [, y, at] = top(x, share);
      shape.bar([x, -SUNK, at], [x, y, at], 0.035, 6);
    }
  beam(shape, top(0, 0), top(0, 1), [3, 0.05]);
  painted(shape, LINEN, 0.05);
  beam(shape, top(0, 0.04, 0.035), top(0, 0.96, 0.035), [2.8, 0.02]);
  /** A disk that lies on the table. */
  const disk = (x: number, share: number, radius: number, thick: number): void => {
    const [, y, at] = top(x, share, 0.045);
    shape.bar([x, y, at], [x, y + thick * 0.91, at + thick * 0.41], radius, 12);
  };
  for (let i = 0; i < 6; i += 1) {
    const radius = 0.17 - 0.019 * i;
    painted(shape, i === 2 ? RUST : IRON, 0.5);
    disk(-1.15 + i * 0.46, 0.76, radius, 0.07);
    painted(shape, STEEL, 0.5);
    disk(-1.15 + i * 0.46, 0.76, radius * 0.42, 0.12);
  }
  for (let i = 0; i < 9; i += 1) {
    const x = -1.2 + i * 0.3;
    painted(shape, i === 5 ? OCHER : IRON, 0.5);
    shape.bar(top(x, 0.1, 0.075), top(x, 0.47 - 0.025 * i, 0.075), 0.045, 8);
  }
  return { width: 3.3, depth: 1.65, height: 2.2 };
};
