/**
 * Plain stand-ins with the right size, for whatever has no design of its own yet.
 *
 * They only have to say what a structure is, how large it is, and where its
 * light comes from.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { FINISH } from './model.ts';
import type { StandIn, StandInWindow } from './stand-in.ts';
import { Shape, roundedRectangle, type Paint, type Point } from './shape.ts';

const SHELL: Rgb = [0.6, 0.58, 0.53];
const TRIM: Rgb = [0.13, 0.135, 0.145];
const METAL: Rgb = [0.34, 0.35, 0.36];
const ACCENT: Rgb = [0.42, 0.1, 0.045];

const shell = (color: Rgb = SHELL): Paint => ({ color, gloss: 0.2, soiled: 1.1 });
const soil: Paint = { color: SHELL, finish: FINISH.soil, gloss: 0 };

/**
 * Soil banked along the two sides of a hall, which also shields it from radiation.
 *
 * Each side is one heap: high against the wall, round at both ends, and running
 * out flat, so that no edge shows where it meets the ground.
 */
function addBanks(shape: Shape, width: number, height: number, length: number): void {
  shape.use(soil);
  const parts = 22;
  const steps = 11;
  const wall = width / 2 - 0.55;
  for (const side of [1, -1]) {
    const at = (t: number, u: number): Point => {
      const along = 2 * t - 1;
      const round = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(along), 3.2)), 0.7);
      // Nobody shovels a straight line.
      const uneven = 1 + 0.05 * Math.sin(along * 3.1 + side * 1.3);
      const reach = height * (0.12 + 1.95 * round * uneven);
      const crest = height * 0.64 * Math.pow(round, 0.8) * uneven;
      const x = wall + u * reach;
      const heap = 0.5 + 0.5 * Math.cos(Math.PI * u);
      const y = crest * (0.7 * heap + 0.3 * Math.pow(1 - u, 1.7)) - 0.09 * u * u;
      // The ends lean inward, around the corner of the hall.
      return [side * x, y, along * (length / 2 + 0.7 - 0.5 * u * Math.abs(along))];
    };
    const rows: number[][] = [];
    for (let k = 0; k <= parts; k += 1) {
      const t = k / parts;
      const row: number[] = [];
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const d = 0.012;
        const [a, b] = [at(Math.max(0, t - d), u), at(Math.min(1, t + d), u)];
        const [c, e] = [at(t, Math.max(0, u - d)), at(t, Math.min(1, u + d))];
        const [px, py, pz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const [qx, qy, qz] = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
        const n: Point = [
          side * (py * qz - pz * qy),
          side * (pz * qx - px * qz),
          side * (px * qy - py * qx),
        ];
        const l = Math.hypot(...n) || 1;
        row.push(shape.vertex(at(t, u), [n[0] / l, n[1] / l, n[2] / l]));
      }
      // The edge goes on below the ground, so that it stays closed over a hollow.
      const [x, , z] = at(t, 1);
      row.push(shape.vertex([x + side * 1.6, -0.9, z], [0, 1, 0]));
      rows.push(row);
    }
    for (let k = 0; k < parts; k += 1)
      for (let i = 0; i <= steps; i += 1) {
        const a = rows[k]![i]!;
        const b = rows[k]![i + 1]!;
        const c = rows[k + 1]![i]!;
        const d = rows[k + 1]![i + 1]!;
        if (side > 0) shape.triangle(a, c, d).triangle(a, d, b);
        else shape.triangle(a, d, c).triangle(a, b, d);
      }
  }
}

/** Walls go on below the floor, so that nothing hovers over a slope. */
function addFooting(shape: Shape, width: number, length: number): void {
  shape.use(shell([0.4, 0.39, 0.37]));
  shape.box([0, -2.4, 0], [width - 0.25, 2.42, length - 0.9], 0.02);
}

function archOutline(width: number, height: number, steps = 26): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI;
    points.push([(Math.cos(a) * width) / 2, Math.sin(a) * height]);
  }
  return points;
}

/** A round lamp or porthole with a dark rim. */
function addPorthole(
  shape: Shape,
  center: Point,
  outward: Point,
  radius: number,
  slot: number,
): void {
  const [cx, cy, cz] = center;
  const back: Point = [cx - outward[0] * 0.3, cy - outward[1] * 0.3, cz - outward[2] * 0.3];
  const front: Point = [cx + outward[0] * 0.07, cy + outward[1] * 0.07, cz + outward[2] * 0.07];
  shape.use({ color: TRIM, gloss: 0.35 }).bar(back, front, radius * 1.24, 18);
  const lens: Point = [cx + outward[0] * 0.085, cy + outward[1] * 0.085, cz + outward[2] * 0.085];
  shape
    .use({ color: [1, 0.86, 0.66], finish: FINISH.lamp, slot, gloss: 0.8 })
    .bar(front, lens, radius, 18);
}

function hall(
  width: number,
  height: number,
  length: number,
  color: Rgb,
  extras: (shape: Shape, front: number) => void,
  windows: StandInWindow[],
): StandIn {
  const shape = new Shape();
  shape.use(shell(color)).vault(width, height, length, 0.45, 26);
  const front = length / 2 - 0.9;
  const gate = roundedRectangle(0, height * 0.31, width * 0.42, height * 0.62 - 0.1, 0.4, 5);
  const outline = archOutline(width - 0.88, height - 0.44);
  shape.use(shell([0.36, 0.36, 0.36])).wall(outline, [gate], front, 0.4);
  shape.wall(outline, [], -front, 0.4);
  shape
    .use({ color: [1, 0.8, 0.52], finish: FINISH.lamp, slot: 0, gloss: 0.2 })
    .plate(gate, front - 0.32);
  shape.use({ color: TRIM, gloss: 0.3 });
  for (let i = 1; i < 5; i += 1)
    shape.box([0, height * 0.12 * i, front - 0.28], [width * 0.42, 0.06, 0.06], 0.01);
  extras(shape, front);
  addBanks(shape, width, height * 0.7, length - 3);
  addFooting(shape, width, length);
  return { mesh: shape.build(), width: width + 8, depth: length + 3, height, windows };
}

function gateSlot(width: number, height: number, length: number): StandInWindow {
  return {
    center: [0, height * 0.31, length / 2 - 0.9],
    heading: 0,
    width: width * 0.42,
    height: height * 0.6,
    lamp: [0, height * 0.6, length / 2 - 4],
  };
}

export function foundry(): StandIn {
  return hall(16, 7.6, 26, [0.37, 0.34, 0.31], (shape) => {
    for (const [x, z] of [[3, -5], [-3, -8]] as const)
      shape
        .use({ color: METAL, soiled: 0 })
        .lathe([[1, 0], [0.8, 7], [0.95, 7.1], [0.95, 7.6], [0.6, 7.6], [0.6, 6]], 18, [x, 6, z]);
  }, [gateSlot(16, 7.6, 26)]);
}

function tank(shape: Shape, x: number, z: number, radius: number, height: number, color: Rgb): void {
  shape.use(shell(color)).lathe(
    [
      [radius, 0],
      [radius, height],
      [radius * 0.86, height + radius * 0.24],
      [radius * 0.45, height + radius * 0.4],
      [0.001, height + radius * 0.44],
    ],
    28,
    [x, 0, z],
  );
  shape.use({ color: METAL, gloss: 0.35 });
  for (const y of [height * 0.3, height * 0.68])
    shape.lathe([[radius + 0.01, y - 0.12], [radius + 0.09, y - 0.08], [radius + 0.09, y + 0.08], [radius + 0.01, y + 0.12]], 28, [x, 0, z]);
}

export function waterPlant(): StandIn {
  const shape = new Shape();
  tank(shape, -5, 0, 3.3, 5, [0.5, 0.56, 0.58]);
  tank(shape, 2.4, -2.6, 2.6, 4, [0.55, 0.57, 0.56]);
  shape.use(shell()).box([4, 0, 3.4], [6.4, 3, 4.2], 0.2);
  shape.use({ color: METAL, gloss: 0.3 }).bar([-5, 1.1, 2], [2.4, 1.1, 2], 0.24, 10);
  addPorthole(shape, [4, 1.8, 5.5], [0, 0, 1], 0.42, 0);
  return {
    mesh: shape.build(),
    width: 19,
    depth: 13,
    height: 6.6,
    windows: [{ center: [4, 1.8, 5.5], heading: 0, width: 0.85, height: 0.85, lamp: [4, 2.2, 4] }],
  };
}

export function oxygenPlant(): StandIn {
  const shape = new Shape();
  shape.use(shell([0.63, 0.63, 0.61]));
  for (const [x, z] of [[-4.6, -1.8], [0, -1.8], [4.6, -1.8]] as const) {
    shape.use(shell([0.64, 0.63, 0.6])).ball([x, 3, z], 2, 24);
    shape.use({ color: METAL });
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      shape.bar([x + Math.sin(a) * 1.7, 0, z + Math.cos(a) * 1.7], [x + Math.sin(a) * 1.5, 2.4, z + Math.cos(a) * 1.5], 0.1, 6);
    }
  }
  shape.use(shell()).box([0, 0, 3.2], [11, 2.8, 3.6], 0.2);
  addPorthole(shape, [-3, 1.7, 5], [0, 0, 1], 0.4, 0);
  return {
    mesh: shape.build(),
    width: 15,
    depth: 12,
    height: 5.2,
    windows: [{ center: [-3, 1.7, 5], heading: 0, width: 0.8, height: 0.8, lamp: [-3, 2, 3.5] }],
  };
}

/** A covered walkway between two decks, along z. */
export function gangway(): StandIn {
  const shape = new Shape();
  const half = 9.4;
  shape.use({ color: [0.36, 0.3, 0.24], gloss: 0.1 }).box([0, -0.12, 0], [2.6, 0.2, half * 2], 0.03);
  shape.use({ color: METAL, gloss: 0.3 });
  for (const side of [-1.2, 1.2]) {
    for (const h of [0.6, 1.15]) shape.bar([side, h, -half], [side, h, half], 0.045, 5);
    // The span hangs from two ropes that sag less than it is long.
    let before: Point | null = null;
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 6 - 1;
      const p: Point = [side, 1.5 + 2.6 * t * t, t * half];
      if (before) shape.bar(before, p, 0.06, 5);
      if (i % 2 === 0) shape.bar([side, -0.1, t * half], p, 0.035, 5);
      before = p;
    }
  }
  return { mesh: shape.build(), width: 2.8, depth: half * 2, height: 4.1, windows: [] };
}

/** Where ships land: baked ground with a rim. It stays when no ship comes any more. */
export function landingPad(): StandIn {
  const shape = new Shape();
  shape.use({ color: [0.3, 0.29, 0.28], soiled: 0.4 }).lathe([[15, -0.05], [15, 0.16], [14.6, 0.25], [0.001, 0.25]], 56);
  shape.use({ color: [0.12, 0.115, 0.11], soiled: 0.2 });
  shape.lathe([[8.5, 0.262], [0.001, 0.262]], 48);
  shape.use({ color: ACCENT, soiled: 0.4 });
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    shape.at(Math.sin(a) * 12.4, 0.25, Math.cos(a) * 12.4, a).box([0, 0, 0], [0.7, 0.025, 2.2], 0.004);
  }
  shape.at(0, 0, 0);
  return { mesh: shape.build(), width: 32, depth: 32, height: 0.3, windows: [] };
}

export const BOULDER_VARIANTS = 5;

/** A loose block of rock, about a meter across. */
export function boulder(variant: number): StandIn {
  const random = new RandomStream('boulder', variant);
  const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
  // A ball cut by a few planes looks like broken stone.
  const cuts = Array.from({ length: 9 }, () => {
    const y = random.between(-0.3, 1);
    const angle = random.between(0, Math.PI * 2);
    const flat = Math.sqrt(1 - y * y);
    return { n: [flat * Math.cos(angle), y, flat * Math.sin(angle)], d: random.between(0.3, 0.46) };
  });
  const squash = random.between(0.6, 0.95);
  const rows = 9;
  const columns = 14;
  const at = (row: number, column: number): Point => {
    const a = (row / rows) * Math.PI;
    const b = ((column % columns) / columns) * Math.PI * 2;
    const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
    let r = 0.55;
    for (const cut of cuts) {
      const facing = d[0] * cut.n[0]! + d[1] * cut.n[1]! + d[2] * cut.n[2]!;
      if (facing > 0.05) r = Math.min(r, cut.d / facing);
    }
    return [d[0] * r, d[1] * r * squash + 0.16, d[2] * r];
  };
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const p = at(row, column);
      const q = at(row, column + 1);
      const r = at(row + 1, column + 1);
      const s = at(row + 1, column);
      if (row > 0) shape.face([p, q, r]);
      if (row < rows - 1) shape.face([p, r, s]);
    }
  return { mesh: shape.build(), width: 1, depth: 1, height: 0.8, windows: [] };
}

/** Tops of broken slabs, as height against the middle from the left edge to the right one. */
const BREAKS = [
  [0.86, 0.97, 1, 0.98, 0.94],
  [0.72, 0.8, 0.93, 1, 0.97],
  [0.99, 1, 0.98, 0.99, 0.97],
  [0.95, 1, 0.9, 0.79, 0.74],
  [0.8, 0.98, 1, 0.9, 0.7],
  [0.97, 0.95, 0.99, 1, 0.88],
  [0.9, 0.88, 0.86, 0.95, 1],
  [0.64, 0.9, 1, 0.97, 0.9],
] as const;
export const STONE_VARIANTS = BREAKS.length;

/**
 * A slab from the wall of rock, set upright for somebody who died. Its foot stands in the ground.
 * It broke along the layers of the rock, so its faces are flat and its outline is not.
 */
export function stone(variant: number): StandIn {
  const random = new RandomStream('stone', variant);
  const shape = new Shape().use({ color: [0.4, 0.38, 0.36], finish: FINISH.rock, gloss: 0 });
  const width = random.between(0.58, 0.84);
  const height = random.between(1.1, 1.5);
  const thick = random.between(0.07, 0.11);
  const side = (at: number): number => (width / 2) * random.between(0.9, 1.06) * at;
  const outline: [number, number][] = [
    [side(-0.96), -0.25],
    [side(0.96), -0.25],
    [side(1), height * random.between(0.22, 0.34)],
    [side(1), height * random.between(0.5, 0.64)],
    ...BREAKS[variant % BREAKS.length]!.map((share, i): [number, number] => [
      ((i - 2) / 2) * (width / 2) * random.between(0.86, 0.98),
      height * share,
    ]).toReversed(),
    [side(-1), height * random.between(0.46, 0.6)],
    [side(-1), height * random.between(0.2, 0.3)],
  ];
  const middle = height * 0.4;
  // One face kept more of its layers than the other.
  const ring = (z: number, inset: number): Point[] =>
    outline.map(([x, y]) => [
      x * (1 - inset / width),
      middle + (y - middle) * (1 - inset / height),
      z + (y / height) * -0.025,
    ]);
  const rings = [
    ring(thick, random.between(0.05, 0.11)),
    ring(thick - 0.03, 0),
    ring(-thick + 0.012, 0),
    ring(-thick, 0.03),
  ];
  shape.face(rings[0]!);
  shape.face(rings[3]!.toReversed());
  for (let i = 0; i < 3; i += 1)
    for (let j = 0; j < outline.length; j += 1) {
      const k = (j + 1) % outline.length;
      shape.face([rings[i]![k]!, rings[i]![j]!, rings[i + 1]![j]!, rings[i + 1]![k]!]);
    }
  return { mesh: shape.build(), width: 0.85, depth: 0.3, height, windows: [] };
}
