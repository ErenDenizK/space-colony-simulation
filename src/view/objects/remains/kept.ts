/**
 * What people keep on purpose after something bad: one thing that is set apart, and the daily use
 * that has grown around it. Each looks toward +z, and a wall may stand behind it.
 */

import { Vector3 } from 'three';
import type { RandomStream } from '../../../core/random.ts';
import type { Rgb } from '../../look.ts';
import { BROWN_LOAM, FINISH } from '../model.ts';
import type { Point, Shape } from '../shape.ts';
import type { Drawings, Extent } from './kinds.ts';

const IRON: Rgb = [0.075, 0.08, 0.08];
const STEEL: Rgb = [0.3, 0.31, 0.3];
const PALE: Rgb = [0.36, 0.31, 0.25];
const LINEN: Rgb = [0.62, 0.59, 0.52];
const CLOTH: Rgb = [0.4, 0.31, 0.2];
const DOOR: Rgb = [0.05, 0.13, 0.105];
const RUST: Rgb = [0.29, 0.115, 0.05];
const TEAL: Rgb = [0.085, 0.165, 0.165];
const OCHRE: Rgb = [0.42, 0.25, 0.06];
const SOOT: Rgb = [0.011, 0.01, 0.009];
const CHAR: Rgb = [0.028, 0.025, 0.023];
const LEAF: Rgb = [0.07, 0.17, 0.035];
const SAND: Rgb = [0.42, 0.29, 0.16];
const LOAM: Rgb = [BROWN_LOAM[0] * 0.5, BROWN_LOAM[1] * 0.5, BROWN_LOAM[2] * 0.55];
const CAST: Rgb = [BROWN_LOAM[0] * 1.5, BROWN_LOAM[1] * 2.7, BROWN_LOAM[2] * 4.7];
/** Feet go so far into the ground, which is never quite flat, in meters. */
const SUNK = 0.3;

const painted = (shape: Shape, color: Rgb, gloss = 0.2): Shape =>
  shape.use({ color, gloss, soiled: 0.12 });
const cast = (shape: Shape, light = 1): Shape =>
  shape.use({
    ...{ color: [CAST[0] * light, CAST[1] * light, CAST[2] * light] },
    ...{ finish: FINISH.earth, gloss: 0.35, soiled: 0.3 },
  });

/** A board from one end to the other. `across` is the direction of its width. */
function board(shape: Shape, from: Point, to: Point, across: Point, width: number, thick: number): void {
  const along = new Vector3(...to).sub(new Vector3(...from));
  const middle = new Vector3(...from).addScaledVector(along, 0.5);
  const u = along.clone().multiplyScalar(0.5);
  const w = along.clone().cross(new Vector3(...across)).normalize();
  const v = w.clone().cross(along).normalize().multiplyScalar(width / 2);
  w.multiplyScalar(thick / 2);
  const sides = [
    [u, v, w],
    [v, w, u],
    [w, u, v],
  ] as const;
  for (const [a, b, out] of sides)
    for (const s of [1, -1]) {
      const at = (i: number, j: number): Point =>
        middle.clone().addScaledVector(a, i).addScaledVector(b, j).addScaledVector(out, s).toArray();
      const points = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
      shape.face(s > 0 ? points : points.reverse());
    }
}

/** An outline in x and y, counterclockwise, that reaches from `back` to `front`. */
function plate(shape: Shape, outline: readonly (readonly [number, number])[], back: number, front: number): void {
  shape.face(outline.map(([x, y]): Point => [x, y, front]));
  shape.face(outline.map(([x, y]): Point => [x, y, back]).reverse());
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length]!;
    shape.face([
      [x, y, front],
      [x, y, back],
      [nx, ny, back],
      [nx, ny, front],
    ]);
  });
}

/** An open vessel with a wall, filled up to `full` of its height. */
function vessel(shape: Shape, at: Point, [low, high]: readonly [number, number], height: number, filling: Rgb, full = 0.85, bulge = 0): void {
  const inner = high - 0.025;
  shape.lathe([[0, 0], [low, 0], [high, height], [inner, height], [inner, height * full]], 14, at);
  painted(shape, filling, 0.05).lathe([[inner, height * full], [inner * 0.5, height * (full + bulge * 0.8)], [0, height * (full + bulge)]], 14, at);
}

/** A pair of boots side by side, with the toes toward +z. */
function boots(shape: Shape, [x, y, z]: Point, size = 1, color: Rgb = CHAR): void {
  painted(shape, color, 0.3);
  for (const side of [-1, 1]) {
    const at = x + side * 0.085 * size;
    shape.bar([at, y + 0.04, z], [at, y + 0.32 * size, z - 0.02], 0.062 * size, 8, 0.072 * size);
    shape.box([at, y, z + 0.07 * size], [0.125 * size, 0.12 * size, 0.3 * size], 0.04);
  }
}

/** A chair around the origin that looks toward +z. `high` is the height of its seat. */
function chair(shape: Shape, high: number, color: Rgb, back = high * 2.05): void {
  const [w, d] = [high * 0.98, high * 0.92];
  painted(shape, color).box([0, high - 0.05, 0], [w, 0.06, d], 0.015);
  for (const x of [-1, 1]) {
    shape.bar([x * (w / 2 - 0.03), -SUNK, d / 2 - 0.03], [x * (w / 2 - 0.03), high - 0.03, d / 2 - 0.03], 0.026, 6);
    shape.bar([x * (w / 2 - 0.03), -SUNK, 0.02 - d / 2], [x * (w / 2 - 0.03), back, -0.05 - d / 2], 0.026, 6);
  }
  const lean = (y: number): number => -d / 2 + 0.03 - 0.08 * (y / back);
  for (const y of [0.68, 0.9]) board(shape, [-w / 2, back * y, lean(back * y)], [w / 2, back * y, lean(back * y)], [0, 1, 0], back * 0.13, 0.035);
}

/** A plant of leaves that stand out from one foot. */
function plant(shape: Shape, random: RandomStream, [x, y, z]: Point, high: number, leaves = 9): void {
  for (let i = 0; i < leaves; i += 1) {
    const turn = (i * 2.4) + random.between(-0.3, 0.3);
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const tall = high * random.between(0.6, 1);
    const reach = high * random.between(0.25, 0.55);
    const light = random.between(0.75, 1.35);
    painted(shape, [LEAF[0] * light, LEAF[1] * light, LEAF[2] * light], 0.25);
    const wide = high * 0.1;
    const middle = (side: number): Point => [x + sin * reach * 0.55 + side * cos * wide, y + tall * 0.7, z + cos * reach * 0.55 - side * sin * wide];
    const leaf: Point[] = [[x, y, z], middle(1), [x + sin * reach, y + tall, z + cos * reach], middle(-1)];
    shape.face(leaf).face(leaf.toReversed());
  }
}

/** A rough stone that lies on `y`. */
function stone(shape: Shape, random: RandomStream, [x, y, z]: Point, size: number, light = 1): void {
  const shade = light * random.between(0.75, 1.2);
  painted(shape, [0.2 * shade, 0.17 * shade, 0.145 * shade], 0.1);
  shape.ball([x, y + size * 0.6, z], [size * random.between(0.9, 1.2), size * 0.68, size * random.between(0.8, 1)], 8);
}

/** The one wall that broke and did not fall. They sit in front of it and watch whether it moves. */
function quake(shape: Shape, random: RandomStream): Extent {
  const [back, front] = [-0.95, -0.6];
  // Both halves have the same edge, but one has sunk and leans away.
  cast(shape);
  plate(shape, [[-1.5, -SUNK], [-0.16, -SUNK], [-0.36, 0.45], [-0.1, 0.8], [-0.3, 1.25], [-0.06, 1.66], [-0.16, 2.3], [-1.05, 2.36], [-1.3, 1.9], [-1.5, 1.82]], back, front);
  cast(shape, 0.9);
  const leans = 0.2;
  const half = [[0.86, -0.45], [0.98, 0.7], [0.86, 0.95], [0.86, 1.2], [0.72, 1.6], [0.66, 2.0], [0.12, 2.08], [0.2, 1.5], [-0.02, 1.1], [0.2, 0.62], [-0.05, 0.25], [-0.05, -0.45]] as const;
  const turned = half.map(([x, y]) => [x * Math.cos(leans) + y * Math.sin(leans), y * Math.cos(leans) - x * Math.sin(leans)] as const);
  plate(shape, turned, back + 0.1, front + 0.1);
  // A bench of what fell down.
  cast(shape, 1.1).box([-1.25, -SUNK, 0.35], [0.36, SUNK + 0.36, 0.44], 0.04).box([-0.2, -SUNK, 0.35], [0.32, SUNK + 0.36, 0.46], 0.04);
  painted(shape, PALE).box([-0.72, 0.36, 0.35], [1.6, 0.09, 0.48], 0.02);
  // A plumb line hangs from the part that leans, over a stone with a mark.
  const [x, high, z] = [1.3, 1.9, -0.28];
  painted(shape, IRON, 0.35).bar([0.86, high, front + 0.05], [x + 0.06, high, z], 0.04, 8);
  painted(shape, LINEN).bar([x, high, z], [x, 0.6, z], 0.014, 5);
  painted(shape, OCHRE, 0.4).lathe([[0, 0], [0.11, 0.22], [0.11, 0.34], [0, 0.39]], 12, [x, 0.25, z]);
  cast(shape, 1.1).box([x, -SUNK, z], [0.42, SUNK + 0.2, 0.42], 0.03);
  for (const [sx, sz, size] of [[0.95, 0.1, 0.16], [0.68, -0.1, 0.11]] as const) stone(shape, random, [sx, -0.04, sz], size, 1.3);
  return { width: 3.1, depth: 1.7, height: 2.36 };
}

/** One pot for all, a bowl for everybody, and a garden in the drums that were empty. */
function hunger(shape: Shape, random: RandomStream): Extent {
  // The shelf with the bowls.
  painted(shape, CHAR);
  for (const x of [-1.6, 0.5]) board(shape, [x, -SUNK, -0.85], [x, 1.62, -0.85], [0, 0, 1], 0.34, 0.06);
  for (const y of [1.0, 1.45]) {
    painted(shape, CHAR).box([-0.55, y, -0.85], [2.1, 0.05, 0.36], 0.01);
    for (let i = 0; i < 8; i += 1) {
      painted(shape, LINEN, 0.4);
      shape.lathe([[0.1, 0.0], [0.105, 0.03], [0.07, 0.1], [0.045, 0.12], [0, 0.12]], 10, [-1.42 + i * 0.25, y + 0.05, -0.82]);
    }
  }
  // The pot on its hearth.
  const [x, z] = [-0.55, 0.2];
  for (let i = 0; i < 7; i += 1) {
    const turn = (i / 7) * 2 * Math.PI;
    stone(shape, random, [x + 0.44 * Math.sin(turn), -0.06, z + 0.44 * Math.cos(turn)], 0.17);
  }
  painted(shape, SOOT).lathe([[0, 0.16], [0.28, 0.18], [0.45, 0.36], [0.47, 0.56], [0.41, 0.74], [0.46, 0.79], [0.42, 0.8], [0.37, 0.72], [0, 0.7]], 20, [x, 0, z]);
  painted(shape, PALE).bar([x + 0.1, 0.6, z], [x + 0.5, 1.12, z + 0.08], 0.025, 6);
  // Drums, of which one still lies empty.
  for (const [dx, dz, high] of [[0.95, -0.66, 0.92], [1.34, -0.12, 0.66], [0.72, 0.02, 0.5]] as const) {
    painted(shape, TEAL, 0.3);
    shape.bar([dx, -SUNK, dz], [dx, high, dz], 0.27, 16);
    for (const y of [0.03, high * 0.5, high - 0.04]) shape.bar([dx, y, dz], [dx, y + 0.05, dz], 0.29, 16);
    painted(shape, LOAM, 0.02).lathe([[0.25, 0], [0, 0.05]], 12, [dx, high + 0.01, dz]);
    for (const [px, pz] of [[-0.1, 0.06], [0.11, 0.02], [0, -0.1]] as const) plant(shape, random, [dx + px, high, dz + pz], 0.55, 7);
  }
  return { width: 3.4, depth: 2, height: 1.8 };
}

/** Beds that stay made, in the open air under a cloth, and water to wash the hands. */
function illness(shape: Shape): Extent {
  for (const x of [-1.24, -0.38, 0.48]) {
    painted(shape, IRON);
    for (const dx of [-0.3, 0.3])
      for (const z of [-0.95, 0.8]) shape.bar([x + dx, -SUNK, z], [x + dx, z < 0 ? 0.82 : 0.4, z], 0.026, 6);
    shape.bar([x - 0.3, 0.8, -0.95], [x + 0.3, 0.8, -0.95], 0.026, 6);
    shape.box([x, 0.26, -0.08], [0.68, 0.06, 1.8], 0.01);
    painted(shape, CLOTH, 0.05).box([x, 0.32, -0.08], [0.66, 0.13, 1.74], 0.045);
    painted(shape, LINEN, 0.05).box([x, 0.45, -0.72], [0.5, 0.12, 0.32], 0.05);
    for (const [i, y] of [0.45, 0.53, 0.61].entries()) shape.box([x, y, 0.5], [0.54 - 0.02 * i, 0.075, 0.42], 0.03);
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
  // The basin, its towel, and its bucket.
  painted(shape, IRON);
  for (const [dx, dz] of [[-0.2, 0.17], [0.2, 0.17], [0, -0.22]] as const) shape.bar([1.22 + dx, -SUNK, 0.3 + dz], [1.22 + dx * 0.9, 0.86, 0.3 + dz * 0.9], 0.024, 6);
  painted(shape, LINEN, 0.5);
  vessel(shape, [1.22, 0.8, 0.3], [0.17, 0.29], 0.17, [0.05, 0.08, 0.09], 0.6);
  painted(shape, TEAL, 0.4);
  vessel(shape, [1.46, -0.03, 0.84], [0.13, 0.18], 0.36, [0.04, 0.06, 0.07], 0.7);
  return { width: 3.4, depth: 2, height: 2.4 };
}

/** The machine that burst in the flare stays open, beside the hole of soil in which they sat it out. */
function flare(shape: Shape, random: RandomStream): Extent {
  const x = -1.0;
  cast(shape);
  for (const dx of [-0.32, 0.32]) shape.box([x + dx, -SUNK, -0.55], [0.62, SUNK + 0.3, 0.86], 0.04);
  // A pale case, black inside, with soot above its mouth.
  painted(shape, PALE, 0.3);
  const [y, w, h, z, d] = [0.3, 1.0, 1.72, -0.58, 0.6];
  shape.box([x, y, z - d / 2 + 0.03], [w, h, 0.06], 0.01);
  for (const side of [-1, 1]) shape.box([x + side * (w / 2 - 0.04), y, z], [0.08, h, d], 0.015);
  shape.box([x, y, z], [w, 0.12, d], 0.015).box([x, y + h - 0.2, z], [w, 0.2, d], 0.015);
  painted(shape, SOOT, 0.05).box([x, y + 0.1, z - 0.1], [w - 0.15, h - 0.28, 0.36], 0);
  const front = z + d / 2 + 0.006;
  shape.face([[x - 0.42, y + h - 0.2, front], [x + 0.42, y + h - 0.2, front], [x + 0.3, y + h - 0.02, front], [x + 0.05, y + h - 0.07, front], [x - 0.25, y + h, front]]);
  // Coils of which one has burst, and cables that hang out.
  for (const [i, cy] of [0.58, 0.98, 1.38].entries()) {
    painted(shape, i === 2 ? RUST : CHAR, 0.4);
    for (const dx of [-0.2, 0.2]) if (i !== 1 || dx < 0) shape.bar([x + dx, cy, z + 0.14], [x + dx, cy + 0.26, z + 0.14], 0.12, 10);
  }
  painted(shape, CHAR);
  for (const [dx, low, out] of [[0.1, 0.34, 0.34], [0.22, 0.5, 0.4], [0.3, 0.25, 0.28]] as const)
    shape.cord([[x + dx, 1.2, z + 0.06], [x + dx, 1.16, z + 0.28], [x + dx + 0.04, 0.9, z + out + 0.04], [x + dx + 0.02, low, z + out + 0.06]], 0.024, 5);
  // Its door hangs open to the street.
  painted(shape, PALE, 0.3);
  board(shape, [x - 0.5, y + 0.84, front + 0.02], [x - 0.64, y + 0.78, front + 0.74], [0, 1, 0], 1.46, 0.05);
  // What struck out of it has blackened the door as well.
  painted(shape, SOOT, 0.05);
  board(shape, [x - 0.49, y + 0.95, front + 0.1], [x - 0.58, y + 0.9, front + 0.6], [0, 1, 0], 1.0, 0.07);
  // The shelter: three walls of bags under boards, with more bags on top, and a seat inside.
  const bag = (at: Point, size: Point): void => {
    const light = random.between(0.8, 1.15);
    painted(shape, [CLOTH[0] * light, CLOTH[1] * light, CLOTH[2] * light], 0.05).box(at, size, 0.055);
  };
  const courses = 7;
  for (let i = 0; i < courses; i += 1) {
    const at = i * 0.195 - 0.06;
    for (const side of [0.16, 1.47]) {
      const shift = i % 2 ? 0.1 : -0.02;
      for (const dz of [-0.72, -0.08]) bag([side + random.between(-0.02, 0.02), at, dz + shift], [0.34, 0.215, 0.64]);
    }
  }
  painted(shape, SOOT, 0.05).box([0.83, -0.1, -0.95], [1.1, 1.4, 0.1], 0);
  painted(shape, IRON).box([0.83, 1.31, -0.4], [1.72, 0.07, 1.25], 0.01);
  for (const [cx, cy, dz] of [[0.25, 1.37, 0], [0.83, 1.37, 0], [1.38, 1.37, 0], [0.5, 1.57, -0.05], [1.12, 1.57, -0.05]] as const)
    for (const back of [0, -0.45]) bag([cx, cy, dz + back], [0.6, 0.225, 0.46]);
  painted(shape, PALE).box([0.83, 0.38, -0.5], [0.98, 0.07, 0.42], 0.01);
  for (const dx of [-0.35, 0.35]) shape.box([0.83 + dx, -SUNK, -0.5], [0.08, SUNK + 0.39, 0.36], 0.01);
  painted(shape, LINEN, 0.05).box([0.62, 0.45, -0.5], [0.36, 0.13, 0.32], 0.04);
  return { width: 3.35, depth: 1.95, height: 2.05 };
}

/** The door that burned, upright in its frame, and sand that is always ready in front of it. */
function fire(shape: Shape, random: RandomStream): Extent {
  cast(shape).box([0, -SUNK, -0.72], [1.7, SUNK + 0.2, 0.5], 0.05);
  // Burned away at the top, and through at one place.
  const [back, front] = [-0.78, -0.68];
  painted(shape, SOOT, 0.1);
  const half = 0.56;
  const tops = [1.62, 1.9, 2.14, 2.02, 2.22, 2.28];
  for (let i = 0; i < 5; i += 1) {
    const left = -half + (i * 2 * half) / 5;
    const right = left + (2 * half) / 5 - 0.025;
    plate(shape, [[left, 0.18], [right, 0.18], [right, tops[i + 1]! - 0.05], [(left + right) / 2, tops[i]! - random.between(0.02, 0.2)], [left, tops[i]!]], back, front);
  }
  painted(shape, CHAR, 0.1);
  plate(shape, [[-0.78, 0], [-0.62, 0], [-0.63, 1.2], [-0.7, 1.42], [-0.78, 1.3]], back - 0.05, front + 0.05);
  plate(shape, [[0.62, 0], [0.78, 0], [0.78, 2.3], [0.66, 2.36], [0.62, 2.2]], back - 0.05, front + 0.05);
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
    shape.cord(Array.from({ length: 9 }, (_, k): Point => {
      const turn = (k / 8) * Math.PI;
      return [x + 0.19 * Math.cos(turn), 0.58 + 0.1 * Math.sin(turn), 0.25 + 0.16 * Math.sin(turn)];
    }), 0.014, 5);
  }
  // Shovels lean on the frame's own rail.
  painted(shape, IRON).bar([1.05, -SUNK, -0.72], [1.05, 1.15, -0.72], 0.035, 6).bar([1.6, -SUNK, -0.72], [1.6, 1.15, -0.72], 0.035, 6).bar([1.0, 1.12, -0.72], [1.65, 1.12, -0.72], 0.035, 6);
  for (const x of [1.18, 1.45]) {
    painted(shape, PALE).bar([x, 0.2, -0.45], [x, 1.55, -0.76], 0.026, 6);
    painted(shape, STEEL, 0.4);
    board(shape, [x, -0.04, -0.395], [x, 0.3, -0.47], [1, 0, 0], 0.23, 0.03);
  }
  return { width: 3.3, depth: 1.6, height: 2.36 };
}

/** The mast as the storm left it. What blew against its foot has stayed too. */
function storm(shape: Shape, random: RandomStream): Extent {
  // Where its middle runs, and how it is turned there.
  const path: readonly (readonly [number, number])[] = [[-0.95, -0.3], [-0.95, 0.2], [-0.94, 0.7], [-0.92, 1.2], [-0.88, 1.68], [-0.72, 2.02], [-0.44, 1.86], [-0.06, 1.48], [0.32, 1.1], [0.7, 0.72], [1.0, 0.42]];
  const z = -0.45;
  const frame = path.map(([x, y], i) => {
    const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, ny] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const r = 0.2 - 0.012 * i;
    const at = (up: number, out: number): Point => [x + nx * up * r, y + ny * up * r, z + out * r];
    return [at(1, 0.9), at(1, -0.9), at(-1, 0)] as const;
  });
  painted(shape, RUST, 0.35);
  for (const rail of [0, 1, 2]) shape.cord(frame.map((points) => points[rail]!), 0.036, 6);
  for (let i = 0; i < frame.length - 1; i += 1)
    for (const rail of [0, 1, 2]) {
      const [from, to] = i % 2 ? [rail, (rail + 1) % 3] : [(rail + 1) % 3, rail];
      shape.bar(frame[i]![from]!, frame[i + 1]![to]!, 0.018, 5);
    }
  // What is left of the wind wheel at its tip.
  const hub: Point = [1.04, 0.44, z];
  painted(shape, IRON, 0.4).bar([hub[0], hub[1], z - 0.16], [hub[0], hub[1], z + 0.24], 0.1, 10);
  painted(shape, LINEN, 0.25);
  for (const [turn, reach] of [[0.55, 0.78], [2.6, 0.3], [5.3, 0.66]] as const)
    board(shape, [hub[0], hub[1], z + 0.2], [hub[0] + 0.72 * reach * Math.sin(turn), hub[1] + reach * Math.cos(turn), z + 0.27], [Math.cos(turn), -Math.sin(turn), 0.5], 0.17, 0.03);
  // Sand that lies in its lee, and stones that hold it at its foot.
  shape.use({ color: SAND, finish: FINISH.soil, gloss: 0.05 });
  const rows = [[1, -0.06], [0.75, 0.12], [0.45, 0.3], [0.18, 0.4], [0, 0.42]] as const;
  const ring = ([share, y]: readonly [number, number]): Point[] => Array.from({ length: 18 }, (_, j): Point => {
    const turn = (j / 18) * 2 * Math.PI;
    const long = Math.sin(turn) > 0 ? 2.05 : 0.6;
    return [-0.8 + long * share * Math.sin(turn), y, -0.2 + 0.72 * share * Math.cos(turn)];
  });
  for (let i = 0; i < rows.length - 1; i += 1) {
    const [lower, upper] = [ring(rows[i]!), ring(rows[i + 1]!)];
    for (let j = 0; j < 18; j += 1) {
      const k = (j + 1) % 18;
      shape.face([lower[j]!, lower[k]!, upper[k]!, upper[j]!]);
    }
  }
  // A rope still holds it from the side of the wind.
  painted(shape, LINEN, 0.05);
  shape.cord([[-0.92, 1.45, z + 0.18], [-1.18, 0.8, 0.02], [-1.42, 0.1, 0.4]], 0.022, 5);
  for (const y of [1.38, 1.45, 1.52]) shape.bar([-0.9, y, z], [-0.9, y + 0.055, z], 0.22, 10);
  stone(shape, random, [-1.42, -0.08, 0.42], 0.22, 1.3);
  return { width: 3.35, depth: 1.9, height: 2.25 };
}

/** Nobody lives behind this door. Their chairs wait in front of it, from the largest to the smallest. */
function emptied(shape: Shape): Extent {
  cast(shape);
  for (const x of [-0.66, 0.66]) shape.box([x, -SUNK, -0.86], [0.34, SUNK + 2.05, 0.42], 0.06);
  shape.box([0, 1.95, -0.86], [1.66, 0.34, 0.44], 0.08);
  painted(shape, DOOR, 0.3).box([0, -SUNK, -0.86], [1.0, SUNK + 1.97, 0.12], 0.02);
  // Boards across it.
  painted(shape, PALE);
  board(shape, [-0.62, 1.5, -0.62], [0.62, 1.34, -0.62], [0, 1, 0], 0.17, 0.05);
  const seats = [[-1.28, -0.02, 0.55, 0.46, RUST], [-0.46, 0.34, 0.16, 0.46, PALE], [0.24, 0.42, -0.12, 0.28, OCHRE], [0.94, 0.14, -0.5, 0.38, TEAL]] as const;
  for (const [x, z, turn, high, color] of seats) {
    shape.at(x, 0, z, turn);
    chair(shape, high, color);
    const size = high / 0.46;
    boots(shape, [0, 0, high * 0.46 + 0.17], size);
    painted(shape, LINEN, 0.4).lathe([[0, 0], [0.055 * size, 0], [0.06 * size, 0.13 * size], [0.045 * size, 0.13 * size], [0.04 * size, 0.05]], 10, [0.06, high + 0.01, 0.02]);
  }
  shape.at(0, 0, 0);
  return { width: 3.3, depth: 2.1, height: 2.3 };
}

/** The seat of those who ruled has sunk to one side and holds a garden. Around it, all seats are equal. */
function council(shape: Shape, random: RandomStream): Extent {
  // The step on which it stands.
  cast(shape).box([0, -SUNK, -0.55], [1.75, SUNK + 0.2, 1.0], 0.04);
  const [sin, cos] = [Math.sin(-0.13), Math.cos(-0.13)];
  /** A place on the chair, which leans. */
  const on = (x: number, y: number, z: number): Point => [x * cos - y * sin - 0.12, 0.21 + x * sin + y * cos, z - 0.55];
  const across = on(1, 0, 0).map((value, i) => value - on(0, 0, 0)[i]!) as unknown as Point;
  const post = (x: number, z: number, from: number, to: number, thick = 0.11): void =>
    board(shape, on(x, from, z), on(x, to, z), across, thick, thick);
  painted(shape, CHAR, 0.3);
  const half = 0.4;
  for (const side of [-1, 1]) {
    // The feet on the side that has sunk are broken off.
    const foot = side < 0 ? -0.02 : 0.06;
    post(side * half, -0.3, foot, 1.98, 0.12);
    post(side * half, 0.34, foot, 0.84);
    board(shape, on(side * half, 0.87, -0.3), on(side * half, 0.87, 0.44), across, 0.17, 0.08);
  }
  // The back is high, with a beam on top that stands over its sides.
  board(shape, on(-0.52, 1.95, -0.3), on(0.52, 1.95, -0.3), [0, 0, 1], 0.15, 0.17);
  painted(shape, RUST, 0.25);
  board(shape, on(0, 0.62, -0.3), on(0, 1.84, -0.3), across, 0.68, 0.07);
  board(shape, on(0, 0.34, 0.35), on(0, 0.62, 0.35), across, 0.72, 0.07);
  for (const side of [-1, 1]) board(shape, on(side * half, 0.48, -0.25), on(side * half, 0.48, 0.3), across, 0.05, 0.28);
  painted(shape, LOAM, 0.02);
  board(shape, on(0, 0.56, -0.27), on(0, 0.56, 0.32), across, 0.75, 0.1);
  for (const [x, z, high] of [[-0.22, 0.14, 0.42], [0.04, 0.2, 0.5], [0.24, 0.1, 0.4], [0.16, -0.12, 0.66], [-0.12, -0.1, 0.56]] as const)
    plant(shape, random, on(x, 0.6, z), high, 8);
  for (let i = 0; i < 6; i += 1) {
    const turn = -1.45 + (i / 5) * 2.9;
    shape.at(1.46 * Math.sin(turn), 0, -0.32 + 1.2 * Math.cos(turn), turn);
    painted(shape, PALE).box([0, 0.34, 0], [0.4, 0.07, 0.32], 0.015);
    for (const x of [-0.14, 0.14]) shape.box([x, -SUNK, 0], [0.06, SUNK + 0.35, 0.28], 0.01);
  }
  shape.at(0, 0, 0);
  return { width: 3.3, depth: 2.15, height: 2.3 };
}

/** What somebody wore at work, on stones that the others brought one by one. */
function death(shape: Shape, random: RandomStream): Extent {
  const z = -0.3;
  const layers = [[11, 0.72, 0, 0.2], [8, 0.47, 0.17, 0.19], [5, 0.25, 0.35, 0.18], [1, 0, 0.5, 0.22]] as const;
  for (const [count, reach, y, size] of layers)
    for (let i = 0; i < count; i += 1) {
      const turn = ((i + y * 2) / count) * 2 * Math.PI;
      stone(shape, random, [-0.1 + 1.15 * reach * Math.sin(turn), y - 0.06, z + 0.8 * reach * Math.cos(turn)], size);
    }
  painted(shape, CHAR, 0.05).lathe([[0.72, -0.1], [0.5, 0.18], [0.24, 0.42], [0, 0.5]], 14, [-0.1, 0, z]);
  // The helmet, with its dark glass toward the street.
  const at: Point = [-0.1, 0.99, z + 0.02];
  painted(shape, LINEN, 0.5).ball(at, [0.28, 0.29, 0.28], 16);
  shape.bar([at[0], at[1] - 0.32, at[2]], [at[0], at[1] - 0.2, at[2]], 0.24, 14);
  /** A curved piece in front of it that reaches so far to the sides and up, in radians. */
  const glass = (wide: number, high: number, radius: number): void => {
    const on = (i: number, j: number): Point => {
      const [lon, lat] = [wide * (i / 4 - 1), high * (j / 2 - 1)];
      return [
        at[0] + radius * Math.sin(lon) * Math.cos(lat),
        at[1] + 0.02 + radius * Math.sin(lat),
        at[2] + radius * Math.cos(lon) * Math.cos(lat),
      ];
    };
    for (let i = 0; i < 8; i += 1)
      for (let j = 0; j < 4; j += 1)
        shape.face([on(i, j), on(i + 1, j), on(i + 1, j + 1), on(i, j + 1)]);
  };
  painted(shape, OCHRE, 0.4);
  glass(1.12, 0.66, 0.3);
  painted(shape, SOOT, 0.9);
  glass(0.96, 0.5, 0.312);
  boots(shape, [0.86, 0, 0.28], 1.1);
  // Their shovel, with the blade up.
  const x = -1.05;
  painted(shape, PALE).bar([x, -SUNK, z], [x + 0.05, 1.5, z - 0.03], 0.03, 8);
  painted(shape, STEEL, 0.5);
  plate(shape, [[x - 0.03, 1.4], [x + 0.13, 1.4], [x + 0.2, 1.48], [x + 0.2, 1.75], [x + 0.15, 1.88], [x + 0.05, 1.97], [x - 0.05, 1.88], [x - 0.1, 1.75], [x - 0.1, 1.48]], z - 0.05, z - 0.01);
  // A lamp.
  painted(shape, IRON, 0.4).box([-0.72, 0, 0.5], [0.2, 0.05, 0.2], 0.01).box([-0.72, 0.27, 0.5], [0.2, 0.05, 0.2], 0.01);
  for (const dx of [-0.08, 0.08]) for (const dz of [-0.08, 0.08]) shape.bar([-0.72 + dx, 0.03, 0.5 + dz], [-0.72 + dx, 0.29, 0.5 + dz], 0.01, 4);
  painted(shape, [0.75, 0.42, 0.12], 0.5).bar([-0.72, 0.05, 0.5], [-0.72, 0.27, 0.5], 0.055, 8);
  return { width: 2.4, depth: 1.5, height: 1.95 };
}

/** Shelves that the fire bent, and in front of them, in order, all that could be saved. */
function burnedStores(shape: Shape, random: RandomStream): Extent {
  painted(shape, SOOT, 0.2);
  const z = -0.82;
  for (const x of [-1.55, -0.1, 1.5])
    for (const dz of [-0.17, 0.17]) {
      const bent = x > 1 ? -0.2 : 0.04;
      shape.cord([[x, -SUNK, z + dz], [x, 0.9, z + dz], [x + bent * 0.4, 1.6, z + dz], [x + bent, 2.15, z + dz]], 0.035, 6);
    }
  // The higher, the hotter it was, and the more they sag.
  for (const [i, y] of [0.5, 1.05, 1.6, 2.05].entries()) {
    const sag = [0, 0.02, 0.13, 0.26][i]!;
    for (const [from, to] of [[-1.55, -0.1], [-0.1, i > 2 ? 0.95 : 1.47]] as const)
      for (let part = 0; part < 4; part += 1) {
        const at = (k: number): Point => {
          const fallen = i > 2 && to > 0.5 ? 0.55 * (k / 4) : 0;
          return [from + ((to - from) * k) / 4, y - sag * Math.sin((Math.PI * k) / 4) - fallen, z];
        };
        board(shape, at(part), at(part + 1), [0, 0, 1], 0.42, 0.045);
      }
    if (i > 1) continue;
    for (const x of [-1.2, -0.75, 0.35, 0.95]) {
      const [w, h] = [random.between(0.24, 0.4), random.between(0.12, 0.34)];
      shape.box([x, y, z], [w, h, 0.28], 0.06);
    }
  }
  // A table that slopes toward the street, with a cloth and three rows on it.
  const [near, far] = [0.62, -0.18];
  const top = (x: number, share: number, over = 0): Point => [x, 0.5 + 0.36 * share + over, near + (far - near) * share];
  painted(shape, PALE);
  for (const x of [-1.35, 1.35]) for (const share of [0.08, 0.92]) {
    const [, y, at] = top(x, share);
    shape.bar([x, -SUNK, at], [x, y, at], 0.035, 6);
  }
  board(shape, top(0, 0), top(0, 1), [1, 0, 0], 3.0, 0.05);
  painted(shape, LINEN, 0.05);
  board(shape, top(0, 0.04, 0.035), top(0, 0.96, 0.035), [1, 0, 0], 2.8, 0.02);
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
    painted(shape, i === 5 ? OCHRE : IRON, 0.5);
    shape.bar(top(x, 0.1, 0.075), top(x, 0.47 - 0.025 * i, 0.075), 0.045, 8);
  }
  return { width: 3.3, depth: 1.8, height: 2.2 };
}

export const DRAWINGS: Drawings = {
  ...{ quake, hunger, illness, flare, fire, storm, emptied, council, death },
  'burned-stores': burnedStores,
};
