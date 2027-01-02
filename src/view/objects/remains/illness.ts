/** What an illness left: beds for many that stay made, in the open air, and masks that were washed again. */

import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import { CLOTH, IRON, LINEN, SUNK, TEAL, along, painted, sheet, tone, vessel } from './parts.ts';

/** How many masks hang on the line, and how large they are, in meters. */
const MASKS = { count: 5, width: 0.33, height: 0.23 };

/** Masks of gauze on a line between two posts. Their loops stand out, so that nobody takes them for laundry. */
function masks(shape: Shape, from: Point, to: Point): void {
  const line = (u: number): Point => [
    along(from[0], to[0], u),
    along(from[1], to[1], u) - 0.1 * Math.sin(u * Math.PI),
    along(from[2], to[2], u),
  ];
  painted(shape, tone(CLOTH, 0.7)).cord(
    Array.from({ length: 13 }, (_, i) => line(i / 12)),
    0.012,
    5,
  );
  const { count, width, height } = MASKS;
  for (let i = 0; i < count; i += 1) {
    const [x, y, z] = line((i + 0.5) / count);
    const top = y - 0.01;
    painted(shape, tone(LINEN, 1.25), 0.05);
    sheet(shape, [6, 9], (u, v) => {
      // It is pleated across, and wider in the middle than at its edges.
      const bulge = 0.07 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      const pleat = 0.012 * Math.sin(v * 6 * Math.PI);
      const chin = 0.05 * Math.sin(u * Math.PI) * (1 - v);
      return [x + (u - 0.5) * width, top - height * (1 - v) - chin, z + bulge + pleat];
    });
    for (const side of [-1, 1]) {
      const loop = Array.from({ length: 9 }, (_, k): Point => {
        const turn = (k / 8) * Math.PI;
        const out = width / 2 - 0.01 + 0.115 * Math.sin(turn) ** 0.7;
        return [x + side * out, top - height / 2 + (height / 2 - 0.02) * Math.cos(turn), z];
      });
      shape.cord(loop, 0.011, 4);
    }
  }
}

export const illness: Draw = (shape) => {
  for (const x of [-1.24, -0.38, 0.48]) {
    painted(shape, IRON);
    for (const dx of [-0.3, 0.3])
      for (const z of [-0.95, 0.8])
        shape.bar([x + dx, -SUNK, z], [x + dx, z < 0 ? 0.82 : 0.4, z], 0.026, 6);
    shape.bar([x - 0.3, 0.8, -0.95], [x + 0.3, 0.8, -0.95], 0.026, 6);
    shape.box([x, 0.26, -0.08], [0.68, 0.06, 1.8], 0.01);
    painted(shape, CLOTH, 0.05).box([x, 0.32, -0.08], [0.66, 0.13, 1.74], 0.045);
    painted(shape, LINEN, 0.05).box([x, 0.45, -0.72], [0.5, 0.12, 0.32], 0.05);
    shape.box([x, 0.45, 0.5], [0.54, 0.075, 0.42], 0.03);
  }
  // The cloth hangs a little between its poles.
  painted(shape, IRON);
  const poles = [-1.66, 1.66];
  for (const x of poles) {
    shape.bar([x, -SUNK, -0.98], [x, 2.38, -0.98], 0.035, 8);
    shape.bar([x, -SUNK, 0.55], [x, 2.05, 0.55], 0.035, 8);
  }
  painted(shape, CLOTH, 0.05);
  const roof = (i: number, j: number, lift: number): Point => [
    -1.68 + (3.36 * i) / 8,
    2.36 - 0.33 * (j / 3) - 0.16 * Math.sin((Math.PI * i) / 8) + lift,
    -1.0 + (1.62 * j) / 3,
  ];
  for (let i = 0; i < 8; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const points = [roof(i, j, 0), roof(i, j + 1, 0), roof(i + 1, j + 1, 0), roof(i + 1, j, 0)];
      shape.face(points).face(points.toReversed().map(([x, y, z]): Point => [x, y - 0.03, z]));
    }
    const hem = [roof(i, 3, 0), roof(i, 3, -0.17), roof(i + 1, 3, -0.17), roof(i + 1, 3, 0)];
    shape.face(hem).face(hem.toReversed());
  }
  masks(shape, [-1.66, 1.68, 0.61], [1.66, 1.68, 0.61]);
  // Where everybody washed before they went in, and after.
  painted(shape, IRON);
  for (const [dx, dz] of [
    [-0.2, 0.17],
    [0.2, 0.17],
    [0, -0.22],
  ] as const)
    shape.bar([1.22 + dx, -SUNK, 0.3 + dz], [1.22 + dx * 0.9, 0.86, 0.3 + dz * 0.9], 0.024, 6);
  painted(shape, LINEN, 0.5);
  vessel(shape, [1.22, 0.8, 0.3], [0.17, 0.29], 0.17, [0.05, 0.08, 0.09], 0.6);
  painted(shape, TEAL, 0.4);
  vessel(shape, [1.46, -0.03, 0.84], [0.13, 0.18], 0.36, [0.04, 0.06, 0.07], 0.7);
  return { width: 3.4, depth: 2, height: 2.4 };
};
