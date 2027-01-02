/** What a hunger left where nothing grows outside: crates, bowls, and a scale, and nothing in any of them. */

import type { Rgb } from '../../look.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import {
  along,
  block,
  IRON,
  LINEN,
  OCHER,
  painted,
  PALE,
  pose,
  rod,
  sheet,
  SOOT,
  STEEL,
  SUNK,
  TEAL,
  tone,
  type Pose,
} from './parts.ts';

const WOOD: Rgb = [0.33, 0.215, 0.115];
/** They lie on their sides, and are as high as this then. */
const CRATE = { width: 0.78, deep: 0.5, high: 0.49 };
const BOWLS = 9;

/** A food crate without its lid, open to its top. */
function crate(shape: Shape, own: Pose, color: Rgb): void {
  const { width: w, deep: h, high: d } = CRATE;
  const thick = 0.035;
  painted(shape, tone(color, 0.85));
  block(shape, own, [0, thick / 2, 0], [w, thick, d]);
  painted(shape, color);
  const wide = h / 2 - 0.02;
  for (const y of [h / 4, (3 * h) / 4])
    for (const side of [-1, 1]) {
      block(shape, own, [0, y, (side * (d - thick)) / 2], [w, wide, thick]);
      block(shape, own, [(side * (w - thick)) / 2, y, 0], [thick, wide, d - 2 * thick]);
    }
}

/** An empty bowl that leans back, so that the street looks into it. */
function bowl(shape: Shape, own: Pose): void {
  /** A ring of it, from one share of its depth to another. Its inside is seen where `turned` is -1. */
  const ring = (from: number, to: number, rows: number, turned: 1 | -1): void =>
    sheet(
      shape,
      [10, rows],
      (u, v) => {
        const turn = turned * u * 2 * Math.PI;
        const share = Math.max(0, along(from, to, v));
        const out = 0.145 * share ** 0.6;
        // The wall is thick, or its two sides would throw shadows on each other.
        const lift = turned < 0 ? 0.022 * (1 - share ** 3) + 0.004 : 0;
        return own([out * Math.sin(turn), 0.1 * share ** 2 + lift, out * Math.cos(turn)]);
      },
      false,
    );
  painted(shape, tone(LINEN, 1.1), 0.4);
  ring(0, 1, 2, 1);
  ring(0.7, 1, 1, -1);
  // The glaze is darker inside, or nobody would see from afar that there is nothing in it.
  painted(shape, tone(TEAL, 0.55), 0.5);
  ring(0, 0.7, 2, -1);
}

/** The scale on which everybody's share was weighed. Its weights have sunk, and its other pan is empty. */
function scale(shape: Shape, [x, y, z]: Point): void {
  painted(shape, IRON, 0.4).box([x, y, z], [0.34, 0.05, 0.22], 0.015);
  const top = y + 0.82;
  shape.bar([x, y, z], [x, top + 0.06, z], 0.028, 8);
  const [arm, tilt] = [0.38, 0.1];
  shape.bar([x - arm, top - tilt, z], [x + arm, top + tilt, z], 0.022, 6);
  for (const side of [-1, 1]) {
    const [hookX, hookY] = [x + side * arm, top + side * tilt];
    const pan = hookY - 0.46;
    painted(shape, IRON, 0.4);
    for (const turn of [0.5, 2.6, 4.7])
      shape.bar(
        [hookX, hookY, z],
        [hookX + 0.16 * Math.sin(turn), pan + 0.05, z + 0.16 * Math.cos(turn)],
        0.008,
        3,
      );
    painted(shape, tone(OCHER, 1.2), 0.6);
    shape.lathe(
      [
        [0, 0],
        [0.12, 0.01],
        [0.18, 0.06],
        [0.165, 0.06],
        [0.11, 0.025],
        [0, 0.02],
      ],
      14,
      [hookX, pan, z],
    );
    if (side > 0) continue;
    painted(shape, IRON, 0.4);
    for (const [dx, radius, high] of [
      [-0.05, 0.06, 0.16],
      [0.07, 0.045, 0.11],
    ] as const)
      shape.bar([hookX + dx, pan + 0.02, z], [hookX + dx, pan + high, z], radius, 8);
  }
}

export const hungerIndoors: Draw = (shape, random) => {
  const { width, deep, high } = CRATE;
  for (const [i, count] of [4, 3, 2].entries())
    for (let row = 0; row < count; row += 1) {
      const at: Point = [
        -1.27 + i * (width + 0.03) + random.between(-0.015, 0.015),
        (row + 0.5) * (high + 0.004),
        -1.06,
      ];
      crate(shape, pose(at, random.between(-0.05, 0.05), Math.PI / 2), (i + row) % 3 ? WOOD : PALE);
    }
  // Uneven ground must not show a gap below them.
  painted(shape, SOOT).box([-0.46, -SUNK, -1.06 + deep / 2], [2.36, SUNK, deep - 0.06], 0);

  // The table on which food was shared out.
  const [tableX, tableZ, top] = [1.14, -0.3, 0.6];
  painted(shape, PALE).box([tableX, top - 0.05, tableZ], [0.98, 0.05, 0.5], 0.01);
  for (const dx of [-0.43, 0.43])
    for (const dz of [-0.19, 0.19])
      shape.box([tableX + dx, -SUNK, tableZ + dz], [0.06, SUNK + top - 0.05, 0.06], 0);
  scale(shape, [tableX, top, tableZ]);

  // The pot lies with its mouth to the street, scraped down to the bare metal.
  const pot = pose([-1.12, 0.24, -0.25], 0.2, Math.PI / 2);
  painted(shape, IRON, 0.4);
  rod(shape, pot, [0, 0, 0], [0, 0.5, 0], 0.23, 16);
  painted(shape, STEEL, 0.5);
  rod(shape, pot, [0, 0.47, 0], [0, 0.52, 0], 0.245, 16);
  painted(shape, SOOT);
  rod(shape, pot, [0, 0.5, 0], [0, 0.526, 0], 0.205, 16);

  // Tins without lids, piled up as carefully as if they were full.
  const radius = 0.095;
  for (const [row, count] of [4, 3, 2, 1].entries())
    for (let i = 0; i < count; i += 1) {
      const at: Point = [
        0.02 + (i - (count - 1) / 2) * 2 * radius,
        radius * (1 + row * 1.74),
        -0.35,
      ];
      const tin = pose(at, 0, Math.PI / 2);
      painted(shape, STEEL, 0.5);
      rod(shape, tin, [0, 0, 0], [0, 0.24, 0], radius, 8);
      painted(shape, SOOT);
      rod(shape, tin, [0, 0.2, 0], [0, 0.244, 0], radius * 0.84, 8);
    }

  // A bowl for everybody, all of the same size.
  const shelf = 0.3;
  painted(shape, WOOD).box([0, shelf - 0.05, 0.72], [3.2, 0.05, 0.34], 0.01);
  shape.box([0, shelf, 0.57], [3.2, 0.13, 0.035], 0);
  for (const x of [-1.4, 0, 1.4]) shape.box([x, -SUNK, 0.72], [0.08, SUNK + shelf - 0.05, 0.28], 0);
  for (let i = 0; i < BOWLS; i += 1)
    bowl(shape, pose([(i - (BOWLS - 1) / 2) * 0.355, shelf + 0.1, 0.66], 0, 0.85));
  return { width: 3.4, depth: 2.15, height: 2 };
};
