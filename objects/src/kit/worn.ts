/**
 * What people leave behind a building when they go there every day: a way worn into a slope, steps
 * laid into it, and lidded crates. All of it is cheap, because every back needs some.
 */

import { type Color, Matrix4, Quaternion, Vector3 } from 'three';
import { PALETTE, shade } from './palette';
import { gridSurface, lerp, type PartBin, softBox } from './shapes';
import type { GroundAt } from './soft-parts';
import { pressed } from './yard';

/** Points of a smooth line through places on the ground, without their height. */
function between(line: readonly (readonly [number, number])[], perStretch: number): Vector3[] {
  const points: Vector3[] = [];
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [a, b, c, d] = [
      line[i - 1] ?? line[i]!,
      line[i]!,
      line[i + 1]!,
      line[i + 2] ?? line[i + 1]!,
    ];
    const mix = (k: 0 | 1, t: number): number =>
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let k = i ? 1 : 0; k <= perStretch; k += 1)
      points.push(new Vector3(mix(0, k / perStretch), 0, mix(1, k / perStretch)));
  }
  return points;
}

export interface WayOptions {
  width?: number;
  perStretch?: number;
  /** How much darker the pressed middle is. */
  tone?: number;
  /** Height of the lip that boots pushed out to both sides. On a steep slope it is a step. */
  lip?: number;
}

/** A way that boots pressed into soil that is not level: a darker band between two low lips. */
export function wornWay(
  parts: PartBin,
  groundAt: GroundAt,
  line: readonly (readonly [x: number, z: number])[],
  { width = 0.7, perStretch = 5, tone = 0.84, lip = 0.028 }: WayOptions = {},
): void {
  const points = between(line, perStretch);
  const profile = [
    [-1, -0.05, 1],
    [-0.62, lip, 0.99],
    [-0.34, 0.016, tone],
    [0.34, 0.016, tone],
    [0.62, lip, 0.99],
    [1, -0.05, 1],
  ] as const;
  const rows = points.map((point, i) => {
    const along = points[Math.min(points.length - 1, i + 1)]!.clone().sub(
      points[Math.max(0, i - 1)]!,
    );
    const side = new Vector3(-along.z, 0, along.x).setLength(width);
    const isEnd = i === 0 || i === points.length - 1;
    const wander = 1 + 0.12 * Math.sin(i * 2.3 + point.x);
    return profile.map(([out, lift]) => {
      const p = point.clone().addScaledVector(side, out * wander * (isEnd ? 0.6 : 1));
      return p.setY(groundAt(p.x, p.z) + (isEnd ? -0.05 : lift));
    });
  });
  const made = gridSurface(rows);
  const isUp = made.getAttribute('normal').getY(2) > 0;
  parts.add('ground', isUp ? made : gridSurface(rows, { flip: true }), (_p, _n, index) => {
    const row = Math.floor(index / profile.length);
    const isEnd = row === 0 || row === rows.length - 1;
    return shade(PALETTE.linen, isEnd ? 1 : profile[index % profile.length]![2]);
  });
}

/**
 * Steps cut into a slope where it is too steep to walk. Each tread is level at the height of the
 * soil in its middle: its rear lies in the slope, and its face goes down below the soil before it.
 */
export function sleepers(
  parts: PartBin,
  groundAt: GroundAt,
  line: readonly (readonly [x: number, z: number])[],
  options: { count: number; width?: number; color?: Color; group?: string },
): void {
  const { count, width = 0.78, color = PALETTE.shellInside, group = 'hard' } = options;
  const points = between(line, 12);
  const [deep, tread] = [0.62, 0.32];
  for (let i = 0; i < count; i += 1) {
    const k = Math.round(lerp(1, points.length - 2, i / Math.max(1, count - 1)));
    const [at, next] = [points[k]!, points[k + 1]!];
    const turn = Math.atan2(next.x - at.x, next.z - at.z) + 0.05 * Math.sin(i * 2.4);
    parts.add(
      group,
      softBox(
        [width * (1 + 0.04 * Math.sin(i * 3.1)), deep, tread],
        [at.x, groundAt(at.x, at.z) + 0.025 - deep / 2, at.z],
        0.024,
        [0, turn, 0],
      ),
      shade(color, 0.94 + 0.08 * Math.sin(i * 1.7)),
    );
  }
}

/**
 * Slabs that somebody laid where the ground turned to dust under the boots. They go deep, because no
 * site is level.
 */
export function slabs(
  parts: PartBin,
  places: readonly (readonly [x: number, z: number])[],
  options: { color?: Color; size?: readonly [number, number]; top?: number; group?: string } = {},
): void {
  const { color = PALETTE.shellInside, size = [0.72, 0.5], top = 0.05, group = 'hard' } = options;
  places.forEach(([x, z], i) => {
    const [a, b] = [places[Math.max(0, i - 1)]!, places[Math.min(places.length - 1, i + 1)]!];
    const turn = a === b ? 0 : Math.atan2(b[0] - a[0], b[1] - a[1]);
    parts.add(
      group,
      softBox(
        [size[0] * (1 + 0.08 * Math.sin(i * 2.9 + x)), 0.6, size[1]],
        [x, top - 0.3 - 0.012 * (i % 2), z],
        0.03,
        [0, turn + 0.1 * Math.sin(i * 2.3 + z), 0],
      ),
      shade(color, 0.96 + 0.05 * Math.sin(i * 1.9 + z)),
    );
  });
}

export interface CrateOptions {
  /** Middle of its underside. */
  foot: Vector3;
  size: readonly [width: number, height: number, depth: number];
  turnRadians?: number;
  color: Color;
  lid?: Color;
  group?: string;
  /** Fields on each long side. */
  fields?: number;
}

/** A crate for things: two runners, a body with pressed fields, and a lid that laps over its rim. */
export function liddedCrate(parts: PartBin, options: CrateOptions): void {
  const { foot, size, turnRadians = 0, color, group = 'hard', fields = 2 } = options;
  const [width, height, depth] = size;
  const lid = options.lid ?? shade(color, 1.12);
  const place = new Matrix4().compose(
    foot,
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turnRadians),
    new Vector3(1, 1, 1),
  );
  const lidHeight = Math.min(0.12, height * 0.26);
  const body = height - lidHeight;
  const soft = Math.min(0.05, height * 0.12);
  parts.add(
    group,
    softBox([width - 0.04, body, depth - 0.04], [0, body / 2 + 0.03, 0], soft).applyMatrix4(place),
    color,
  );
  parts.add(
    group,
    softBox([width, lidHeight, depth], [0, height - lidHeight / 2 + 0.03, 0], soft).applyMatrix4(
      place,
    ),
    lid,
  );
  const up = new Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    const face = new Vector3(0, body / 2 + 0.03, side * (depth / 2 - 0.021));
    const wide = (width - 0.16) / fields;
    for (let i = 0; i < fields; i += 1)
      parts.add(
        group,
        pressed(
          face.clone().setX((i - (fields - 1) / 2) * wide),
          new Vector3(side, 0, 0),
          up,
          [wide - 0.05, body * 0.66],
          0.02,
        ).applyMatrix4(place),
        shade(color, 0.86),
      );
    parts.add(
      group,
      pressed(
        new Vector3(side * (width / 2 - 0.021), body / 2 + 0.03, 0),
        new Vector3(0, 0, -side),
        up,
        [depth * 0.62, body * 0.66],
        0.02,
      ).applyMatrix4(place),
      shade(color, 0.86),
    );
  }
}
