/** Curved sheets of cloth for the look `drawn`, and the few colors that it is painted with. */

import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { clamp01 } from '../../kit/shapes';
import { leave } from '../person/sculpt';
import type { Field } from '../person/sculpt';
import type { Age } from './figure';

export const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Paint of the parts that are not dyed. */
export const INK = new Color(0.018, 0.02, 0.032);
export const LEGGING = new Color(0.016, 0.018, 0.032);
export const CREAM = new Color(0.68, 0.58, 0.43);
export const LEATHER = new Color(0.12, 0.055, 0.028);

/** A mix of two colors. */
export const between = (a: Color, b: Color, t: number): Color => a.clone().lerp(b, clamp01(t));

/** How many pieces something round is made of: children are smaller, and get by with fewer. */
export const pieces = (age: Age, grown: number): number =>
  Math.round(grown * (age === 'grown' || age === 'old' ? 1 : 0.84));

/** A place on a sheet: `u` runs across it and `v` down it, both from 0 to 1. */
export type Sheet = (u: number, v: number) => Vector3;

const STEP = 1e-3;

/**
 * Lays a net over a sheet, or over a piece of it. Its light follows the true slope of the sheet, so
 * that pieces in two colors meet without a seam. The side with the light is that from which `u` runs
 * to the right while `v` runs down, or the other one with `turned`.
 */
export function sheetOf(
  sheet: Sheet,
  columns: number,
  rows: number,
  options: {
    across?: readonly [number, number];
    down?: readonly [number, number];
    turned?: boolean;
  } = {},
): BufferGeometry {
  const { across = [0, 1], down = [0, 1], turned = false } = options;
  const wide = columns + 1;
  const position = new Float32Array(wide * (rows + 1) * 3);
  const normal = new Float32Array(position.length);
  const found: number[][] = [];
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      const u = across[0] + ((across[1] - across[0]) * column) / columns;
      const v = down[0] + ((down[1] - down[0]) * row) / rows;
      const i = row * wide + column;
      sheet(u, v).toArray(position, i * 3);
      // At the tip of a cone one of the two slopes is nothing, so it is taken a little beside it.
      const near = Math.min(1 - STEP, Math.max(STEP, v));
      const right = sheet(u + STEP, near).sub(sheet(u - STEP, near));
      const below = sheet(u, near + STEP).sub(sheet(u, near - STEP));
      below.cross(right).normalize();
      if (turned) below.negate();
      // The tools that make plainer meshes take a part with such a corner for a rope.
      if (!Number.isFinite(below.x + below.y + below.z))
        throw new Error(`A sheet has no slope at ${u}, ${v}.`);
      below.toArray(normal, i * 3);
      if (row === rows || column === columns) continue;
      const [a, b, c, d] = [i, i + 1, i + wide, i + wide + 1];
      const faces = turned
        ? [
            [a, b, c],
            [b, d, c],
          ]
        : [
            [a, c, b],
            [b, c, d],
          ];
      found.push(...faces);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  // At a tip, every second triangle is only a line.
  const corner = (i: number): Vector3 => new Vector3().fromArray(position, i * 3);
  const isLine = ([a, b, c]: number[]): boolean =>
    [a!, b!, c!].some(
      (i, k, all) => corner(i).distanceToSquared(corner(all[(k + 1) % 3]!)) < 1e-10,
    );
  geometry.setIndex(found.filter((face) => !isLine(face)).flat());
  return geometry;
}

/** A smooth line through some points. `t` from 0 to 1 passes them at even steps. */
export function through(points: readonly Vector3[]): (t: number) => Vector3 {
  const last = points.length - 1;
  const point = (i: number): Vector3 => {
    if (i < 0) return points[0]!.clone().multiplyScalar(2).sub(points[1]!);
    if (i > last)
      return points[last]!.clone()
        .multiplyScalar(2)
        .sub(points[last - 1]!);
    return points[i]!;
  };
  return (t) => {
    const place = t * last;
    const i = Math.min(last - 1, Math.max(0, Math.floor(place)));
    const s = place - i;
    const [a, b, c, d] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    const on = (x: 'x' | 'y' | 'z'): number =>
      b[x] +
      0.5 *
        s *
        (c[x] -
          a[x] +
          s * (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x] + s * (3 * (b[x] - c[x]) + d[x] - a[x])));
    return at(on('x'), on('y'), on('z'));
  };
}

/** A tube along a line. `size` gives both half widths; the first one lies along `side`. */
export function tubeAlong(
  line: (t: number) => Vector3,
  size: (t: number, angle: number) => readonly [number, number],
  side: Vector3,
): Sheet {
  return (u, v) => {
    const along = line(v + STEP)
      .sub(line(v - STEP))
      .normalize();
    const out = side.clone().addScaledVector(along, -side.dot(along)).normalize();
    const front = out.clone().cross(along);
    const angle = u * Math.PI * 2;
    const [a, b] = size(v, angle);
    return line(v)
      .addScaledVector(out, a * Math.cos(angle))
      .addScaledVector(front, b * Math.sin(angle));
  };
}

/**
 * A flat shape that lies on the front of a form, such as an eye on a face. `shape` gives x and y for
 * a place on the sheet, and `lift` how far it stands off, in meters.
 */
export const laidOn =
  (form: Field, shape: (u: number, v: number) => readonly [number, number], lift: number): Sheet =>
  (u, v) => {
    const [x, y] = shape(u, v);
    const p = leave(form, at(x, y, 0.02), at(0, 0, 1));
    return p.setZ(p.z + lift);
  };
