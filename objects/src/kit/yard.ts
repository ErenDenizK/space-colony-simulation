/**
 * What gathers at the foot of things that stand outside for years: sand in the lee, the way that
 * people wore to what they use, stones that were laid on something. Few triangles, because every
 * building of a town has them.
 */

import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Footing } from '../contract';
import { PALETTE, shade } from './palette';
import {
  clamp01,
  gridSurface,
  loftLoops,
  orientOutward,
  type PartBin,
  roundedRectangle,
  smoothstep,
} from './shapes';

const CORNER = 2;

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A single sheet whose right side looks toward `toward`. Cloth turned the wrong way comes out black. */
export function sheet(rows: Vector3[][], toward: Vector3): BufferGeometry {
  const made = gridSurface(rows);
  const normal = made.getAttribute('normal');
  const sum = at3(0, 0, 0);
  for (let i = 0; i < normal.count; i += 1)
    sum.add(at3(normal.getX(i), normal.getY(i), normal.getZ(i)));
  return sum.dot(toward) < 0 ? gridSurface(rows, { flip: true }) : made;
}

/** Where loose ground runs out, it takes the light of the plain, so that no edge shows. */
function meetPlain(geometry: BufferGeometry): BufferGeometry {
  const [normal, position] = [geometry.getAttribute('normal'), geometry.getAttribute('position')];
  for (let i = 0; i < normal.count; i += 1) {
    const own = smoothstep(0.01, 0.13, position.getY(i));
    const n = at3(normal.getX(i) * own, normal.getY(i), normal.getZ(i) * own).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

export interface DuneOptions {
  /** Below its crest. */
  at: Vector3;
  /** From the crest to the rim along x and z of its own space, in meters. */
  reach: readonly [ahead: number, behind: number, aside: number];
  height: number;
  /** Turns the way that the wind blows, from +x toward -z, in radians. */
  turnRadians?: number;
  sides?: number;
  seed?: number;
}

/** Sand that the wind dropped: long where it climbed, short and steep behind the crest. */
export function dune(parts: PartBin, footing: Footing, options: DuneOptions): void {
  if (footing === 'deck') return;
  const { at, reach, height, turnRadians = 0, sides = 16, seed = 1 } = options;
  const [ahead, behind, aside] = reach;
  const [cos, sin] = [Math.cos(turnRadians), Math.sin(turnRadians)];
  const shares = [0, 0.16, 0.36, 0.58, 0.8, 1];
  const rows = shares.map((share) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const uneven =
        1 + 0.12 * Math.sin(angle * 3 + seed * 2.1) + 0.06 * Math.sin(angle * 5 + seed);
      const long = Math.cos(angle) * share * uneven * (Math.cos(angle) > 0 ? ahead : behind);
      const wide = Math.sin(angle) * share * uneven * aside;
      const fall = (0.5 + 0.5 * Math.cos(Math.PI * share ** 0.9)) ** 1.15;
      return at3(
        at.x + long * cos + wide * sin,
        height * fall - 0.05 * clamp01((share - 0.8) / 0.2),
        at.z - long * sin + wide * cos,
      );
    }),
  );
  parts.add('ground', meetPlain(gridSurface(rows, { closed: true })), PALETTE.linen);
}

/** Boots press a way and push a low lip of soil to both sides. It is a little darker than the plain. */
export function troddenWay(
  parts: PartBin,
  footing: Footing,
  line: readonly Vector3[],
  widthMeters = 0.8,
): void {
  if (footing === 'deck') return;
  const profile = [
    [-0.95, -0.02, 1],
    [-0.58, 0.026, 0.97],
    [-0.36, 0.01, 0.86],
    [0.36, 0.01, 0.86],
    [0.58, 0.026, 0.97],
    [0.95, -0.02, 1],
  ] as const;
  const rows = line.map((point, i) => {
    const along = line[Math.min(line.length - 1, i + 1)]!.clone().sub(line[Math.max(0, i - 1)]!);
    const side = at3(-along.z, 0, along.x).setLength(widthMeters);
    const isEnd = i === 0 || i === line.length - 1;
    const wander = 1 + 0.14 * Math.sin(i * 2.7 + point.x);
    return profile.map(([out, y]) =>
      point
        .clone()
        .addScaledVector(side, out * wander * (isEnd ? 0.7 : 1))
        .setY(isEnd ? -0.03 : y),
    );
  });
  const soil = sheet(rows, at3(0, 1, 0));
  const normal = soil.getAttribute('normal');
  // It is worn and not built, so light only just finds its edges.
  for (let i = 0; i < normal.count; i += 1) {
    const soft = at3(normal.getX(i) * 0.4, 1, normal.getZ(i) * 0.4).normalize();
    normal.setXYZ(i, soft.x, soft.y, soft.z);
  }
  parts.add('ground', soil, (_point, _normal, index) => {
    const row = Math.floor(index / profile.length);
    const isEnd = row === 0 || row === line.length - 1;
    return shade(PALETTE.linen, isEnd ? 1 : profile[index % profile.length]![2]);
  });
}

/** A pressed panel that stands out of a flat side: four slopes and a face, ten triangles. */
export function pressed(
  center: Vector3,
  right: Vector3,
  up: Vector3,
  [width, height]: readonly [number, number],
  depth = 0.02,
): BufferGeometry {
  const out = right.clone().cross(up).normalize();
  const slope = Math.min(0.045, depth * 1.4);
  const corner = (sx: number, sy: number, inner: number, lift: number): Vector3 =>
    center
      .clone()
      .addScaledVector(right, sx * (width / 2 - inner))
      .addScaledVector(up, sy * (height / 2 - inner))
      .addScaledVector(out, lift);
  const ring = (inner: number, lift: number): Vector3[] =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sy]) => corner(sx!, sy!, inner, lift));
  const [low, high] = [ring(0, 0), ring(slope, depth)];
  const points: Vector3[] = [...high];
  const indices = [0, 1, 2, 0, 2, 3];
  // Each slope has corners of its own, so that it catches the light as a plane.
  for (let i = 0; i < 4; i += 1) {
    const next = (i + 1) % 4;
    const first = points.length;
    points.push(low[i]!, low[next]!, high[next]!, high[i]!);
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geometry = new BufferGeometry().setFromPoints(points);
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A box with round corners whose outline steps in and out on its way up, each step with corners of
 * its own. Its flat sides stay flat in the light, however few points its corners have.
 * `profile` holds pairs of [outward, height above `at`]. Paint may ask for the step.
 */
export function steppedBox(
  at: Vector3,
  [width, depth, radius]: readonly [number, number, number],
  profile: readonly (readonly [outward: number, height: number])[],
): { geometry: BufferGeometry; stepOf: (index: number) => number } {
  const corners = CORNER + 1;
  const around = roundedRectangle(1, 1, 0.2, CORNER).length;
  const loop = ([out, y]: readonly [number, number]): Vector3[] =>
    roundedRectangle(width + out * 2, depth + out * 2, radius + out, CORNER).map((p) =>
      at.clone().add(at3(p.x, y, -p.y)),
    );
  const points: Vector3[] = [];
  const normals: Vector3[] = [];
  const indices: number[] = [];
  profile.slice(1).forEach((upper, step) => {
    const lower = profile[step]!;
    const [run, rise] = [upper[0] - lower[0], upper[1] - lower[1]];
    const first = points.length;
    for (const line of [loop(lower), loop(upper)])
      line.forEach((p, i) => {
        const angle = ((Math.floor(i / corners) + (i % corners) / CORNER) * Math.PI) / 2;
        points.push(p);
        normals.push(at3(Math.cos(angle) * rise, -run, -Math.sin(angle) * rise).normalize());
      });
    for (let i = 0; i < around; i += 1) {
      const next = (i + 1) % around;
      const [a, b, c, d] = [first + i, first + next, first + around + i, first + around + next];
      indices.push(a, b, c, b, d, c);
    }
  });
  const top = loop(profile[profile.length - 1]!);
  const first = points.length;
  points.push(...top);
  normals.push(...top.map(() => at3(0, 1, 0)));
  for (let i = 1; i + 1 < around; i += 1) indices.push(first, first + i, first + i + 1);
  const geometry = new BufferGeometry().setFromPoints(points);
  geometry.setIndex(indices);
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array(normals.flatMap((n) => n.toArray())), 3),
  );
  return { geometry, stepOf: (index) => Math.floor(index / (around * 2)) };
}

/** Something turned around any axis: `outline` holds pairs of [radius, along]. Closed at both ends. */
export function turnedAlong(
  at: Vector3,
  axis: Vector3,
  outline: readonly (readonly [radius: number, along: number])[],
  sides: number,
): BufferGeometry {
  const along = axis.clone().normalize();
  const a = (Math.abs(along.y) > 0.8 ? at3(1, 0, 0) : at3(0, 1, 0)).cross(along).normalize();
  const b = along.clone().cross(a);
  return loftLoops(
    outline.map(([radius, far]) =>
      Array.from({ length: sides }, (_, i) => {
        const angle = ((i + 0.5) / sides) * Math.PI * 2;
        return at
          .clone()
          .addScaledVector(a, Math.cos(angle) * radius)
          .addScaledVector(b, Math.sin(angle) * radius)
          .addScaledVector(along, far);
      }),
    ),
    { capStart: true, capEnd: true },
  );
}

/** The step of the outline that a corner of `turnedAlong` belongs to. */
export const stepAt = (index: number, sides: number): number => Math.floor(index / (sides * 2));

/**
 * Soil heaped against the outside of a row of stones. `line` runs along its crest, `outward` leads
 * away from it, and `heightAt` tells how high it is at a share of the way.
 */
export function berm(
  parts: PartBin,
  footing: Footing,
  line: readonly { at: Vector3; outward: Vector3 }[],
  heightAt: (share: number) => number,
  reachPerMeter = 2.2,
): void {
  if (footing === 'deck') return;
  const steps = [-0.16, 0, 0.12, 0.28, 0.46, 0.66, 0.85, 1];
  const rows = steps.map((u) =>
    line.map(({ at, outward }, i) => {
      const height = heightAt(i / (line.length - 1));
      const reach = 0.4 + height * reachPerMeter * (1 + 0.14 * Math.sin(i * 1.9 + at.z));
      const fall = u < 0 ? 0.9 : (0.5 + 0.5 * Math.cos(Math.PI * u ** 0.85)) ** 1.1;
      return at
        .clone()
        .addScaledVector(outward, u * reach)
        .setY(height * fall - 0.05 * smoothstep(0.8, 1, Math.abs(u)));
    }),
  );
  parts.add('ground', meetPlain(sheet(rows, at3(0, 1, 0))), PALETTE.linen);
}

/** A stone worn round, as they lie around, with its flat side down. Forty-two triangles. */
function stone(at: Vector3, size: number, random: () => number): BufferGeometry {
  const sides = 7;
  const [long, wide, tall] = [0.5 + 0.12 * random(), 0.38 + 0.1 * random(), 0.6 + 0.14 * random()];
  const [turn, lean] = [random() * Math.PI, 0.2 * (random() - 0.5)];
  const knobs = Array.from({ length: sides }, () => 0.86 + 0.26 * random());
  const rows = [
    [0.72, 0],
    [1, 0.36],
    [0.78, 0.78],
    [0.22, 1],
  ].map(([wideness, up]) =>
    knobs.map((knob, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const [x, z] = [
        Math.cos(angle) * long * wideness! * knob * size,
        Math.sin(angle) * wide * wideness! * knob * size,
      ];
      return at3(
        at.x + x * Math.cos(turn) + z * Math.sin(turn),
        at.y + (up! - 0.5) * tall * size + lean * x,
        at.z - x * Math.sin(turn) + z * Math.cos(turn),
      );
    }),
  );
  // The top closes in its own middle, which keeps it round in the light.
  const middle = rows[3]!.reduce((sum, p) => sum.add(p), at3(0, 0, 0)).divideScalar(sides);
  rows.push(rows[3]!.map(() => middle.clone()));
  return orientOutward(gridSurface(rows, { closed: true }));
}

/** Stones laid by hand. `y` is the middle of each. They have the color of the place. */
export function stones(
  parts: PartBin,
  places: readonly (readonly [x: number, y: number, z: number, size: number])[],
  random: () => number,
): void {
  for (const [x, y, z, size] of places)
    parts.add(
      'ground',
      stone(at3(x, y, z), size, random),
      shade(PALETTE.linen, 0.78 + 0.2 * random()),
    );
}

/**
 * Where a cable goes under the ground it passes through a box that lies half in the soil, with a rim
 * against the sand and a lid one can lift. `turnRadians` turns it around the vertical.
 */
export function cableBox(
  parts: PartBin,
  footing: Footing,
  at: Vector3,
  [width, depth]: readonly [number, number] = [0.5, 0.42],
  turnRadians = 0,
): void {
  const low = footing === 'deck' ? 0 : -0.08;
  const { geometry, stepOf } = steppedBox(
    at3(0, 0, 0),
    [width, depth, 0.06],
    [
      [0, low],
      [0, 0.17],
      [0.035, 0.175],
      [0.035, 0.225],
      [-0.02, 0.25],
    ],
  );
  parts.add('hard', geometry.rotateY(turnRadians).translate(at.x, at.y, at.z), (_p, _n, index) =>
    stepOf(index) < 1 ? PALETTE.shellDark : PALETTE.shell,
  );
}
