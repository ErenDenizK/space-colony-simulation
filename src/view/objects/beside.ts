/**
 * What stands outside a home because somebody lives there: a low wall against the wind with their
 * things behind it, later a small store with a roof, and a rack for what broke and was replaced.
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

/** How far boards lean on a rack, in radians. */
const LEANS = 0.24;
/** All of it stands on a cast floor this high, or the first storm would bury it, in meters. */
export const FLOOR = 0.2;
/** Its feet go so far into the ground, which is never quite flat, in meters. */
const SUNK = 0.35;
const IRON: Rgb = [0.075, 0.08, 0.08];
const PALE: Rgb = [0.42, 0.37, 0.31];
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
/** The wall of a home is soil that something pale binds. What people cast beside it is the same. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.35, BROWN_LOAM[1] * 2.1, BROWN_LOAM[2] * 3.4];

/**
 * The floor, and everything after it stands on that. Whoever pours one by hand gets no sharp corners,
 * and no straight edge either.
 */
function floor(shape: Shape, width: number, depth: number, middle = 0): void {
  const random = new RandomStream('floor', Math.round(100 * (width + depth)));
  const corners = 28;
  const reach = Array.from({ length: corners }, () => random.between(0.96, 1));
  const ring = (share: number, y: number): Point[] =>
    Array.from({ length: corners }, (_, i): Point => {
      const angle = (-2 * Math.PI * (i + 0.5)) / corners;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      // Between an oval and a rectangle.
      const out = (Math.abs(cos) ** 5 + Math.abs(sin) ** 5) ** (-1 / 5) * reach[i]!;
      const inset = 0.05 * (1 - share);
      return [middle + cos * (out * (width / 2) - inset), y, sin * (out * (depth / 2) - inset)];
    });
  cast(shape, 0.84);
  const rings = [ring(1, -SUNK), ring(1, FLOOR - 0.04), ring(0, FLOOR)];
  shape.face(rings[2]!);
  for (const [lower, upper] of [[rings[0]!, rings[1]!], [rings[1]!, rings[2]!]] as const)
    lower.forEach((from, at) => {
      const to = (at + 1) % corners;
      shape.face([from, lower[to]!, upper[to]!, upper[at]!]);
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
  const [layers, thick] = [5, 0.2];
  for (let layer = 0; layer < layers; layer += 1) {
    // The wall steps down toward its end, as nobody needs it high there.
    const reach = layer < 3 ? 1 : 1 - 0.27 * (layer - 2);
    const points = Array.from({ length: 13 }, (_, i): [number, number, number] => {
      const along = (i / 12) * reach;
      const x = side * (-1.3 + 2.6 * along);
      return [x, layer * 0.25 - 0.06 + thick, -0.72 + 0.55 * (2 * along - 1) ** 2];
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

/** A store of cast walls, open to the front, with a roof that slopes to the back. */
function store(shape: Shape, random: RandomStream, look: number): ObjectModel {
  const side = look === 0 ? 1 : -1;
  const [w, d] = [2.5, 1.6];
  const [high, low] = [2.05, 1.6];
  const wall = 0.16;
  floor(shape, w + 0.3, d + 0.3);
  cast(shape).box([0, 0, -d / 2 + wall / 2], [w, low, wall], 0.04);
  for (const x of [-1, 1]) {
    const [outer, inner] = [(x * w) / 2, x * (w / 2 - wall)];
    const [left, right] = [Math.min(outer, inner), Math.max(outer, inner)];
    cast(shape, random.between(0.95, 1.04));
    const [front, back] = [d / 2, -d / 2];
    shape.face([[left, 0, front], [right, 0, front], [right, high, front], [left, high, front]]);
    shape.face([[right, 0, back], [left, 0, back], [left, low, back], [right, low, back]]);
    shape.face([[right, 0, front], [right, 0, back], [right, low, back], [right, high, front]]);
    shape.face([[left, 0, back], [left, 0, front], [left, high, front], [left, low, back]]);
  }
  // The roof, a curb around it, and stones that keep it down in a storm.
  const over = 0.22;
  const slope = (high - low) / d;
  const roofAt = (z: number, up: number): number => high + slope * (z - d / 2) + up;
  const [front, back, edge] = [d / 2 + over, -d / 2 - over, w / 2 + over];
  const slab = (up: number, thick: number, inset: number): void => {
    const [f, b, e] = [front - inset, back + inset, edge - inset];
    const corner = (x: number, z: number, top: boolean): [number, number, number] => [
      ...([x, roofAt(z, up + (top ? thick : 0)), z] as const),
    ];
    const ring: [number, number][] = [[-e, f], [e, f], [e, b], [-e, b]];
    shape.face(ring.map(([x, z]) => corner(x, z, true)));
    shape.face(ring.toReversed().map(([x, z]) => corner(x, z, false)));
    ring.forEach(([x, z], i) => {
      const [nx, nz] = ring[(i + 1) % 4]!;
      shape.face([corner(x, z, false), corner(nx, nz, false), corner(nx, nz, true), corner(x, z, true)]);
    });
  };
  painted(shape, look === 0 ? [0.2, 0.2, 0.19] : [0.27, 0.14, 0.08], 0.25);
  slab(0, 0.09, 0);
  cast(shape, 0.9);
  slab(0.09, 0.05, 0.13);
  for (let i = 0; i < 4; i += 1) {
    const [x, z] = [-0.95 + 0.62 * i + random.between(-0.1, 0.1), random.between(-0.6, 0.45)];
    shape.ball([x, roofAt(z, 0.17), z], [0.17, 0.11, 0.14], 10);
  }
  // What a household keeps: shelves on one side, tall things on the other.
  painted(shape, PALE);
  const shelf = side * -0.52;
  for (const y of [0.62, 1.16]) shape.box([shelf, y, -0.32], [1.16, 0.05, 0.62], 0.012);
  for (const x of [-0.56, 0.56]) shape.box([shelf + x, 0.05, -0.05], [0.06, 1.3, 0.06], 0.012);
  chest(shape, [shelf - 0.2, 0.08, -0.2], [0.62, 0.46, 0.55], FADED[look + 1]!);
  chest(shape, [shelf - 0.26, 0.67, -0.3], [0.5, 0.36, 0.45], FADED[look]!);
  chest(shape, [shelf + 0.28, 0.67, -0.28], [0.42, 0.28, 0.42], FADED[3]!);
  painted(shape, CLOTH);
  shape.bar([shelf - 0.45, 1.33, -0.28], [shelf + 0.4, 1.33, -0.28], 0.13, 10);
  tank(shape, [side * 0.36, 0.06, -0.28], 0.22, 1.25, PALE);
  tank(shape, [side * 0.82, 0.06, -0.3], 0.22, 1.25, FADED[look]!);
  // Its mouth is dark steel, so that it reads as a door from afar.
  painted(shape, IRON, 0.3).box([0, high - 0.12, d / 2 - 0.04], [w - 2 * wall, 0.1, 0.08], 0.02);
  return modelOf({ mesh: shape.build(), ...{ width: 2.94, depth: 2.04, height: 2.45 }, windows: [] });
}

/** Two frames with worn parts on them, and a crate and a trestle while something is broken. */
function rack(shape: Shape, parts: number, isOpen: boolean): ObjectModel {
  const middle = -0.62;
  // What is only there until something works again stands on the ground.
  if (parts > 0) floor(shape, 1.62, 1.42, middle);
  if (parts > 0) {
    painted(shape, IRON, 0.3);
    for (const x of [-0.62, 0.62]) {
      shape.box([middle + x, -0.02, 0], [0.09, 0.09, 1.1], 0.015);
      shape.bar([middle + x, 0, -0.42], [middle + x, 1.22, -0.12], 0.04, 6);
      shape.bar([middle + x, 0, 0.18], [middle + x, 1.22, -0.12], 0.03, 6);
    }
    shape.bar([middle - 0.7, 1.22, -0.12], [middle + 0.7, 1.22, -0.12], 0.04, 6);
  }
  // A leaf of a door, a drum of filters, a tank, and a hose, in the order in which they broke.
  if (parts > 0) {
    const [x, z] = [middle - 0.32, 0.34];
    painted(shape, DOOR, 0.3);
    lean(shape, [x, z], [0.78, 1.42], 0.07);
    painted(shape, IRON, 0.35);
    // Its frame, two beams across it, and the hole where its round window was.
    for (const side of [-0.37, 0.37]) lean(shape, [x + side, z + 0.02], [0.07, 1.46], 0.09);
    for (const up of [0.02, 0.62, 1.38]) lean(shape, [x, z + 0.02], [0.78, 0.07], 0.09, up);
    const [hole, face] = [1.02, 0.085];
    const at = (out: number): Point => [
      x,
      hole * Math.cos(LEANS) + out * Math.sin(LEANS),
      z - hole * Math.sin(LEANS) + out * Math.cos(LEANS),
    ];
    shape.bar(at(0.02), at(face), 0.2, 16);
  }
  if (parts > 1) {
    // Pleats of paper between two rims of steel, gray with dust.
    const [x, z] = [middle + 0.42, 0.24];
    painted(shape, DUSTY, 0.05).bar([x, 0.02, z], [x, 0.62, z], 0.25, 14);
    painted(shape, IRON, 0.35);
    for (const y of [-0.02, 0.29, 0.6]) shape.bar([x, y, z], [x, y + 0.05, z], 0.28, 18);
  }
  if (parts > 2) {
    painted(shape, FADED[1]!, 0.3).bar([middle - 0.55, 0.23, -0.52], [middle + 0.25, 0.23, -0.5], 0.27, 16);
    painted(shape, IRON, 0.4);
    for (const x of [-0.4, 0.08]) shape.bar([middle + x, 0.23, -0.515], [middle + x + 0.05, 0.23, -0.515], 0.29, 16);
  }
  if (parts > 3) {
    painted(shape, PALE, 0.3).cord(
      [[-0.75, 1.36], [-0.3, 1.38], [0.2, 1.36], [0.62, 1.34], [0.76, 1.2], [0.78, 0.86]].map(
        ([x, y]): [number, number, number] => [middle + x!, y!, -0.12],
      ),
      0.1,
      10,
    );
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
  return modelOf({ mesh: shape.build(), ...{ width: 2.7, depth: 1.45, height: 1.66 }, windows: [] });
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
