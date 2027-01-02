/** What the dead of one day wore at work, on stones that the others brought one by one. */

import type { RandomStream } from '../../../core/random.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import {
  boots,
  CHAR,
  IRON,
  LINEN,
  OCHER,
  painted,
  PALE,
  plate,
  SOOT,
  STEEL,
  SUNK,
} from './parts.ts';

/** Where the helmet of each lies and their boots stand. One lies on top, and the others lean beside it. */
const PLACES: readonly { helmet: Point; boots: Point; turn: number }[] = [
  { helmet: [-0.1, 0.99, -0.08], boots: [0.86, 0, 0.48], turn: 0 },
  { helmet: [0.43, 0.7, 0.14], boots: [1.25, 0, 0.3], turn: 0.3 },
  { helmet: [-0.62, 0.7, 0.16], boots: [0.45, 0, 0.72], turn: -0.3 },
];

/** A rough stone that lies on `y`. */
function stone(
  shape: Shape,
  random: RandomStream,
  [x, y, z]: Point,
  size: number,
  sides: number,
): void {
  const shade = random.between(0.75, 1.2);
  painted(shape, [0.2 * shade, 0.17 * shade, 0.145 * shade], 0.1);
  const radii: Point = [
    size * random.between(0.9, 1.2),
    size * 0.68,
    size * random.between(0.8, 1),
  ];
  shape.ball([x, y + size * 0.6, z], radii, sides);
}

/** A helmet of a suit around a place, with its dark glass toward the street, or turned a little. */
function helmet(shape: Shape, [x, y, z]: Point, turn: number, sides: number): void {
  painted(shape, LINEN, 0.5).ball([x, y, z], [0.28, 0.29, 0.28], sides);
  shape.bar([x, y - 0.32, z], [x, y - 0.2, z], 0.24, sides - 2);
  /** A curved piece in front of it that reaches so far to the sides and up, in radians. */
  const glass = (wide: number, high: number, radius: number): void => {
    const on = (i: number, j: number): Point => {
      const [lon, lat] = [wide * (i / 4 - 1), high * (j / 2 - 1)];
      return [
        x + radius * Math.sin(lon + turn) * Math.cos(lat),
        y + 0.02 + radius * Math.sin(lat),
        z + radius * Math.cos(lon + turn) * Math.cos(lat),
      ];
    };
    for (let i = 0; i < 8; i += 1)
      for (let j = 0; j < 4; j += 1)
        shape.face([on(i, j), on(i + 1, j), on(i + 1, j + 1), on(i, j + 1)]);
  };
  painted(shape, OCHER, 0.4);
  glass(1.12, 0.66, 0.3);
  painted(shape, SOOT, 0.9);
  glass(0.96, 0.5, 0.312);
}

export const death: Draw = (shape, random, who) => {
  const dead = PLACES.slice(0, who.grown + who.small);
  // More helmets have to cost no more than what the picture can bear for one of these things.
  const [stoneSides, helmetSides] = dead.length > 1 ? [6, 12] : [8, 16];
  const [middle, z] = [-0.1, -0.1];
  const layers = [
    [11, 0.72, 0, 0.2],
    [8, 0.47, 0.17, 0.19],
    [5, 0.25, 0.35, 0.18],
    [1, 0, 0.5, 0.22],
  ] as const;
  for (const [count, reach, y, size] of layers)
    for (let i = 0; i < count; i += 1) {
      const turn = ((i + y * 2) / count) * 2 * Math.PI;
      const at: Point = [
        middle + 1.15 * reach * Math.sin(turn),
        y - 0.06,
        z + 0.8 * reach * Math.cos(turn),
      ];
      stone(shape, random, at, size, stoneSides);
    }
  // No light comes through between the stones.
  painted(shape, CHAR, 0.05).lathe(
    [
      [0.72, -SUNK],
      [0.7, -0.08],
      [0.5, 0.18],
      [0.24, 0.42],
      [0, 0.5],
    ],
    14,
    [middle, 0, z],
  );
  for (const { helmet: at, boots: beside, turn } of dead) {
    helmet(shape, at, turn, helmetSides);
    boots(shape, beside, 1.1);
  }
  // Their shovel, with the blade up.
  const x = -1.05;
  painted(shape, PALE).bar([x, -SUNK, z], [x + 0.05, 1.5, z - 0.03], 0.03, 8);
  painted(shape, STEEL, 0.5);
  plate(
    shape,
    [
      [x - 0.03, 1.4],
      [x + 0.13, 1.4],
      [x + 0.2, 1.48],
      [x + 0.2, 1.75],
      [x + 0.15, 1.88],
      [x + 0.05, 1.97],
      [x - 0.05, 1.88],
      [x - 0.1, 1.75],
      [x - 0.1, 1.48],
    ],
    z - 0.05,
    z - 0.01,
  );
  const lamp = 0.7;
  painted(shape, IRON, 0.4);
  for (const y of [0, 0.27]) shape.box([-0.72, y, lamp], [0.2, 0.05, 0.2], 0.01);
  for (const dx of [-0.08, 0.08])
    for (const dz of [-0.08, 0.08])
      shape.bar([-0.72 + dx, 0.03, lamp + dz], [-0.72 + dx, 0.29, lamp + dz], 0.01, 4);
  painted(shape, [0.75, 0.42, 0.12], 0.5).bar([-0.72, 0.05, lamp], [-0.72, 0.27, lamp], 0.055, 8);
  return { width: dead.length > 1 ? 2.85 : 2.4, depth: dead.length > 2 ? 1.95 : 1.7, height: 1.95 };
};
