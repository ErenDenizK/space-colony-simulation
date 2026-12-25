/**
 * The sea anchor that holds a town into the wind, and the watch on top of it.
 *
 * It is a long tube that stands upright in the water. Its lower end reaches down to where the water
 * is still, so waves hardly move it, and the town hangs on it by its outermost raft to windward.
 * From here, people see the waves before the rafts feel them. So somebody always stands here, and
 * so does the visitor.
 *
 * The origin is the still water at the axis of the tube, and the front looks toward +z. `sparWalk`
 * leads from here to the raft.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { GAP, RAFT_HALF } from '../honeycomb.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';
import { DECK_HEIGHT, hanging, RAIL_HEIGHT } from './rafts.ts';
import { DECK_FINISH, Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/** Height of the floor of the watch above the still water, and of its rail above that floor. */
export const STAND_FLOOR = 5;
export const STAND_RAIL = 1.1;
/** Length of each of the two rails that meet at the foremost post, and of the way back, in meters. */
export const STAND_SIDE = 2.7;
export const STAND_DEPTH = 4;
/** From the axis of the tube to the foremost post of the watch, in meters. */
export const STAND_POST = 2.2;
/** The ring around the tube at the height of the decks, where the gangway ends, in meters. */
const RING = { height: DECK_HEIGHT + 0.12, inner: 0.66, outer: 1.75 };
/** Half the angle that the gangway leaves open in the rail of the ring. */
const RING_GATE = 0.42;

const PALE: Rgb = [0.5, 0.5, 0.485];
const STEEL: Rgb = [0.2, 0.17, 0.145];
const GRATE: Rgb = [0.13, 0.13, 0.128];
const ROPE: Rgb = [0.47, 0.4, 0.27];
const DARK: Rgb = [0.075, 0.08, 0.085];
const RUBBER: Rgb = [0.028, 0.028, 0.03];
const WOOD: Rgb = [0.3, 0.21, 0.13];
const ENAMEL: Rgb = [0.62, 0.6, 0.55];

/**
 * A place along the rail to one side of the foremost post: 1 to +x and -1 to -x. After `STAND_SIDE`,
 * the rail turns and leads straight back.
 */
export const alongStand = (side: 1 | -1, meters: number, inward = 0): readonly [number, number] =>
  meters <= STAND_SIDE
    ? [
        side * (meters * (Math.sqrt(3) / 2) - inward * 0.5),
        -meters * 0.5 - inward * (Math.sqrt(3) / 2),
      ]
    : [side * (STAND_SIDE * (Math.sqrt(3) / 2) - inward), STAND_SIDE / 2 - meters];

const [WIDE, SIDE_BACK] = alongStand(1, STAND_SIDE);

function build(fine: boolean): ObjectMesh {
  const random = new RandomStream('raft stand', 0);
  const shape = new Shape();
  const thin = fine ? 7 : 4;
  const floor = STAND_FLOOR;
  const top = floor + STAND_RAIL;
  tube(shape, fine);
  ring(shape, fine);
  shape.at(0, 0, STAND_POST);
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

  // Five struts lead from the tube to the corners.
  shape.use({ color: PALE, gloss: 0.28 });
  for (const [x, z] of corners) {
    const [dx, dz] = [x, z + STAND_POST];
    const near = 0.46 / Math.hypot(dx, dz);
    shape.bar([dx * near, floor - 1.35, dz * near - STAND_POST], [x * 0.96, floor - 0.1, z * 0.98], 0.045, thin);
  }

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
    shape.bar([x, floor - 0.1, z], [x, top + 0.012, z], 0.021, thin + 1);
    const next = posts[i + 1];
    if (!next) return;
    shape.bar([x, top, z], [next[0], top, next[2]], 0.0165, thin + 1);
    shape.use({ color: ROPE, gloss: 0.02 });
    for (const high of [0.36, 0.7])
      shape.cord(
        hanging([x, floor + high, z], [next[0], floor + high, next[2]], random.between(0.03, 0.06), fine ? 10 : 2),
        0.0095,
        fine ? 6 : 3,
      );
  });

  // Steep steps lead down to the ring at the back.
  const [foot, run] = [RING.height, 1.35];
  const count = Math.round((floor - foot) / 0.27);
  for (const side of [-1, 1]) {
    const x = side * 0.38;
    shape.use({ color: STEEL, gloss: 0.3 });
    shape.bar([x, floor - 0.06, -STAND_DEPTH], [x, foot, -STAND_DEPTH - run], 0.032, thin);
    shape.use({ color: PALE, gloss: 0.28 });
    shape.bar([x, top - 0.1, -STAND_DEPTH], [x, foot + 0.85, -STAND_DEPTH - run], 0.0165, thin);
    shape.bar([x, foot, -STAND_DEPTH - run], [x, foot + 0.85, -STAND_DEPTH - run], 0.02, thin);
  }
  shape.use({ color: STEEL, gloss: 0.3 });
  for (let i = 1; i < count; i += 1) {
    const share = i / count;
    const y = floor + (foot - floor) * share - 0.03;
    shape.box([0, y, -STAND_DEPTH - run * share], [0.74, 0.03, 0.2], 0);
  }

  if (fine) leftHere(shape, top);
  shape.at(0, 0, 0);
  return shape.build();
}

/** The tube in the water, with a mark for every half meter by which people read the waves. */
function tube(shape: Shape, fine: boolean): void {
  const round = fine ? 28 : 12;
  shape.use({ color: PALE, gloss: 0.26, finish: DECK_FINISH });
  shape.lathe(
    [
      [0.62, -5],
      [0.62, 3.1],
      [0.46, 3.7],
      [0.46, STAND_FLOOR - 0.12],
      [0.02, STAND_FLOOR - 0.11],
    ],
    round,
    [0, 0, 0],
  );
  if (!fine) return;
  shape.use({ color: DARK, gloss: 0.3 });
  for (let i = -1; i < 4; i += 1) {
    const y = i * 0.5 + 0.1;
    const high = i % 2 === 0 ? 0.25 : 0.06;
    shape.lathe(
      [
        [0.623, y],
        [0.625, y + 0.004],
        [0.625, y + high],
        [0.623, y + high + 0.004],
      ],
      round,
      [0, 0, 0],
    );
  }
}

/** The ring at the height of the decks. It is open where the gangway comes, and at the steps. */
function ring(shape: Shape, fine: boolean): void {
  const { height, inner, outer } = RING;
  const parts = fine ? 26 : 10;
  const at = (angle: number, out: number, y: number): Point => [
    Math.sin(angle) * out,
    y,
    Math.cos(angle) * out,
  ];
  // It reaches back as far as the steps come down.
  const reach = STAND_DEPTH + 1.35 + 0.75 - STAND_POST;
  shape.use({ color: GRATE, gloss: 0.25 });
  for (let i = 0; i < parts; i += 1) {
    const [a, b] = [(2 * Math.PI * i) / parts, (2 * Math.PI * (i + 1)) / parts];
    shape.face([at(a, inner, height), at(a, outer, height), at(b, outer, height), at(b, inner, height)]);
    shape.face([at(b, inner, height - 0.05), at(b, outer, height - 0.05), at(a, outer, height - 0.05), at(a, inner, height - 0.05)]);
  }
  shape.box([0, height - 0.045, -(outer + reach) / 2 + 0.1], [1.15, 0.045, reach - outer + 0.2], 0);
  shape.use({ color: STEEL, gloss: 0.3 });
  for (const side of [-1, 1])
    shape.bar([side * 0.5, height - 0.08, -reach + 0.1], [side * 0.3, height - 1.3, -0.52], 0.03, 5);
  shape.cord(
    Array.from({ length: parts + 1 }, (_, i) => at((2 * Math.PI * i) / parts, outer, height - 0.03)),
    0.04,
    fine ? 7 : 4,
  );
  for (let i = 0; i < 6; i += 1) {
    const angle = ((i + 0.5) * Math.PI) / 3;
    shape.bar(at(angle, 0.6, height - 0.95), at(angle, outer * 0.97, height - 0.06), 0.032, fine ? 7 : 4);
  }
  if (!fine) return;
  // Its rail, from one side of the gangway around to the steps, and from there on to the other side.
  const back = Math.PI;
  const wide = 0.36;
  const [gate, turn] = [GANGWAY.heading, 2 * Math.PI];
  const norm = (angle: number): number => ((angle % turn) + turn) % turn;
  const spans = [
    [gate + RING_GATE, gate + RING_GATE + norm(back - wide - gate - RING_GATE)],
    [back + wide, back + wide + norm(gate - RING_GATE - back - wide)],
  ] as const;
  for (const [from, to] of spans) {
    const count = Math.max(2, Math.round((to - from) / 0.5));
    const step = (to - from) / count;
    shape.use({ color: PALE, gloss: 0.28 });
    for (let i = 0; i <= count; i += 1)
      shape.bar(at(from + i * step, outer - 0.04, height), at(from + i * step, outer - 0.04, height + 1.05), 0.019, 7);
    shape.cord(
      Array.from({ length: 4 * count + 1 }, (_, i) => at(from + (i * step) / 4, outer - 0.04, height + 1.05)),
      0.0165,
      7,
    );
    shape.use({ color: ROPE, gloss: 0.02 });
    for (let i = 0; i < count; i += 1)
      shape.cord(
        hanging(
          at(from + i * step, outer - 0.04, height + 0.55),
          at(from + (i + 1) * step, outer - 0.04, height + 0.55),
          0.03,
          6,
        ),
        0.0095,
        6,
      );
  }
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
  shape.at(x, top - 0.02, STAND_POST + z, heading);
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
}

export function watchSpar(): ObjectModel {
  const levels = [
    { error: 0, mesh: build(true), request: () => {} },
    { error: 0.05, mesh: build(false), request: () => {} },
  ];
  const size = { width: 2 * WIDE, depth: 2 * STAND_DEPTH, height: STAND_FLOOR + STAND_RAIL };
  return { ...modelOf({ ...size, mesh: levels[0]!.mesh, windows: [] }), levels };
}

/**
 * Where the tube stands, against the gate of its raft: meters out from the edge of the deck, and to
 * the left of someone who comes out of the gate. `front` is the turn from there to the front of the
 * watch.
 */
export const SPAR = { out: 13.6, aside: 7.2, front: -(2 * Math.PI) / 3 - 0.06 };
/** From the middle of the gate to the tube, and its direction as the watch sees it. */
const GANGWAY = {
  length: Math.hypot(SPAR.out, SPAR.aside),
  heading: Math.atan2(-SPAR.aside, -SPAR.out) - SPAR.front,
};

/**
 * From the gate of a raft to the ring of the sea anchor. The origin is the still water one meter
 * outside the gate, and the way out is +z.
 *
 * The walk belongs to the tube and hardly moves. Its last part, over the water next to the raft, is
 * a ramp that hangs on a hinge and rolls on the deck. Two thick ropes hold the raft.
 */
export function sparWalk(): ObjectModel {
  const make = (fine: boolean): ObjectMesh => {
    const shape = new Shape();
    const thin = fine ? 7 : 4;
    const random = new RandomStream('gangway', 0);
    const total = GANGWAY.length;
    const [ux, uz] = [SPAR.aside / total, SPAR.out / total];
    const y = RING.height;
    /** A place on it: meters to one side, and from the gate toward the tube. */
    const at = (aside: number, along: number, high: number): Point => [
      along * ux + aside * uz,
      high,
      along * uz - aside * ux - 1,
    ];
    const heading = Math.atan2(ux, uz);
    const hinge = GAP / uz;
    const end = total - RING.outer + 0.1;
    const half = 0.55;
    const plank = (along: number, high: number, long: number, tone: number): void => {
      const [x, , z] = at(random.between(-0.012, 0.012), along, high);
      shape.at(x, high, z, heading);
      shape.use({ color: toned(WOOD, tone), gloss: 0.08 });
      shape.box([0, -0.035, 0], [2 * half + 0.06, 0.035, long], fine ? 0.004 : 0);
      shape.at(0, 0, 0);
    };
    const rampAt = (along: number): number =>
      DECK_HEIGHT + 0.05 + (y - DECK_HEIGHT - 0.05) * Math.max(0, along / hinge);
    const step = fine ? 0.235 : 0.94;
    for (let along = -0.55; along < end - step / 2; along += step) {
      const isRamp = along + step / 2 < hinge;
      const high = isRamp ? rampAt(along + step / 2) : y;
      plank(along + step / 2, high, step - 0.018, random.between(0.8, 1.2));
    }
    // Two beams carry the walk. Rods below them make them stiff.
    for (const side of [-1, 1]) {
      const aside = side * half;
      shape.use({ color: PALE, gloss: 0.28 });
      shape.bar(at(aside, hinge, y - 0.08), at(aside, end, y - 0.08), 0.045, thin);
      shape.bar(at(aside, -0.5, DECK_HEIGHT + 0.0), at(aside, hinge, y - 0.08), 0.032, thin);
      const middle = (hinge + end) / 2;
      shape.use({ color: STEEL, gloss: 0.3 });
      shape.bar(at(aside * 0.9, middle, y - 0.75), at(aside, hinge + 0.2, y - 0.1), 0.018, 5);
      shape.bar(at(aside * 0.9, middle, y - 0.75), at(aside, end - 0.2, y - 0.1), 0.018, 5);
      shape.bar(at(aside * 0.9, middle, y - 0.75), at(aside, middle, y - 0.1), 0.022, 5);
      // Its rail: posts and two ropes that sag between them.
      const posts = [0.25, hinge * 0.52, hinge, ...[1, 2, 3, 4].map((i) => hinge + ((end - 0.25 - hinge) * i) / 4)];
      posts.forEach((along, i) => {
        const foot = along < hinge ? rampAt(along) : y;
        shape.use({ color: toned(PALE, random.between(0.88, 1.02)), gloss: 0.3 });
        shape.bar(at(aside, along, foot - 0.08), at(aside, along, foot + 1.02), 0.021, thin);
        const next = posts[i + 1];
        if (next === undefined) return;
        const to = next < hinge ? rampAt(next) : y;
        shape.use({ color: ROPE, gloss: 0.02 });
        for (const high of [0.52, 0.98])
          shape.cord(
            hanging(at(aside, along, foot + high), at(aside, next, to + high), random.between(0.05, 0.09), fine ? 12 : 3),
            high > 0.9 ? 0.014 : 0.0095,
            fine ? 7 : 3,
          );
      });
    }
    shape.use({ color: PALE, gloss: 0.28 });
    shape.bar(at(-half * 0.9, (hinge + end) / 2, y - 0.75), at(half * 0.9, (hinge + end) / 2, y - 0.75), 0.02, 5);
    // The hinge, and the roller on the deck.
    shape.use({ color: STEEL, gloss: 0.35 });
    shape.bar(at(-half - 0.06, hinge, y - 0.05), at(half + 0.06, hinge, y - 0.05), 0.045, thin);
    shape.use({ color: RUBBER, gloss: 0.12 });
    shape.bar(at(-half, -0.5, DECK_HEIGHT + 0.03), at(half, -0.5, DECK_HEIGHT + 0.03), 0.05, thin + 2);
    // Ropes from the posts at the edge of the raft to the tube.
    shape.use({ color: toned(ROPE, 0.72), gloss: 0.03 });
    for (const side of [-1, 1]) {
      const post: Point = [side * 6.4, DECK_HEIGHT + 0.28, -2.3];
      const edge: Point = [side * 6.1, DECK_HEIGHT + 0.12, -0.9];
      const [tx, , tz] = at(0, total, 0);
      const [dx, dz] = [edge[0] - tx, edge[2] - tz];
      const near = 0.64 / Math.hypot(dx, dz);
      const line = [post, ...hanging(edge, [tx + dx * near, 1.55, tz + dz * near], 0.85, fine ? 30 : 8)];
      shape.cord(line, 0.034, fine ? 9 : 4);
    }
    return shape.build();
  };
  const levels = [
    { error: 0, mesh: make(true), request: () => {} },
    { error: 0.05, mesh: make(false), request: () => {} },
  ];
  const size = { width: 13, depth: SPAR.out + 2, height: DECK_HEIGHT + RAIL_HEIGHT };
  return { ...modelOf({ ...size, mesh: levels[0]!.mesh, windows: [] }), levels };
}

/** From the middle of a raft to the origin of the gangway, in meters. */
export const GANGWAY_OUT = RAFT_HALF + 1;
