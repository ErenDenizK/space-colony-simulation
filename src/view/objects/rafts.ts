/**
 * What carries a town at sea: six-sided rafts, and the joints between them.
 *
 * A raft is cast from the magnesium that sea water holds. Six pipes along its sides carry it, a
 * truss stands on them, and planks lie on top. The origin of everything here is the still water
 * below the middle, with the first side toward +z.
 */

import { RandomStream } from '../../core/random.ts';
import { GAP, RAFT_HALF } from '../honeycomb.ts';
import type { Rgb } from '../look.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/** Height of a deck above the still water, in meters. */
export const DECK_HEIGHT = 2.2;
/** Height of the rail above the deck, in meters. */
export const RAIL_HEIGHT = 1.1;
/** From the edge of a deck to its rail, in meters. */
export const RAIL_INSET = 0.22;
/** Half the width of the way onto a bridge, in meters. */
const GATE_HALF = 0.95;
/** Distance from one post of a rail to the next, in meters. */
const POST_STEP = 2.2;
export const RAFT_VARIANTS = 4;

/** From the middle of a raft to its corners, in meters. */
export const RAFT_CORNER = (RAFT_HALF * 2) / Math.sqrt(3);
const TUBE = { radius: 0.6, middle: 0.3, inset: 0.75 };
const UNDERSIDE = 1.72;

const PALE: Rgb = [0.5, 0.5, 0.485];
const DULL: Rgb = [0.27, 0.275, 0.275];
const DARK: Rgb = [0.055, 0.057, 0.06];
const RUBBER: Rgb = [0.028, 0.028, 0.03];
const ROPE: Rgb = [0.47, 0.4, 0.27];
const STEEL: Rgb = [0.2, 0.17, 0.145];

type Flat = readonly [x: number, z: number];

/** A place in front of one side: meters along it, and out from the middle of the raft. */
function bySide(side: number, along: number, out: number): Flat {
  const angle = (side * Math.PI) / 3;
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return [along * c + out * s, out * c - along * s];
}

/** Cuts a polygon off where it reaches over the sides of the raft. */
function within(polygon: readonly Flat[], half: number): Flat[] {
  let left = [...polygon];
  for (let side = 0; side < 6; side += 1) {
    const [nx, nz] = bySide(side, 0, 1);
    const out = ([x, z]: Flat): number => x * nx + z * nz - half;
    left = left.flatMap((here, i) => {
      const next = left[(i + 1) % left.length]!;
      const [a, b] = [out(here), out(next)];
      const cut: Flat[] = a <= 0 ? [here] : [];
      if (a <= 0 !== b <= 0) {
        const share = a / (a - b);
        cut.push([here[0] + (next[0] - here[0]) * share, here[1] + (next[1] - here[1]) * share]);
      }
      return cut;
    });
  }
  return left;
}

/** Moves the edges of a convex polygon inward. Its corners run so that it faces up. */
function shrunk(polygon: readonly Flat[], by: number): Flat[] {
  const count = polygon.length;
  return polygon.map((here, i) => {
    const before = polygon[(i + count - 1) % count]!;
    const next = polygon[(i + 1) % count]!;
    const normal = (a: Flat, b: Flat): Flat => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    };
    const [a, b] = [normal(before, here), normal(here, next)];
    const scale = by / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [here[0] - (a[0] + b[0]) * scale, here[1] - (a[1] + b[1]) * scale];
  });
}

const area = (polygon: readonly Flat[]): number =>
  polygon.reduce((sum, [x, z], i) => {
    const [u, v] = polygon[(i + 1) % polygon.length]!;
    return sum + (z * u - x * v) / 2;
  }, 0);

const raised = (polygon: readonly Flat[], y: number): Point[] =>
  polygon.map(([x, z]) => [x, y, z]);

/** A color a little lighter or darker, and a little warmer or cooler. */
function toned([r, g, b]: Rgb, light: number, warm = 0): Rgb {
  return [r * light * (1 + warm), g * light, b * light * (1 - warm)];
}

/** Distance of a place from the nearest of the ways that cross a deck from bridge to bridge. */
function fromWays([x, z]: Flat): number {
  let nearest = Infinity;
  for (let side = 0; side < 3; side += 1) {
    const [nx, nz] = bySide(side, 1, 0);
    nearest = Math.min(nearest, Math.abs(x * nx + z * nz));
  }
  return nearest;
}

interface Detail {
  /** Greatest distance from the finest mesh, in meters. */
  error: number;
  planks: 'beveled' | 'flat' | 'one';
  /** Corners around a pipe, and around a rope or a rail. */
  pipe: number;
  thin: number;
  truss: boolean;
  rail: 'sagging' | 'straight' | 'none';
}

const DETAILS: readonly Detail[] = [
  { error: 0, planks: 'beveled', pipe: 16, thin: 5, truss: true, rail: 'sagging' },
  { error: 0.02, planks: 'flat', pipe: 9, thin: 3, truss: true, rail: 'straight' },
  { error: 0.12, planks: 'flat', pipe: 6, thin: 3, truss: false, rail: 'none' },
  { error: 0.5, planks: 'one', pipe: 4, thin: 3, truss: false, rail: 'none' },
];

/** Planks lie across the deck, about so long and wide, in meters. */
const PLANK = { long: 5.2, wide: 1.32 };

function layPlanks(shape: Shape, variant: number, planks: Detail['planks']): void {
  const random = new RandomStream('planks', variant);
  const edge = RAFT_HALF - 0.42;
  const coat: Rgb = [0.235, 0.232, 0.222];
  if (planks === 'one') {
    shape.use({ color: toned(coat, 1.04), gloss: 0.1 });
    shape.face(raised(hexagon(edge), DECK_HEIGHT));
    return;
  }
  const rows = Math.ceil(edge / PLANK.wide);
  for (let row = -rows; row < rows; row += 1) {
    const shift = random.uniform() * PLANK.long;
    for (let x = -RAFT_CORNER - shift; x < RAFT_CORNER; x += PLANK.long) {
      const [x0, x1] = [x, x + PLANK.long];
      const [z0, z1] = [row * PLANK.wide, (row + 1) * PLANK.wide];
      const cut = within(
        [
          [x0, z0],
          [x0, z1],
          [x1, z1],
          [x1, z0],
        ],
        edge,
      );
      // Every plank has its own past: a few are new, some are bleached, most are worn alike.
      const fate = random.uniform();
      const light = fate < 0.04 ? 1.22 : fate < 0.12 ? 0.88 : random.between(0.955, 1.045);
      const warm = random.between(-0.015, 0.03);
      const lies = random.between(-0.004, 0.004);
      if (cut.length < 3 || Math.abs(area(cut)) < 0.12) continue;
      const middle: Flat = [
        cut.reduce((sum, [a]) => sum + a, 0) / cut.length,
        cut.reduce((sum, [, b]) => sum + b, 0) / cut.length,
      ];
      // Feet have worn the coat off where everybody walks.
      const walked = Math.max(0, 1 - fromWays(middle) / 1.9);
      shape.use({
        color: toned(coat, light * (1 + 0.38 * walked), warm),
        gloss: 0.08 + 0.2 * walked,
      });
      const top = area(cut) > 0 ? cut : cut.toReversed();
      if (planks === 'flat') {
        shape.face(raised(top, DECK_HEIGHT + lies));
        continue;
      }
      const upper = raised(shrunk(top, 0.016), DECK_HEIGHT + lies);
      const lower = raised(shrunk(top, 0.004), DECK_HEIGHT - 0.03);
      shape.face(upper);
      for (let i = 0; i < top.length; i += 1) {
        const k = (i + 1) % top.length;
        shape.face([lower[i]!, lower[k]!, upper[k]!, upper[i]!]);
      }
    }
  }
  shape.use({ color: [0.02, 0.02, 0.022], gloss: 0 });
  shape.face(raised(hexagon(edge + 0.1), DECK_HEIGHT - 0.034));
}

/** The six corners around the middle, facing up. */
function hexagon(half: number): Flat[] {
  const long = (half * 2) / Math.sqrt(3) / 2;
  return Array.from({ length: 6 }, (_, side) => bySide(side, -long, half));
}

/** A point given by a side, meters along it, height, and meters out from the middle. */
const onSide = (side: number, along: number, y: number, out: number): Point => {
  const [x, z] = bySide(side, along, out);
  return [x, y, z];
};

/** A rope between two points, with its lowest place in between. */
export function hanging(from: Point, to: Point, sag: number, parts: number): Point[] {
  return Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    return [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t - 4 * sag * t * (1 - t),
      from[2] + (to[2] - from[2]) * t,
    ];
  });
}

/** A box beside one side of the raft, turned with it. */
function boxAt(
  shape: Shape,
  side: number,
  [along, y, out]: Point,
  size: Point,
  bevel: number,
): void {
  const [x, z] = bySide(side, along, out);
  shape.at(x, y, z, (side * Math.PI) / 3).box([0, 0, 0], size, bevel);
  shape.at(0, 0, 0);
}

function buildEdge(shape: Shape, side: number, variant: number, detail: Detail): void {
  const random = new RandomStream('raft edge', variant * 6 + side);
  const half = RAFT_CORNER / 2;
  const fine = detail.planks === 'beveled';
  // The outer beam, in lengths that were welded together, each with its own coat of paint.
  const parts = detail.planks === 'one' ? 1 : 6;
  for (let i = 0; i < parts; i += 1) {
    const long = (2 * half) / parts;
    const along = -half + (i + 0.5) * long;
    const light = random.between(0.84, 1.08);
    shape.use({ color: toned(PALE, light, random.between(-0.01, 0.03)), gloss: 0.24 });
    boxAt(
      shape,
      side,
      [along, UNDERSIDE, RAFT_HALF - 0.21],
      [long - (fine ? 0.018 : 0), DECK_HEIGHT + 0.1 - UNDERSIDE, 0.42],
      fine ? 0.03 : 0,
    );
    if (!fine) continue;
    // A rib covers each seam.
    shape.use({ color: toned(PALE, 0.8), gloss: 0.2 });
    if (i > 0)
      boxAt(
        shape,
        side,
        [-half + i * long, UNDERSIDE - 0.05, RAFT_HALF - 0.04],
        [0.13, DECK_HEIGHT + 0.09 - UNDERSIDE, 0.13],
        0.012,
      );
  }

  // The pipe that carries this side, with its collars.
  const out = RAFT_HALF - TUBE.inset;
  shape.use({ color: DULL, gloss: 0.3 });
  shape.bar(
    onSide(side, -half + 0.3, TUBE.middle, out),
    onSide(side, half - 0.3, TUBE.middle, out),
    TUBE.radius,
    detail.pipe,
  );
  if (detail.planks === 'one') return;
  for (const along of [-9.2, -4.6, 0, 4.6, 9.2]) {
    if (!fine) break;
    shape.use({ color: toned(DULL, random.between(0.7, 0.86)), gloss: 0.2 });
    shape.bar(
      onSide(side, along - 0.09, TUBE.middle, out),
      onSide(side, along + 0.09, TUBE.middle, out),
      TUBE.radius + 0.045,
      detail.pipe,
    );
  }
  // A second one farther in, and the plates that keep the waves out from under the town.
  shape.use({ color: toned(DULL, 0.5), gloss: 0.1 });
  shape.bar(onSide(side, -7, TUBE.middle, 14), onSide(side, 7, TUBE.middle, 14), 0.6, 8);
  shape.use({ color: DARK, gloss: 0.1 });
  boxAt(shape, side, [0, -2.5, out], [2 * half - 1.4, 2.4, 0.08], 0);
  if (detail.truss) {
    const top = UNDERSIDE + 0.03;
    const foot = TUBE.middle + TUBE.radius - 0.03;
    const step = (2 * half) / 12;
    for (let i = 0; i <= 12; i += 1) {
      const along = -half + i * step;
      shape.use({ color: toned(DULL, 1.05), gloss: 0.2 });
      if (i > 0 && i < 12)
        shape.bar(onSide(side, along, foot, out), onSide(side, along, top, out), 0.065, detail.thin + 2);
      if (i === 12) continue;
      const [a, b] = i % 2 === 0 ? [foot, top] : [top, foot];
      shape.bar(
        onSide(side, along, a, out),
        onSide(side, along + step, b, out),
        0.045,
        detail.thin + 1,
      );
    }
  }
  if (!fine) return;

  // Fenders hang from two ropes each.
  for (const along of [-10.2, 10.2]) {
    const at = along + random.between(-0.5, 0.5);
    const y = 0.95 + random.between(-0.12, 0.12);
    shape.use({ color: RUBBER, gloss: 0.12 });
    const place = onSide(side, at, 0, RAFT_HALF + 0.3);
    shape.lathe(
      [
        [0.02, -0.62],
        [0.16, -0.6],
        [0.27, -0.46],
        [0.29, 0],
        [0.27, 0.46],
        [0.16, 0.6],
        [0.02, 0.62],
      ],
      12,
      [place[0], y, place[2]],
    );
    shape.use({ color: ROPE, gloss: 0.02 });
    shape.cord(
      hanging(
        onSide(side, at, y + 0.58, RAFT_HALF + 0.3),
        onSide(side, at, DECK_HEIGHT + 0.13, RAFT_HALF - 0.1),
        -0.05,
        4,
      ),
      0.018,
    );
  }
  // A pair of short posts takes the ropes of the neighbor.
  for (const along of [-6.4, 6.4]) {
    shape.use({ color: STEEL, gloss: 0.32 });
    boxAt(shape, side, [along, DECK_HEIGHT, RAFT_HALF - 0.95], [0.86, 0.05, 0.3], 0.01);
    for (const beside of [-0.25, 0.25]) {
      const [x, z] = bySide(side, along + beside, RAFT_HALF - 0.95);
      shape.lathe(
        [
          [0.075, 0.04],
          [0.07, 0.3],
          [0.11, 0.33],
          [0.11, 0.37],
          [0.02, 0.39],
        ],
        12,
        [x, DECK_HEIGHT, z],
      );
      shape.use({ color: ROPE, gloss: 0.02 });
      for (let turn = 0; turn < 3; turn += 1)
        shape.cord(circle([x, DECK_HEIGHT + 0.1 + turn * 0.045, z], 0.1, 12), 0.022);
      shape.use({ color: STEEL, gloss: 0.32 });
    }
  }
}

function circle([x, y, z]: Point, radius: number, parts: number): Point[] {
  return Array.from({ length: parts + 1 }, (_, i) => {
    const angle = (i / parts) * Math.PI * 2;
    return [x + Math.sin(angle) * radius, y, z + Math.cos(angle) * radius];
  });
}

/** A place on the deck beside one side: meters along that side, and out from the middle. */
export const besideRail = (side: number, along: number, inward: number): Flat =>
  bySide(side, along, RAFT_HALF - RAIL_INSET - inward);

/** Places of the posts along one side, with a gate in the middle. */
export function railPosts(): number[] {
  const half = (RAFT_HALF - RAIL_INSET) / Math.sqrt(3);
  const count = Math.round((half - GATE_HALF) / POST_STEP);
  const places = Array.from(
    { length: count + 1 },
    (_, i) => GATE_HALF + ((half - GATE_HALF) * i) / count,
  );
  return [...places.map((at) => -at).toReversed(), ...places];
}

function buildRail(shape: Shape, side: number, variant: number, detail: Detail): void {
  const random = new RandomStream('raft rail', variant * 6 + side);
  const out = RAFT_HALF - RAIL_INSET;
  const foot = DECK_HEIGHT + 0.09;
  const top = DECK_HEIGHT + RAIL_HEIGHT;
  const posts = railPosts();
  const sagging = detail.rail === 'sagging';
  posts.forEach((along, i) => {
    const gate = Math.abs(along) < GATE_HALF + 0.01;
    shape.use({ color: toned(PALE, random.between(0.86, 1.02)), gloss: 0.3 });
    // The post of a corner belongs to both sides.
    if (i > 0)
      shape.bar(
        onSide(side, along, foot, out),
        onSide(side, along, top + (gate ? 0.12 : 0), out),
        gate ? 0.042 : 0.03,
        detail.thin + 1,
      );
    if (sagging && i > 0)
      boxAt(shape, side, [along, foot, out], [0.16, 0.025, 0.12], 0);
    const next = posts[i + 1];
    if (next === undefined || (gate && along < 0)) return;
    shape.bar(onSide(side, along, top, out), onSide(side, next, top, out), 0.026, detail.thin + 1);
    shape.use({ color: ROPE, gloss: 0.02 });
    for (const high of [0.38, 0.74]) {
      const sag = sagging ? random.between(0.03, 0.075) : 0.05;
      shape.cord(
        hanging(
          onSide(side, along, DECK_HEIGHT + high, out),
          onSide(side, next, DECK_HEIGHT + high, out),
          sag,
          sagging ? 6 : 2,
        ),
        0.011,
        detail.thin,
      );
    }
  });
}

/** Lids over the pipes, lockers at the edge, and a coil of rope. None of it is where people walk. */
function furnish(shape: Shape, variant: number): void {
  const random = new RandomStream('raft things', variant);
  for (let side = 0; side < 6; side += 1) {
    // Six lids, one beside each corner.
    const [x, z] = bySide(side, RAFT_CORNER / 2 - 3.4, RAFT_HALF - 3.1);
    shape.use({ color: toned(PALE, random.between(0.62, 0.8)), gloss: 0.26 });
    shape.lathe(
      [
        [0.5, 0],
        [0.5, 0.07],
        [0.46, 0.1],
        [0.4, 0.1],
        [0.38, 0.075],
        [0.02, 0.085],
      ],
      20,
      [x, DECK_HEIGHT, z],
    );
    shape.use({ color: STEEL, gloss: 0.3 });
    const turn = random.between(0, 3);
    const grip = (s: number): Point => [
      x + Math.sin(turn) * 0.17 * s,
      DECK_HEIGHT + 0.08,
      z + Math.cos(turn) * 0.17 * s,
    ];
    const lift = ([a, b, c]: Point): Point => [a, b + 0.07, c];
    shape.cord([grip(-1), lift(grip(-1)), lift(grip(1)), grip(1)], 0.014, 6);
  }
  const locker = random.integer(0, 5);
  for (const [side, along] of [
    [locker, 4],
    [(locker + 3) % 6, -4.4],
  ] as const) {
    shape.use({ color: toned(PALE, 0.72, 0.05), gloss: 0.22 });
    boxAt(shape, side, [along, DECK_HEIGHT + 0.06, RAFT_HALF - 0.75], [1.7, 0.56, 0.62], 0.03);
    shape.use({ color: toned(PALE, 0.86, 0.04), gloss: 0.26 });
    boxAt(shape, side, [along, DECK_HEIGHT + 0.625, RAFT_HALF - 0.75], [1.76, 0.07, 0.68], 0.025);
  }
  const coil = (locker + 1) % 6;
  const [x, z] = bySide(coil, -9.1, RAFT_HALF - 1.15);
  shape.use({ color: ROPE, gloss: 0.02 });
  const turns = 5.4;
  shape.cord(
    Array.from({ length: 90 }, (_, i) => {
      const share = i / 89;
      const angle = share * turns * Math.PI * 2;
      const wide = 0.3 + 0.035 * Math.sin(share * 11 + variant);
      return [
        x + Math.sin(angle) * wide,
        DECK_HEIGHT + 0.03 + share * 0.17,
        z + Math.cos(angle) * wide * 0.96,
      ];
    }),
    0.022,
  );
}

function buildRaft(variant: number, detail: Detail): ObjectMesh {
  const shape = new Shape();
  layPlanks(shape, variant, detail.planks);
  shape.use({ color: DARK, gloss: 0.05 });
  shape.face(raised(hexagon(RAFT_HALF - 0.4), UNDERSIDE + 0.02).toReversed());
  for (let side = 0; side < 6; side += 1) {
    buildEdge(shape, side, variant, detail);
    if (detail.rail !== 'none') buildRail(shape, side, variant, detail);
    // A post in each corner takes the ends of two pipes.
    const [x, z] = bySide(side, RAFT_CORNER / 2 - 0.42, RAFT_HALF - 0.73);
    shape.use({ color: toned(DULL, 0.9), gloss: 0.26 });
    shape.lathe(
      [
        [0.02, -1.5],
        [0.7, -1.4],
        [0.74, -0.9],
        [0.74, 0.9],
        [0.62, 1.2],
        [0.34, 1.35],
        [0.3, UNDERSIDE + 0.03],
      ],
      detail.pipe,
      [x, 0, z],
    );
  }
  if (detail.planks === 'beveled') furnish(shape, variant);
  return shape.build();
}

/** One raft of a town, with its deck, its rail, and everything below. */
export function raft(variant: number): ObjectModel {
  const meshes = DETAILS.map((detail) => {
    let mesh: ObjectMesh | null = null;
    return {
      error: detail.error,
      get mesh(): ObjectMesh {
        return (mesh ??= buildRaft(variant, detail));
      },
      request: () => {},
    };
  });
  const size = { width: 2 * RAFT_CORNER, depth: 2 * RAFT_HALF, height: DECK_HEIGHT };
  const plain = modelOf({ ...size, mesh: meshes.at(-1)!.mesh, windows: [] });
  return { ...plain, levels: meshes };
}

/** Half the length of a bridge, in meters. Its ends lie on both decks. */
const BRIDGE_HALF = GAP / 2 + 0.75;

/** What holds two rafts together: a bridge, two joints of steel, and ropes. It leads along z. */
export function raftLink(variant: number): ObjectModel {
  const build = (fine: boolean): ObjectMesh => {
    const random = new RandomStream('raft link', variant);
    const shape = new Shape();
    const floor = DECK_HEIGHT + 0.1;
    const planks = fine ? 13 : 1;
    for (let i = 0; i < planks; i += 1) {
      const long = (2 * BRIDGE_HALF) / planks;
      const z = -BRIDGE_HALF + (i + 0.5) * long;
      const light = random.between(0.85, 1.15);
      shape.use({ color: toned([0.31, 0.29, 0.25], light, 0.03), gloss: 0.12 });
      const sinks = 0.05 * (1 - (z / BRIDGE_HALF) ** 2);
      shape.box([0, floor - sinks, z], [1.36, 0.045, long - (fine ? 0.03 : 0)], fine ? 0.009 : 0);
    }
    shape.use({ color: toned(PALE, 0.82), gloss: 0.26 });
    for (const side of [-1, 1]) {
      shape.box([side * 0.6, floor - 0.2, 0], [0.09, 0.17, 2 * BRIDGE_HALF - 0.9], fine ? 0.012 : 0);
      // Two ropes to hold on to, tied to the posts at both gates.
      const post = (z: number, y: number): Point => [side * 0.95, DECK_HEIGHT + y, z];
      const reach = GAP / 2 + RAIL_INSET;
      shape.use({ color: ROPE, gloss: 0.02 });
      shape.cord(hanging(post(-reach, 1.12), post(reach, 1.12), 0.2, fine ? 10 : 3), 0.017, fine ? 6 : 3);
      shape.cord(hanging(post(-reach, 0.62), post(reach, 0.62), 0.16, fine ? 10 : 3), 0.012, fine ? 5 : 3);
      // The joint: two arms that meet in a sleeve, on pins that nobody here can make.
      const x = side * 8.6;
      const y = 1.2;
      shape.use({ color: STEEL, gloss: 0.36 });
      shape.bar([x, y, -GAP / 2 - 0.35], [x, y, GAP / 2 + 0.35], 0.1, fine ? 14 : 5);
      shape.bar([x, y, -0.62], [x, y, 0.62], 0.17, fine ? 16 : 5);
      if (fine)
        for (const end of [-1, 1]) {
          shape.bar([x, y, end * 0.6], [x, y, end * 0.7], 0.21, 16);
          shape.bar([x - 0.26, y, end * 1.86], [x + 0.26, y, end * 1.86], 0.13, 14);
          shape.box([x, y - 0.24, end * 1.98], [0.5, 0.48, 0.08], 0.015);
        }
      // Ropes cross from the posts of one raft to those of the other.
      shape.use({ color: toned(ROPE, 0.8), gloss: 0.02 });
      const tie = GAP / 2 + 0.95;
      shape.cord(
        hanging(
          [side * 6.4, DECK_HEIGHT + 0.17, -tie],
          [side * 3.4, DECK_HEIGHT + 0.14, GAP / 2 + 0.05],
          0.2,
          fine ? 12 : 4,
        ),
        0.026,
        fine ? 7 : 3,
      );
      shape.use({ color: toned(PALE, 0.82), gloss: 0.26 });
    }
    return shape.build();
  };
  const levels = [
    { error: 0, mesh: build(true), request: () => {} },
    { error: 0.06, mesh: build(false), request: () => {} },
  ];
  const size = { width: 17.6, depth: 2 * BRIDGE_HALF, height: DECK_HEIGHT + 1.12 };
  return { ...modelOf({ ...size, mesh: levels[0]!.mesh, windows: [] }), levels };
}

/** The ship lies in so many slices, from its bow to its stern. People cut them off one by one. */
export const HULL_SLICES = 16;
/** Length and radius of a hull that brought 600 tonnes, in meters, and its axis above the water. */
export const HULL = { length: 40, radius: 4, axis: 1.1 };

const SKIN: Rgb = [0.56, 0.555, 0.53];
const RUST: Rgb = [0.2, 0.085, 0.04];
const INSIDE: Rgb = [0.1, 0.098, 0.092];

/** Radius of the ship at a place along it, where 0 is the bow and 1 the stern. */
function girth(share: number): number {
  const nose = Math.min(1, share / 0.24);
  return HULL.radius * Math.sqrt(1 - (1 - nose) ** 2.2);
}

/**
 * What is left of the ship that brought everyone. It lies on its side in the water, bow toward +z,
 * and ends where people last cut. Behind that, the ribs of the next slice stand bare.
 */
export function shipHull(variant: number): ObjectModel {
  const slices = Math.max(1, Math.min(HULL_SLICES, variant));
  const slice = HULL.length / HULL_SLICES;
  const zOf = (at: number): number => HULL.length / 2 - at * slice;
  const build = (fine: boolean): ObjectMesh => {
    const luck = (what: string, i: number, k: number): RandomStream =>
      new RandomStream(`ship hull ${what}`, i * 97 + k);
    const shape = new Shape();
    const around = fine ? 40 : 14;
    const on = (at: number, angle: number, out = 0): Point => {
      const r = Math.max(girth(at / HULL_SLICES) + out, 0.01);
      return [Math.sin(angle) * r, HULL.axis + Math.cos(angle) * r, zOf(at)];
    };
    const full = Math.PI * 2;
    const isWhole = slices === HULL_SLICES;
    const skinned = isWhole ? slices : slices - 0.4;
    for (let i = 0; i < Math.ceil(skinned); i += 1) {
      const to = Math.min(skinned, i + 1);
      const steps = i < 4 && fine ? 3 : 1;
      // Rust begins where salt water meets a cut, and grows fainter away from it.
      const near = isWhole ? 0 : Math.max(0, 1 - (skinned - to) / 2.5);
      for (let k = 0; k < around; k += 1) {
        const [a, b] = [(k / around) * full, ((k + 1) / around) * full];
        const panel = Math.floor(k / (fine ? 5 : 2));
        const tone = luck('panel', i, panel).between(0.86, 1.05);
        const below = Math.cos((a + b) / 2) < -0.2 ? 0.6 : 1;
        const rust = near * near * luck('rust', i, k).between(0.3, 0.85);
        const color = SKIN.map((value, c) => value * tone * below * (1 - rust) + RUST[c]! * rust);
        shape.use({ color: color as [number, number, number], gloss: 0.34 * (1 - rust) });
        for (let s = 0; s < steps; s += 1) {
          const [p, q] = [i + ((to - i) * s) / steps, i + ((to - i) * (s + 1)) / steps];
          const corners: Point[] = [on(p, a), on(p, b), on(q, b), on(q, a)];
          const ids = corners.map(([x, y, z], c) => {
            // The nose narrows toward the bow, so its skin faces a little ahead.
            const at = Math.max(c < 2 ? p : q, 0.15);
            const lean = (girth((at + 0.1) / HULL_SLICES) - girth((at - 0.1) / HULL_SLICES)) / 0.2;
            const angle = c === 1 || c === 2 ? b : a;
            const long = Math.hypot(1, lean / slice);
            return shape.vertex(
              [x, y, z],
              [Math.sin(angle) / long, Math.cos(angle) / long, lean / slice / long],
            );
          });
          shape.triangle(ids[0]!, ids[1]!, ids[2]!).triangle(ids[0]!, ids[2]!, ids[3]!);
        }
      }
      if (!fine) continue;
      // Welded rings hold the slices together. That is where they are cut.
      shape.use({ color: toned(SKIN, 0.78), gloss: 0.3 });
      if (i > 0) ring(shape, on(i, 0)[2], girth(i / HULL_SLICES) + 0.02, 0.05, 40);
    }
    if (!isWhole) openEnd(shape, zOf(skinned), zOf(slices), fine);
    else {
      shape.use({ color: toned(DULL, 0.6), gloss: 0.3 });
      const z = zOf(slices);
      shape.face(
        Array.from({ length: around }, (_, k): Point => {
          const angle = (-k / around) * full;
          return [Math.sin(angle) * 4, HULL.axis + Math.cos(angle) * 4, z];
        }),
      );
      // Three engines that nobody will light again.
      for (let k = 0; k < 3; k += 1) {
        const angle = (k / 3) * full + 0.5;
        const [x, y] = [Math.sin(angle) * 1.9, HULL.axis + Math.cos(angle) * 1.9];
        shape.use({ color: toned(DARK, 1.6), gloss: 0.4 });
        for (let n = 0; n < 4; n += 1)
          shape.bar([x, y, z - n * 0.45], [x, y, z - (n + 1) * 0.45], 0.5 + n * 0.16, fine ? 16 : 6);
      }
    }
    if (fine) hullThings(shape, on, slices);
    return shape.build();
  };
  const lazy = (error: number, fine: boolean) => {
    let mesh: ObjectMesh | null = null;
    return {
      error,
      get mesh(): ObjectMesh {
        return (mesh ??= build(fine));
      },
      request: () => {},
    };
  };
  const levels = [lazy(0, true), lazy(0.15, false)];
  const size = { width: 8, depth: HULL.length, height: HULL.axis + HULL.radius };
  return { ...modelOf({ ...size, mesh: levels[1]!.mesh, windows: [] }), levels };
}

/** A hoop around the axis of the ship. */
function ring(shape: Shape, z: number, radius: number, thick: number, parts: number): void {
  const points = Array.from({ length: parts + 1 }, (_, i): Point => {
    const angle = (i / parts) * Math.PI * 2;
    return [Math.sin(angle) * radius, HULL.axis + Math.cos(angle) * radius, z];
  });
  shape.cord(points, thick, 5);
}

/** Where people cut last: the inside of the ship, its decks, and ribs without a skin. */
function openEnd(shape: Shape, skin: number, end: number, fine: boolean): void {
  const parts = fine ? 40 : 14;
  const inner = HULL.radius - 0.16;
  shape.use({ color: INSIDE, gloss: 0.08 });
  for (let k = 0; k < parts; k += 1) {
    const [a, b] = [(k / parts) * Math.PI * 2, ((k + 1) / parts) * Math.PI * 2];
    const at = (angle: number, r: number, z: number): Point => [
      Math.sin(angle) * r,
      HULL.axis + Math.cos(angle) * r,
      z,
    ];
    shape.face([at(a, inner, skin), at(b, inner, skin), at(b, inner, skin + 5), at(a, inner, skin + 5)]);
    shape.face([at(b, inner, skin), at(a, inner, skin), at(a, 4, skin), at(b, 4, skin)]);
  }
  // A bulkhead closes the rest, so that it floats.
  shape.use({ color: toned(INSIDE, 1.5), gloss: 0.1 });
  shape.face(
    Array.from({ length: parts }, (_, k): Point => {
      const angle = (-k / parts) * Math.PI * 2;
      return [Math.sin(angle) * inner, HULL.axis + Math.cos(angle) * inner, skin + 4.8];
    }),
  );
  for (const y of [-1.4, 1.2]) {
    const half = Math.sqrt(inner * inner - y * y);
    shape.use({ color: toned(INSIDE, 1.8), gloss: 0.12 });
    shape.box([0, HULL.axis + y, skin + 2.5 - 0.2], [2 * half, 0.12, 4.9], 0);
  }
  if (!fine) return;
  for (const z of [skin - 0.02, end, end + (skin - end) * 0.5]) {
    shape.use({ color: toned(RUST, 1.1), gloss: 0.12 });
    ring(shape, z, HULL.radius - 0.1, 0.075, 36);
  }
  for (let k = 0; k < 14; k += 1) {
    const angle = (k / 14) * Math.PI * 2 + 0.1;
    const [x, y] = [Math.sin(angle) * 3.9, HULL.axis + Math.cos(angle) * 3.9];
    // Some of the long beams are cut already.
    const reach = k % 5 === 2 ? 0.35 : 1;
    shape.bar([x, y, skin + 0.2], [x, y, skin + (end - skin) * reach], 0.055, 6);
  }
}

/** Ports, a hatch with steps, and the ropes that hold the ship at the town. Its left side faces it. */
function hullThings(
  shape: Shape,
  on: (at: number, angle: number, out?: number) => Point,
  slices: number,
): void {
  for (let at = 3.5; at < slices - 1; at += 1) {
    if (Math.floor(at) % 4 === 1) continue;
    for (const angle of [-1.02, 1.02]) {
      const place = on(at, angle, 0.01);
      const out = on(at, angle, 0.09);
      shape.use({ color: toned(DULL, 0.9), gloss: 0.4 });
      shape.bar(place, out, 0.3, 16);
      shape.use({ color: [0.012, 0.014, 0.018], gloss: 0.9 });
      shape.bar(out, on(at, angle, 0.1), 0.22, 16);
    }
  }
  // A stripe on her back, as on every ship that comes here.
  if (slices > 5) {
    shape.use({ color: toned(DARK, 1.4), gloss: 0.3 });
    const [, y, z] = on(5, 0);
    shape.box([0, y - 0.04, z - 0.6], [1.5, 0.14, 2.1], 0.03);
    shape.use({ color: STEEL, gloss: 0.3 });
    for (let k = 0; k < 9; k += 1) {
      const angle = -0.25 - k * 0.14;
      const from = on(5.3, angle, 0.1);
      const to = on(5.05, angle, 0.1);
      shape.bar(from, to, 0.022, 6);
    }
  }
  shape.use({ color: ROPE, gloss: 0.02 });
  for (const [at, reach] of [
    [2.6, 3],
    [slices - 1.2, -3],
  ] as const) {
    if (at < 2 || (reach < 0 && slices < 6)) continue;
    const from = on(at, -0.5, 0.05);
    shape.cord(hanging(from, [-8.6, 2.45, from[2] - reach], 0.5, 14), 0.035, 7);
  }
}
