/**
 * The landing at one corner of the first raft, from which somebody always watches the outer rafts,
 * and from which the visitor sees the town.
 *
 * Its origin is the deck below the foremost post. Its front looks toward +z, and its two rails lead
 * away from that post along the sides of the raft. Thin steel, a grating to stand on, ropes, a coil
 * of rope at the post, and the mug of whoever was here last.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';
import { hanging } from './rafts.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/** Height of its floor above the deck, and of its rail above that floor, in meters. */
export const STAND_FLOOR = 2.8;
export const STAND_RAIL = 1.1;
/** Length of each of the two rails that meet at the foremost post, and of the way back, in meters. */
export const STAND_SIDE = 2.7;
const STAND_DEPTH = 4;

const PALE: Rgb = [0.5, 0.5, 0.485];
const STEEL: Rgb = [0.2, 0.17, 0.145];
const GRATE: Rgb = [0.13, 0.13, 0.128];
const ROPE: Rgb = [0.47, 0.4, 0.27];
const WOOD: Rgb = [0.3, 0.21, 0.13];
const ENAMEL: Rgb = [0.62, 0.6, 0.55];

/** A place along the rail to one side of the foremost post: 1 to +x and -1 to -x. */
export const alongStand = (side: 1 | -1, meters: number, inward = 0): readonly [number, number] => [
  side * (meters * (Math.sqrt(3) / 2) - inward * 0.5),
  -meters * 0.5 - inward * (Math.sqrt(3) / 2),
];

const [WIDE, SIDE_BACK] = alongStand(1, STAND_SIDE);

function build(fine: boolean): ObjectMesh {
  const random = new RandomStream('raft stand', 0);
  const shape = new Shape();
  const thin = fine ? 7 : 4;
  const floor = STAND_FLOOR;
  const top = floor + STAND_RAIL;
  const corners: (readonly [number, number])[] = [
    [-WIDE, -STAND_DEPTH],
    [-WIDE, SIDE_BACK],
    [0, 0],
    [WIDE, SIDE_BACK],
    [WIDE, -STAND_DEPTH],
  ];

  // The frame of the floor, and the bars that people stand on.
  shape.use({ color: STEEL, gloss: 0.3 });
  corners.forEach(([x, z], i) => {
    const [u, v] = corners[(i + 1) % corners.length]!;
    shape.bar([x, floor - 0.06, z], [u, floor - 0.06, v], 0.055, thin);
  });
  shape.use({ color: GRATE, gloss: 0.25 });
  const bars = fine ? 46 : 0;
  for (let i = 1; i < bars; i += 1) {
    const x = -WIDE + (2 * WIDE * i) / bars;
    const front = SIDE_BACK * (Math.abs(x) / WIDE);
    shape.box([x, floor - 0.045, (front - STAND_DEPTH) / 2], [0.012, 0.045, front + STAND_DEPTH], 0);
  }
  if (!fine)
    shape.face(corners.map(([x, z]): Point => [x, floor, z]));
  for (let i = 1; i < 9; i += 1) {
    const z = (-STAND_DEPTH * i) / 9;
    const half = Math.min(WIDE, (-z / -SIDE_BACK) * WIDE);
    if (fine) shape.bar([-half, floor - 0.03, z], [half, floor - 0.03, z], 0.011, 4);
  }

  // Five legs with rods across, so that it stands in a storm.
  const legs = corners.map(([x, z]): readonly [number, number] => [x * 0.96, z === 0 ? -0.1 : z]);
  shape.use({ color: PALE, gloss: 0.28 });
  legs.forEach(([x, z], i) => {
    shape.bar([x, 0, z], [x, floor - 0.1, z], 0.05, thin + 1);
    if (fine) shape.box([x, 0, z], [0.24, 0.03, 0.24], 0.008);
    const next = legs[i + 1];
    if (!next) return;
    shape.bar([x, 0.25, z], [next[0], floor - 0.25, next[1]], 0.014, 4);
    shape.bar([x, floor - 0.25, z], [next[0], 0.25, next[1]], 0.014, 4);
  });

  // The rail: posts, a thin pipe on top, and two ropes below it.
  const posts: Point[] = [];
  const add = (from: readonly [number, number], to: readonly [number, number], parts: number): void => {
    for (let i = 0; i < parts; i += 1) {
      const t = i / parts;
      posts.push([from[0] + (to[0] - from[0]) * t, floor, from[1] + (to[1] - from[1]) * t]);
    }
  };
  add(corners[0]!, corners[1]!, 2);
  add(corners[1]!, corners[2]!, 1);
  add(corners[2]!, corners[3]!, 1);
  add(corners[3]!, corners[4]!, 2);
  posts.push([WIDE, floor, -STAND_DEPTH]);
  posts.forEach(([x, , z], i) => {
    shape.use({ color: toned(PALE, random.between(0.88, 1.02)), gloss: 0.3 });
    shape.bar([x, floor - 0.1, z], [x, top + 0.012, z], 0.024, thin + 1);
    const next = posts[i + 1];
    if (!next) return;
    shape.bar([x, top, z], [next[0], top, next[2]], 0.021, thin + 1);
    shape.use({ color: ROPE, gloss: 0.02 });
    for (const high of [0.36, 0.7])
      shape.cord(
        hanging([x, floor + high, z], [next[0], floor + high, next[2]], random.between(0.03, 0.06), fine ? 10 : 2),
        0.0095,
        fine ? 6 : 3,
      );
  });

  // Steep steps lead down at the back.
  const [step, run] = [0.27, 1.5];
  const count = Math.round(floor / step);
  shape.use({ color: STEEL, gloss: 0.3 });
  for (const side of [-1, 1]) {
    const x = side * 0.42;
    shape.bar([x, floor - 0.06, -STAND_DEPTH], [x, 0, -STAND_DEPTH - run], 0.035, thin);
    shape.use({ color: PALE, gloss: 0.28 });
    shape.bar([x, top - 0.1, -STAND_DEPTH], [x, 0.85, -STAND_DEPTH - run], 0.018, thin);
    shape.bar([x, 0, -STAND_DEPTH - run], [x, 0.85, -STAND_DEPTH - run], 0.02, thin);
    shape.use({ color: STEEL, gloss: 0.3 });
  }
  for (let i = 1; i < count; i += 1) {
    const share = i / count;
    shape.box([0, floor * (1 - share) - 0.03, -STAND_DEPTH - run * share], [0.82, 0.03, 0.2], 0);
  }

  if (fine) leftHere(shape, top);
  return shape.build();
}

function toned([r, g, b]: Rgb, light: number): Rgb {
  return [r * light, g * light, b * light];
}

/** What people leave at a place where they stand every night: a coil of rope, a shelf, and a mug. */
function leftHere(shape: Shape, top: number): void {
  // The coil hangs from a hook at the foremost post, a little uneven, with its end around the middle.
  shape.use({ color: ROPE, gloss: 0.02 });
  const [cx, cy, cz] = [0.02, top - 0.33, -0.075];
  shape.cord(
    Array.from({ length: 150 }, (_, i): Point => {
      const angle = (i / 149) * 7 * 2 * Math.PI;
      const loop = Math.floor(angle / (2 * Math.PI));
      const wide = 0.125 + 0.009 * ((loop * 5) % 7) * 0.4;
      const long = 0.21 + 0.012 * ((loop * 3) % 5) * 0.5;
      return [
        cx + Math.sin(angle) * wide,
        cy + Math.cos(angle) * long - 0.02 * Math.sin(angle * 0.5),
        cz - 0.02 * ((loop * 4) % 7) * 0.35 - 0.012 * Math.sin(angle * 1.5),
      ];
    }),
    0.0105,
    7,
  );
  shape.cord(
    Array.from({ length: 34 }, (_, i): Point => {
      const angle = (i / 33) * 3.2 * 2 * Math.PI;
      return [cx + 0.028 * Math.sin(angle) , cy + 0.13 + (i / 33) * 0.05, cz - 0.02 - 0.05 * Math.cos(angle)];
    }),
    0.0105,
    7,
  );
  // A board on two brackets, gray from salt, just wide enough for a mug.
  const [x, z] = alongStand(-1, 1.02, 0.1);
  const heading = -Math.PI / 6;
  shape.at(x, top - 0.02, z, heading);
  shape.use({ color: WOOD, gloss: 0.06 });
  shape.box([0, 0, 0], [0.46, 0.022, 0.17], 0.005);
  shape.use({ color: STEEL, gloss: 0.3 });
  for (const side of [-1, 1]) shape.box([side * 0.17, -0.02, 0.02], [0.02, 0.02, 0.2], 0);
  shape.use({ color: ENAMEL, gloss: 0.5 });
  const mug: Point = [0.09, 0.022, -0.01];
  shape.lathe(
    [
      [0.001, 0],
      [0.036, 0],
      [0.04, 0.006],
      [0.041, 0.086],
      [0.0425, 0.09],
      [0.039, 0.089],
      [0.0375, 0.02],
      [0.001, 0.018],
    ],
    22,
    mug,
  );
  shape.cord(
    Array.from({ length: 11 }, (_, i): Point => {
      const angle = (i / 10) * Math.PI;
      return [mug[0] + 0.04 + 0.027 * Math.sin(angle), mug[1] + 0.047 + 0.027 * Math.cos(angle), mug[2]];
    }),
    0.0048,
    7,
  );
  shape.at(0, 0, 0);
}

export function raftStand(): ObjectModel {
  const levels = [
    { error: 0, mesh: build(true), request: () => {} },
    { error: 0.05, mesh: build(false), request: () => {} },
  ];
  const size = { width: 2 * WIDE, depth: STAND_DEPTH + 1.5, height: STAND_FLOOR + STAND_RAIL };
  return { ...modelOf({ ...size, mesh: levels[0]!.mesh, windows: [] }), levels };
}
