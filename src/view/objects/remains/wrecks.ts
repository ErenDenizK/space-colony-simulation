/**
 * What was carried out and left lying after something bad: the wrecks themselves, each as people
 * would have put or thrown it there. None of it has a sign, and what happened has to be guessed.
 */

import { Euler, Matrix4, Vector3 } from 'three';
import type { RandomStream } from '../../../core/random.ts';
import type { Rgb } from '../../look.ts';
import { BROWN_LOAM, FINISH } from '../model.ts';
import type { Shape, Point } from '../shape.ts';
import type { Draw, Drawings } from './kinds.ts';

const IRON: Rgb = [0.075, 0.08, 0.08];
const STEEL: Rgb = [0.3, 0.31, 0.3];
const PALE: Rgb = [0.5, 0.46, 0.39];
const WOOD: Rgb = [0.33, 0.215, 0.115];
const LINEN: Rgb = [0.56, 0.5, 0.4];
const STAIN: Rgb = [0.13, 0.065, 0.035];
/** What burned through, and what only lay in the smoke. */
const CHAR: Rgb = [0.011, 0.01, 0.01];
const SOOT: Rgb = [0.035, 0.032, 0.03];
const ASH: Rgb = [0.36, 0.35, 0.34];
const RUST: Rgb = [0.2, 0.075, 0.03];
const YELLOW: Rgb = [0.48, 0.28, 0.045];
const TEAL: Rgb = [0.085, 0.19, 0.19];
/** The inside of something empty. */
const HOLLOW: Rgb = [0.03, 0.027, 0.024];
/** The wall of a home, as in `beside.ts`. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.5, BROWN_LOAM[1] * 2.7, BROWN_LOAM[2] * 4.7];

/** Feet go so far into ground that is never quite flat, in meters. */
const SUNK = 0.3;

/** Where a thing stands and how it is turned: takes its own places to those of the whole drawing. */
type Pose = (p: Point) => Point;

/** `pitch` tips its top toward the street, and `roll` tips it to the left. */
function pose(at: Point, yaw = 0, pitch = 0, roll = 0): Pose {
  const matrix = new Matrix4()
    .makeRotationFromEuler(new Euler(pitch, yaw, roll, 'YXZ'))
    .setPosition(...at);
  return (p) => new Vector3(...p).applyMatrix4(matrix).toArray();
}

const paint = (shape: Shape, color: Rgb, gloss = 0.15): Shape =>
  shape.use({ color, gloss, soiled: 0.12 });
const cast = (shape: Shape, light = 1): Shape =>
  shape.use({
    color: [CAST[0] * light, CAST[1] * light, CAST[2] * light],
    finish: FINISH.earth,
    gloss: 0.35,
  });

/** A flat outline, counterclockwise as its front sees it, made this thick to the back. */
function slab(shape: Shape, pose: Pose, outline: readonly (readonly [number, number])[], thick: number, edge?: () => void): void {
  const front = outline.map(([x, y]) => pose([x, y, thick / 2]));
  const back = outline.map(([x, y]) => pose([x, y, -thick / 2]));
  shape.face(front).face(back.toReversed());
  edge?.();
  front.forEach((a, i) => {
    const next = (i + 1) % front.length;
    shape.face([a, back[i]!, back[next]!, front[next]!]);
  });
}

/** A box with sharp edges that may be tilted. `center` is its middle. */
function block(shape: Shape, pose: Pose, [x, y, z]: Point, [w, h, d]: Point): void {
  const [a, b] = [w / 2, h / 2];
  const moved: Pose = (p) => pose([p[0] + x, p[1] + y, p[2] + z]);
  slab(shape, moved, [[-a, -b], [a, -b], [a, b], [-a, b]], d);
}

const rod = (shape: Shape, pose: Pose, from: Point, to: Point, radius: number, sides = 6, end = radius): Shape =>
  shape.bar(pose(from), pose(to), radius, sides, end);

/** Cloth, or a bent sheet, seen from both sides. `place` gets shares from 0 to 1. */
function sheet(
  shape: Shape,
  [columns, rows]: readonly [number, number],
  place: (u: number, v: number) => Point,
  isGone: (column: number, row: number) => boolean = () => false,
  isOneSided = false,
): void {
  const normalAt = (u: number, v: number): Vector3 => {
    const step = 0.01;
    const along = new Vector3(...place(u + step, v)).sub(new Vector3(...place(u - step, v)));
    const up = new Vector3(...place(u, v + step)).sub(new Vector3(...place(u, v - step)));
    return along.cross(up).normalize();
  };
  for (const side of isOneSided ? [1] : [1, -1]) {
    const ids = Array.from({ length: rows + 1 }, (_, row) =>
      Array.from({ length: columns + 1 }, (_, column) => {
        const [u, v] = [column / columns, row / rows];
        const n = normalAt(u, v).multiplyScalar(side);
        const [x, y, z] = place(u, v);
        const off = isOneSided ? 0 : 0.008;
        return shape.vertex([x + n.x * off, y + n.y * off, z + n.z * off], n.toArray());
      }),
    );
    for (let row = 0; row < rows; row += 1)
      for (let column = 0; column < columns; column += 1) {
        if (isGone(column, row)) continue;
        const [a, b] = [ids[row]![column]!, ids[row]![column + 1]!];
        const [c, d] = [ids[row + 1]![column]!, ids[row + 1]![column + 1]!];
        if (side > 0) shape.triangle(a, b, d).triangle(a, d, c);
        else shape.triangle(a, d, b).triangle(a, c, d);
      }
  }
}

/** A low heap with an uneven rim. Its skirt goes into the ground. */
function heap(shape: Shape, random: RandomStream, [x, z]: readonly [number, number], [wide, high, deep]: Point): void {
  const sides = 18;
  const reach = Array.from({ length: sides }, () => random.between(0.8, 1));
  const ring = (share: number, y: number): Point[] =>
    reach.map((out, i) => {
      const angle = (i / sides) * 2 * Math.PI;
      const r = out * share;
      return [x + (Math.sin(angle) * r * wide) / 2, y, z + (Math.cos(angle) * r * deep) / 2];
    });
  const rings = [ring(1, -SUNK), ring(1, 0.02), ring(0.72, high * 0.6), ring(0.35, high)];
  shape.face(rings.at(-1)!);
  for (let level = 1; level < rings.length; level += 1)
    for (let i = 0; i < sides; i += 1) {
      const next = (i + 1) % sides;
      const [low, top] = [rings[level - 1]!, rings[level]!];
      shape.face([low[i]!, low[next]!, top[next]!, top[i]!]);
    }
}

/** A crate without its lid. It stands on the middle of its bottom, and is open to the top. */
function crate(shape: Shape, pose: Pose, [w, h, d]: Point, color: Rgb): void {
  const thick = 0.035;
  paint(shape, HOLLOW).use({ color: [color[0] * 0.4, color[1] * 0.4, color[2] * 0.4] });
  block(shape, pose, [0, thick / 2, 0], [w, thick, d]);
  paint(shape, color);
  const board = h / 2 - 0.02;
  for (const level of [0, 1]) {
    const y = level * (h / 2) + h / 4;
    for (const side of [-1, 1]) {
      block(shape, pose, [0, y, (side * (d - thick)) / 2], [w, board, thick]);
      block(shape, pose, [(side * (w - thick)) / 2, y, 0], [thick, board, d - 2 * thick]);
    }
  }
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      block(shape, pose, [a * (w / 2 - 0.06), h / 2, b * (d / 2 - 0.06)], [0.05, h, 0.05]);
}

/** An empty tin or drum, open at its top end. */
function can(shape: Shape, pose: Pose, radius: number, high: number, color: Rgb, sides = 10): void {
  paint(shape, color, 0.4);
  rod(shape, pose, [0, 0, 0], [0, high, 0], radius, sides);
  paint(shape, HOLLOW);
  const rim = Array.from({ length: sides }, (_, i): Point => {
    const angle = (i / sides) * 2 * Math.PI;
    return pose([Math.sin(angle) * radius * 0.84, high + 0.006, Math.cos(angle) * radius * 0.84]);
  });
  shape.face(rim);
}

/** A chair of bars. It stands on its feet around its own middle. */
function chair(shape: Shape, pose: Pose, size: number, color: Rgb, legs = 4): void {
  const [half, seat, back] = [0.21 * size, 0.45 * size, 0.92 * size];
  paint(shape, color);
  const feet = [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const;
  feet.slice(0, legs).forEach(([x, z]) => {
    rod(shape, pose, [x * half * 1.08, 0, z * half * 1.08], [x * half * 0.92, seat, z * half * 0.92], 0.024 * size);
  });
  block(shape, pose, [0, seat, 0], [half * 2.1, 0.05 * size, half * 2.1]);
  for (const x of [-1, 1])
    rod(shape, pose, [x * half * 0.9, seat, -half * 0.9], [x * half * 0.95, back, -half * 1.25], 0.024 * size);
  for (const share of [0.55, 0.92])
    block(shape, pose, [0, seat + (back - seat) * share, -half * (0.9 + 0.35 * share)], [half * 2, 0.1 * size, 0.03]);
}

/** A bare bed frame that lies on its legs, its head toward +y of its own. */
function bed(shape: Shape, pose: Pose, color: Rgb, [wide, long]: readonly [number, number], gone = 0): void {
  paint(shape, color, 0.3);
  const [x, y] = [wide / 2, long / 2];
  for (const side of [-1, 1]) rod(shape, pose, [side * x, -y, 0], [side * x, y, 0], 0.028);
  for (const end of [-1, 1]) {
    const high = end > 0 ? 0.42 : 0.24;
    for (const side of [-1, 1]) rod(shape, pose, [side * x, end * y, -0.26], [side * x, end * y, high], 0.028);
    for (const z of [0, high]) rod(shape, pose, [-x, end * y, z], [x, end * y, z], 0.026);
    for (const side of [-0.34, 0, 0.34]) rod(shape, pose, [side * wide, end * y, 0], [side * wide, end * y, high], 0.014, 5);
  }
  // A net of wire, of which the picture needs only a few.
  const wires = 10;
  for (let i = gone; i < wires; i += 1) {
    const at = -y + ((i + 0.5) / wires) * long;
    rod(shape, pose, [-x, at, 0], [x, at, 0], 0.01, 3);
  }
  for (const side of [-0.3, -0.1, 0.1, 0.3]) rod(shape, pose, [side * wide, -y + (gone / wires) * long, 0], [side * wide, y, 0], 0.01, 3);
}

/** Pieces that fell where they fell, the larger ones nearer to the middle. */
function rubble(shape: Shape, random: RandomStream, count: number, [x, z]: readonly [number, number], [wide, high, deep]: Point, size: number, use: (i: number) => void): void {
  for (let i = 0; i < count; i += 1) {
    const out = Math.sqrt((i + 0.5) / count);
    const angle = i * 2.4;
    const s = size * (1.25 - 0.75 * out) * random.between(0.75, 1.2);
    use(i);
    const turned = pose(
      [
        x + (Math.sin(angle) * out * wide) / 2,
        high * Math.max(0, 1 - out) ** 0.8 + s * 0.12,
        z + (Math.cos(angle) * out * deep) / 2,
      ],
      random.between(0, 6),
      random.between(-0.5, 0.5),
      random.between(-0.5, 0.5),
    );
    const cut = random.between(0.15, 0.4) * s;
    const [a, b] = [s / 2, s * 0.36];
    slab(shape, turned, [[-a, -b], [a * 0.8, -b], [a, b - cut], [a - cut, b], [-a + cut * 0.6, b * 0.9]], s * 0.6);
  }
}

/** A piece of a house wall with its window, leaned on the house, on what else fell. */
const quake: Draw = (shape, random) => {
  heap(cast(shape, 0.6), random, [-0.35, 0.05], [2.6, 0.42, 1.9]);
  const wall = pose([-0.36, 0, -0.35], 0.06, -0.3, 0.1);
  const broken = (): void => void cast(shape, 0.5);
  // Around the window, each side is a piece of its own, and one corner is missing.
  const thick = 0.24;
  const pieces: (readonly [number, number])[][] = [
    [[-1.1, -0.2], [-0.42, -0.2], [-0.42, 1.98], [-0.72, 2.1], [-0.92, 1.72], [-1.16, 1.58], [-1.04, 0.9]],
    [[-0.42, -0.2], [0.42, -0.2], [0.42, 0.78], [-0.42, 0.78]],
    [[0.42, -0.2], [0.98, -0.2], [1.14, 0.5], [0.9, 0.82], [0.98, 1.22], [0.66, 1.42], [0.42, 1.34]],
    [[-0.42, 1.58], [-0.1, 1.58], [0.02, 1.78], [-0.16, 2.02], [-0.42, 1.98]],
  ];
  for (const piece of pieces) {
    cast(shape, 1.05);
    slab(shape, wall, piece, thick, broken);
  }
  // Its frame is bent, and one side came loose.
  paint(shape, IRON, 0.3);
  const frame: Point[] = [[0.38, 1.3, 0.14], [0.4, 0.82, 0.14], [-0.38, 0.82, 0.14], [-0.38, 1.54, 0.14], [0, 1.5, 0.2], [0.3, 1.66, 0.42]];
  frame.slice(1).forEach((to, i) => rod(shape, wall, frame[i]!, to, 0.04));
  // Steel that held the wall sticks out where it broke.
  paint(shape, RUST);
  const ends: [number, number, number][] = [[-0.95, 1.6, -0.25], [-0.6, 2, 0.1], [-0.2, 1.95, 0.25], [0.75, 1.3, 0.25], [0.95, 1.1, 0.4]];
  for (const [x, y, bend] of ends)
    shape.cord([wall([x, y - 0.1, 0]), wall([x + bend * 0.15, y + 0.18, 0.02]), wall([x + bend * 0.9, y + 0.32, 0.12])], 0.02);
  // Two more pieces lie against it.
  cast(shape, 0.95);
  slab(shape, pose([0.42, -0.02, 0.42], -0.35, -0.75, -0.35), [[-0.5, -0.15], [0.45, -0.1], [0.6, 0.5], [0.2, 0.86], [-0.3, 0.72], [-0.58, 0.3]], 0.22, broken);
  cast(shape, 1);
  slab(shape, pose([-0.98, 0, 0.5], 0.3, -0.9, 0.2), [[-0.4, -0.15], [0.35, -0.15], [0.5, 0.35], [0, 0.66], [-0.45, 0.4]], 0.2, broken);
  rubble(shape, random, 30, [-0.3, 0.3], [2.3, 0.42, 1.4], 0.3, (i) => cast(shape, i % 3 === 0 ? 0.55 : 0.95));
  // What can be used again is sorted beside it.
  for (let row = 0; row < 5; row += 1)
    for (let i = 0; i < (row === 4 ? 1 : 2); i += 1) {
      cast(shape, random.between(0.85, 1.1));
      const at: Point = [1.4 + random.between(-0.02, 0.02), row * 0.19 + 0.05, -0.55 + i * 0.44];
      shape.at(...at, random.between(-0.06, 0.06)).box([0, row === 0 ? -0.25 : -0.09, 0], [0.5, row === 0 ? 0.34 : 0.18, 0.4], 0.03);
    }
  shape.at(0, 0, 0);
  return { width: 3.4, depth: 2.2, height: 2.2 };
};

/** Food crates with nothing in them, every tin that there was, and the big pot on its side. */
const hunger: Draw = (shape, random) => {
  const size: Point = [0.78, 0.5, 0.52];
  // They lie on their sides, so that whoever comes sees that they are empty.
  const column = [-1.22, -0.4, 0.42];
  const rows = [4, 3, 2];
  column.forEach((x, i) => {
    for (let row = 0; row < rows[i]!; row += 1) {
      const turn = random.between(-0.07, 0.07);
      const at: Point = [x + random.between(-0.02, 0.02), row * 0.525 + 0.25, -1.02];
      crate(shape, pose(at, turn, Math.PI / 2, 0), size, (i + row) % 3 === 0 ? PALE : WOOD);
    }
  });
  // Uneven ground must not show a gap below them.
  paint(shape, SOOT);
  shape.box([-0.4, -SUNK, -0.76], [2.36, SUNK, 0.46], 0);
  shape.box([-1.05, -SUNK, 0.42], [0.64, SUNK, 0.44], 0);
  // One was turned over and shaken out.
  crate(shape, pose([0.1, 0.62, 0.3], 0.5, Math.PI + 0.32, 0.1), size, WOOD);
  // The pot is scraped clean.
  const pot = pose([1.28, 0.33, -0.62], -0.35, Math.PI / 2 - 0.1, 0);
  paint(shape, STEEL, 0.5);
  rod(shape, pot, [0, 0, 0], [0, 0.62, 0], 0.35, 20);
  paint(shape, IRON, 0.4);
  rod(shape, pot, [0, 0.58, 0], [0, 0.635, 0], 0.375, 20);
  paint(shape, HOLLOW);
  rod(shape, pot, [0, 0.62, 0], [0, 0.642, 0], 0.325, 20);
  // Tins without a lid.
  for (let i = 0; i < 40; i += 1) {
    const out = Math.sqrt((i + 0.5) / 40);
    const angle = i * 2.4;
    const high = 0.34 * (1 - out) ** 0.9;
    const at: Point = [0.75 + Math.sin(angle) * out * 0.85, high + 0.07, 0.38 + Math.cos(angle) * out * 0.57];
    can(shape, pose(at, random.between(0, 6.3), random.between(1.1, 1.7), 0), 0.075, 0.2, i % 7 === 0 ? RUST : STEEL, 7);
  }
  // Bowls that nobody needs are stacked upside down.
  crate(shape, pose([-1.05, 0.42, 0.42], 0.15, Math.PI, 0), [0.7, 0.45, 0.5], PALE);
  paint(shape, LINEN, 0.3);
  for (const [x, count] of [[-1.2, 6], [-0.9, 4]] as const)
    for (let i = 0; i < count; i += 1)
      shape.lathe([[0.125, 0], [0.12, 0.035], [0.07, 0.085], [0, 0.09]], 12, [x, 0.42 + i * 0.05, 0.42]);
  return { width: 3.4, depth: 2.2, height: 2.35 };
};

/** Many beds at once, stood on end, and what people lay on in them. */
const illness: Draw = (shape) => {
  const size = [0.86, 1.95] as const;
  const white: Rgb = [0.6, 0.6, 0.55];
  // No two lean alike, as they were carried out in a hurry.
  const leaning = [[-1.15, -0.05, -0.24], [-0.3, 0.1, -0.2], [0.62, -0.14, -0.16], [1.02, 0.1, -0.27]] as const;
  leaning.forEach(([x, roll, pitch], i) =>
    bed(shape, pose([x, 0.93, -0.6 + (i === 3 ? 0.24 : 0)], 0, pitch, roll), i % 2 ? PALE : white, size),
  );
  // One stands as a bed does, and carries the mattresses of all.
  const high = 0.27;
  bed(shape, pose([-0.55, high, 0.52], Math.PI / 2, -Math.PI / 2, 0), white, size);
  for (const x of [-1.525, 0.425])
    for (const z of [0.09, 0.95]) shape.bar([x, -SUNK, z], [x, 0.05, z], 0.028, 6);
  const mattress = (x: number, level: number, yaw: number, color: Rgb): void => {
    shape.at(x, high + 0.03 + level * 0.15, 0.52, yaw);
    paint(shape, color, 0.05).box([0, 0, 0], [1.72, 0.15, 0.74], 0.05);
  };
  mattress(-0.55, 0, 0, [0.38, 0.34, 0.27]);
  mattress(-0.52, 1, 0.05, LINEN);
  mattress(-0.57, 2, -0.06, [0.46, 0.43, 0.37]);
  shape.at(0, 0, 0);
  const top = high + 0.03 + 0.45;
  paint(shape, STAIN, 0.05);
  for (const [x, z, a, b] of [[-0.85, 0.55, 0.36, 0.24], [-0.5, 0.66, 0.22, 0.18], [-0.05, 0.45, 0.15, 0.12]] as const)
    shape.ball([x, top, z], [a, 0.01, b], 12);
  for (const [x, y, w] of [[-0.8, 0.645, 0.5], [-0.3, 0.345, 0.3]] as const)
    shape.box([x, y, 0.893], [w, 0.09, 0.02], 0);
  // Rolled ones lie on each other, with their ends to the street.
  for (const [x, y, color] of [[0.85, 0.15, LINEN], [1.29, 0.15, [0.42, 0.38, 0.3]], [1.07, 0.52, [0.5, 0.46, 0.38]]] as const) {
    paint(shape, color, 0.05).bar([x, y, 0.2], [x, y, 0.95], 0.215, 14);
    paint(shape, STAIN);
    for (const z of [0.36, 0.74]) shape.bar([x, y, z], [x, y, z + 0.035], 0.221, 14);
    const spiral = Array.from({ length: 19 }, (_, i): Point => {
      const [angle, radius] = [i * 0.7, 0.03 + 0.0085 * i];
      return [x + Math.sin(angle) * radius, y + Math.cos(angle) * radius, 0.955];
    });
    shape.cord(spiral, 0.012, 4);
  }
  return { width: 3.3, depth: 2.2, height: 2.05 };
};

/** Cabinets that burned from the inside, pulled out with their cables. */
const flare: Draw = (shape, random) => {
  const cabinet = (at: Point, yaw: number, roll: number, high: number, color: Rgb): Pose => {
    const own = pose(at, yaw, 0, roll);
    const [w, d] = [0.82, 0.62];
    paint(shape, color, 0.3);
    for (const x of [-1, 1]) block(shape, own, [x * (w / 2 - 0.02), high / 2 - 0.1, 0], [0.04, high + 0.2, d]);
    block(shape, own, [0, high - 0.02, 0], [w, 0.04, d]);
    block(shape, own, [0, high / 2, -d / 2 + 0.02], [w, high, 0.04]);
    block(shape, own, [0, 0.03, 0], [w, 0.16, d]);
    // Fire came out of it, and blackened it from the edge.
    paint(shape, CHAR, 0.05);
    block(shape, own, [0, high / 2, -0.06], [w - 0.09, high - 0.1, 0.4]);
    for (const x of [-1, 1]) block(shape, own, [x * (w / 2 - 0.002), high * 0.72, d / 2 - 0.16], [0.012, high * 0.5, 0.33]);
    block(shape, own, [0, high + 0.002, 0.12], [w + 0.01, 0.012, d - 0.22]);
    // Shelves of circuits, sagging.
    for (let y = 0.25; y < high - 0.15; y += 0.36) {
      const tilt = random.between(-0.09, 0.09);
            if (random.chance(0.7)) {
        // What was on it ran down.
        const x = random.between(-0.25, 0.25);
        paint(shape, CHAR, 0.4);
        for (const [side, long] of [[-0.06, 0.2], [0.03, 0.3]] as const)
          rod(shape, own, [x + side, y + 0.05, 0.2], [x + side, y - long, 0.22], 0.05, 6, 0.015);
      }
      paint(shape, random.chance(0.35) ? RUST : [0.16, 0.16, 0.155], 0.3);
      const unit = pose([0, 0, 0], 0, 0, tilt);
      block(shape, (p) => own(unit([p[0], p[1], p[2]]).map((v, i) => (i === 1 ? v + y : v)) as unknown as Point), [0, 0, 0.17], [w - 0.13, 0.045, 0.14]);
    }
    return own;
  };
  const door = (own: Pose, hinge: number, high: number, open: number, color: Rgb): void => {
    const at = pose([hinge * 0.41, 0, 0.31], hinge * open);
    const moved: Pose = (p) => own(at(p));
    paint(shape, color, 0.3);
    block(shape, moved, [-hinge * 0.39, high / 2, 0], [0.76, high - 0.12, 0.035]);
    paint(shape, CHAR, 0.05);
    block(shape, moved, [-hinge * 0.39, high * 0.56, -0.022], [0.7, high * 0.8, 0.02]);
  };
  const first = cabinet([-1.05, 0, -0.7], 0.06, 0, 1.95, PALE);
  door(first, -1, 1.95, 1.9, PALE);
  const second = cabinet([-0.1, 0, -0.72], -0.04, 0.03, 1.95, PALE);
  door(second, 1, 1.95, 1.75, PALE);
  // The third one was tipped over on its side.
  cabinet([1.43, 0.41, 0], -0.35, Math.PI / 2, 1, PALE);
  // Cables hang out of them, melted together.
  for (let i = 0; i < 13; i += 1) {
    paint(shape, i % 5 === 0 ? RUST : i % 5 === 1 ? [0.13, 0.12, 0.11] : CHAR, 0.35);
    const x = (i % 2 ? -1.05 : -0.1) + random.between(-0.22, 0.22);
    const high = random.between(0.45, 1.6);
    const out = random.between(-0.3, 0.1);
    const way = (i % 2 ? 1 : -1) * random.between(0.1, 0.45);
    // It bends over the edge, hangs, and lies in a loop on the ground.
    const points: Point[] = [
      [x, high, -0.6],
      [x, high + 0.03, -0.42],
      [x + way * 0.1, high - 0.1, out - 0.06],
      [x + way * 0.2, high * 0.55, out],
      [x + way * 0.3, 0.16, out + 0.03],
    ];
    const radius = random.between(0.16, 0.3);
    for (let k = 0; k <= 9; k += 1) {
      const angle = (k / 9) * random.between(4.6, 5) * (i % 2 ? 1 : -1);
      points.push([
        x + way + Math.sin(angle) * radius * 1.3,
        0.05 + random.between(0, 0.13),
        out + 0.14 + radius + 0.1 - Math.cos(angle) * radius,
      ]);
    }
    shape.cord(points, random.between(0.026, 0.044), 6);
  }
  paint(shape, CHAR, 0.45);
  shape.ball([-0.5, 0.02, 0.55], [0.5, 0.15, 0.3], 12).ball([-0.15, 0.02, 0.7], [0.35, 0.1, 0.22], 10);
  return { width: 3.3, depth: 2.1, height: 1.95 };
};

/** What a home had in it, black, on a bed of ash. */
const fire: Draw = (shape, random) => {
  paint(shape, ASH, 0.02);
  heap(shape, random, [0, 0.05], [3.35, 0.1, 2.1]);
  paint(shape, SOOT, 0.02);
  heap(shape, random, [-0.5, -0.35], [2.2, 0.3, 1.3]);
  // Roof beams, thinner where they burned longer.
  const beams: [Point, Point, number, number][] = [
    [[-1.45, -0.1, 0.1], [-0.65, 2.2, -1], 0.1, 0.05],
    [[-1.0, -0.1, 0.25], [-1.35, 1.75, -1], 0.09, 0.03],
    [[-0.35, -0.1, 0.05], [-0.95, 1.95, -0.98], 0.1, 0.035],
    [[-1.6, 0.16, 0.42], [-0.1, 0.34, -0.1], 0.1, 0.045],
    [[0.15, -0.1, -0.2], [-0.15, 1.5, -1], 0.085, 0.025],
  ];
  for (const [from, to, thick, end] of beams) {
    paint(shape, CHAR, 0.3).bar(from, to, thick, 5, end);
  }
  // A child's bed and a chair that has lost a leg.
  bed(shape, pose([0.8, 0.33, -0.5], Math.PI / 2 + 0.1, -Math.PI / 2, 0), CHAR, [0.7, 1.35], 4);
  chair(shape, pose([0.05, 0.03, 0.5], 0.35, 0, 0.1), 1.05, CHAR, 3);
  // One thing that fire does not harm.
  paint(shape, [0.42, 0.1, 0.05], 0.5);
  shape.lathe([[0.1, 0], [0.14, 0.03], [0.14, 0.12], [0.07, 0.19], [0, 0.2]], 14, [-0.85, 0.05, 0.72]);
  shape.cord([[-0.96, 0.2, 0.72], [-0.94, 0.32, 0.72], [-0.85, 0.36, 0.72], [-0.76, 0.32, 0.72], [-0.74, 0.2, 0.72]], 0.016);
  return { width: 3.4, depth: 2.2, height: 2.2 };
};

/** A mast, panels, and torn cloth that stick out of the sand which the storm piled up. */
const storm: Draw = (shape) => {
  shape.use({ color: BROWN_LOAM, finish: FINISH.soil });
  const crest = (x: number, z: number): number => {
    // It is highest at the left, and runs out along the wall.
    const ease = (t: number): number => Math.min(1, Math.max(0, t)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, t)));
    const along = ease((x + 1.7) / 1) * (1 - ease((x + 0.9) / 2.6));
    const reach = 0.5 + 1.4 * Math.sqrt(along) + 0.08 * Math.sin(5 * x);
    const across = Math.max(0, 1 - Math.max(0, z + 0.95) / reach) ** 1.35;
    return 1.15 * along * across - 0.1;
  };
  sheet(shape, [26, 16], (u, v) => {
    const [x, z] = [-1.7 + 3.4 * u, 1.05 - 2.15 * v];
    return [x, crest(x, z), z];
  }, undefined, true);
  // The mast broke at its foot and fell on the house.
  const mast = pose([-1.3, 0.06, 0.15], 0, -0.3, -0.72);
  const long = 2.65;
  paint(shape, [0.5, 0.48, 0.44], 0.35);
  const rails: readonly (readonly [number, number])[] = [[-0.13, 0.08], [0.13, 0.08], [0, -0.13]];
  for (const [x, z] of rails) rod(shape, mast, [x, -0.3, z], [x, long, z], 0.03);
  for (let i = 0; i < 8; i += 1)
    rails.forEach(([x, z], k) => {
      const [nx, nz] = rails[(k + 1) % 3]!;
      rod(shape, mast, [x, (i * long) / 8, z], [nx, ((i + 1) * long) / 8, nz], 0.016, 5);
    });
  // Cloth of a roof hangs on it in rags.
  paint(shape, [0.46, 0.17, 0.06], 0.05);
  const torn = [7, 9, 6, 4, 8, 9, 5, 7, 3, 6];
  sheet(shape, [10, 9], (u, v) => {
    const top = mast([0.05, 0.8 + 1.75 * u, 0.14]);
    const drop = 1.15 * v;
    return [top[0] - 0.12 * v, Math.max(top[1] - drop, crest(top[0], top[2] + 0.2) - 0.05), top[2] + 0.06 + 0.09 * Math.sin(u * 17 + v * 2) * v + 0.16 * v];
  }, (column, row) => row >= torn[column]!);
  // Panels stand in the sand as the wind stuck them in.
  const panel = (at: Point, yaw: number, pitch: number, roll: number): void => {
    const own = pose(at, yaw, pitch, roll);
    paint(shape, [0.02, 0.035, 0.07], 0.7);
    slab(shape, own, [[-0.42, -0.4], [0.42, -0.4], [0.42, 0.75], [0.12, 1], [-0.05, 0.84], [-0.42, 1.02]], 0.04);
    paint(shape, STEEL, 0.4);
    for (const x of [-0.42, 0.42]) rod(shape, own, [x, -0.4, 0], [x, x < 0 ? 1.04 : 0.78, 0], 0.028, 5);
    for (const y of [0, 0.36, 0.7]) rod(shape, own, [-0.42, y, 0.022], [0.42, y, 0.022], 0.012, 4);
  };
  panel([-0.55, 0.28, 0.25], 0.25, -0.4, 0.3);
  panel([1.1, 0.28, -0.3], -0.3, -0.42, -0.2);
  paint(shape, IRON, 0.3);
  shape.cord([mast([0, 2.5, 0.1]), [1.15, 0.9, -0.25], [1.1, 0.05, 0.3], [0.7, 0.02, 0.7], [0.2, 0.03 + Math.max(0, crest(0.2, 0.8)), 0.85]], 0.018);
  return { width: 3.4, depth: 2.2, height: 2.1 };
};

/** All that one house had, set out neatly before its door, down to the smallest boots. */
const emptied: Draw = (shape) => {
  // The table, and the chairs of everybody on it: two large ones, and two small ones.
  const [middle, high] = [-0.55, 0.74];
  paint(shape, WOOD);
  shape.box([middle, high - 0.06, -0.55], [1.9, 0.07, 0.85], 0.015);
  for (const x of [-0.85, 0.85])
    for (const z of [-0.34, 0.34]) shape.bar([middle + x, -SUNK, -0.55 + z], [middle + x, high - 0.05, -0.55 + z], 0.035, 6);
  const chairs: [number, number, Rgb][] = [[-1.2, 1, PALE], [-0.62, 1, PALE], [-0.12, 0.72, PALE], [0.24, 0.55, YELLOW]];
  for (const [x, size, color] of chairs)
    chair(shape, pose([x, high + 0.485 * size, -0.06 - 0.19 * size], 0, Math.PI, 0), size, color);
  // Clothes, folded, a stack for each.
  shape.at(1.15, 0, -0.55);
  paint(shape, WOOD).box([0, -0.25, 0], [1.0, 0.75, 0.6], 0.02);
  const stacks: [number, number, number][] = [[-0.3, 0.36, 7], [0.06, 0.32, 5], [0.35, 0.22, 3]];
  const cloth: readonly Rgb[] = [LINEN, TEAL, PALE, [0.29, 0.115, 0.05], [0.2, 0.2, 0.19]];
  stacks.forEach(([x, wide, count], k) => {
    for (let i = 0; i < count; i += 1)
      paint(shape, cloth[(i * 2 + k) % cloth.length]!, 0.05).box([x, 0.5 + i * 0.065, 0], [wide, 0.065, wide * 1.15], 0.022);
  });
  shape.at(0, 0, 0);
  // Boots in a row on a board, toes to the street.
  paint(shape, PALE).box([0, -0.25, 0.68], [3.1, 0.33, 0.42], 0.015);
  const boots: [number, number][] = [[-1.25, 1.15], [-0.55, 1.05], [0.1, 0.72], [0.62, 0.5]];
  for (const [x, size] of boots)
    for (const side of [-1, 1]) {
      const at = x + side * 0.1 * size;
      paint(shape, [0.045, 0.035, 0.03], 0.3);
      shape.bar([at, 0.12, 0.6], [at, 0.08 + 0.34 * size, 0.58], 0.065 * size, 10, 0.075 * size);
      shape.ball([at, 0.08 + 0.055 * size, 0.6 + 0.1 * size], [0.06 * size, 0.07 * size, 0.17 * size], 10);
      paint(shape, HOLLOW).bar([at, 0.08 + 0.34 * size, 0.58], [at, 0.087 + 0.34 * size, 0.58], 0.055 * size, 10);
    }
  // A ball lies at the end of it.
  paint(shape, [0.5, 0.1, 0.045], 0.3).ball([1.2, 0.2, 0.68], 0.13, 16);
  return { width: 3.3, depth: 2, height: 1.7 };
};

/** Tools of a whole crew, thrown on one heap. */
const council: Draw = (shape, random) => {
  const tool = (own: Pose, kind: number, long: number): void => {
    paint(shape, kind % 2 ? WOOD : PALE, 0.2);
    rod(shape, own, [0, 0, 0], [0, long, 0], 0.026);
    if (kind % 3 === 0) {
      // A shovel.
      paint(shape, kind % 2 ? IRON : STEEL, 0.5);
      slab(shape, own, [[-0.15, long - 0.02], [0.15, long - 0.02], [0.16, long + 0.22], [0, long + 0.38], [-0.16, long + 0.22]], 0.03);
    } else if (kind % 3 === 1) {
      // A pick.
      paint(shape, IRON, 0.5);
      const head: Point[] = [[-0.4, long - 0.15, 0], [-0.16, long - 0.02, 0], [0, long, 0], [0.16, long - 0.02, 0], [0.4, long - 0.15, 0]];
      head.slice(1).forEach((to, i) => rod(shape, own, head[i]!, to, i === 0 ? 0.012 : 0.036, 5, i === 3 ? 0.012 : 0.036));
    } else {
      // A hammer.
      paint(shape, IRON, 0.5);
      block(shape, own, [0, long, 0], [0.28, 0.11, 0.11]);
    }
  };
  // Their chests lie below, and what was thrown onto those slid down toward the street.
  for (const [x, y, z, yaw, roll] of [[-1.1, 0.02, -0.72, 0.1, 0.04], [-0.3, 0.02, -0.7, -0.08, -0.05], [-0.75, 0.45, -0.78, 0.15, 0.12], [-0.7, -0.06, -0.25, -0.1, 0.02]] as const) {
    paint(shape, y > 0.4 ? RUST : SOOT);
    block(shape, pose([x, y + 0.2, z], yaw, 0, roll), [0, 0, 0], [0.78, 0.46, 0.5]);
  }
  const slope = pose([-0.53, 0.5, -0.28], 0, -0.82, 0);
  const rolls = [1.3, -1.1, 0.5, -2.2, 2.6, -0.4, 1.9, -1.7, 0.9, 3.0, -0.75, 0.15, 2.2, -2.8, 0.55, -0.3];
  rolls.forEach((roll, i) => {
    const across = (((i * 0.382) % 1) - 0.5) * 1.1;
    const own = pose([across, random.between(-0.12, 0.12), 0.05 + 0.022 * i], 0, random.between(-0.05, 0.05), roll);
    tool((p) => slope(own([p[0], p[1] - 0.66, p[2]])), i, random.between(0.95, 1.1));
  });
  // Helmets on it and around it.
  const helmets: Point[] = [[0.62, -0.01, 0.72], [-1.3, -0.01, 0.84], [-0.05, -0.01, 0.92], [-0.75, 0.93, -0.78]];
  for (const [x, y, z] of helmets) {
    shape.at(x, y, z, x * 5);
    paint(shape, YELLOW, 0.5).lathe([[0.15, 0], [0.145, 0.09], [0.1, 0.16], [0, 0.185]], 14);
    shape.box([0, 0, 0.1], [0.24, 0.025, 0.2], 0.01);
  }
  shape.at(0, 0, 0);
  // The barrow was dumped with the rest.
  const barrow = pose([1.18, 0.34, -0.15], -0.5, 0.15, 1.85);
  paint(shape, TEAL, 0.35);
  const [w, l] = [0.34, 0.45];
  const rim: Point[] = [[-w, 0.34, -l], [w, 0.34, -l], [w, 0.34, l], [-w, 0.34, l]];
  const base: Point[] = [[-w * 0.6, 0, -l * 0.6], [w * 0.6, 0, -l * 0.6], [w * 0.6, 0, l * 0.6], [-w * 0.6, 0, l * 0.6]];
  const both = (points: Point[]): void => void shape.face(points.map(barrow)).face(points.toReversed().map((p) => barrow([p[0] * 0.97, p[1] + 0.012, p[2] * 0.97])));
  both(base);
  rim.forEach((_, i) => both([base[i]!, rim[i]!, rim[(i + 1) % 4]!, base[(i + 1) % 4]!]));
  paint(shape, IRON, 0.3);
  for (const x of [-1, 1]) {
    rod(shape, barrow, [x * 0.12, -0.08, 0.72], [x * 0.3, 0.06, -1], 0.024);
    rod(shape, barrow, [x * 0.24, 0, -0.3], [x * 0.26, -0.26, -0.36], 0.02);
  }
  rod(shape, barrow, [-0.05, -0.08, 0.72], [0.05, -0.08, 0.72], 0.2, 16);
  return { width: 3.4, depth: 2.2, height: 1.35 };
};

/** The suit of somebody who fell, laid out on two crates, and the ladder that broke. */
const death: Draw = (shape) => {
  const suit: Rgb = [0.6, 0.57, 0.5];
  const top = 0.66;
  for (const x of [-0.95, 0.35]) {
    shape.at(x, 0, 0.1);
    paint(shape, WOOD).box([0, -0.25, 0], [0.6, 0.84, 0.62], 0.02);
  }
  shape.at(0, 0, 0);
  paint(shape, TEAL).box([-0.3, top - 0.07, 0.1], [2.3, 0.07, 0.8], 0.015);
  // It is empty, and lies flat.
  paint(shape, suit, 0.1);
  shape.ball([-0.52, top + 0.1, 0.1], [0.4, 0.13, 0.29], 16);
  shape.ball([-0.15, top + 0.09, 0.1], [0.24, 0.11, 0.23], 14);
  for (const side of [-1, 1]) {
    const z = 0.1 + side * 0.13;
    shape.cord([[-0.12, top + 0.08, z], [0.25, top + 0.08, z + side * 0.03], [0.6, top + 0.07, z + side * 0.04]], 0.085, 8);
    shape.ball([0.62, top + 0.08, z + side * 0.04], 0.085, 8);
    paint(shape, IRON, 0.3).box([0.72, top, z + side * 0.04], [0.15, 0.27, 0.13], 0.03);
    paint(shape, suit, 0.1);
  }
  // One sleeve hangs over the edge.
  shape.cord([[-0.72, top + 0.1, 0.3], [-0.62, top + 0.09, 0.48], [-0.55, top - 0.08, 0.57], [-0.54, top - 0.36, 0.57]], 0.07, 8);
  shape.ball([-0.72, top + 0.1, 0.3], 0.085, 8);
  paint(shape, IRON, 0.3).ball([-0.54, top - 0.41, 0.57], [0.06, 0.1, 0.06], 8);
  paint(shape, suit, 0.1).cord([[-0.72, top + 0.1, -0.1], [-0.45, top + 0.08, -0.22], [-0.1, top + 0.07, -0.24]], 0.07, 8);
  // The tear.
  paint(shape, HOLLOW, 0.02).ball([-0.5, top + 0.14, 0.24], [0.2, 0.1, 0.13], 10);
  // The helmet, with its visor broken.
  paint(shape, suit, 0.4).ball([-1.17, top + 0.19, 0.1], 0.2, 18);
  paint(shape, IRON, 0.4).bar([-1.17, top, 0.1], [-1.17, top + 0.05, 0.1], 0.17, 16);
  paint(shape, [0.02, 0.022, 0.03], 0.9).ball([-1.14, top + 0.2, 0.17], [0.16, 0.13, 0.155], 16);
  paint(shape, [0.7, 0.72, 0.72], 0.3);
  const hit: Point = [-1.1, top + 0.22, 0.327];
  for (const [x, y, back] of [[-0.11, 0.05, 0.03], [-0.07, -0.08, 0.025], [0.05, 0.08, 0.02], [0.09, -0.03, 0.025], [0.0, -0.1, 0.03]] as const)
    shape.bar(hit, [hit[0] + x, hit[1] + y, hit[2] - back], 0.008, 4);
  // The ladder: its upper half hangs by one rail.
  paint(shape, YELLOW, 0.25);
  const low = pose([1.1, -0.2, -0.42], 0, -0.2, -0.03);
  for (const x of [-0.24, 0.24]) rod(shape, low, [x, 0, 0], [x, x < 0 ? 1.55 : 1.38, 0], 0.034);
  for (const y of [0.45, 0.75, 1.05]) rod(shape, low, [-0.24, y, 0], [0.24, y, 0], 0.024);
  const upper = pose(low([-0.24, 1.53, 0]), 0.1, 0.1, 2.3);
  for (const x of [0, 0.48]) rod(shape, upper, [x, x ? 0.16 : 0, 0], [x, 1.1, 0], 0.034);
  for (const y of [0.28, 0.58, 0.88]) rod(shape, upper, [0, y, 0], [0.48, y, 0], 0.024);
  return { width: 3.1, depth: 2, height: 2.1 };
};

/** A rack of spare parts, still painted at one end, and melted at the other. */
const burnedStores: Draw = (shape, random) => {
  paint(shape, SOOT, 0.02);
  heap(shape, random, [0.35, 0.1], [2.5, 0.14, 1.9]);
  const at = -0.68;
  const [front, back] = [at + 0.28, at - 0.28];
  // The left end stands, the next posts buckled, and the right ones lie.
  const posts: [Rgb, Point[]][] = [
    [YELLOW, [[-1.55, -SUNK, 0], [-1.55, 1, 0], [-1.52, 2.15, 0]]],
    [SOOT, [[-0.35, -SUNK, 0], [-0.33, 0.9, 0.02], [-0.16, 1.45, 0.1], [0.12, 1.75, 0.18]]],
    [CHAR, [[1.25, -SUNK, 0], [1.22, 0.42, 0.05], [0.98, 0.78, 0.2], [0.58, 0.95, 0.34]]],
  ];
  for (const [color, points] of posts)
    for (const z of [front, back]) {
      paint(shape, color, 0.25);
      points.slice(1).forEach((to, i) => {
        const from = points[i]!;
        shape.bar([from[0], from[1], from[2] + z], [to[0], to[1], to[2] + z], 0.045, 5);
      });
    }
  paint(shape, YELLOW, 0.25);
  for (const y of [0.3, 1.1, 1.9]) shape.bar([-1.54, y, front], [-1.54, y + 0.2, back], 0.025, 5);
  const shelf = (from: readonly [number, number], to: readonly [number, number], sag: number, color: Rgb): void => {
    paint(shape, color, 0.15);
    for (const lift of [0, 0.05])
      sheet(shape, [8, 2], (u, v) => [
        from[0] + (to[0] - from[0]) * u,
        from[1] + (to[1] - from[1]) * u - sag * Math.sin(Math.PI * u) + lift,
        at + 0.31 - 0.62 * v + 0.16 * u * u * (from[0] > -1 ? 1 : 0.3),
      ]);
  };
  shelf([-1.55, 0.45], [-0.35, 0.4], 0.05, SOOT);
  shelf([-1.55, 1.15], [-0.3, 1], 0.16, SOOT);
  shelf([-1.53, 1.88], [-0.02, 1.52], 0.34, SOOT);
  shelf([-0.33, 1.02], [1.05, 0.66], 0.5, CHAR);
  shelf([-0.35, 0.4], [1.22, 0.16], 0.2, CHAR);
  // What lay on it: blackened boxes, and parts that ran over the edge.
  paint(shape, [0.24, 0.2, 0.15]).box([-1.28, 0.49, at], [0.36, 0.34, 0.4], 0.03);
  paint(shape, SOOT).box([-0.82, 0.47, at], [0.38, 0.28, 0.42], 0.03);
  paint(shape, TEAL, 0.3).bar([-1.25, 1.12, at], [-1.25, 1.52, at], 0.15, 14);
  paint(shape, CHAR, 0.5).ball([-0.78, 1.09, at + 0.08], [0.28, 0.17, 0.28], 12);
  for (const [x, y, long] of [[-0.9, 1.06, 0.42], [-0.74, 1.05, 0.64], [-0.63, 1.03, 0.3]] as const)
    shape.bar([x, y, front + 0.1], [x, y - long, front + 0.12], 0.05, 7, 0.015);
  // Drums: one burst, one lies, one sank in.
  const burst = pose([0.15, -0.05, 0.42], 0.4, 0, 0.06);
  paint(shape, RUST, 0.2);
  rod(shape, burst, [0, 0, 0], [0, 0.55, 0], 0.27, 16);
  paint(shape, CHAR, 0.1);
  rod(shape, burst, [0, 0.5, 0], [0, 0.56, 0], 0.25, 16);
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * 2 * Math.PI;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const [r, o, h] = [0.27, random.between(0.34, 0.46), random.between(0.72, 0.92)];
    const petal: Point[] = [[s * r - c * 0.09, 0.53, c * r + s * 0.09], [s * r + c * 0.09, 0.53, c * r - s * 0.09], [s * o, h, c * o]];
    paint(shape, RUST, 0.2).face(petal.map(burst));
    paint(shape, CHAR, 0.1).face(petal.toReversed().map(burst));
  }
  can(shape, pose([0.75, 0.24, 0.42], 0.9, Math.PI / 2 - 0.03, 0), 0.27, 0.8, SOOT, 16);
  paint(shape, RUST, 0.2).bar([1.35, -0.2, 0.0], [1.3, 0.42, 0.04], 0.26, 14, 0.2);
  // Wheels whose tires burned away.
  paint(shape, IRON, 0.3);
  for (const [x, z, r] of [[-0.85, 0.35, 0.3], [-1.05, 0.55, 0.26]] as const) {
    const wheel = pose([x, 0.02 + (x < -1 ? 0.07 : 0), z], 0, -0.15 * (x < -1 ? 1 : 0), 0.1);
    const ring = Array.from({ length: 17 }, (_, i): Point => wheel([Math.sin((i * Math.PI) / 8) * r, 0, Math.cos((i * Math.PI) / 8) * r]));
    shape.cord(ring, 0.035, 6);
    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI) / 3;
      rod(shape, wheel, [Math.sin(a) * r, 0, Math.cos(a) * r], [-Math.sin(a) * r, 0, -Math.cos(a) * r], 0.018, 5);
    }
  }
  return { width: 3.4, depth: 2.1, height: 2.2 };
};

export const DRAWINGS: Drawings = {
  quake,
  hunger,
  illness,
  flare,
  fire,
  storm,
  emptied,
  council,
  death,
  'burned-stores': burnedStores,
};
