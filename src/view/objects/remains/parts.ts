/** Colors, and pieces that more than one of the remains is made of. */

import { Euler, Matrix4, Vector3 } from 'three';
import type { Rgb } from '../../look.ts';
import { BROWN_LOAM, FINISH } from '../model.ts';
import type { Point, Shape } from '../shape.ts';

/** Posts and feet go so far into the ground, which is never quite flat, in meters. */
export const SUNK = 0.3;

export const IRON: Rgb = [0.075, 0.08, 0.08];
export const STEEL: Rgb = [0.3, 0.31, 0.3];
export const PALE: Rgb = [0.36, 0.31, 0.25];
export const LINEN: Rgb = [0.62, 0.59, 0.52];
export const CLOTH: Rgb = [0.4, 0.31, 0.2];
export const RUST: Rgb = [0.29, 0.115, 0.05];
export const TEAL: Rgb = [0.085, 0.165, 0.165];
export const OCHER: Rgb = [0.42, 0.25, 0.06];
/** What a fire has blackened, and the inside of openings where no light gets to. */
export const SOOT: Rgb = [0.011, 0.01, 0.009];
export const CHAR: Rgb = [0.028, 0.025, 0.023];
/** Soil that something pale binds, as in the walls of the homes. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.5, BROWN_LOAM[1] * 2.7, BROWN_LOAM[2] * 4.7];

/** A color that is lighter or darker by this factor. */
export const tone = ([r, g, b]: Rgb, by: number): Rgb => [r * by, g * by, b * by];

/** Everything that follows is painted so, and stained by the ground at its foot. */
export const painted = (shape: Shape, color: Rgb, gloss = 0.2): Shape =>
  shape.use({ color, gloss, soiled: 0.12 });

/** Everything that follows is of the earth that the homes are made of. */
export const cast = (shape: Shape, light = 1): Shape =>
  shape.use({ color: tone(CAST, light), finish: FINISH.earth, gloss: 0.35, soiled: 0.3 });

/** The value at a share of the way from one to another. */
export const along = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

/** A beam or a board between two points. `broad` is the direction in which its width goes. */
export function beam(
  shape: Shape,
  from: Point,
  to: Point,
  [width, thick]: readonly [number, number],
  broad: Point = [1, 0, 0],
): void {
  const axis = new Vector3(...to).sub(new Vector3(...from)).normalize();
  const side = new Vector3(...broad);
  side.addScaledVector(axis, -side.dot(axis)).normalize();
  const out = new Vector3().crossVectors(side, axis);
  const at = (end: Point, s: number, o: number): Point => [
    end[0] + (side.x * s * width) / 2 + (out.x * o * thick) / 2,
    end[1] + (side.y * s * width) / 2 + (out.y * o * thick) / 2,
    end[2] + (side.z * s * width) / 2 + (out.z * o * thick) / 2,
  ];
  const turns = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ] as const;
  turns.forEach(([s, o], i) => {
    const [t, p] = turns[(i + 1) % 4]!;
    shape.face([at(from, s, o), at(from, t, p), at(to, t, p), at(to, s, o)]);
  });
  shape.face(turns.map(([s, o]) => at(to, s, o)));
  shape.face(turns.map(([s, o]) => at(from, s, o)).reverse());
}

/** An outline in x and y, counterclockwise, that reaches from `back` to `front`. `place` may tilt it. */
export function plate(
  shape: Shape,
  outline: readonly (readonly [number, number])[],
  back: number,
  front: number,
  place: (point: Point) => Point = (point) => point,
): void {
  const near = outline.map(([x, y]) => place([x, y, front]));
  const far = outline.map(([x, y]) => place([x, y, back]));
  shape.face(near).face(far.toReversed());
  near.forEach((corner, i) => {
    const next = (i + 1) % near.length;
    shape.face([corner, far[i]!, far[next]!, near[next]!]);
  });
}

/**
 * A curved sheet over a grid. `place` gets two shares from 0 to 1. Cloth is seen from both sides, and
 * everything else only from the side where `v` goes up as `u` goes to the right.
 */
export function sheet(
  shape: Shape,
  [across, up]: readonly [number, number],
  place: (u: number, v: number) => Point,
  isCloth = true,
): void {
  const normal = (u: number, v: number): Vector3 => {
    const near = (a: number, b: number): Vector3 => new Vector3(...place(a, b));
    const e = 0.01;
    const right = near(u + e, v).sub(near(u - e, v));
    right.cross(near(u, v + e).sub(near(u, v - e)));
    // Where a sheet closes to a point, it has no direction of its own.
    return right.length() < 1e-7 ? new Vector3(0, 1, 0) : right.normalize();
  };
  for (const side of isCloth ? [1, -1] : [1]) {
    const ids = Array.from({ length: up + 1 }, (_, j) =>
      Array.from({ length: across + 1 }, (_, i) => {
        const [u, v] = [i / across, j / up];
        const n = normal(u, v).multiplyScalar(side);
        const p = place(u, v);
        // Cloth is as thick as its two sides are apart, or it would throw its shadow on itself.
        const t = isCloth ? 0.009 : 0;
        return shape.vertex([p[0] + n.x * t, p[1] + n.y * t, p[2] + n.z * t], [n.x, n.y, n.z]);
      }),
    );
    for (let j = 0; j < up; j += 1)
      for (let i = 0; i < across; i += 1) {
        const [a, b] = [ids[j]![i]!, ids[j]![i + 1]!];
        const [c, d] = [ids[j + 1]![i]!, ids[j + 1]![i + 1]!];
        if (side > 0) shape.triangle(a, b, d).triangle(a, d, c);
        else shape.triangle(a, d, b).triangle(a, c, d);
      }
  }
}

/** An open vessel with a wall, filled up to `full` of its height. */
export function vessel(
  shape: Shape,
  at: Point,
  [low, high]: readonly [number, number],
  height: number,
  filling: Rgb,
  full = 0.85,
  bulge = 0,
): void {
  const inner = high - 0.025;
  shape.lathe(
    [
      [0, 0],
      [low, 0],
      [high, height],
      [inner, height],
      [inner, height * full],
    ],
    14,
    at,
  );
  painted(shape, filling, 0.05).lathe(
    [
      [inner, height * full],
      [inner * 0.5, height * (full + bulge * 0.8)],
      [0, height * (full + bulge)],
    ],
    14,
    at,
  );
}

/** A pair of boots side by side, with the toes toward +z. */
export function boots(shape: Shape, [x, y, z]: Point, size = 1, color: Rgb = CHAR): void {
  painted(shape, color, 0.3);
  for (const side of [-1, 1]) {
    const at = x + side * 0.085 * size;
    shape.bar([at, y + 0.04, z], [at, y + 0.32 * size, z - 0.02], 0.062 * size, 8, 0.072 * size);
    shape.box([at, y, z + 0.07 * size], [0.125 * size, 0.12 * size, 0.3 * size], 0.04);
  }
}

/** Where a thing stands and how it is turned: takes its own places to those of the whole drawing. */
export type Pose = (p: Point) => Point;

/** `pitch` tips its top toward the street, and `roll` tips it to the left. */
export function pose(at: Point, yaw = 0, pitch = 0, roll = 0): Pose {
  const matrix = new Matrix4()
    .makeRotationFromEuler(new Euler(pitch, yaw, roll, 'YXZ'))
    .setPosition(...at);
  return (p) => new Vector3(...p).applyMatrix4(matrix).toArray();
}

/** A box with sharp edges that may be tilted. `center` is its middle. */
export function block(shape: Shape, own: Pose, [x, y, z]: Point, [w, h, d]: Point): void {
  const [a, b] = [w / 2, h / 2];
  const outline = [
    [x - a, y - b],
    [x + a, y - b],
    [x + a, y + b],
    [x - a, y + b],
  ] as const;
  plate(shape, outline, z - d / 2, z + d / 2, own);
}

/** A round bar between two places of a thing that may be tilted. */
export const rod = (
  shape: Shape,
  own: Pose,
  from: Point,
  to: Point,
  radius: number,
  sides = 6,
  end = radius,
): Shape => shape.bar(own(from), own(to), radius, sides, end);

/** Gauze on rings, drawn together in folds. It hangs between two places on one rail. */
export function curtain(shape: Shape, [x, top, z]: Point, toX: number, high: number): void {
  const folds = Math.max(3, Math.round(Math.abs(toX - x) / 0.11));
  painted(shape, tone(LINEN, 1.2), 0.03);
  sheet(shape, [folds * 4, 4], (u, v) => [
    along(x, toX, u),
    top - high * (1 - v),
    z + 0.045 * Math.sin(u * folds * 2 * Math.PI) * (1.15 - 0.4 * v),
  ]);
}

/** A stand with a bottle from which something dripped into somebody's arm. It may lean. */
export function drip(shape: Shape, own: Pose): void {
  painted(shape, IRON, 0.4);
  rod(shape, own, [0, 0.06, 0], [0, 1.72, 0], 0.02);
  for (const turn of [0.3, 2.4, 4.5])
    rod(shape, own, [0, 0.1, 0], [0.2 * Math.sin(turn), -SUNK, 0.2 * Math.cos(turn)], 0.018, 5);
  rod(shape, own, [-0.13, 1.7, 0], [0.13, 1.7, 0], 0.016, 5);
  // However the stand leans, the bottle and its hose hang straight down from it.
  const [x, y, z] = own([0.1, 1.7, 0]);
  painted(shape, tone(LINEN, 1.15), 0.6).box([x, y - 0.32, z], [0.13, 0.27, 0.07], 0.03);
  const hose: Point[] = [
    [x, y - 0.31, z],
    [x + 0.03, y - 0.6, z + 0.05],
    [x - 0.05, y - 0.9, z + 0.12],
    [x - 0.15, y - 1.08, z + 0.14],
  ];
  painted(shape, tone(LINEN, 0.8)).cord(hose, 0.012, 4);
}
