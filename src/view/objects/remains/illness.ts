/** What an illness left: beds for many in the open air, a curtain half drawn, and stands that drip no more. */

import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import { CLOTH, IRON, LINEN, SUNK, TEAL, along, painted, sheet, tone, vessel } from './parts.ts';

/** Gauze on rings, drawn together in folds. It hangs between two places on one rail. */
function curtain(shape: Shape, [x, top, z]: Point, toX: number, high: number): void {
  const folds = Math.max(3, Math.round(Math.abs(toX - x) / 0.11));
  painted(shape, tone(LINEN, 1.2), 0.03);
  sheet(shape, [folds * 4, 4], (u, v) => [
    along(x, toX, u),
    top - high * (1 - v),
    z + 0.045 * Math.sin(u * folds * 2 * Math.PI) * (1.15 - 0.4 * v),
  ]);
}

/** A stand with a bottle from which something dripped into somebody's arm. */
function drip(shape: Shape, x: number, z: number): void {
  painted(shape, IRON, 0.4).bar([x, 0.02, z], [x, 1.72, z], 0.02, 6);
  for (const turn of [0.3, 2.4, 4.5])
    shape.bar([x, 0.1, z], [x + 0.2 * Math.sin(turn), -SUNK, z + 0.2 * Math.cos(turn)], 0.018, 5);
  shape.bar([x - 0.13, 1.7, z], [x + 0.13, 1.7, z], 0.016, 5);
  painted(shape, tone(LINEN, 1.15), 0.6).box([x + 0.1, 1.38, z], [0.13, 0.27, 0.07], 0.03);
  painted(shape, tone(LINEN, 0.8)).cord(
    [
      [x + 0.1, 1.39, z],
      [x + 0.13, 1.1, z + 0.05],
      [x + 0.05, 0.8, z + 0.12],
      [x - 0.05, 0.62, z + 0.14],
    ],
    0.012,
    4,
  );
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
  // One bed is still behind its curtain, and the others are not any more.
  painted(shape, IRON).bar([-1.66, 1.98, 0.56], [1.66, 1.98, 0.56], 0.016, 6);
  curtain(shape, [-1.62, 1.95, 0.56], -0.92, 1.7);
  for (const x of [-0.81, 0.05]) drip(shape, x, 0.1);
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
