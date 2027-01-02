/** What a hunger left: everything that holds soil has become a bed, even the drawers and the bath. */

import type { Rgb } from '../../look.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import {
  IRON,
  OCHER,
  PALE,
  SOOT,
  STEEL,
  SUNK,
  TEAL,
  along,
  cast,
  painted,
  sheet,
  tone,
} from './parts.ts';

const CLAY: Rgb = [0.13, 0.062, 0.035];
const WET_SOIL: Rgb = [0.05, 0.029, 0.018];
const GREEN: Rgb = [0.085, 0.19, 0.035];
const ENAMEL: Rgb = [0.55, 0.53, 0.48];

/** A pot of burned clay, filled with soil up to a little below its rim. */
function pot(shape: Shape, at: Point, [low, rim, high]: Point): void {
  painted(shape, CLAY, 0.25).lathe(
    [
      [low, 0],
      [rim, high],
      [rim + 0.02, high],
      [rim + 0.02, high + 0.025],
      [rim - 0.025, high + 0.025],
      [rim - 0.03, high - 0.06],
    ],
    14,
    at,
  );
  painted(shape, WET_SOIL, 0.02).lathe(
    [
      [rim - 0.02, high - 0.05],
      [0, high - 0.01],
    ],
    14,
    at,
  );
}

export const hunger: Draw = (shape, random) => {
  const plant = (x: number, y: number, z: number, size: number): void => {
    for (let leaf = 0; leaf < 5; leaf += 1) {
      const angle = leaf * 1.257 + random.between(-0.3, 0.3);
      const reach = size * random.between(0.7, 1.05);
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const wide = size * 0.3;
      painted(shape, tone(GREEN, random.between(0.65, 1.35)), 0.2);
      const middle: Point = [x + sin * reach * 0.5, y + size * 0.85, z + cos * reach * 0.5];
      const [l, r]: [Point, Point] = [
        [middle[0] - cos * wide, middle[1], middle[2] + sin * wide],
        [middle[0] + cos * wide, middle[1], middle[2] - sin * wide],
      ];
      const tip: Point = [x + sin * reach, y + size * 0.75, z + cos * reach];
      const points: Point[] = [[x, y, z], r, tip, l];
      shape.face(points).face(points.toReversed());
    }
  };
  // A chest whose drawers are pulled out like stairs.
  const [cx, cz] = [-1.08, -0.62];
  painted(shape, TEAL, 0.2);
  for (const side of [-1, 1])
    shape.box([cx + side * 0.47, -SUNK, cz], [0.05, SUNK + 1.4, 0.62], 0.01);
  shape.box([cx, -SUNK, cz - 0.29], [0.94, SUNK + 1.4, 0.04], 0.01);
  shape.box([cx, 1.38, cz], [1.02, 0.05, 0.66], 0.015);
  painted(shape, SOOT, 0).box([cx, -SUNK, cz - 0.02], [0.88, SUNK + 1.37, 0.5], 0);
  for (const [i, out] of [1.02, 0.7, 0.38].entries()) {
    const y = 0.08 + i * 0.43;
    const [near, far] = [cz + 0.24, cz + 0.28 + out];
    const [middle, deep] = [(near + far) / 2, far - near];
    painted(shape, tone(PALE, 0.95));
    for (const side of [-1, 1]) shape.box([cx + side * 0.41, y, middle], [0.04, 0.25, deep], 0);
    shape.box([cx, y, middle], [0.8, 0.03, deep], 0);
    painted(shape, TEAL, 0.25).box([cx, y - 0.02, far], [0.92, 0.32, 0.05], 0.012);
    painted(shape, IRON, 0.4).box([cx, y + 0.13, far + 0.03], [0.24, 0.045, 0.04], 0);
    painted(shape, WET_SOIL, 0.02).box([cx, y + 0.03, middle], [0.78, 0.17, deep - 0.03], 0);
    for (let x = -0.28; x < 0.3; x += 0.28)
      for (let z = far - 0.14; z > cz + 0.42; z -= 0.27)
        if (random.chance(0.85)) plant(cx + x, y + 0.2, z, 0.2);
  }
  pot(shape, [cx + 0.2, 1.43, cz], [0.15, 0.2, 0.24]);
  plant(cx + 0.2, 1.64, cz, 0.34);
  // The bath, white and with a rolled rim, filled with soil up to the top.
  const [bx, bz] = [0.72, -0.44];
  const [wide, deep] = [0.86, 0.42];
  const oval = (angle: number): readonly [number, number] => {
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const out = (Math.abs(sin) ** 4 + Math.abs(cos) ** 4) ** -0.25;
    return [sin * out, cos * out];
  };
  const shell = (
    share: readonly (readonly [number, number])[],
    color: Rgb,
    gloss: number,
  ): void => {
    painted(shape, color, gloss);
    sheet(
      shape,
      [24, share.length - 1],
      (u, v) => {
        const at = Math.min(Math.max(v, 0), 1) * (share.length - 1);
        const low = Math.min(Math.floor(at), share.length - 2);
        const [a, b] = [share[low]!, share[low + 1]!];
        const [x, z] = oval(u * 2 * Math.PI);
        const r = along(a[0], b[0], at - low);
        return [bx + x * (wide + r), along(a[1], b[1], at - low), bz + z * (deep + r)];
      },
      false,
    );
  };
  shell(
    [
      [-0.16, 0.14],
      [-0.07, 0.24],
      [-0.03, 0.62],
      [0.03, 0.66],
      [0.02, 0.69],
      [-0.05, 0.68],
      [-0.07, 0.58],
    ],
    ENAMEL,
    0.5,
  );
  painted(shape, WET_SOIL, 0.02);
  shape.face(
    Array.from({ length: 24 }, (_, i): Point => {
      const [x, z] = oval((i / 24) * 2 * Math.PI);
      return [bx + x * (wide - 0.06), 0.59, bz + z * (deep - 0.06)];
    }),
  );
  painted(shape, IRON, 0.4);
  for (const x of [-0.62, 0.62])
    for (const z of [-0.26, 0.26])
      shape.bar([bx + x, -SUNK, bz + z], [bx + x * 0.94, 0.2, bz + z * 0.9], 0.035, 6, 0.06);
  // The pipe with its two taps still stands at the end where they sat in the water.
  const [px, pz] = [bx + 0.3, bz - deep - 0.02];
  painted(shape, STEEL, 0.6);
  shape.bar([px, -SUNK, pz], [px, 0.98, pz], 0.032, 8);
  shape.cord(
    [
      [px, 0.94, pz],
      [px, 1.08, pz + 0.05],
      [px, 1.1, pz + 0.16],
      [px, 0.99, pz + 0.24],
    ],
    0.03,
    8,
  );
  for (const side of [-1, 1]) {
    shape.bar([px, 0.88, pz], [px + side * 0.16, 0.88, pz], 0.024, 6);
    shape.bar([px + side * 0.16, 0.86, pz], [px + side * 0.16, 0.96, pz], 0.02, 6);
    shape.bar([px + side * 0.1, 0.97, pz], [px + side * 0.22, 0.97, pz], 0.022, 6);
  }
  for (let x = -0.64; x < 0.7; x += 0.32)
    for (const z of [-0.2, 0.17]) plant(bx + x, 0.58, bz + z, random.between(0.24, 0.34));
  // Half a drum on its side, on two bricks.
  const [dx, dz] = [0.28, 0.66];
  painted(shape, OCHER, 0.2);
  for (const [r, side] of [
    [0.29, 1],
    [0.27, -1],
  ] as const)
    sheet(
      shape,
      [1, 9],
      (u, v) => {
        const angle = Math.PI * (side > 0 ? 1 - v : v) + Math.PI;
        return [dx + (u - 0.5) * 1.02, 0.36 + r * Math.sin(angle), dz + r * Math.cos(angle)];
      },
      false,
    );
  for (const side of [-1, 1]) {
    const half = Array.from({ length: 10 }, (_, i) => Math.PI + (i / 9) * Math.PI);
    const rim = half.map((a): Point => [
      dx + side * 0.51,
      0.36 + 0.29 * Math.sin(a),
      dz + 0.29 * Math.cos(a),
    ]);
    shape.face(rim).face(rim.toReversed());
  }
  painted(shape, WET_SOIL, 0.02).box([dx, 0.26, dz], [1, 0.06, 0.5], 0);
  cast(shape, 0.8);
  for (const side of [-0.33, 0.33])
    shape.box([dx + side, -SUNK, dz], [0.14, SUNK + 0.16, 0.44], 0.02);
  for (const x of [-0.36, -0.1, 0.36]) plant(dx + x, 0.31, dz, 0.24);
  pot(shape, [1.25, -0.02, 0.62], [0.17, 0.22, 0.36]);
  plant(1.25, 0.3, 0.62, 0.36);
  return { width: 3.3, depth: 2, height: 1.9 };
};
