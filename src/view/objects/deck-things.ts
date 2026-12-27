/**
 * What people keep on a raft and beside it: skiffs, racks where weed dries, nets, and lamps.
 *
 * Everything is built by code from few materials: gray cast metal, rope, and board. The origin of a
 * skiff is the still water below it, and that of all other things is the deck.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { FINISH, type ObjectMesh, type ObjectModel } from './model.ts';
import { hanging } from './rafts.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

const PALE: Rgb = [0.5, 0.5, 0.485];
const STEEL: Rgb = [0.2, 0.17, 0.145];
const ROPE: Rgb = [0.47, 0.4, 0.27];
const BOARD: Rgb = [0.31, 0.29, 0.25];
const WEED: Rgb = [0.075, 0.066, 0.022];
/** Paint is rare here, so people keep it for what must not be lost. */
const PAINTS: readonly Rgb[] = [
  [0.36, 0.1, 0.045],
  [0.1, 0.17, 0.2],
  [0.42, 0.31, 0.09],
];

const toned = ([r, g, b]: Rgb, light: number): Rgb => [r * light, g * light, b * light];

/** A smooth sheet through a grid of points. Its rows run to the right and its columns up. */
function sheet(shape: Shape, grid: readonly (readonly Point[])[], isTurned = false): void {
  const at = (i: number, k: number): Point => {
    const row = grid[Math.min(Math.max(i, 0), grid.length - 1)]!;
    return row[Math.min(Math.max(k, 0), row.length - 1)]!;
  };
  const sign = isTurned ? -1 : 1;
  const ids = grid.map((row, i) =>
    row.map((point, k) => {
      const [a, b, c, d] = [at(i, k - 1), at(i, k + 1), at(i - 1, k), at(i + 1, k)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
      const v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]] as const;
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
      const long = (Math.hypot(...n) || 1) * sign;
      return shape.vertex(point, [n[0] / long, n[1] / long, n[2] / long]);
    }),
  );
  for (let i = 0; i + 1 < grid.length; i += 1)
    for (let k = 0; k + 1 < grid[0]!.length; k += 1) {
      const [a, b, c, d] = [ids[i]![k]!, ids[i]![k + 1]!, ids[i + 1]![k + 1]!, ids[i + 1]![k]!];
      if (isTurned) shape.triangle(a, c, b).triangle(a, d, c);
      else shape.triangle(a, b, c).triangle(a, c, d);
    }
}

/** Length and width of a skiff, in meters. */
export const SKIFF = { length: 4.5, width: 1.5 };
export const SKIFF_VARIANTS = 4;
/** Its keel lies so deep below the water, in meters. */
const KEEL = -0.2;

/** The hull of a skiff. The bow is at +z. */
function skiffHull(shape: Shape, paint: Rgb, fine: boolean): void {
  const [along, around] = fine ? [18, 12] : [7, 6];
  const section = (i: number, inward: number): Point[] => {
    const t = i / along;
    const z = (t - 0.5) * SKIFF.length;
    // Full in the middle, sharp at the bow, and cut off at the stern.
    const half = (SKIFF.width / 2) * Math.min(1, 0.72 + t * 1.1) * Math.sqrt(1 - t ** 3.2);
    const top = KEEL + 0.62 + 0.57 * (t - 0.35) ** 2;
    const low = KEEL + 0.82 * Math.max(0, t - 0.72) ** 1.4;
    return Array.from({ length: around + 1 }, (_, k): Point => {
      const angle = (k / around - 0.5) * Math.PI;
      const wide = Math.sin(angle);
      const x = Math.sign(wide) * Math.abs(wide) ** 0.8 * Math.max(half - inward, 0.004);
      const y = top - (top - low - inward) * Math.max(Math.cos(angle), 0) ** 0.7;
      return [x, y, Math.min(z, SKIFF.length / 2 - inward)];
    });
  };
  const rows = Array.from({ length: along + 1 }, (_, i) => i);
  shape.use({ color: paint, gloss: 0.22 });
  sheet(shape, rows.map((i) => section(i, 0)));
  const stern = section(0, 0);
  shape.face(stern);
  shape.use({ color: toned(BOARD, 1.1), gloss: 0.08 });
  sheet(shape, rows.map((i) => section(i, 0.035)), true);
  shape.face(stern.map(([x, y, z]): Point => [x, y, z + 0.035]).toReversed());
  // A rail runs all around the edge.
  shape.use({ color: toned(BOARD, 0.75), gloss: 0.1 });
  for (const side of [0, around])
    shape.cord(rows.map((i) => section(i, 0.012)[side]!), 0.028, fine ? 6 : 3);
  shape.bar(stern[0]!, stern.at(-1)!, 0.028, fine ? 6 : 3);
}

/** A small boat that lies beside a raft, tied to it on the side of +x. */
export function skiff(variant: number): ObjectModel {
  const build = (fine: boolean): ObjectMesh => {
    const random = new RandomStream('skiff', variant);
    const shape = new Shape();
    skiffHull(shape, variant === 0 ? toned(PALE, 0.72) : PAINTS[(variant - 1) % 3]!, fine);
    shape.use({ color: BOARD, gloss: 0.08 });
    for (const z of [-1.5, -0.25, 0.95])
      shape.box([0, KEEL + 0.38, z], [z > 0.5 ? 1.1 : 1.36, 0.035, 0.26], 0);
    if (!fine) return shape.build();
    // Two oars lie over the seats, a bucket stands between them, and a net fills the bow.
    for (const side of [-1, 1]) {
      const x = side * 0.26 + random.between(-0.05, 0.05);
      shape.use({ color: toned(BOARD, 1.3), gloss: 0.1 });
      shape.bar([x, KEEL + 0.45, -1.75], [x + side * 0.1, KEEL + 0.47, 0.75], 0.022, 7);
      shape.box([x + side * 0.115, KEEL + 0.455, 1.05], [0.13, 0.022, 0.62], 0);
    }
    shape.use({ color: STEEL, gloss: 0.3 });
    shape.lathe(
      [
        [0.02, 0.02],
        [0.12, 0],
        [0.155, 0.27],
        [0.145, 0.27],
        [0.11, 0.03],
        [0.01, 0.03],
      ],
      16,
      [-0.3, KEEL + 0.06, -0.85],
    );
    heapOfNet(shape, random, [0, KEEL + 0.14, 1.35], 0.36, 0.28);
    // Two ropes lead up to the edge of the deck. Between the waves they hang slack.
    shape.use({ color: ROPE, gloss: 0.02 });
    shape.cord(hanging([0.1, KEEL + 0.8, 2.05], [1.4, 2.3, 1.45], 0.3, 14), 0.016, 6);
    shape.cord(hanging([0.5, KEEL + 0.68, -2.15], [1.4, 2.3, -1.3], 0.26, 12), 0.016, 6);
    return shape.build();
  };
  return withLevels(build, { width: SKIFF.width, depth: SKIFF.length, height: 0.7 });
}

/** A net in a heap: a dark mound with cords and floats on it. */
function heapOfNet(
  shape: Shape,
  random: RandomStream,
  [x, y, z]: Point,
  radius: number,
  height: number,
): void {
  const phase = random.uniform() * 6;
  const at = (share: number, angle: number, out = 0): Point => {
    const r = radius * share * (1 + 0.16 * Math.sin(3 * angle + phase) + 0.07 * Math.sin(7 * angle));
    const h = height * (1 - share ** 2.4) * (1 + 0.15 * Math.sin(2 * angle + phase * 2));
    return [x + Math.sin(angle) * r, y + h + out, z + Math.cos(angle) * r];
  };
  shape.use({ color: [0.075, 0.085, 0.07], gloss: 0.02 });
  sheet(
    shape,
    Array.from({ length: 7 }, (_, i) =>
      Array.from({ length: 21 }, (_, k) => at((6 - i) / 6, (k / 20) * Math.PI * 2)),
    ),
  );
  for (let i = 0; i < 16; i += 1) {
    const from = random.uniform() * 6.28;
    const turn = random.between(1.2, 3.4);
    const [a, b] = [random.between(0.15, 0.95), random.between(0.3, 1)];
    const color: Rgb = i % 3 === 0 ? ROPE : [0.13, 0.15, 0.12];
    shape.use({ color: toned(color, random.between(0.7, 1)), gloss: 0.02 });
    shape.cord(
      Array.from({ length: 11 }, (_, k) => at(a + ((b - a) * k) / 10, from + (turn * k) / 10, 0.012)),
      0.009,
      4,
    );
  }
  for (let i = 0; i < 6; i += 1) {
    const r = 0.055 * Math.min(1, radius / 0.6 + 0.3);
    shape.use({ color: toned(PAINTS[i === 0 ? 2 : 0]!, random.between(0.7, 1.1)), gloss: 0.2 });
    shape.lathe(
      [-1, -0.7, 0, 0.7, 1].map((t) => [Math.max(r * Math.sqrt(1 - t * t), 0.002), r * t] as const),
      9,
      at(random.between(0.2, 0.95), random.uniform() * 6.28, 0.03),
    );
  }
}

export const RACK_VARIANTS = 3;

/**
 * Weed from the sea hangs to dry between two trestles, beside the beds and the homes. A heap of net
 * lies at one end, because the same people bring both.
 */
export function weedRack(variant: number): ObjectModel {
  const build = (fine: boolean): ObjectMesh => {
    const random = new RandomStream('weed rack', variant);
    const shape = new Shape();
    const [long, high] = [3.8, 1.9];
    const sides = fine ? 7 : 4;
    shape.use({ color: toned(BOARD, 0.95), gloss: 0.08 });
    for (const x of [-long / 2, long / 2]) {
      for (const side of [-1, 1])
        shape.bar([x, 0, side * 0.6], [x, high, side * 0.05], 0.035, sides);
      shape.bar([x, 0.6, -0.42], [x, 0.6, 0.42], 0.025, sides);
    }
    const lines: [number, number][] = [
      [high - 0.03, 0],
      [high - 0.62, 0.21],
      [high - 0.62, -0.21],
    ];
    for (const [y, z] of lines) {
      shape.use({ color: toned(BOARD, 1.1), gloss: 0.08 });
      shape.bar([-long / 2 - 0.15, y, z], [long / 2 + 0.15, y, z], 0.026, sides);
      // From one end, somebody has begun to take it down.
      const bare = -long / 2 + 0.15 + (z === 0 ? 0.7 * variant : 0.25 * variant);
      for (let x = bare; x < long / 2 - 0.1; x += random.between(0.06, 0.13)) {
        const drop = random.between(0.42, z === 0 ? 0.58 : 1.05);
        const lean = random.between(-0.03, 0.03);
        const wide = random.between(0.022, 0.045);
        const curl = random.uniform() * 6;
        shape.use({ color: toned(WEED, random.between(0.7, 1.9)), gloss: 0.18 });
        const parts = fine ? 5 : 2;
        const strand = Array.from({ length: parts + 1 }, (_, i) => {
          const t = i / parts;
          const cx = x + lean * t + 0.012 * Math.sin(curl + 5 * t);
          const turn = curl + 1.6 * t;
          const half = wide * (1 - 0.5 * t) * (1 + 0.3 * Math.sin(9 * t + curl));
          return [-1, 1].map((side): Point => [
            cx + side * half * Math.cos(turn),
            y + 0.02 - drop * t,
            z + 0.03 + side * half * Math.sin(turn),
          ]);
        });
        sheet(shape, strand);
        sheet(shape, strand, true);
      }
    }
    if (fine) heapOfNet(shape, random, [long / 2 + 0.95, 0, 0.1], 0.6, 0.34);
    return shape.build();
  };
  return withLevels(build, { width: 5, depth: 1.3, height: 1.95 });
}

/** Height of the light of a lamp above the deck, in meters. */
const LAMP_HEIGHT = 2.35;

/** A lamp on a bent pole beside a bridge. It shines onto the bridge ahead and the deck behind. */
export function deckLamp(): ObjectModel {
  const [reach, y] = [0.36, LAMP_HEIGHT];
  const build = (fine: boolean): ObjectMesh => {
    const shape = new Shape();
    shape.use({ color: toned(PALE, 0.7), gloss: 0.28 });
    shape.box([0, 0, 0], [0.24, 0.03, 0.24], 0);
    const pole: Point[] = [
      [0, 0, 0],
      [0, 2.25, 0],
      [0.03, 2.5, 0],
      [0.13, 2.65, 0],
      [0.27, 2.68, 0],
      [reach, 2.6, 0],
    ];
    shape.cord(pole, 0.03, fine ? 9 : 4);
    shape.use({ color: toned(STEEL, 0.9), gloss: 0.3 });
    shape.lathe(
      [
        [0.2, 0.09],
        [0.19, 0.12],
        [0.05, 0.24],
        [0.02, 0.27],
      ],
      fine ? 18 : 7,
      [reach, y, 0],
    );
    shape.use({ color: [1, 0.72, 0.38], gloss: 0.5, finish: FINISH.lamp, slot: 0 });
    shape.lathe(
      [
        [0.005, -0.1],
        [0.06, -0.085],
        [0.085, -0.02],
        [0.08, 0.06],
        [0.05, 0.13],
      ],
      fine ? 14 : 6,
      [reach, y, 0],
    );
    return shape.build();
  };
  const levels = [
    { error: 0, mesh: build(true), request: () => {} },
    { error: 0.05, mesh: build(false), request: () => {} },
  ];
  // What the picture takes for a window is the size of its glow, one for each way it shines.
  const glow = { lamp: [reach, y, 0], center: [reach, y, 0], width: 1.3, height: 1.3 } as const;
  const plain = modelOf({
    width: 0.6,
    depth: 0.4,
    height: 2.7,
    mesh: levels[0]!.mesh,
    windows: [
      { ...glow, heading: 0 },
      { ...glow, heading: Math.PI },
    ],
  });
  return { ...plain, levels };
}

/** Height of the light on a buoy above the water, in meters. */
const BUOY_LIGHT = 3.05;

/**
 * A buoy over a raft that went down, so that no skiff runs into what still hangs there. The origin
 * is the still water.
 */
export function wreckBuoy(): ObjectModel {
  const y = BUOY_LIGHT;
  const build = (fine: boolean): ObjectMesh => {
    const shape = new Shape();
    const around = fine ? 28 : 10;
    const thin = fine ? 7 : 4;
    // Weed grows where the water always reaches, and above it the paint has faded.
    shape.use({ color: toned(WEED, 1.4), gloss: 0.3 });
    shape.lathe(
      [
        [0.2, -1.1],
        [0.62, -0.62],
        [0.92, -0.12],
        [0.945, 0.14],
      ],
      around,
    );
    shape.use({ color: toned(PAINTS[0]!, 0.9), gloss: 0.2 });
    shape.lathe(
      [
        [0.945, 0.14],
        [0.95, 0.34],
        [0.9, 0.44],
        [0.3, 0.62],
        [0.02, 0.64],
      ],
      around,
    );
    shape.use({ color: toned(STEEL, 0.9), gloss: 0.26 });
    const ring = (radius: number, high: number, thick: number): void => {
      const count = fine ? 18 : 6;
      shape.cord(
        Array.from({ length: count + 1 }, (_, i): Point => {
          const angle = (i / count) * Math.PI * 2;
          return [Math.sin(angle) * radius, high, Math.cos(angle) * radius];
        }),
        thick,
        thin,
      );
    };
    ring(0.96, 0.36, 0.035);
    for (let i = 0; i < 4; i += 1) {
      const angle = (i * Math.PI) / 2 + 0.4;
      const [s, c] = [Math.sin(angle), Math.cos(angle)];
      shape.bar([s * 0.66, 0.5, c * 0.66], [s * 0.16, y + 0.2, c * 0.16], 0.03, thin);
    }
    ring(0.4, 1.75, 0.022);
    shape.lathe(
      [
        [0.24, y + 0.16],
        [0.23, y + 0.2],
        [0.05, y + 0.34],
        [0.02, y + 0.42],
      ],
      around,
    );
    shape.lathe(
      [
        [0.02, y - 0.2],
        [0.17, y - 0.2],
        [0.17, y - 0.16],
        [0.02, y - 0.15],
      ],
      around,
    );
    shape.use({ color: [1, 0.72, 0.38], gloss: 0.5, finish: FINISH.lamp, slot: 0 });
    shape.lathe(
      [
        [0.09, y - 0.15],
        [0.115, y - 0.05],
        [0.115, y + 0.08],
        [0.09, y + 0.16],
      ],
      fine ? 14 : 6,
    );
    return shape.build();
  };
  const levels = [
    { error: 0, mesh: build(true), request: () => {} },
    { error: 0.05, mesh: build(false), request: () => {} },
  ];
  const glow = { lamp: [0, y, 0], center: [0, y, 0], width: 1.5, height: 1.5 } as const;
  const plain = modelOf({
    width: 2,
    depth: 2,
    height: y + 0.42,
    mesh: levels[0]!.mesh,
    windows: [
      { ...glow, heading: 0 },
      { ...glow, heading: Math.PI },
    ],
  });
  return { ...plain, levels };
}

export const FLOTSAM_VARIANTS = 4;

/**
 * What is left on the water where a raft went down: a drum, a crate, boards, or a piece of wall. The
 * origin is the still water, and each piece lies as deep in it as its weight makes it.
 */
export function flotsam(variant: number): ObjectModel {
  const build = (fine: boolean): ObjectMesh => {
    const random = new RandomStream('flotsam', variant);
    const shape = new Shape();
    const thin = fine ? 6 : 4;
    /** A board that lies in the water, with one end a little deeper than the other. */
    const board = (x: number, z: number, turn: number, half: number, wide: number, dips: number) => {
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const at = (along: number, across: number, up: number): Point => [
        x + along * s + across * c,
        up + (dips * along) / half,
        z + along * c - across * s,
      ];
      const [low, high] = [-0.06, 0.012];
      const rim = [
        [-half, -wide],
        [half, -wide],
        [half * 0.94, wide],
        [-half, wide],
      ] as const;
      shape.face(rim.map(([a, b]) => at(a, b, high)).reverse());
      shape.face(rim.map(([a, b]) => at(a, b, low)));
      rim.forEach(([a, b], i) => {
        const [d, e] = rim[(i + 1) % 4]!;
        shape.face([at(a, b, low), at(a, b, high), at(d, e, high), at(d, e, low)]);
      });
    };
    if (variant % 4 === 0) {
      // A drum with some air in it lies on its side. Its ribs and lids show above the water.
      const along = (t: number): Point => [0.44 * t, -0.17 + 0.08 * t, 0.06 * t];
      shape.use({ color: toned(STEEL, 1.15), gloss: 0.26 });
      shape.bar(along(-1), along(1), 0.285, fine ? 22 : 8);
      // Its paint has held between the ribs, where nothing rubs.
      shape.use({ color: toned(PAINTS[1]!, 0.95), gloss: 0.3 });
      for (const t of [-0.65, 0, 0.66])
        shape.bar(along(t - 0.24), along(t + 0.24), 0.288, fine ? 22 : 8);
      shape.use({ color: toned(STEEL, 1.4), gloss: 0.3 });
      for (const t of [-0.97, -0.34, 0.34, 0.97])
        shape.bar(along(t - 0.03), along(t + 0.03), 0.3, fine ? 22 : 8);
      shape.use({ color: ROPE, gloss: 0.02 });
      shape.cord(hanging([0.44, 0, 0.1], [1.5, -0.03, 0.7], 0.02, 12), 0.014, thin);
    } else if (variant % 4 === 1) {
      shape.use({ color: toned(BOARD, 1.5), gloss: 0.06 });
      shape.box([0, -0.09, 0], [0.78, 0.46, 0.58], fine ? 0.02 : 0);
      shape.use({ color: toned(BOARD, 1.1), gloss: 0.06 });
      for (const x of [-0.34, 0.34]) shape.box([x, -0.09, 0], [0.09, 0.5, 0.62], 0);
      board(0.9, 0.5, 1.9, 0.42, 0.29, 0.03);
    } else if (variant % 4 === 2) {
      for (let i = 0; i < 4; i += 1) {
        shape.use({ color: toned(BOARD, random.between(0.8, 1.6)), gloss: 0.12 });
        const turn = 0.5 * random.normal();
        const [x, z] = [0.5 * (i - 1.5) + random.between(-0.1, 0.1), random.between(-0.5, 0.5)];
        board(x, z, turn, random.between(0.8, 1.7), 0.1, random.between(-0.05, 0.05));
      }
      shape.use({ color: ROPE, gloss: 0.02 });
      shape.cord(hanging([-0.7, 0.05, 0.1], [0.8, 0.05, 0.3], 0.02, 10), 0.014, thin);
    } else {
      // Walls are light, because air in them keeps the homes warm. So they float highest.
      shape.use({ color: toned(PALE, 1.15), gloss: 0.16 });
      shape.box([0, 0.03, 0], [1.9, 0.16, 1.2], fine ? 0.03 : 0);
      shape.use({ color: toned(STEEL, 0.9), gloss: 0.26 });
      shape.bar([-0.95, 0.03, -0.62], [0.95, 0.05, -0.62], 0.04, thin);
      shape.bar([0.98, 0.04, -0.6], [1.03, 0.02, 0.75], 0.035, thin);
    }
    return shape.build();
  };
  return withLevels(build, { width: 2, depth: 2, height: 0.35 });
}

/** A plain fender at the edge of a deck, until the things that people keep there are designed. */
export function raftEdge(): ObjectModel {
  const build = (fine: boolean): ObjectMesh => {
    const shape = new Shape();
    shape.use({ color: toned(ROPE, 0.5), gloss: 0.05 });
    shape.bar([0, -1.6, 0.3], [0, -0.6, 0.3], 0.27, fine ? 14 : 6);
    shape.use({ color: ROPE, gloss: 0.02 });
    shape.cord([[0, -0.6, 0.3], [0, 0.11, 0.02]], 0.016, fine ? 6 : 3);
    return shape.build();
  };
  return withLevels(build, { width: 0.6, depth: 1.2, height: 0.1 });
}

/**
 * One length of a floating bar that breaks the waves before they reach a raft: two pipes that hold a
 * row of slats. Its origin is the still water below its middle, and +z faces the open sea.
 */
export function breakwater(): ObjectModel {
  const long = 8;
  const build = (fine: boolean): ObjectMesh => {
    const shape = new Shape();
    shape.use({ color: toned(PALE, 0.6), gloss: 0.25 });
    for (const z of [-1, 1])
      shape.bar([-long / 2 + 0.1, 0.05, z], [long / 2 - 0.1, 0.05, z], 0.4, fine ? 16 : 6);
    shape.use({ color: BOARD, gloss: 0.08 });
    for (let x = -3.6; x < 3.7; x += 0.6) shape.box([x, 0.35, 0], [0.3, 0.09, 2.5], fine ? 0.02 : 0);
    return shape.build();
  };
  return withLevels(build, { width: long, depth: 2.8, height: 0.5 });
}

function withLevels(
  build: (fine: boolean) => ObjectMesh,
  size: { width: number; depth: number; height: number },
): ObjectModel {
  const levels = [
    { error: 0, mesh: build(true), request: () => {} },
    { error: 0.03, mesh: build(false), request: () => {} },
  ];
  return { ...modelOf({ ...size, mesh: levels[0]!.mesh, windows: [] }), levels };
}
