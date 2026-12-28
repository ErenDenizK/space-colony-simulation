/**
 * What stands outside a home because somebody lives there: a low wall against the wind with their
 * things behind it, later a small store, and a curb on which leans what broke and was replaced. All
 * of it is printed in rolls like the home, so that it belongs to it from afar.
 *
 * Each piece looks toward +z like its home. `src/view/beside.ts` knows who gets which, and when.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { BROWN_LOAM, FINISH, type ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/** The ground that any of them takes at most, in meters. */
export const STAY = { width: 3.1, depth: 2.1 } as const;
export const WORK = { width: 2.8, depth: 1.5 } as const;
/** More worn parts than these do not fit on a rack. */
export const MOST_PARTS = 4;
/** Two of each, so that neighbors do not have the same one. */
const LOOKS = 2;

export const windbreakVariant = (look: number): number => look % LOOKS;
export const storeVariant = (look: number): number => LOOKS + (look % LOOKS);
/** A rack with so many worn parts, and whether somebody works on something broken beside it. */
export const rackVariant = (parts: number, isOpen: boolean): number =>
  2 * LOOKS + 2 * Math.min(parts, MOST_PARTS) + (isOpen ? 1 : 0);
export const BESIDE_VARIANTS = rackVariant(MOST_PARTS, true) + 1;

/** How far boards lean on a wall, in radians. */
const LEANS = 0.33;
/** All of it stands on a cast floor this high, or the first storm would bury it, in meters. */
export const FLOOR = 0.07;
/** Its feet go so far into the ground, which is never quite flat, in meters. */
const SUNK = 0.6;
const IRON: Rgb = [0.075, 0.08, 0.08];
const PALE: Rgb = [0.36, 0.31, 0.25];
/** The doors of these homes have this color, and so do those that wore out. */
const DOOR: Rgb = [0.05, 0.13, 0.105];
const DUSTY: Rgb = [0.3, 0.24, 0.18];
const CLOTH: Rgb = [0.4, 0.31, 0.2];
/** Paint that sun and dust have faded. */
const FADED: readonly Rgb[] = [
  [0.29, 0.115, 0.05],
  [0.085, 0.165, 0.165],
  [0.36, 0.26, 0.1],
  [0.27, 0.26, 0.24],
];
/** Soil that feet have pressed down is darker than what lies loose. */
const TRODDEN: Rgb = [BROWN_LOAM[0] * 0.5, BROWN_LOAM[1] * 0.5, BROWN_LOAM[2] * 0.55];
/** The wall of a home is soil that something pale binds. What people cast beside it is the same. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.5, BROWN_LOAM[1] * 2.7, BROWN_LOAM[2] * 4.7];

/**
 * The floor, and everything after it stands on that. Whoever pours one by hand gets no sharp corners,
 * and no straight edge either.
 */
function floor(shape: Shape, width: number, depth: number, middle = 0): void {
  const random = new RandomStream('floor', Math.round(100 * (width + depth)));
  const corners = 28;
  const reach = Array.from({ length: corners }, () => random.between(0.96, 1));
  /** An outline so many steps of five centimeters farther in. */
  const ring = (steps: number, y: number): Point[] =>
    Array.from({ length: corners }, (_, i): Point => {
      const angle = (-2 * Math.PI * (i + 0.5)) / corners;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      // Between an oval and a rectangle.
      const out = (Math.abs(cos) ** 5 + Math.abs(sin) ** 5) ** (-1 / 5) * reach[i]!;
      const inset = 0.05 * steps;
      return [middle + cos * (out * (width / 2) - inset), y, sin * (out * (depth / 2) - inset)];
    });
  // It is trodden soil. Its side goes straight down, because a slope that comes out of uneven ground
  // shows as a plate that lies there. As soil that lies on the ground, it would sink into that like
  // the thin edge of a bank.
  shape.use({ color: TRODDEN, finish: FINISH.earth, gloss: 1 });
  const rings = [ring(1, -SUNK), ring(1, 0), ring(4, FLOOR - 0.02), ring(6, FLOOR)];
  shape.face(rings.at(-1)!);
  rings.slice(1).forEach((upper, i) => {
    const lower = rings[i]!;
    lower.forEach((from, at) => {
      const to = (at + 1) % corners;
      shape.face([from, lower[to]!, upper[to]!, upper[at]!]);
    });
  });
  shape.at(0, FLOOR, 0);
}

const cast = (shape: Shape, light = 1): Shape =>
  shape.use({
    ...{ color: [CAST[0] * light, CAST[1] * light, CAST[2] * light] },
    ...{ finish: FINISH.earth, gloss: 0.35, soiled: 0.3 },
  });
const painted = (shape: Shape, color: Rgb, gloss = 0.2): Shape =>
  shape.use({ color, gloss, soiled: 0.12 });

export function beside(variant: number): ObjectModel {
  const shape = new Shape();
  const random = new RandomStream('beside', variant);
  if (variant < LOOKS) return windbreak(shape, random, variant);
  if (variant < 2 * LOOKS) return store(shape, random, variant - LOOKS);
  const rest = variant - 2 * LOOKS;
  return rack(shape, Math.floor(rest / 2), rest % 2 === 1);
}

/** A box with a lid that stands over its edge, and two bands around it. */
function chest(shape: Shape, at: readonly [number, number, number], size: readonly [number, number, number], color: Rgb): void {
  const [x, y, z] = at;
  const [w, h, d] = size;
  painted(shape, color).box([x, y, z], [w, h - 0.07, d], 0.03);
  shape.box([x, y + h - 0.08, z], [w + 0.06, 0.08, d + 0.06], 0.025);
  painted(shape, IRON, 0.35);
  for (const side of [-0.3, 0.3])
    shape.box([x + side * w, y + 0.02, z], [0.05, h - 0.09, d + 0.025], 0.008);
}

/** A tank for water or gas that stands on its foot. */
function tank(shape: Shape, at: readonly [number, number, number], radius: number, height: number, color: Rgb): void {
  painted(shape, color, 0.35).lathe(
    [
      [radius * 0.86, 0],
      [radius, 0.05],
      [radius, height - radius * 0.55],
      [radius * 0.8, height - radius * 0.2],
      [radius * 0.32, height],
      [0, height],
    ],
    16,
    at,
  );
  painted(shape, IRON, 0.4).box([at[0], at[1] + height - 0.02, at[2]], [0.09, 0.13, 0.09], 0.02);
}

/** Rolls of printed wall in a bow, knee-high on one side, with what is used every day behind it. */
function windbreak(shape: Shape, random: RandomStream, look: number): ObjectModel {
  const side = look === 0 ? 1 : -1;
  floor(shape, 3.05, 1.95);
  const [layers, thick] = [9, 0.11];
  for (let layer = 0; layer < layers; layer += 1) {
    // The wall steps down toward its end, as nobody needs it high there.
    const reach = layer < 4 ? 1 - 0.02 * layer : 1 - 0.13 * (layer - 3);
    const points = Array.from({ length: 13 }, (_, i): [number, number, number] => {
      const along = (i / 12) * reach;
      const x = side * (-1.3 + 2.6 * along);
      return [x, layer * 0.145 + thick - 0.04, -0.72 + 0.55 * (2 * along - 1) ** 2];
    });
    cast(shape, random.between(0.94, 1.05)).cord(points, thick, 10);
    for (const end of [points[0]!, points.at(-1)!]) shape.ball(end, thick, 12);
  }
  chest(shape, [side * -0.62, 0, 0.1], [0.95, 0.62, 0.6], FADED[look]!);
  chest(shape, [side * -0.72, 0.62, 0.08], [0.6, 0.36, 0.45], FADED[look + 2]!);
  tank(shape, [side * 0.2, -0.05, 0.05], 0.24, 0.95, PALE);
  // Shovels and brushes for the dust lean on the low end.
  for (const [i, x] of [0.72, 0.9, 1.06].entries()) {
    painted(shape, i === 1 ? FADED[0]! : PALE);
    const top = 1.42 + 0.12 * i;
    shape.bar([side * x, -0.05, 0.12], [side * (x + 0.05), top, -0.42], 0.028, 6);
    painted(shape, IRON, 0.4).box([side * x, -0.04, 0.12], [0.2, 0.26, 0.05], 0.012);
  }
  return modelOf({ mesh: shape.build(), ...{ width: 3, depth: 2, height: 1.8 }, windows: [] });
}

/** A small round store in the manner of the home, with a door that keeps the dust out. */
function store(shape: Shape, random: RandomStream, look: number): ObjectModel {
  const side = look === 0 ? 1 : -1;
  const [wide, deep, high] = look === 0 ? [1.16, 0.82, 1.95] : [1.22, 0.84, 1.72];
  const middle = side * -0.24;
  floor(shape, 3.05, 1.95);
  const thick = 0.115;
  const within = (y: number): number => Math.sqrt(1 - (y / high) ** 2.4);
  // The rolls lie on a shell that closes the grooves between them.
  cast(shape, 0.7).ball([middle, 0, 0], [wide - 0.05, high - 0.06, deep - 0.05], 24);
  for (let y = 0.08; y < high - 0.16; y += thick * 1.62) {
    const share = within(y);
    const [a, b] = [wide * share - thick / 2, deep * share - thick / 2];
    const points = Array.from({ length: 25 }, (_, i): Point => {
      const angle = (i / 24) * 2 * Math.PI;
      return [middle + a * Math.sin(angle), y, b * Math.cos(angle)];
    });
    cast(shape, random.between(0.92, 1.05)).cord(points, thick, 8);
  }
  cast(shape).ball([middle, high - 0.2, 0], [0.42, 0.17, 0.32], 14);
  // The porch and its door, in the paint of all doors here.
  const [doorAt, doorHigh] = [middle + side * 0.12, 1.28];
  cast(shape, 1.02).box([doorAt, -0.05, deep - 0.34], [1.02, doorHigh + 0.24, 0.66], 0.09);
  painted(shape, IRON, 0.3).box([doorAt, 0, deep - 0.01], [0.8, doorHigh + 0.06, 0.06], 0.03);
  painted(shape, DOOR, 0.3).box([doorAt, 0.03, deep + 0.02], [0.68, doorHigh - 0.03, 0.06], 0.03);
  painted(shape, IRON, 0.35);
  for (const y of [0.32, 0.92]) shape.box([doorAt, y, deep + 0.05], [0.7, 0.05, 0.03], 0.01);
  shape.bar(
    [doorAt - side * 0.22, 0.56, deep + 0.09],
    [doorAt - side * 0.22, 0.78, deep + 0.09],
    0.022,
    6,
  );
  painted(shape, DOOR, 0.3).bar([middle, high - 0.2, -0.1], [middle, high + 0.22, -0.1], 0.06, 10);
  // What does not fit in stands at its side.
  tank(shape, [side * 1.22, -0.03, -0.12], 0.2, 1.02, look === 0 ? PALE : FADED[1]!);
  chest(shape, [side * 1.16, 0, 0.42], [0.5, 0.36, 0.4], FADED[look + 2]!);
  return modelOf({ mesh: shape.build(), ...{ width: 3, depth: 2, height: 2.1 }, windows: [] });
}

/** A curb with worn parts that lean on it, and a crate and a bench while something is broken. */
function rack(shape: Shape, parts: number, isOpen: boolean): ObjectModel {
  const middle = -0.62;
  // What is only there until something works again stands on the ground.
  if (parts > 0) {
    floor(shape, 1.72, 1.42, middle);
    const random = new RandomStream('curb', 0);
    const thick = 0.085;
    for (let layer = 0; layer < 6; layer += 1) {
      const reach = 0.78 - 0.05 * layer;
      const points = Array.from({ length: 11 }, (_, i): Point => {
        const along = i / 5 - 1;
        return [middle + along * reach, 0.06 + layer * 0.12, -0.36 + 0.16 * along ** 2];
      });
      cast(shape, random.between(0.92, 1.05)).cord(points, thick, 8);
      for (const end of [points[0]!, points.at(-1)!]) shape.ball(end, thick, 8);
    }
    fan(shape, [middle - 0.28, 0.02], 0.36);
  }
  // A fan, a drum of filters, a tank, and a hose, in the order in which they broke.
  if (parts > 1) {
    // Pleats of paper between two rims of steel, gray with dust.
    const [x, z] = [middle + 0.58, 0.2];
    painted(shape, DUSTY, 0.05).bar([x, 0, z], [x, 0.44, z], 0.17, 14);
    painted(shape, IRON, 0.35);
    for (const y of [-0.02, 0.41]) shape.bar([x, y, z], [x, y + 0.05, z], 0.195, 18);
  }
  if (parts > 2) tank(shape, [middle - 0.42, -0.04, -0.58], 0.17, 1.02, FADED[1]!);
  if (parts > 3) {
    painted(shape, DUSTY, 0.25);
    for (const [turn, radius] of [0.2, 0.23, 0.21].entries()) {
      const points = Array.from({ length: 17 }, (_, i): Point => {
        const angle = (i / 16) * 2 * Math.PI;
        return [
          middle + 0.3 + radius * Math.cos(angle),
          0.62 + radius * Math.sin(angle),
          -0.12 + 0.045 * turn - 0.12 * Math.sin(angle),
        ];
      });
      shape.cord(points, 0.03, 6);
    }
  }
  if (isOpen) {
    const at = 0.74;
    shape.at(0, 0, 0);
    // The crate stands open, and its lid leans on it.
    painted(shape, FADED[0]!);
    const [w, h, d] = [0.95, 0.6, 0.62];
    shape.box([at, -0.2, -0.3], [w, 0.4, d], 0.02);
    for (const x of [-1, 1]) shape.box([at + (x * w) / 2, -0.2, -0.3], [0.05, h + 0.3, d], 0.012);
    for (const z of [-1, 1]) shape.box([at, -0.2, -0.3 + (z * d) / 2], [w, h + 0.3, 0.05], 0.012);
    painted(shape, CLOTH).ball([at - 0.12, 0.5, -0.3], [0.36, 0.16, 0.24], 12);
    painted(shape, FADED[2]!);
    lean(shape, [at, 0.14], [0.9, 0.66], 0.05);
    // A plank on two trestles, with what somebody took apart.
    painted(shape, PALE).box([at - 0.05, 0.74, 0.5], [1.25, 0.07, 0.42], 0.015);
    painted(shape, IRON, 0.35);
    for (const x of [-0.45, 0.35])
      for (const z of [-1, 1])
        shape.bar([at + x, -0.3, 0.5 + z * 0.26], [at + x, 0.75, 0.5 + z * 0.06], 0.026, 6);
    shape.box([at - 0.38, 0.81, 0.5], [0.3, 0.2, 0.24], 0.03);
    painted(shape, FADED[1]!, 0.3).bar([at + 0.02, 0.89, 0.42], [at + 0.32, 0.89, 0.56], 0.08, 10);
  }
  return modelOf({ mesh: shape.build(), ...{ width: 2.7, depth: 1.45, height: 1.1 }, windows: [] });
}

/** A fan that moved the air of a home: a ring with its blades. `foot` is where it stands: x and z. */
function fan(shape: Shape, [x, z]: readonly [number, number], radius: number): void {
  const [sin, cos] = [Math.sin(LEANS), Math.cos(LEANS)];
  /** A place on it: how far to the right and up from its hub, and how far out of its plane. */
  const at = (right: number, up: number, out: number): Point => [
    x + right,
    (radius + up) * cos + out * sin,
    z - (radius + up) * sin + out * cos,
  ];
  painted(shape, IRON, 0.35);
  for (const out of [0, 0.1]) {
    const ring = Array.from({ length: 25 }, (_, i): Point => {
      const angle = (i / 24) * 2 * Math.PI;
      return at(radius * Math.sin(angle), radius * Math.cos(angle), out);
    });
    shape.cord(ring, 0.035, 8);
  }
  shape.bar(at(0, 0, -0.01), at(0, 0, 0.12), 0.08, 12);
  painted(shape, PALE, 0.2);
  for (let blade = 0; blade < 5; blade += 1) {
    const angle = ((blade + 0.3) / 5) * 2 * Math.PI;
    const edge = (turn: number, from: number, out: number): Point =>
      at(from * Math.sin(angle + turn), from * Math.cos(angle + turn), out);
    const reach = radius - 0.05;
    const corners = [edge(-0.3, 0.07, 0.02), edge(0.3, 0.07, 0.08), edge(0.38, reach, 0.09), edge(-0.32, reach, 0.01)];
    shape.face(corners).face(corners.toReversed());
  }
}

/** A board that leans to the back. `foot` is where the middle of its lower edge stands: x and z. */
function lean(
  shape: Shape,
  [x, z]: readonly [number, number],
  [width, high]: readonly [number, number],
  thick: number,
  from = 0,
): void {
  const [sin, cos] = [Math.sin(LEANS), Math.cos(LEANS)];
  const at = (side: number, up: number, out: number): [number, number, number] => [
    x + (side * width) / 2,
    (from + up) * cos + out * sin,
    z - (from + up) * sin + out * cos,
  ];
  const [f, b] = [thick, 0];
  shape.face([at(-1, 0, f), at(1, 0, f), at(1, high, f), at(-1, high, f)]);
  shape.face([at(1, 0, b), at(-1, 0, b), at(-1, high, b), at(1, high, b)]);
  shape.face([at(-1, high, f), at(1, high, f), at(1, high, b), at(-1, high, b)]);
  shape.face([at(-1, 0, b), at(1, 0, b), at(1, 0, f), at(-1, 0, f)]);
  shape.face([at(1, 0, f), at(1, 0, b), at(1, high, b), at(1, high, f)]);
  shape.face([at(-1, 0, b), at(-1, 0, f), at(-1, high, f), at(-1, high, b)]);
}
