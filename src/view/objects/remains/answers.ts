/**
 * What people built or set up against something, so that it does not happen again, or while it
 * lasted. It is made of what they had at hand, and has stood outside for years.
 */

import { Vector3 } from 'three';
import type { Rgb } from '../../look.ts';
import { BROWN_LOAM, FINISH } from '../model.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw, Drawings } from './kinds.ts';

/** Posts and feet go so far into the ground, which is never quite flat, in meters. */
const SUNK = 0.3;
const IRON: Rgb = [0.075, 0.08, 0.08];
const RUST: Rgb = [0.13, 0.062, 0.035];
const CHAR: Rgb = [0.012, 0.011, 0.01];
const ASH: Rgb = [0.11, 0.1, 0.092];
/** Inside of an opening, where no light gets to. */
const DARK: Rgb = [0.006, 0.006, 0.006];
const PALE: Rgb = [0.36, 0.31, 0.25];
const PLANK: Rgb = [0.25, 0.165, 0.095];
const OLD_PLANK: Rgb = [0.15, 0.105, 0.07];
const CLOTH: Rgb = [0.4, 0.31, 0.2];
const GAUZE: Rgb = [0.6, 0.57, 0.5];
const DOOR: Rgb = [0.05, 0.13, 0.105];
const TEAL: Rgb = [0.085, 0.165, 0.165];
const OCHER: Rgb = [0.42, 0.26, 0.06];
const RED: Rgb = [0.3, 0.05, 0.025];
const SAND: Rgb = [BROWN_LOAM[0] * 0.9, BROWN_LOAM[1] * 1.1, BROWN_LOAM[2] * 1.3];
const WET_SOIL: Rgb = [0.05, 0.029, 0.018];
const GREEN: Rgb = [0.085, 0.19, 0.035];
/** Soil that something pale binds, as in the walls of the homes. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.5, BROWN_LOAM[1] * 2.7, BROWN_LOAM[2] * 4.7];

const tone = ([r, g, b]: Rgb, by: number): Rgb => [r * by, g * by, b * by];
const painted = (shape: Shape, color: Rgb, gloss = 0.15): Shape =>
  shape.use({ color, gloss, soiled: 0.12 });
const cast = (shape: Shape, light = 1): Shape =>
  shape.use({ color: tone(CAST, light), finish: FINISH.earth, gloss: 0.35, soiled: 0.3 });
const along = (from: number, to: number, share: number): number => from + (to - from) * share;

/** A beam or a board between two points. `broad` is the direction in which its width goes. */
function beam(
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
  const turns = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
  turns.forEach(([s, o], i) => {
    const [t, p] = turns[(i + 1) % 4]!;
    shape.face([at(from, s, o), at(from, t, p), at(to, t, p), at(to, s, o)]);
  });
  shape.face(turns.map(([s, o]) => at(to, s, o)));
  shape.face(turns.map(([s, o]) => at(from, s, o)).reverse());
}

/** A flat convex outline, seen from the street, with a thickness toward the wall. */
function slab(shape: Shape, outline: readonly (readonly [number, number])[], front: number, thick: number): void {
  const [f, b] = [front, front - thick];
  shape.face(outline.map(([x, y]): Point => [x, y, f]));
  shape.face(outline.map(([x, y]): Point => [x, y, b]).reverse());
  outline.forEach(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length]!;
    shape.face([[x, y, b], [u, v, b], [u, v, f], [x, y, f]]);
  });
}

/** A curved sheet over a grid. `place` gets two shares from 0 to 1. `color` may change over it. */
function sheet(
  shape: Shape,
  [across, up]: readonly [number, number],
  place: (u: number, v: number) => Point,
  isCloth = true,
  color?: (u: number, v: number) => void,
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
        color?.(u, v);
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

/** Ground that lies in a heap: an oval of this reach, highest at its middle. */
function heap(shape: Shape, [x, z]: readonly [number, number], [wide, deep]: readonly [number, number], high: number): void {
  shape.use({ color: SAND, finish: FINISH.soil, gloss: 0.05 });
  sheet(
    shape,
    [14, 4],
    (u, v) => {
      const angle = u * 2 * Math.PI;
      const out = 1 - v;
      return [
        x + wide * out * Math.sin(angle),
        high * Math.cos((Math.min(1, Math.abs(out)) * Math.PI) / 2) ** 1.5 * 1.08 - 0.08,
        z + deep * out * Math.cos(angle),
      ];
    },
    false,
  );
}

/** An open vessel with a wall, filled up to a little below its rim. */
function vessel(shape: Shape, at: Point, [low, rim, high]: readonly [number, number, number], color: Rgb, fill: Rgb): void {
  painted(shape, color, 0.25).lathe(
    [[low, 0], [rim, high], [rim + 0.02, high], [rim + 0.02, high + 0.025], [rim - 0.025, high + 0.025], [rim - 0.03, high - 0.06]],
    14,
    at,
  );
  painted(shape, fill, 0.02).lathe([[rim - 0.02, high - 0.05], [0, high - 0.01]], 14, at);
}

/** Heavy timber that holds up a wall which a quake has split, and the irons that hold it together. */
const quake: Draw = (shape, random) => {
  const back = -1;
  // The wall has broken from its foot to its top, and one half has sunk.
  const crack = [0.1, -0.12, 0.14, -0.04, 0.22, 0.02, 0.3];
  const step = 0.37;
  crack.slice(1).forEach((to, i) => {
    const from = crack[i]!;
    const [low, top] = [i * step, (i + 1) * step];
    const open = 0.055 + 0.016 * i;
    cast(shape, 0.78 + 0.05 * (i % 2));
    const foot = i === 0 ? -SUNK : low;
    slab(shape, [[-1.5, foot], [from - open, foot], [to - open - 0.016, top], [-1.5, top]], back + 0.16, 0.16);
    const sunk = 0.13;
    const base = i === 0 ? -SUNK : low - sunk;
    slab(shape, [[from + open, base], [1.5, base], [1.5, top - sunk], [to + open + 0.016, top - sunk]], back + 0.21, 0.21);
  });
  painted(shape, DARK, 0).box([0.1, 0, back + 0.03], [0.9, 2.05, 0.04], 0);
  painted(shape, IRON, 0.4);
  for (const [x, y] of [[0.02, 0.62], [0.1, 1.3], [0.17, 1.86]] as const) {
    beam(shape, [x - 0.3, y, back + 0.235], [x + 0.32, y - 0.06, back + 0.235], [0.075, 0.03], [0, 1, 0]);
    for (const side of [-0.28, 0.3]) shape.box([x + side, y - 0.1, back + 0.2], [0.07, 0.17, 0.09], 0);
  }
  // Each shore: a plate on the wall, a sole on the ground, two props, and a wedge that drives them tight.
  for (const x of [-1.05, 1.08]) {
    painted(shape, tone(PLANK, random.between(0.9, 1.1)));
    shape.box([x, -0.1, back + 0.28], [0.26, 2.42, 0.12], 0.015);
    shape.box([x, -0.24, 0.27], [0.36, 0.34, 1.5], 0.02);
    painted(shape, tone(PLANK, 1.25));
    beam(shape, [x, 0.06, 0.78], [x, 2.12, back + 0.3], [0.17, 0.17]);
    beam(shape, [x, 0.06, 0.3], [x, 1.12, back + 0.3], [0.15, 0.15]);
    painted(shape, OLD_PLANK).box([x, 0.08, 0.93], [0.3, 0.2, 0.14], 0.02);
    for (const side of [-1, 1])
      beam(shape, [x + side * 0.115, 0.2, 0.05], [x + side * 0.115, 1.34, -0.42], [0.12, 0.04], [0, 0, 1]);
    painted(shape, IRON, 0.35);
    shape.bar([x, -SUNK, 1.03], [x, 0.42, 1.03], 0.03, 6);
  }
  painted(shape, tone(PLANK, 0.85));
  // A brace ties the two together.
  beam(shape, [-1.2, 0.3, 0.72], [1.24, 0.85, 0.32], [0.15, 0.05], [0, 1, 0]);
  // What fell down lies where it fell.
  cast(shape, 0.9).at(0.15, -0.06, 0.45, 0.5).box([0, 0, 0], [0.5, 0.34, 0.36], 0.05);
  cast(shape, 0.8).at(-0.38, -0.05, 0.62, -0.4).box([0, 0, 0], [0.27, 0.2, 0.24], 0.05);
  cast(shape, 1).at(0.52, -0.04, 0.8, 1.1).box([0, 0, 0], [0.2, 0.14, 0.17], 0.04);
  return { width: 3, depth: 2.1, height: 2.35 };
};

/** Everything that holds soil has become a bed: drawers, a bath, drums, and even a boot. */
const hunger: Draw = (shape, random) => {
  const plant = (x: number, y: number, z: number, size: number): void => {
    for (let leaf = 0; leaf < 5; leaf += 1) {
      const angle = leaf * 1.257 + random.between(-0.3, 0.3);
      const reach = size * random.between(0.7, 1.05);
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const wide = size * 0.3;
      painted(shape, tone(GREEN, random.between(0.65, 1.35)), 0.2);
      const middle: Point = [x + sin * reach * 0.5, y + size * 0.85, z + cos * reach * 0.5];
      const [l, r]: [Point, Point] = [
        [middle[0] - cos * wide, middle[1], middle[2] + sin * wide],
        [middle[0] + cos * wide, middle[1], middle[2] - sin * wide],
      ];
      const tip: Point = [x + sin * reach, y + size * 0.75, z + cos * reach];
      const points: Point[] = [[x, y, z], r, tip, l];
      shape.face(points).face(points.toReversed());
    }
  };
  // A chest whose drawers are pulled out like stairs.
  const [cx, cz] = [-1.08, -0.62];
  painted(shape, TEAL, 0.2);
  for (const side of [-1, 1]) shape.box([cx + side * 0.47, -0.1, cz], [0.05, 1.5, 0.62], 0.01);
  shape.box([cx, -0.1, cz - 0.29], [0.94, 1.5, 0.04], 0.01);
  shape.box([cx, 1.38, cz], [1.02, 0.05, 0.66], 0.015);
  painted(shape, DARK, 0).box([cx, 0, cz - 0.02], [0.88, 1.37, 0.5], 0);
  for (const [i, out] of [1.02, 0.7, 0.38].entries()) {
    const y = 0.08 + i * 0.43;
    const [near, far] = [cz + 0.24, cz + 0.28 + out];
    const [middle, deep] = [(near + far) / 2, far - near];
    painted(shape, tone(PALE, 0.95));
    for (const side of [-1, 1]) shape.box([cx + side * 0.41, y, middle], [0.04, 0.25, deep], 0);
    shape.box([cx, y, middle], [0.8, 0.03, deep], 0);
    painted(shape, TEAL, 0.25).box([cx, y - 0.02, far], [0.92, 0.32, 0.05], 0.012);
    painted(shape, IRON, 0.4).box([cx, y + 0.13, far + 0.03], [0.24, 0.045, 0.04], 0);
    painted(shape, WET_SOIL, 0.02).box([cx, y + 0.03, middle], [0.78, 0.17, deep - 0.03], 0);
    for (let x = -0.28; x < 0.3; x += 0.28)
      for (let z = far - 0.14; z > cz + 0.42; z -= 0.27)
        if (random.chance(0.85)) plant(cx + x, y + 0.2, z, 0.2);
  }
  vessel(shape, [cx + 0.2, 1.43, cz], [0.15, 0.2, 0.24], RUST, WET_SOIL);
  plant(cx + 0.2, 1.64, cz, 0.34);
  // A bath with hoops over its one half, and the film that kept the nights out.
  const [bx, bz] = [0.72, -0.5];
  const [wide, deep] = [0.86, 0.42];
  const oval = (angle: number): readonly [number, number] => {
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const out = (Math.abs(sin) ** 4 + Math.abs(cos) ** 4) ** -0.25;
    return [sin * out, cos * out];
  };
  const shell = (share: readonly (readonly [number, number])[], color: Rgb, gloss: number): void => {
    painted(shape, color, gloss);
    sheet(
      shape,
      [24, share.length - 1],
      (u, v) => {
        const at = Math.min(Math.max(v, 0), 1) * (share.length - 1);
        const low = Math.min(Math.floor(at), share.length - 2);
        const [a, b] = [share[low]!, share[low + 1]!];
        const [x, z] = oval(u * 2 * Math.PI);
        const r = along(a[0], b[0], at - low);
        return [bx + x * (wide + r), along(a[1], b[1], at - low), bz + z * (deep + r)];
      },
      false,
    );
  };
  shell([[-0.16, 0.14], [-0.07, 0.24], [-0.03, 0.62], [0.03, 0.66], [0.02, 0.69], [-0.05, 0.68], [-0.07, 0.58]], [0.55, 0.53, 0.48], 0.5);
  painted(shape, WET_SOIL, 0.02);
  shape.face(Array.from({ length: 24 }, (_, i): Point => {
    const [x, z] = oval((i / 24) * 2 * Math.PI);
    return [bx + x * (wide - 0.06), 0.59, bz + z * (deep - 0.06)];
  }));
  painted(shape, IRON, 0.4);
  for (const x of [-0.6, 0.6]) for (const z of [-0.24, 0.24]) shape.bar([bx + x, -SUNK, bz + z], [bx + x, 0.24, bz + z], 0.04, 6);
  const hoop = (x: number, angle: number): Point => [x, 0.66 + 0.56 * Math.sin(angle), bz + 0.43 * Math.cos(angle)];
  for (const x of [-0.72, -0.24, 0.24, 0.72])
    shape.cord(Array.from({ length: 11 }, (_, i) => hoop(bx + x, (i / 10) * Math.PI)), 0.02, 5);
  painted(shape, GAUZE, 0.45);
  sheet(shape, [5, 9], (u, v) => {
    // It hangs in rags at its torn end.
    const end = bx + 0.3 + 0.14 * Math.sin(v * 17);
    const [x, y, z] = hoop(along(end, bx + 0.8, u), v * Math.PI);
    return [x, y + 0.025 - 0.03 * Math.sin(u * Math.PI), z + 0.025 * Math.cos(v * Math.PI)];
  });
  for (let x = -0.66; x < 0.25; x += 0.27) for (const z of [-0.2, 0.17]) plant(bx + x, 0.58, bz + z, random.between(0.2, 0.3));
  // Half a drum on its side, on two bricks.
  const [dx, dz] = [0.28, 0.66];
  painted(shape, OCHER, 0.2);
  for (const [r, side] of [[0.29, 1], [0.27, -1]] as const)
    sheet(shape, [1, 9], (u, v) => {
      const angle = Math.PI * (side > 0 ? 1 - v : v) + Math.PI;
      return [dx + (u - 0.5) * 1.02 , 0.36 + r * Math.sin(angle), dz + r * Math.cos(angle)];
    }, false);
  for (const side of [-1, 1]) {
    const half = Array.from({ length: 10 }, (_, i) => Math.PI + (i / 9) * Math.PI);
    const rim = half.map((a): Point => [dx + side * 0.51, 0.36 + 0.29 * Math.sin(a), dz + 0.29 * Math.cos(a)]);
    shape.face(rim).face(rim.toReversed());
  }
  painted(shape, WET_SOIL, 0.02).box([dx, 0.26, dz], [1, 0.06, 0.5], 0);
  cast(shape, 0.8);
  for (const side of [-0.33, 0.33]) shape.box([dx + side, -SUNK, dz], [0.14, SUNK + 0.16, 0.44], 0.02);
  for (const x of [-0.36, -0.1, 0.36]) plant(dx + x, 0.31, dz, 0.24);
  vessel(shape, [1.25, -0.02, 0.62], [0.17, 0.22, 0.36], RUST, WET_SOIL);
  plant(1.25, 0.3, 0.62, 0.36);
  return { width: 3.3, depth: 2, height: 1.9 };
};

/** A cot that had to stand outside, a screen of gauze round it, and masks that were washed again. */
const illness: Draw = (shape) => {
  const [left, right, back, front] = [-1.5, 0.62, -0.85, 0.1];
  const high = 2.05;
  painted(shape, IRON, 0.35);
  for (const x of [left, right]) for (const z of [back, front]) shape.bar([x, -SUNK, z], [x, high, z], 0.028, 7);
  for (const z of [back, front]) shape.bar([left, high, z], [right, high, z], 0.022, 6);
  for (const x of [left, right]) shape.bar([x, high, back], [x, high, front], 0.022, 6);
  /** A curtain on the rail from one point to another, which hangs in folds. */
  const curtain = (from: readonly [number, number], to: readonly [number, number], folds: number, low: number, deep: number): void => {
    const [x, z] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(x, z);
    sheet(shape, [folds * 5, 3], (u, v) => {
      const out = deep * Math.sin(u * folds * 2 * Math.PI) * (1.15 - 0.5 * v);
      const hem = low + 0.05 * Math.sin(u * 9);
      return [from[0] + x * u - (z / length) * out, along(hem, high - 0.02, v), from[1] + z * u + (x / length) * out];
    });
  };
  painted(shape, tone(GAUZE, 0.55), 0.05);
  curtain([left + 0.03, back], [right - 0.03, back], 9, 0.28, 0.035);
  curtain([left, back + 0.03], [left, front - 0.03], 4, 0.28, 0.035);
  painted(shape, GAUZE, 0.05);
  // In front it is drawn aside.
  curtain([left + 0.02, front], [left + 0.5, front], 4, 0.22, 0.055);
  // The cot is stripped down to its slings, and its mattress is rolled up.
  const [cotLow, cotZ] = [0.5, -0.4];
  painted(shape, IRON, 0.35);
  for (const z of [-0.33, 0.33]) shape.bar([-1.38, cotLow, cotZ + z], [0.5, cotLow, cotZ + z], 0.032, 7);
  for (const x of [-1.38, 0.5]) {
    for (const z of [-0.33, 0.33]) shape.bar([x, -SUNK, cotZ + z], [x, x < 0 ? 1 : 0.8, cotZ + z], 0.032, 7);
    for (const y of x < 0 ? [0.72, 1] : [0.8]) shape.bar([x, y, cotZ - 0.33], [x, y, cotZ + 0.33], 0.028, 6);
  }
  painted(shape, GAUZE, 0.05);
  sheet(shape, [8, 4], (u, v) => [along(-1.36, 0.48, u), cotLow + 0.03 - 0.09 * Math.sin(v * Math.PI), cotZ + 0.34 - 0.68 * v]);
  painted(shape, tone(CLOTH, 0.5), 0.05).bar([-1.16, cotLow + 0.14, cotZ - 0.3], [-1.16, cotLow + 0.14, cotZ + 0.3], 0.17, 14);
  painted(shape, GAUZE, 0.05).bar([-1.16, cotLow + 0.14, cotZ - 0.31], [-1.16, cotLow + 0.14, cotZ + 0.31], 0.07, 10);
  // Masks on a line that goes from the screen to a post of its own.
  const [from, to]: [Point, Point] = [[right, 1.96, front], [1.62, 1.99, 0.3]];
  painted(shape, OLD_PLANK).box([to[0], -SUNK, to[2]], [0.09, 2.35, 0.09], 0.012);
  const line = (u: number): Point => [
    along(from[0], to[0], u),
    along(from[1], to[1], u) - 0.1 * Math.sin(u * Math.PI),
    along(from[2], to[2], u),
  ];
  painted(shape, tone(CLOTH, 0.7)).cord(Array.from({ length: 9 }, (_, i) => line(i / 8)), 0.012, 5);
  for (let i = 0; i < 3; i += 1) {
    const middle = 0.2 + i * 0.3;
    const low = 0.13 + 0.03 * (i % 2);
    const size = 0.21;
    painted(shape, tone(GAUZE, 1.25), 0.05);
    // They hang by the bands that go behind the ears.
    for (const side of [-1, 1]) {
      const [x, y, z] = line(middle + side * 0.035);
      const ear = line(middle + side * 0.1);
      shape.bar([x, y, z], [ear[0], ear[1] - low, ear[2]], 0.011, 4);
    }
    sheet(shape, [4, 8], (u, v) => {
      const [x, y, z] = line(middle + (u - 0.5) * size);
      const bulge = 0.035 * Math.sin(u * Math.PI) + 0.012 * Math.sin(v * 4 * Math.PI);
      return [x, y - low - 0.17 * (1 - v), z + bulge];
    });
  }
  // The stand where everybody washed before they went in, and after.
  const [x, z] = [1.12, 0.5];
  painted(shape, OLD_PLANK);
  for (const dx of [-0.25, 0.25]) for (const dz of [-0.2, 0.2]) shape.box([x + dx, -SUNK, z + dz], [0.06, 1.08, 0.06], 0.01);
  shape.box([x, 0.76, z], [0.64, 0.05, 0.52], 0.012).box([x, 0.24, z], [0.56, 0.04, 0.44], 0.01);
  vessel(shape, [x, 0.81, z], [0.15, 0.24, 0.13], GAUZE, tone(TEAL, 0.5));
  painted(shape, TEAL, 0.35).lathe([[0.13, 0], [0.16, 0.06], [0.14, 0.2], [0.07, 0.28], [0.09, 0.34], [0, 0.34]], 12, [x - 0.1, 0.28, z]);
  return { width: 3.35, depth: 1.9, height: 2.1 };
};

/** A low way into a shelter, under more soil than any storm needs. */
const flare: Draw = (shape, random) => {
  const back = -1.05;
  const [half, top] = [0.38, 0.92];
  const [bagHigh, bagLong] = [0.185, 0.5];
  // What fills it up behind the bags.
  cast(shape, 0.45);
  for (const side of [-1, 1]) {
    shape.box([side * 0.86, -SUNK, -0.4], [0.8, SUNK + 0.95, 1.15], 0.05);
  }
  shape.box([0, top + 0.16, -0.48], [1.5, 0.5, 0.95], 0.05);
  painted(shape, DARK, 0).box([0, -0.05, back + 0.35], [half * 2 + 0.1, top + 0.15, 0.1], 0);
  const sack = (x: number, y: number, z: number, turn: number): void => {
    const light = random.between(0.62, 1.1);
    painted(shape, [CLOTH[0] * light * 0.85, CLOTH[1] * light * 0.85, CLOTH[2] * light * 0.9], 0.05);
    shape.at(x, y, z, turn + random.between(-0.07, 0.07));
    shape.box([0, random.between(-0.012, 0.004), 0], [bagLong * random.between(0.94, 1.04), bagHigh + 0.02, 0.34], 0.075);
  };
  for (let layer = 0; layer < 9; layer += 1) {
    const y = -0.1 + layer * bagHigh;
    const reach = 1.58 - 0.065 * layer - (layer > 6 ? 0.25 * (layer - 6) : 0);
    const front = 0.34 - 0.035 * layer;
    const shift = (layer % 2) * 0.24;
    const isOverDoor = y > top + 0.08;
    for (let x = bagLong / 2 + (isOverDoor ? 0 : half) - 0.02; x < reach - 0.1; x += bagLong)
      for (const side of [-1, 1]) {
        const at = isOverDoor ? side * x - shift : side * Math.min(x + shift * 0.6, reach - 0.25);
        if (Math.abs(at) < reach) sack(at, y, front, 0);
      }
    for (const side of [-1, 1])
      for (let z = front - 0.42; z > back + 0.2; z -= bagLong)
        sack(side * (reach - 0.16), y, Math.max(z - shift * 0.4, back + 0.27), Math.PI / 2);
  }
  for (let x = -0.75; x < 0.8; x += 0.5) for (const z of [-0.15, -0.55]) sack(x, 1.6, z, Math.PI / 2);
  shape.at(0, 0, 0);
  // Heavy timber carries what lies over the door.
  painted(shape, PLANK);
  for (const side of [-1, 1]) shape.box([side * (half + 0.02), -SUNK, 0.1], [0.16, SUNK + top, 0.86], 0.02);
  painted(shape, tone(PLANK, 1.2)).box([0, top, 0.14], [1.5, 0.19, 0.84], 0.025);
  // The door is as thick as an arm is long, and stands open.
  shape.at(half + 0.03, 0, 0.55, -0.95);
  painted(shape, IRON, 0.35).box([0.32, 0.05, 0], [0.62, 0.82, 0.07], 0.02);
  painted(shape, ASH, 0.3).box([0.32, 0.1, -0.11], [0.54, 0.72, 0.16], 0.02);
  painted(shape, OCHER, 0.3).box([0.32, 0.4, 0.05], [0.44, 0.08, 0.05], 0.01);
  shape.at(0, 0, 0);
  // It takes its air from above.
  painted(shape, IRON, 0.35);
  shape.cord([[-0.95, 1.3, -0.5], [-0.95, 2.05, -0.5], [-0.95, 2.19, -0.44], [-0.95, 2.22, -0.32], [-0.95, 2.14, -0.2], [-0.95, 2, -0.17]], 0.085, 9);
  painted(shape, DARK, 0).bar([-0.95, 2.02, -0.17], [-0.95, 2.05, -0.17], 0.075, 9);
  for (const side of [-1, 1]) heap(shape, [side * 1.3, 0.3], [0.38, 0.55], 0.3);
  return { width: 3.4, depth: 2.15, height: 2.3 };
};

/** A pump for four hands and a row of full buckets, in front of the wall that burned. */
const fire: Draw = (shape, random) => {
  const back = -1;
  // Soot goes up from where it burned, and gets wider.
  const wall = back + 0.1;
  const uneven = Array.from({ length: 25 }, () => random.between(-0.16, 0.16));
  cast(shape, 0.9).box([0, -SUNK, back + 0.045], [3.2, SUNK + 2.25, 0.09], 0.01);
  sheet(
    shape,
    [24, 12],
    (u, v) => [along(-1.58, 1.58, u), along(0, 2.24, v), wall],
    false,
    (u, v) => {
      const x = along(-1.58, 1.58, u) - 0.15;
      const reach = 0.45 + 0.75 * v + uneven[Math.round(u * 24)]! * (0.4 + v);
      const soot = Math.min(1, Math.max(0, (reach - Math.abs(x)) / 0.32));
      const color = CAST.map((c, i) => along(c * 0.9, CHAR[i]!, soot)) as unknown as Rgb;
      shape.use({ color, finish: FINISH.earth, gloss: 0.35 * (1 - soot) });
    },
  );
  // Buckets hang on a beam in reach of everybody.
  painted(shape, PLANK);
  for (const x of [-1.5, 0.02]) {
    shape.box([x, -SUNK, -0.5], [0.1, SUNK + 1.42, 0.1], 0.015);
    beam(shape, [x, -0.1, -0.05], [x, 0.9, -0.47], [0.07, 0.07]);
  }
  beam(shape, [-1.58, 1.37, -0.43], [0.1, 1.37, -0.43], [0.12, 0.08], [0, 1, 0]);
  const bucket = (x: number, y: number, z: number, isHung: boolean): void => {
    vessel(shape, [x, y, z], [0.11, 0.155, 0.28], RED, SAND);
    painted(shape, IRON, 0.35);
    const handle = Array.from({ length: 7 }, (_, i): Point => {
      const a = (i / 6) * Math.PI;
      const up = isHung ? 0.24 : 0.05;
      return [x + 0.16 * Math.cos(a), y + 0.27 + up * Math.sin(a), z + (isHung ? 0 : 0.12 * Math.sin(a))];
    });
    shape.cord(handle, 0.012, 4);
    if (isHung) shape.bar([x, y + 0.5, z - 0.16], [x, y + 0.5, z + 0.04], 0.016, 5);
  };
  for (let i = 0; i < 4; i += 1) bucket(-1.3 + i * 0.37, 0.83, -0.25, true);
  for (let i = 0; i < 3; i += 1) bucket(-1.22 + i * 0.4, -0.02, 0.1, false);
  // The pump: a tub with a beam over it, and a bar for hands at both ends.
  const [x, z] = [0.86, 0.2];
  painted(shape, tone(RED, 0.85), 0.3).lathe([[0.36, 0.14], [0.4, 0.66], [0.42, 0.66], [0.42, 0.71], [0.34, 0.71], [0, 0.69]], 18, [x, 0, z]);
  painted(shape, IRON, 0.35).lathe([[0.385, 0.28], [0.405, 0.28], [0.41, 0.34], [0.39, 0.34]], 18, [x, 0, z]);
  for (const dx of [-0.25, 0.25]) for (const dz of [-0.2, 0.2]) shape.box([x + dx, -SUNK, z + dz], [0.08, SUNK + 0.17, 0.08], 0);
  for (const side of [-1, 1]) {
    shape.bar([x + side * 0.17, 0.66, z], [x + side * 0.17, 0.95, z], 0.075, 9);
    shape.bar([x + side * 0.17, 0.9, z], [x + side * 0.17, 1.12 - side * 0.05, z], 0.022, 6);
  }
  shape.box([x, 0.66, z], [0.1, 0.5, 0.14], 0.01);
  const [low, high]: [Point, Point] = [[x + 0.66, 0.92, z], [x - 0.66, 1.34, z]];
  beam(shape, low, high, [0.09, 0.06], [0, 1, 0]);
  painted(shape, PLANK);
  for (const end of [low, high]) shape.bar([end[0], end[1], z - 0.36], [end[0], end[1], z + 0.36], 0.032, 7);
  // Its hose lies in rings before it.
  painted(shape, tone(CLOTH, 0.75), 0.1);
  const hose: Point[] = [[x, 0.5, z + 0.36], [x - 0.02, 0.5, z + 0.5], [x - 0.1, 0.3, z + 0.64]];
  for (let i = 0; i <= 44; i += 1) {
    const angle = (i / 44) * 3 * 2 * Math.PI + 1.9;
    const r = 0.27 - 0.01 * Math.floor(i / 15);
    hose.push([x - 0.42 + r * Math.sin(angle) * 1.1, 0.035 + 0.065 * (2 - i / 22), 0.72 + r * Math.cos(angle)]);
  }
  shape.cord(hose, 0.036, 6);
  return { width: 3.3, depth: 2.1, height: 2.25 };
};

/** A rope to hold on to when nobody saw their hand, and a screen behind which the sand has come to rest. */
const storm: Draw = (shape, random) => {
  const screen = -0.62;
  const posts = [-1.5, -0.5, 0.5, 1.5];
  for (const x of posts) {
    painted(shape, OLD_PLANK).box([x, -SUNK, screen - 0.1], [0.14, SUNK + 2.15, 0.12], 0.015);
    painted(shape, tone(OLD_PLANK, 0.8));
    beam(shape, [x, -0.1, screen - 0.44], [x, 1.5, screen - 0.16], [0.09, 0.07]);
  }
  for (let i = 0; i < 8; i += 1) {
    const y = 0.14 + i * 0.262;
    // The wind has taken one, and bent the next ones down.
    const short = i === 6 ? -0.45 : 1.62;
    painted(shape, tone(i % 3 === 0 ? PALE : PLANK, random.between(0.7, 1.15)));
    const tilt = i === 7 ? 0.1 : random.between(-0.02, 0.02);
    beam(shape, [-1.62 + random.between(-0.04, 0.04), y + tilt, screen], [short, y - tilt, screen], [0.225, 0.045], [0, 1, 0]);
  }
  // Sand has piled up higher than a person can step over.
  shape.use({ color: SAND, finish: FINISH.soil, gloss: 0.05 });
  sheet(
    shape,
    [22, 10],
    (u, v) => {
      const x = along(-1.66, 1.66, u);
      const smooth = (share: number): number => {
        const t = Math.min(1, Math.max(0, share));
        return t * t * (3 - 2 * t);
      };
      const rise = smooth((x + 1.75) / 2.35);
      const end = smooth((1.7 - x) / 0.62);
      const crest = 1.25 * rise ** 1.3 * end;
      const reach = 0.3 + 1.3 * rise * (0.5 + 0.5 * end);
      return [x, crest * Math.max(0, v) ** 1.4 * (1 + 0.04 * Math.sin(x * 7 + v * 5)) - 0.08, screen + 0.03 + reach * (1 - v)];
    },
    false,
  );
  // Thick posts, and a rope as thick as a wrist from one to the next.
  const line = [[-1.45, 0.78, 1.08], [-0.28, 0.8, 1.08], [0.8, 0.72, 1.12], [1.5, 0.5, 1.12]] as const;
  line.forEach(([x, z, high], i) => {
    const lean = i === 3 ? 0.07 : 0;
    painted(shape, tone(PLANK, 0.8)).bar([x - lean, -SUNK, z], [x + lean, high, z], 0.085, 10);
    painted(shape, GAUZE, 0.15).bar([x + lean * 0.5, high - 0.12, z], [x + lean * 0.9, high - 0.02, z], 0.092, 10);
  });
  const rope = (i: number, u: number): Point => {
    const [a, b] = [line[i]!, line[i + 1]!];
    return [along(a[0], b[0], u), 0.84 - 0.17 * Math.sin(u * Math.PI), along(a[1], b[1], u) + 0.0];
  };
  painted(shape, [0.5, 0.36, 0.17], 0.05);
  const points = [0, 1, 2].flatMap((i) => Array.from({ length: 9 }, (_, j) => rope(i, j / 9)));
  shape.cord([...points, rope(2, 1)], 0.034, 7);
  for (const [x, z] of line)
    for (const y of [0.79, 0.85, 0.91]) {
      const ring = Array.from({ length: 11 }, (_, i): Point => {
        const a = (i / 10) * 2 * Math.PI;
        return [x + 0.105 * Math.sin(a), y, z + 0.105 * Math.cos(a)];
      });
      shape.cord(ring, 0.033, 5);
    }
  // Two shovels that always stand ready.
  for (const [x, z, lean] of [[0.35, 0.22, -0.12], [-0.95, 0.02, 0.08]] as const) {
    const top: Point = [x + lean, 1.34, z - 0.12];
    painted(shape, tone(PALE, 1.1)).bar([x, 0.3, z], top, 0.024, 6);
    shape.bar([top[0] - 0.1, top[1], top[2]], [top[0] + 0.1, top[1], top[2]], 0.024, 6);
    painted(shape, IRON, 0.4);
    beam(shape, [x - lean * 0.3, -0.06, z + 0.04], [x, 0.36, z], [0.25, 0.04]);
  }
  return { width: 3.3, depth: 2.2, height: 2.2 };
};

/** Nobody came back to this door. The neighbors closed it, and wrapped up what had stood outside. */
const emptied: Draw = (shape, random) => {
  const back = -0.85;
  const [x, half, high] = [-0.55, 0.5, 2];
  cast(shape, 1.05);
  for (const side of [-1, 1]) shape.box([x + side * (half + 0.13), -SUNK, back + 0.15], [0.26, SUNK + high + 0.1, 0.3], 0.04);
  shape.box([x, high, back + 0.15], [2 * half + 0.52, 0.28, 0.3], 0.04);
  cast(shape, 0.8).box([x, -SUNK, back + 0.3], [2 * half + 0.5, SUNK + 0.1, 0.6], 0.03);
  painted(shape, DOOR, 0.3).box([x, 0.08, back + 0.07], [2 * half, high - 0.08, 0.1], 0.01);
  painted(shape, DARK, 0).box([x, 1.28, back + 0.12], [0.42, 0.42, 0.02], 0);
  // Planks go over the frame, crosswise and in a hurry at first, then one by one.
  const planks = [[0.42, 0.1], [0.84, -0.13], [1.22, 0.07], [1.62, -0.06]] as const;
  planks.forEach(([y, tilt], i) => {
    const z = back + 0.33 ;
    painted(shape, tone(i % 2 ? PLANK : PALE, random.between(0.95, 1.2)));
    const ends: [Point, Point] = [[x - 0.76, y - tilt, z], [x + 0.78, y + tilt, z]];
    beam(shape, ...ends, [0.2, 0.05], [0, 1, 0]);
    painted(shape, IRON, 0.4);
    for (const share of [0.08, 0.92]) for (const up of [-0.05, 0.05])
      shape.box([along(ends[0][0], ends[1][0], share), along(ends[0][1], ends[1][1], share) + up - 0.02, z + 0.03], [0.04, 0.04, 0.03], 0);
  });
  /** Cloth round something, drawn in by cords where it is tied. */
  const wrapped = (at: Point, [w, h, d]: Point, color: Rgb, ties: readonly number[], turn = 0): void => {
    shape.at(at[0], at[1], at[2], turn);
    const around = (u: number, v: number, more = 0): Point => {
      const angle = u * 2 * Math.PI;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const square = (Math.abs(sin) ** 3.2 + Math.abs(cos) ** 3.2) ** (-1 / 3.2);
      const tied = ties.reduce((sum, tie) => sum + 0.13 * Math.exp(-(((v - tie) * 11) ** 2)), 0);
      const close = v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2)) : 1;
      const r = square * (1 - tied + 0.025 * Math.sin(angle * 7 + v * 5)) * close * (1.04 - 0.1 * v) + more;
      return [(sin * r * w) / 2, v * h, (cos * r * d) / 2];
    };
    painted(shape, color, 0.05);
    sheet(shape, [16, 10], (u, v) => around(u, 1 - Math.abs(1 - v) ** 1.5), false);
    painted(shape, tone(OLD_PLANK, 0.5), 0.05);
    for (const tie of ties) shape.cord(Array.from({ length: 17 }, (_, i) => around(i / 16, tie, 0.03)), 0.022, 4);
  };
  // A mattress, rolled up.
  wrapped([0.52, -0.05, -0.55], [0.38, 1.55, 0.38], tone(GAUZE, 0.75), [0.2, 0.52, 0.8]);
  // An armchair, whose form still shows.
  const sheeted = tone(CLOTH, 0.95);
  wrapped([1.16, 0.3, -0.56], [0.74, 0.92, 0.26], sheeted, [0.62]);
  wrapped([1.16, -0.05, -0.28], [0.8, 0.56, 0.74], sheeted, [0.45]);
  for (const side of [-1, 1]) wrapped([1.16 + side * 0.36, -0.05, -0.28], [0.2, 0.8, 0.7], sheeted, []);
  // A bundle with the ends of its cloth knotted on top.
  wrapped([0.62, -0.05, 0.42], [0.58, 0.42, 0.44], tone(TEAL, 0.9), [], -0.25);
  for (const side of [-1, 1]) {
    painted(shape, tone(TEAL, 0.9), 0.05);
    shape.bar([0, 0.36, 0], [side * 0.17, 0.52, 0.02], 0.03, 7, 0.065);
  }
  shape.at(0, 0, 0);
  // Their shoes still stand at the door, from the largest to the smallest.
  for (const [i, [at, size]] of ([[-1.02, 0.34], [-0.66, 0.3], [-0.34, 0.21], [-0.1, 0.16]] as const).entries())
    for (const side of [-1, 1]) {
      const place = at + side * size * 0.22;
      const z = back + 0.5 + size * 0.1;
      painted(shape, i === 2 ? OCHER : tone(RUST, 0.5), 0.1);
      shape.box([place, 0.1, z], [size * 0.36, size * 0.28, size], size * 0.1);
      shape.box([place, 0.1, z - size * 0.28], [size * 0.36, size * 0.72, size * 0.42], size * 0.08);
    }
  return { width: 3.3, depth: 1.7, height: 2.3 };
};

/** Everybody brought something to sit on. Only the large chair at the head lies where it was thrown. */
const council: Draw = (shape, random) => {
  const [left, right, middle] = [-1.6, 0.34, -0.1];
  const center = (left + right) / 2;
  for (let i = 0; i < 4; i += 1) {
    painted(shape, tone(i === 1 ? PALE : PLANK, random.between(0.95, 1.25)));
    shape.box([center + random.between(-0.04, 0.04), 0.72, middle - 0.33 + i * 0.22], [right - left, 0.055, 0.21], 0.01);
  }
  painted(shape, OLD_PLANK);
  for (const x of [left + 0.35, right - 0.35]) {
    for (const side of [-1, 1]) beam(shape, [x, -SUNK, middle + side * 0.42], [x, 0.72, middle + side * 0.1], [0.09, 0.07]);
    beam(shape, [x, 0.25, middle - 0.24], [x, 0.25, middle + 0.24], [0.07, 0.06]);
  }
  // Seats of every kind, close together on both sides.
  const stool = (x: number, z: number, color: Rgb): void => {
    painted(shape, color).box([x, 0.42, z], [0.36, 0.05, 0.34], 0.012);
    for (const dx of [-0.13, 0.13]) for (const dz of [-0.12, 0.12]) shape.box([x + dx, -SUNK, z + dz], [0.05, SUNK + 0.42, 0.05], 0);
  };
  const crate = (x: number, z: number, color: Rgb): void => {
    painted(shape, color).box([x, -0.1, z], [0.44, 0.54, 0.36], 0.015);
    painted(shape, IRON).box([x, 0.27, z], [0.17, 0.055, 0.37], 0);
  };
  const drum = (x: number, z: number, color: Rgb): void => {
    painted(shape, color, 0.3).bar([x, -0.1, z], [x, 0.46, z], 0.18, 14);
    for (const y of [0.1, 0.27]) shape.bar([x, y, z], [x, y + 0.03, z], 0.192, 14);
  };
  const chair = (x: number, z: number, side: number, color: Rgb): void => {
    stool(x, z, color);
    for (const dx of [-0.14, 0.14]) shape.box([x + dx, 0.42, z + side * 0.15], [0.05, 0.5, 0.045], 0);
    for (const y of [0.62, 0.8]) shape.box([x, y, z + side * 0.15], [0.33, 0.1, 0.035], 0);
  };
  const [near, far] = [middle + 0.72, middle - 0.72];
  drum(-1.34, near, TEAL);
  stool(-0.84, near, PALE);
  crate(-0.3, near, tone(OCHER, 0.8));
  chair(-1.3, far, -1, PLANK);
  crate(-0.74, far, tone(TEAL, 1.2));
  chair(-0.18, far, -1, PALE);
  // A cup for each of them, all the same.
  for (const side of [-1, 1])
    for (let x = -1.34; x < 0.2; x += 0.54)
      vessel(shape, [x + random.between(-0.05, 0.05), 0.775, middle + side * 0.28], [0.045, 0.055, 0.09], GAUZE, DARK);
  // A lamp over the table, because it went on into the night.
  painted(shape, IRON, 0.35);
  shape.cord([[left - 0.02, -SUNK, middle], [left - 0.02, 1.9, middle], [left + 0.1, 2.14, middle], [left + 0.35, 2.24, middle], [center, 2.26, middle]], 0.035, 7);
  shape.bar([center, 2.28, middle], [center, 1.86, middle], 0.012, 5);
  painted(shape, tone(TEAL, 0.8), 0.3).lathe([[0.27, 0], [0.25, 0.03], [0.07, 0.2], [0, 0.22]], 16, [center, 1.72, middle]);
  painted(shape, GAUZE, 0.3).lathe([[0, 0], [0.24, 0.02]], 16, [center, 1.725, middle]);
  // The chair of whoever spoke for all, with its high back, lies on its back.
  shape.at(0.91, 0, 0.3, -0.12);
  // It fell away from the table: its back lies on the ground, and its legs are in the air.
  painted(shape, tone(RED, 0.5), 0.35);
  for (const side of [-1, 1]) {
    shape.box([0.27, 0, side * 0.27], [0.94, 0.08, 0.08], 0.02);
    shape.box([-0.44, 0, side * 0.27], [0.5, 0.075, 0.075], 0.01);
    shape.box([-0.44, 0.54, side * 0.27], [0.5, 0.075, 0.075], 0.01);
  }
  shape.box([-0.19, 0, 0], [0.08, 0.64, 0.64], 0.02);
  shape.box([0.27, 0.02, 0], [0.94, 0.05, 0.5], 0.01);
  shape.box([0.7, 0, 0], [0.1, 0.13, 0.66], 0.025);
  painted(shape, tone(OCHER, 0.75), 0.1);
  shape.box([-0.13, 0.1, 0], [0.08, 0.48, 0.48], 0.03);
  shape.box([0.32, 0.06, 0], [0.6, 0.06, 0.4], 0.025);
  shape.at(0, 0, 0);
  return { width: 3.4, depth: 2, height: 2.3 };
};

/** A shaft that somebody fell into. The rail came after, and their helmet hangs on it. */
const death: Draw = (shape) => {
  const [half, deep] = [0.66, 0.46];
  const high = 0.2;
  cast(shape, 0.95);
  for (const side of [-1, 1]) {
    shape.box([side * (half + 0.1), -SUNK, -0.1], [0.2, SUNK + high, 2 * deep + 0.4], 0.03);
    shape.box([0, -SUNK, -0.1 + side * (deep + 0.1)], [2 * half, SUNK + high, 0.2], 0.03);
  }
  painted(shape, DARK, 0).box([0, -0.1, -0.1], [2 * half, 0.13, 2 * deep], 0);
  // The ladder broke: one side stands, and the other hangs out bent, with its rungs torn off.
  painted(shape, tone(PALE, 1.1), 0.35);
  const [lx, lz] = [-0.16, -0.42];
  shape.cord([[lx - 0.2, 0, lz + 0.1], [lx - 0.2, 1.42, lz - 0.02], [lx - 0.2, 1.56, lz - 0.1], [lx - 0.2, 1.56, lz - 0.24]], 0.032, 7);
  shape.cord([[lx + 0.2, 0, lz + 0.1], [lx + 0.2, 0.62, lz + 0.05], [lx + 0.32, 0.86, lz + 0.12], [lx + 0.62, 0.98, lz + 0.3], [lx + 0.9, 0.86, lz + 0.44]], 0.032, 7);
  shape.bar([lx - 0.2, 0.46, lz + 0.06], [lx + 0.2, 0.46, lz + 0.06], 0.024, 6);
  shape.bar([lx - 0.2, 0.78, lz + 0.03], [lx + 0.04, 0.68, lz + 0.05], 0.024, 6);
  shape.bar([lx - 0.2, 1.1, lz + 0.01], [lx + 0.02, 0.96, lz + 0.05], 0.024, 6);
  // New and strong, and on all four sides.
  const [wide, far] = [1.2, 0.8];
  const corners = [[-wide, far], [wide, far], [wide, -far], [-wide, -far]] as const;
  corners.forEach(([x, z], i) => {
    const [u, v] = corners[(i + 1) % 4]!;
    painted(shape, tone(PLANK, 0.85)).box([x, -SUNK, z], [0.13, SUNK + (i === 1 ? 1.5 : 1.14), 0.13], 0.02);
    painted(shape, tone(PLANK, 1.25));
    const broad: Point = [0, 1, 0];
    for (const y of [0.56, 1.02]) beam(shape, [x, y, z], [u, y, v], [0.12, 0.055], broad);
  });
  // The helmet, and the lamp of it gone dark.
  const [hx, hz] = [wide, far];
  painted(shape, [0.62, 0.3, 0.03], 0.45);
  shape.lathe([[0.215, 0], [0.22, 0.025], [0.165, 0.05], [0.16, 0.11], [0.125, 0.19], [0.06, 0.235], [0, 0.245]], 18, [hx, 1.36, hz]);
  shape.box([hx, 1.42, hz], [0.05, 0.2, 0.33], 0.02);
  painted(shape, IRON, 0.5).bar([hx, 1.48, hz + 0.14], [hx, 1.48, hz + 0.21], 0.05, 10);
  // Their jacket hangs on the rail, and their boots stand under it.
  painted(shape, tone(TEAL, 0.9), 0.05);
  sheet(shape, [8, 12], (u, v) => {
    const over = (v - 0.45) * 1.25;
    const y = 1.1 - Math.max(0, Math.abs(over) - 0.05);
    const wave = 0.025 * Math.sin(u * 12) * Math.min(1, Math.abs(over) * 3);
    return [0.28 + (u - 0.5) * (0.56 + 0.12 * Math.abs(over)), y, far - 0.05 * Math.sign(over) * Math.min(1, Math.abs(over) * 20) + wave * -Math.sign(over) ];
  });
  for (const x of [0.66, 0.83]) {
    painted(shape, tone(RUST, 0.45), 0.15);
    shape.box([x, -0.03, far + 0.12], [0.125, 0.13, 0.32], 0.035);
    shape.box([x, 0.02, far + 0.03], [0.13, 0.32, 0.15], 0.035);
  }
  return { width: 2.85, depth: 2.2, height: 1.65 };
};

/** A store where nothing burns, a step away from everything, and what is left of the one before. */
const burnedStores: Draw = (shape, random) => {
  const [x, z, wide, deep, high] = [-0.92, -0.36, 1.42, 1.1, 1.62];
  cast(shape, 0.4).box([x, -SUNK, z], [wide - 0.12, SUNK + high, deep - 0.12], 0);
  // Blocks of stone in courses, with a joint that leaps.
  const courses = 6;
  const tall = (high + 0.1) / courses;
  for (let row = 0; row < courses; row += 1) {
    const y = -0.1 + row * tall;
    const block = (from: number, to: number, place: (middle: number, length: number) => void): void => {
      const cut = along(from, to, row % 2 ? 0.4 : 0.64) + random.between(-0.04, 0.04);
      for (const [a, b] of [[from, cut], [cut, to]] as const) {
        const light = random.between(0.13, 0.21);
        painted(shape, [light * 1.08, light, light * 0.9], 0.1);
        place((a + b) / 2, b - a - 0.025);
      }
    };
    for (const side of [-1, 1])
      block(z - deep / 2, z + deep / 2, (m, l) => shape.box([x + side * (wide / 2 - 0.1), y, m], [0.22, tall - 0.02, l], 0.025));
    for (const side of [-1, 1])
      if (y < 1.3)
        for (const end of [-1, 1]) {
          const light = random.between(0.14, 0.2);
          painted(shape, [light * 1.08, light, light * 0.9], 0.1);
          shape.box([x + end * (wide / 2 - 0.16), y, z + side * (deep / 2 - 0.09)], [0.33, tall - 0.02, 0.2], 0.025);
        }
      else block(x - wide / 2, x + wide / 2, (m, l) => shape.box([m, y, z + side * (deep / 2 - 0.09)], [l, tall - 0.02, 0.2], 0.025));
  }
  // A roof of sheet steel, and a door of the same with a bar before it.
  painted(shape, tone(IRON, 1.5), 0.4);
  beam(shape, [x, high + 0.02, z + deep / 2 + 0.16], [x, high + 0.1, z - deep / 2 - 0.05], [wide + 0.13, 0.07]);
  for (let i = -2; i <= 2; i += 1)
    beam(shape, [x + i * 0.34, high + 0.07, z + deep / 2 + 0.16], [x + i * 0.34, high + 0.15, z - deep / 2 - 0.05], [0.05, 0.05]);
  const face = z + deep / 2;
  painted(shape, tone(IRON, 2.4), 0.45).box([x, 0, face - 0.03], [0.78, 1.28, 0.08], 0.015);
  painted(shape, IRON, 0.4);
  for (const y of [0.16, 1.02]) shape.box([x, y, face + 0.01], [0.78, 0.07, 0.03], 0);
  painted(shape, OCHER, 0.3).box([x, 0.6, face + 0.03], [1.06, 0.1, 0.06], 0.012);
  painted(shape, IRON, 0.5).box([x + 0.3, 0.46, face + 0.05], [0.14, 0.17, 0.07], 0.02);
  // The shelves have gone soft in the heat, and lean.
  const lean = (px: number, y: number): number => px + 0.2 * (y / 2) ** 2;
  painted(shape, CHAR, 0.1);
  for (const px of [0.38, 1.28])
    for (const pz of [-0.4, 0.05]) {
      const top = px < 1 ? 2 : 1.55;
      shape.cord(
        Array.from({ length: 6 }, (_, i): Point => {
          const y = along(-SUNK, top, i / 5);
          return [lean(px, Math.max(0, y)) + (px > 1 ? 0.06 * Math.sin(i * 1.4) : 0), y, pz];
        }),
        0.036, 6,
      );
    }
  for (const [y, sag] of [[0.34, 0.06], [0.86, 0.2], [1.4, 0.3]] as const) {
    painted(shape, tone(CHAR, 1.6), 0.1);
    for (const under of [0, 0.035])
      sheet(shape, [8, 2], (u, v) => [
        lean(along(0.34, 1.34, u), y),
        y - sag * Math.sin(u * Math.PI) - under,
        along(0.08, -0.43, v),
      ]);
    // Lumps of what was kept there.
    for (const u of [0.28, 0.52, 0.74]) {
      const size = random.between(0.08, 0.13);
      painted(shape, tone(random.chance(0.5) ? ASH : RUST, random.between(0.3, 0.6)), 0.05);
      const [px, py] = [lean(along(0.34, 1.34, u), y), y - sag * Math.sin(u * Math.PI)];
      if (u === 0.52) shape.bar([px, py + size, -0.33], [px + 0.05, py + size, -0.01], size, 9);
      else beam(shape, [px, py - 0.02, -0.17], [px + 0.06, py + size * 1.9, -0.14], [0.2, 0.26]);
    }
  }
  // A wheel and a pipe that nobody could use any more, in the ash.
  painted(shape, ASH, 0.02).lathe([[0.72, -0.1], [0.62, 0.02], [0.3, 0.06], [0, 0.07]], 16, [0.86, 0, 0.26]);
  painted(shape, tone(RUST, 0.7), 0.15);
  const ring = (r: number): Point[] => Array.from({ length: 19 }, (_, i): Point => {
    const a = (i / 18) * 2 * Math.PI;
    return [0.72 + r * Math.sin(a), 0.32 + r * 0.92 * Math.cos(a), 0.4 - r * 0.38 * Math.cos(a) ];
  });
  shape.cord(ring(0.29), 0.04, 6);
  for (const a of [0.3, 1.35, 2.4]) {
    const spoke = (r: number): Point => [0.72 + r * Math.sin(a), 0.32 + r * 0.92 * Math.cos(a), 0.4 - r * 0.38 * Math.cos(a)];
    shape.bar(spoke(-0.28), spoke(0.28), 0.022, 6);
  }
  painted(shape, CHAR, 0.1);
  beam(shape, [0.5, 0.06, 0.82], [1.42, 0.14, 0.44], [0.13, 0.11]);
  beam(shape, [1.02, 0.04, 0.86], [1.5, 0.3, 0.2], [0.1, 0.09]);
  return { width: 3.4, depth: 2, height: 2.05 };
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
