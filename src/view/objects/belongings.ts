/**
 * What people have in the room behind their large window. Stand-ins, not final objects.
 *
 * A room tells who lives there: things from their work, a table for a family,
 * food on the shelf or none, and a plant that somebody waters or not. It shares
 * the origin of its house, and the lamp of that house lights it.
 */

import type { Occupation } from '../../core/colony/types.ts';
import type { Rgb } from '../look.ts';
import { FINISH, type ObjectModel, type Stand } from './model.ts';
import { Shape, type Paint, type Point } from './shape.ts';

const WOOD: Rgb = [0.3, 0.16, 0.075];
const DARK: Rgb = [0.05, 0.052, 0.06];
const METAL: Rgb = [0.36, 0.37, 0.38];
const CREAM: Rgb = [0.7, 0.66, 0.56];
const RED: Rgb = [0.42, 0.1, 0.045];
const BLUE: Rgb = [0.07, 0.15, 0.24];
const YELLOW: Rgb = [0.55, 0.36, 0.08];
const GREEN: Rgb = [0.1, 0.23, 0.08];
const CLAY: Rgb = [0.36, 0.105, 0.04];

/** Whose room it is. `null` stands for children and anyone without a trade. */
export const TRADES: readonly (Occupation | null)[] = [
  null,
  'engineer',
  'grower',
  'medic',
  'builder',
  'miner',
  'teacher',
];
/** A bench below the window, a table for a family, or a corner to rest in. */
export const LAYOUTS = ['bench', 'table', 'corner'] as const;
/** How the household is doing: well, short of things, or with nothing left. */
export const FORTUNES = ['well', 'short', 'empty'] as const;

export interface Room {
  trade: Occupation | null;
  layout: (typeof LAYOUTS)[number];
  fortune: (typeof FORTUNES)[number];
  /** Whether the house is built the other way around. */
  mirrored: boolean;
}

export const ROOM_VARIANTS = TRADES.length * LAYOUTS.length * FORTUNES.length * 2;

export function roomVariant(room: Room): number {
  const { trade, layout, fortune, mirrored } = room;
  return (
    TRADES.indexOf(trade) +
    TRADES.length *
      (LAYOUTS.indexOf(layout) +
        LAYOUTS.length * (FORTUNES.indexOf(fortune) + FORTUNES.length * (mirrored ? 1 : 0)))
  );
}

function roomOf(variant: number): Room {
  const trade = TRADES[variant % TRADES.length]!;
  let rest = Math.floor(variant / TRADES.length);
  const layout = LAYOUTS[rest % LAYOUTS.length]!;
  rest = Math.floor(rest / LAYOUTS.length);
  const fortune = FORTUNES[rest % FORTUNES.length]!;
  return { trade, layout, fortune, mirrored: Math.floor(rest / FORTUNES.length) === 1 };
}

/** The house that these things belong to. See `house` in `stand-ins.ts`. */
const FLOOR = 0.42;
const NEAR = 4.95;
const WINDOW_X = -0.85;

/** Things in a room, placed by the distance to the right, above the floor, and behind the glass. */
class Interior {
  readonly shape = new Shape();
  readonly mirror: 1 | -1;

  constructor(mirrored: boolean) {
    this.mirror = mirrored ? -1 : 1;
  }

  at([u, y, w]: Point): Point {
    return [(WINDOW_X + u) * this.mirror, FLOOR + y, NEAR - w];
  }

  use(color: Rgb, more: Partial<Paint> = {}): this {
    this.shape.use({ color, finish: FINISH.room, slot: 0, gloss: 0.06, ...more });
    return this;
  }

  box(center: Point, size: Point, bevel = 0.012): this {
    this.shape.box(this.at(center), size, bevel);
    return this;
  }

  bar(from: Point, to: Point, radius: number, segments = 8, end = radius): this {
    this.shape.bar(this.at(from), this.at(to), radius, segments, end);
    return this;
  }

  ball(center: Point, radii: number | Point, segments = 14): this {
    this.shape.ball(this.at(center), radii, segments);
    return this;
  }

  lathe(profile: readonly (readonly [number, number])[], center: Point, segments = 16): this {
    this.shape.lathe(profile, segments, this.at(center));
    return this;
  }
}

function addPlant(room: Interior, [u, y, w]: Point, fortune: Room['fortune'], size = 1): void {
  room.use(CLAY, { gloss: 0.1 }).lathe(
    [
      [0.001, 0],
      [0.13, 0],
      [0.175, 0.24],
      [0.195, 0.24],
      [0.195, 0.29],
      [0.16, 0.29],
      [0.15, 0.25],
      [0.001, 0.25],
    ].map(([r, h]) => [r! * size, h! * size] as const),
    [u, y, w],
    18,
  );
  const { shape } = room;
  const [x, base, z] = room.at([u, y, w]);
  // A thirsty plant hangs its leaves, and a dead one keeps only a few.
  const droop = { well: 0, short: 0.6, empty: 1 }[fortune];
  const leaves = { well: 11, short: 9, empty: 4 }[fortune];
  const tones: Record<Room['fortune'], [Rgb, Rgb]> = {
    well: [
      [0.12, 0.27, 0.075],
      [0.075, 0.2, 0.065],
    ],
    short: [
      [0.24, 0.24, 0.07],
      [0.15, 0.19, 0.06],
    ],
    empty: [
      [0.2, 0.12, 0.05],
      [0.15, 0.09, 0.045],
    ],
  };
  for (let i = 0; i < leaves; i += 1) {
    const angle = i * 2.4;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const lean = (0.16 + 0.05 * (i % 4)) * (1 + 0.5 * droop) * size;
    const tall = (0.42 + 0.075 * ((i * 5) % 8)) * (1 - 0.42 * droop) * size;
    const tip: Point = [x + cos * lean * 1.3, base + 0.27 * size + tall, z + sin * lean];
    shape
      .use({ color: tones[fortune][1], finish: FINISH.room, slot: 0, gloss: 0.1 })
      .bar([x + cos * 0.03, base + 0.24 * size, z + sin * 0.03], tip, 0.011, 6, 0.007);
    // A leaf bends over at the end of its stem.
    const side: Point = [-sin, 0, cos];
    const reach = (0.3 + 0.03 * (i % 3)) * (1 - 0.45 * droop) * size;
    shape.use({
      color: tones[fortune][i % 3 === 0 ? 0 : 1],
      finish: FINISH.room,
      slot: 0,
      gloss: 0.1,
    });
    let left: Point = tip;
    let right: Point = tip;
    const segments = 6;
    for (let k = 1; k <= segments; k += 1) {
      const t = k / segments;
      const wide = Math.sin(Math.PI * Math.pow(t, 0.75)) * 0.085 * (1 - 0.45 * droop) * size;
      const drop = (0.1 * Math.sin(t * 2.1) - (0.24 + 0.34 * droop) * t * t) * size;
      const center: Point = [tip[0] + cos * t * reach, tip[1] + drop, tip[2] + sin * t * reach];
      const l: Point = [
        center[0] + side[0] * wide,
        center[1] + wide * 0.35,
        center[2] + side[2] * wide,
      ];
      const r: Point = [
        center[0] - side[0] * wide,
        center[1] + wide * 0.35,
        center[2] - side[2] * wide,
      ];
      shape.face([left, right, r, l]).face([l, r, right, left]);
      left = l;
      right = r;
    }
  }
}

/** A shelf with the food that is left on one side, and books on the other. */
function addShelf(room: Interior, u: number, y: number, fortune: Room['fortune']): void {
  const w = 2.93;
  room.use(WOOD).box([u, y, w], [1.7, 0.045, 0.3]);
  const jars = { well: 6, short: 2, empty: 0 }[fortune];
  const food: Rgb[] = [YELLOW, [0.45, 0.17, 0.06], [0.24, 0.3, 0.1], [0.55, 0.45, 0.25]];
  for (let i = 0; i < jars; i += 1) {
    const at: Point = [u - 0.72 + i * 0.135, y + 0.045, w - 0.02];
    const tall = i % 3 === 1 ? 0.25 : 0.19;
    room.use(food[i % food.length]!, { gloss: 0.5 }).lathe(
      [
        [0.001, 0],
        [0.052, 0],
        [0.055, 0.02],
        [0.055, tall - 0.04],
        [0.04, tall - 0.02],
      ],
      at,
      12,
    );
    room.use(CREAM).lathe(
      [
        [0.045, tall - 0.025],
        [0.045, tall],
        [0.001, tall],
      ],
      at,
      12,
    );
  }
  const tones: Rgb[] = [RED, BLUE, YELLOW, CREAM];
  const books = fortune === 'empty' ? 3 : 8;
  for (let i = 0; i < books; i += 1) {
    const tall = 0.21 + 0.035 * ((i * 5) % 4);
    room.use(tones[(i * 3 + (i >> 1)) % 4]!);
    room.box([u + 0.72 - i * 0.075, y + 0.045, w - 0.01], [0.055, tall, 0.2], 0.006);
  }
}

/** Things from somebody's work on the back wall, about one meter wide. */
function addWallPiece(room: Interior, trade: Occupation | null, u: number, y: number): void {
  const w = 3.06;
  const sheet = (du: number, dy: number, wide: number, high: number, color: Rgb): void => {
    room.use(color).box([u + du, y + dy, w], [wide, high, 0.015], 0.003);
  };
  if (trade === 'engineer') {
    room.use([0.16, 0.17, 0.18]).box([u, y, w], [1.05, 0.72, 0.04]);
    const tools = [0.44, 0.34, 0.5, 0.28, 0.4];
    tools.forEach((long, i) => {
      const du = -0.4 + i * 0.2;
      room.use(METAL, { gloss: 0.5 }).bar([u + du, y + 0.62, w - 0.06], [u + du, y + 0.62 - long * 0.6, w - 0.06], 0.016);
      room.use([0.5, 0.16, 0.04]).bar([u + du, y + 0.62 - long * 0.6, w - 0.06], [u + du, y + 0.62 - long, w - 0.06], 0.026);
      if (i % 2 === 0) room.use(METAL, { gloss: 0.5 }).ball([u + du, y + 0.63, w - 0.06], [0.05, 0.035, 0.02], 10);
    });
  } else if (trade === 'grower') {
    for (const dy of [0, 0.46]) {
      room.use(CREAM).box([u, y + dy, w - 0.1], [1.1, 0.07, 0.24]);
      for (let i = 0; i < 9; i += 1) {
        const du = -0.48 + i * 0.12;
        const tall = 0.1 + 0.03 * ((i * 7) % 4);
        room.use(i % 2 === 0 ? [0.14, 0.3, 0.08] : GREEN);
        room.bar([u + du, y + dy + 0.06, w - 0.1], [u + du, y + dy + 0.06 + tall, w - 0.1], 0.01, 5);
        room.ball([u + du, y + dy + 0.08 + tall, w - 0.1], [0.052, 0.035, 0.05], 8);
      }
      room
        .use([0.95, 0.42, 0.62], { finish: FINISH.lamp })
        .box([u, y + dy + 0.36, w - 0.1], [1.0, 0.025, 0.05], 0.004);
    }
  } else if (trade === 'medic') {
    room.use([0.72, 0.74, 0.72], { gloss: 0.3 }).box([u, y, w - 0.08], [0.95, 0.78, 0.2], 0.02);
    room.use([0.12, 0.13, 0.14]).box([u, y + 0.06, w - 0.17], [0.83, 0.66, 0.03], 0.004);
    for (const [row, dy] of [0.08, 0.4].entries()) {
      room.use([0.72, 0.74, 0.72]).box([u, y + dy - 0.02, w - 0.2], [0.83, 0.02, 0.1], 0.004);
      for (let i = 0; i < 6; i += 1) {
        const color = [[0.1, 0.32, 0.3], [0.5, 0.2, 0.07], CREAM][(i + row) % 3] as Rgb;
        const tall = 0.13 + 0.04 * ((i * 3 + row) % 3);
        room.use(color, { gloss: 0.6 });
        room.bar([u - 0.33 + i * 0.13, y + dy, w - 0.21], [u - 0.33 + i * 0.13, y + dy + tall, w - 0.21], 0.036, 10, 0.03);
      }
    }
  } else if (trade === 'builder') {
    sheet(-0.16, 0.02, 0.78, 0.6, [0.1, 0.2, 0.33]);
    const line = (a: [number, number], b: [number, number]): void => {
      room.use([0.62, 0.7, 0.76]).bar([u - 0.16 + a[0], y + 0.12 + a[1], w - 0.02], [u - 0.16 + b[0], y + 0.12 + b[1], w - 0.02], 0.007, 4);
    };
    let before: [number, number] = [-0.28, 0];
    for (let i = 1; i <= 8; i += 1) {
      const a = Math.PI * (1 - i / 8);
      const next: [number, number] = [Math.cos(a) * 0.28, Math.sin(a) * 0.32];
      line(before, next);
      before = next;
    }
    line([-0.33, 0], [0.33, 0]);
    line([-0.08, 0], [-0.08, 0.17]);
    line([0.06, 0], [0.06, 0.17]);
    line([-0.08, 0.17], [0.06, 0.17]);
    sheet(0.46, 0.2, 0.32, 0.42, CREAM);
    room.use(YELLOW, { gloss: 0.4 }).ball([u + 0.46, y - 0.02, w - 0.14], [0.17, 0.12, 0.15], 14);
  } else if (trade === 'miner') {
    room.use(WOOD).bar([u - 0.42, y + 0.05, w - 0.05], [u + 0.36, y + 0.66, w - 0.05], 0.022);
    room.use(METAL, { gloss: 0.5 });
    room.bar([u + 0.18, y + 0.78, w - 0.05], [u + 0.36, y + 0.66, w - 0.05], 0.012, 8, 0.034);
    room.bar([u + 0.36, y + 0.66, w - 0.05], [u + 0.47, y + 0.42, w - 0.05], 0.034, 8, 0.01);
    room.use(YELLOW, { gloss: 0.4 }).ball([u - 0.24, y + 0.6, w - 0.14], [0.19, 0.15, 0.16], 14);
    room.use([1, 0.92, 0.78], { finish: FINISH.lamp }).ball([u - 0.24, y + 0.62, w - 0.3], [0.05, 0.05, 0.02], 10);
  } else if (trade === 'teacher') {
    sheet(-0.02, 0.02, 1.1, 0.68, [0.055, 0.13, 0.105]);
    for (const [i, long] of [0.62, 0.44, 0.7].entries()) {
      const top = y + 0.56 - i * 0.16;
      room.use(CREAM).bar([u - 0.46, top, w - 0.03], [u - 0.46 + long, top, w - 0.03], 0.012, 4);
    }
    room.use([0.6, 0.34, 0.12]).ball([u + 0.34, y + 0.5, w - 0.03], [0.09, 0.09, 0.012], 14);
  } else {
    // What children draw: a house, a sun, a ship, and somebody they know.
    sheet(-0.36, 0.3, 0.36, 0.3, CREAM);
    sheet(0.08, 0.36, 0.34, 0.28, [0.6, 0.68, 0.7]);
    sheet(-0.12, -0.02, 0.36, 0.28, [0.72, 0.62, 0.36]);
    sheet(0.38, 0.0, 0.3, 0.32, CREAM);
    room.use(RED).ball([u - 0.36, y + 0.43, w - 0.02], [0.09, 0.07, 0.008], 10);
    room.use(YELLOW).ball([u + 0.12, y + 0.52, w - 0.02], [0.07, 0.07, 0.008], 12);
    room.use(BLUE).box([u - 0.12, y + 0.04, w - 0.015], [0.09, 0.17, 0.012], 0.002);
    room.use(GREEN).ball([u + 0.38, y + 0.16, w - 0.02], [0.06, 0.1, 0.008], 10);
  }
}

/** A smaller thing from somebody's work, for a table, a bench, or a shelf. */
function addDeskPiece(room: Interior, trade: Occupation | null, [u, y, w]: Point): void {
  if (trade === 'engineer') {
    room.use(METAL, { gloss: 0.5 }).bar([u - 0.16, y + 0.12, w], [u + 0.08, y + 0.12, w], 0.11, 14);
    room.use([0.5, 0.16, 0.04]).bar([u + 0.08, y + 0.12, w], [u + 0.13, y + 0.12, w], 0.125, 14);
    room.use(METAL, { gloss: 0.5 }).bar([u + 0.13, y + 0.12, w], [u + 0.27, y + 0.12, w], 0.025);
    room.use(DARK).box([u - 0.04, y, w], [0.3, 0.03, 0.2], 0.006);
  } else if (trade === 'grower') {
    room.use(CREAM).box([u, y, w], [0.5, 0.07, 0.26]);
    for (let i = 0; i < 8; i += 1) {
      const at: Point = [u - 0.19 + (i % 4) * 0.125, y + 0.06, w - 0.06 + (i >> 2) * 0.12];
      const tall = 0.09 + 0.03 * ((i * 5) % 3);
      room.use([0.15, 0.32, 0.08]);
      room.bar(at, [at[0], at[1] + tall, at[2]], 0.008, 5).ball([at[0], at[1] + tall, at[2]], [0.05, 0.025, 0.045], 8);
    }
  } else if (trade === 'medic') {
    room.use(DARK).box([u, y, w], [0.2, 0.035, 0.26], 0.01);
    room.use([0.74, 0.74, 0.7], { gloss: 0.4 });
    room.bar([u + 0.07, y + 0.03, w + 0.06], [u + 0.07, y + 0.3, w + 0.06], 0.022);
    room.bar([u + 0.07, y + 0.3, w + 0.06], [u, y + 0.34, w + 0.02], 0.02);
    room.use(DARK, { gloss: 0.5 }).bar([u + 0.05, y + 0.14, w], [u - 0.06, y + 0.43, w], 0.03, 12, 0.024);
    room.use(METAL).box([u + 0.02, y + 0.11, w], [0.15, 0.015, 0.13], 0.003);
  } else if (trade === 'builder') {
    // A model of the house that the visitor stands in front of.
    room.use(WOOD).box([u, y, w], [0.5, 0.025, 0.36], 0.005);
    room.use(CREAM);
    const [x, base, z] = room.at([u, y + 0.025, w]);
    room.shape.at(x, base, z).vault(0.34, 0.19, 0.3, 0.02, 14).at(0, 0, 0);
    room.use(BLUE).box([u, y + 0.025, w], [0.27, 0.11, 0.2], 0.004);
  } else if (trade === 'miner') {
    room.use([0.4, 0.2, 0.11]).ball([u - 0.17, y + 0.08, w], [0.11, 0.09, 0.1], 7);
    room.use([0.14, 0.34, 0.34], { gloss: 0.8 });
    room.bar([u + 0.04, y, w], [u + 0.0, y + 0.29, w], 0.045, 6, 0.006);
    room.bar([u + 0.08, y, w + 0.03], [u + 0.15, y + 0.2, w + 0.03], 0.036, 6, 0.005);
    room.use([0.23, 0.21, 0.2]).ball([u + 0.24, y + 0.055, w - 0.04], [0.09, 0.065, 0.07], 6);
  } else if (trade === 'teacher') {
    room.use(WOOD).bar([u, y, w], [u, y + 0.07, w], 0.08, 12, 0.03);
    room.use([0.1, 0.25, 0.35], { gloss: 0.4 }).ball([u, y + 0.21, w], 0.145, 18);
    room.use([0.28, 0.27, 0.1]).ball([u + 0.05, y + 0.25, w - 0.075], [0.08, 0.06, 0.05], 10);
    room.use(METAL).bar([u - 0.05, y + 0.38, w], [u + 0.05, y + 0.05, w], 0.007, 5);
  } else {
    const blocks: [number, number, Rgb][] = [
      [-0.12, 0, RED],
      [0.03, 0, YELLOW],
      [-0.05, 0.12, BLUE],
      [-0.03, 0.24, GREEN],
    ];
    for (const [du, dy, color] of blocks) {
      room.use(color).box([u + du, y + dy, w], [0.12, 0.12, 0.12], 0.012);
    }
    room.use(CREAM).bar([u + 0.22, y + 0.04, w], [u + 0.22, y + 0.2, w], 0.04, 10);
    room.use(RED).bar([u + 0.22, y + 0.2, w], [u + 0.22, y + 0.31, w], 0.04, 10, 0.003);
  }
}

function addCup(room: Interior, [u, y, w]: Point, color: Rgb): void {
  room.use(color, { gloss: 0.4 }).bar([u, y, w], [u, y + 0.09, w], 0.036, 10, 0.042);
}

/** Someone in a room: who faces whom depends on the side that the room is built on. */
function stand(room: Interior, at: Point, toward: Point, seated = false): Stand {
  const [x, y, z] = room.at(at);
  const [tx, , tz] = room.at(toward);
  return { at: [x, y, z], heading: Math.atan2(tx - x, tz - z), seated };
}

export function belongings(variant: number): ObjectModel {
  const { trade, layout, fortune, mirrored } = roomOf(variant);
  const room = new Interior(mirrored);
  const full = fortune !== 'empty';
  const stands: Stand[] = [];
  if (layout === 'bench') {
    room.use(WOOD).box([0, 0.56, 0.42], [3.3, 0.06, 0.62], 0.02);
    addPlant(room, [-0.62, 0.62, 0.42], fortune);
    addShelf(room, -0.45, 1.63, fortune);
    addWallPiece(room, trade, 0.98, 1.3);
    if (full) addDeskPiece(room, trade, [0.98, 0.62, 0.5]);
    stands.push(
      stand(room, [0.42, 0, 0.98], [-0.62, 0, 0.42]),
      stand(room, [-0.5, 0, 1.9], [0.2, 0, 0.6]),
      stand(room, [1.15, 0, 1.75], [0.5, 0, 1]),
    );
  } else if (layout === 'table') {
    const top = 0.74;
    room.use(WOOD).box([0, top - 0.05, 1.5], [1.35, 0.05, 0.82], 0.015);
    for (const du of [-0.5, 0.5]) room.use(DARK).bar([du, 0, 1.5], [du, top - 0.05, 1.5], 0.035);
    // Chair backs.
    for (const du of [-1.12, 1.12]) {
      room.use([0.19, 0.1, 0.05]);
      room.box([du, 0.62, 1.52], [0.05, 0.42, 0.44], 0.02).box([du * 0.82, 0.42, 1.52], [0.42, 0.045, 0.44], 0.015);
      room.bar([du, 0, 1.52], [du, 0.64, 1.52], 0.022);
    }
    if (fortune === 'well') {
      room.use([0.6, 0.33, 0.12], { gloss: 0.4 }).lathe(
        [
          [0.001, 0],
          [0.07, 0],
          [0.15, 0.09],
          [0.14, 0.09],
          [0.001, 0.04],
        ],
        [0.02, top, 1.32],
        18,
      );
      for (const [i, color] of ([RED, YELLOW, [0.3, 0.34, 0.08]] as Rgb[]).entries())
        room.use(color).ball([-0.03 + i * 0.055, top + 0.1, 1.3 + (i % 2) * 0.05], 0.05, 10);
    }
    addCup(room, [-0.4, top, 1.3], CREAM);
    addCup(room, [0.44, top, 1.36], [0.15, 0.28, 0.33]);
    if (full) addDeskPiece(room, trade, [0.02, top, 1.68]);
    addShelf(room, 0.55, 1.58, fortune);
    addWallPiece(room, trade, -0.68, 1.06);
    addPlant(room, [1.42, 0.5, 2.62], fortune, 0.9);
    room.use(WOOD).box([1.42, 0, 2.62], [0.44, 0.5, 0.44], 0.015);
    stands.push(
      stand(room, [-0.86, 0, 1.52], [0.3, 0, 1.2], true),
      stand(room, [0.88, 0, 1.55], [-0.3, 0, 1.25], true),
      stand(room, [0.1, 0, 2.35], [0.05, 0, 0]),
    );
  } else {
    // A sofa below a picture, a tall shelf, and a plant that hangs beside the window.
    const cloth: Rgb = trade === 'grower' || trade === 'medic' ? [0.08, 0.17, 0.19] : [0.4, 0.13, 0.06];
    room.use(cloth);
    room.box([-0.45, 0.12, 2.55], [2.1, 0.32, 0.8], 0.07).box([-0.45, 0.4, 2.9], [2.1, 0.48, 0.2], 0.07);
    room.box([0.68, 0.3, 2.55], [0.18, 0.34, 0.8], 0.06);
    room.use(YELLOW).box([-1.1, 0.46, 2.72], [0.4, 0.34, 0.14], 0.06);
    addWallPiece(room, trade, -0.5, 1.12);
    const u = 1.3;
    room.use(WOOD);
    room.box([u, 0, 3.0], [0.86, 2.1, 0.04], 0.01);
    for (const du of [-0.42, 0.42]) room.box([u + du, 0, 2.86], [0.04, 2.1, 0.3], 0.01);
    for (const y of [0.55, 1.03, 1.51, 2.06]) room.box([u, y, 2.86], [0.84, 0.04, 0.3], 0.01);
    const tones: Rgb[] = [RED, BLUE, CREAM, YELLOW, GREEN];
    const rows = { well: [7, 4], short: [5, 2], empty: [3, 0] }[fortune] as [number, number];
    for (let i = 0; i < rows[0]; i += 1) {
      room.use(tones[(i * 2 + 1) % 5]!);
      room.box([u - 0.34 + i * 0.09, 1.55, 2.82], [0.07, 0.24 + 0.05 * ((i * 3) % 4), 0.2], 0.006);
    }
    for (let i = 0; i < rows[1]; i += 1) {
      room.use([YELLOW, [0.45, 0.17, 0.06] as Rgb, CREAM][i % 3]!, { gloss: 0.5 });
      room.bar([u - 0.28 + i * 0.18, 1.07, 2.8], [u - 0.28 + i * 0.18, 1.26, 2.8], 0.06, 12);
    }
    if (full) addDeskPiece(room, trade, [u, 0.59, 2.8]);
    // The pot hangs from the ceiling.
    const hung = 1.3;
    for (const a of [0, 2.1, 4.2])
      room.use(CREAM).bar([-0.72 + Math.cos(a) * 0.12, hung + 0.2, 0.75 + Math.sin(a) * 0.12], [-0.72, 2.4, 0.75], 0.006, 4);
    addPlant(room, [-0.72, hung, 0.75], fortune, 0.68);
    stands.push(
      stand(room, [0.45, 0, 1.15], [-0.5, 0, 0]),
      stand(room, [-0.55, 0.02, 2.4], [-0.4, 0, 0], true),
      stand(room, [0.1, 0.02, 2.4], [-0.3, 0, 1], true),
    );
  }
  return {
    geometry: room.shape.build(),
    width: 0,
    depth: 0,
    height: 2.8,
    windows: [],
    lamp: room.at([0.25, 2.08, 1.95]),
    stands,
  };
}
