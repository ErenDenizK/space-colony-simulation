/**
 * What people move things with: carts, wagons, and tools. All of it is made on the page, as the racks of
 * the yard are, so it costs nothing to bake.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import type { ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/**
 * A low cart with a frame in its middle. A panel leans on each side of it, on edge, as in the yard.
 * It has a bar for two hands at both ends, so nobody ever has to turn it around. Its long side lies
 * along z. All sizes are in meters.
 */
export const CART = {
  width: 1.06,
  length: 2.3,
  /** From its middle to the bars at its ends, and their height. */
  bar: 1.62,
  barHeight: 0.92,
  bed: 0.34,
} as const;
/** Most pieces on one cart, one on each side. */
export const CART_HOLDS = 2;
/** How far from the middle of the cart the foot of a piece stands. */
export const CART_SLOT = 0.24;

const IRON: Rgb = [0.075, 0.09, 0.085];
const RUBBER: Rgb = [0.035, 0.034, 0.033];
const SIGNAL: Rgb = [0.78, 0.17, 0.04];
const WOOD: Rgb = [0.24, 0.18, 0.11];
const PALE: Rgb = [0.55, 0.53, 0.47];

const WHEEL = { radius: 0.27, thick: 0.1, ahead: 0.72 };

/** The cart alone. What lies on it is drawn piece by piece, because people take it off again. */
export function cart(): ObjectModel {
  const random = new RandomStream('cart');
  const shape = new Shape();
  const { width, length, bar, barHeight, bed } = CART;
  const half = width / 2;
  shape.use({ color: IRON, gloss: 0.3 });
  for (const side of [-1, 1]) {
    shape.box([side * (half - 0.2), bed - 0.08, 0], [0.07, 0.08, length], 0.01);
    // The frame that everything leans on.
    shape.bar([side * 0.16, bed, side * 0.8], [side * 0.015, 1.72, side * 0.62], 0.028, 6);
    shape.bar([-side * 0.16, bed, side * 0.8], [-side * 0.015, 1.72, side * 0.62], 0.028, 6);
    // The bar at this end, on two arms.
    for (const arm of [-0.24, 0.24])
      shape.bar([arm, bed - 0.03, side * (length / 2 - 0.1)], [arm, barHeight, side * bar], 0.02, 6);
  }
  shape.bar([0, 1.72, -0.68], [0, 1.72, 0.68], 0.028, 6);
  shape.use({ color: SIGNAL, gloss: 0.2 });
  for (const side of [-1, 1])
    shape.bar([-0.3, barHeight, side * bar], [0.3, barHeight, side * bar], 0.024, 7);
  // Boards lie across.
  for (let i = 0; i < 7; i += 1) {
    const light = random.between(0.8, 1.25);
    shape
      .use({ color: [WOOD[0] * light, WOOD[1] * light, WOOD[2] * light], gloss: 0.1 })
      .box([0, bed - 0.035, (i - 3) * 0.32], [width - 0.16, 0.035, 0.29], 0.006);
  }
  for (const side of [-1, 1])
    for (const along of [-WHEEL.ahead, WHEEL.ahead]) {
      const at = (out: number): Point => [side * out, WHEEL.radius, along];
      shape.use({ color: RUBBER, gloss: 0.12 });
      shape.bar(at(half - WHEEL.thick - 0.12), at(half - 0.12), WHEEL.radius, 14, WHEEL.radius);
      shape.use({ color: PALE, gloss: 0.3 });
      shape.bar(at(half - 0.14), at(half - 0.105), 0.11, 10, 0.1);
    }
  return modelOf({ mesh: shape.build(), width, depth: 2 * bar, height: 1.75, windows: [] });
}

/**
 * The wagon with everything that a scaffold is made of. It waits in the yard, somebody pulls it to a
 * site, and it stands there until the last pole lies on it again. So whatever goes up at a site has
 * come from somewhere. Its long side lies along z, as that of the cart does. In meters.
 */
export const WAGON = {
  width: 1.1,
  length: 2.9,
  /** From its middle to the bars at its ends. Poles reach out over the bed. */
  bar: 2.3,
  bed: 0.42,
  /** Where the poles lie, and the cloth: from the middle to the left. */
  sticks: 0.24,
  rolls: -0.29,
  /** Where the lamp of the site rides, along the wagon. */
  lamp: -1.28,
} as const;
/** Most bars and most rolls of cloth that lie on one. */
export const MOST_STICKS_LYING = 90;
/** Most rolls of cloth on one. */
export const MOST_ROLLS = 30;
/** Bars lie in rows of so many, and so far apart, in meters. */
const LYING = { row: 9, apart: 0.058, rise: 0.05, long: 3.5 };
/** A roll of cloth, in meters, and in how many steps it gets thinner while it is unrolled. */
export const ROLL_LONG = 1.5;
const ROLL_RADIUS = 0.078;
/** So many versions of a roll there are, from a thick one to a thin one. */
export const ROLL_STEPS = 8;
const LINEN: Rgb = [0.4, 0.335, 0.235];

/** The wagon alone. What lies on it is drawn apart, because people take it off. */
export function gearWagon(): ObjectModel {
  const random = new RandomStream('gear wagon');
  const shape = new Shape();
  const { width, length, bar, bed } = WAGON;
  const half = width / 2;
  shape.use({ color: IRON, gloss: 0.3 });
  for (const side of [-1, 1]) {
    shape.box([side * (half - 0.22), bed - 0.1, 0], [0.07, 0.09, length], 0.01);
    for (const arm of [-0.24, 0.24])
      shape.bar(
        [arm, bed - 0.05, side * (length / 2 - 0.1)],
        [arm, CART.barHeight, side * bar],
        0.02,
        6,
      );
    // Stakes at its sides and in its middle hold the load.
    for (const along of [-0.85, 0.85])
      shape.bar([side * (half - 0.03), bed - 0.05, along], [side * (half - 0.03), 1.12, along], 0.022, 6);
  }
  for (const along of [-0.85, 0.85]) shape.bar([-0.035, bed, along], [-0.035, 1.12, along], 0.022, 6);
  shape.use({ color: SIGNAL, gloss: 0.2 });
  for (const side of [-1, 1])
    shape.bar([-0.3, CART.barHeight, side * bar], [0.3, CART.barHeight, side * bar], 0.024, 7);
  for (let i = 0; i < 9; i += 1) {
    const light = random.between(0.8, 1.25);
    shape
      .use({ color: [WOOD[0] * light, WOOD[1] * light, WOOD[2] * light], gloss: 0.1 })
      .box([0, bed - 0.055, (i - 4) * 0.32], [width - 0.04, 0.04, 0.29], 0.006);
  }
  for (const side of [-1, 1])
    for (const along of [-0.95, 0.95]) {
      const at = (out: number): Point => [side * out, WHEEL.radius, along];
      shape.use({ color: RUBBER, gloss: 0.12 });
      shape.bar(at(half - WHEEL.thick - 0.12), at(half - 0.12), WHEEL.radius, 14, WHEEL.radius);
      shape.use({ color: PALE, gloss: 0.3 });
      shape.bar(at(half - 0.14), at(half - 0.105), 0.11, 10, 0.1);
    }
  return modelOf({ mesh: shape.build(), width, depth: 2 * bar, height: 1.12, windows: [] });
}

/** The poles and bars that lie on a wagon. */
export function gearSticks(count: number): ObjectModel {
  const shape = new Shape();
  for (let i = 0; i < count; i += 1) {
    const random = new RandomStream('gear stick', i);
    const row = Math.floor(i / LYING.row);
    // Each row lies in the gaps of the one below it.
    const x = ((i % LYING.row) - (LYING.row - 1) / 2) * LYING.apart * 0.93 + (row % 2) * 0.012;
    const y = 0.03 + row * LYING.rise;
    const long = LYING.long * random.between(0.82, 1);
    const along = random.between(-0.12, 0.12);
    const light = random.between(0.7, 1.25);
    shape
      .use({ color: [0.3 * light, 0.225 * light, 0.135 * light], gloss: 0.08 })
      .bar([x, y, along - long / 2], [x, y, along + long / 2], 0.027, 5, 0.022);
  }
  return modelOf({ mesh: nothingLess(shape), width: 0.55, depth: LYING.long, height: 0.6, windows: [] });
}

/** The rolls of cloth that lie on a wagon, in rows of three. */
export function gearRolls(count: number): ObjectModel {
  const shape = new Shape();
  for (let i = 0; i < count; i += 1) {
    const random = new RandomStream('gear roll', i);
    const row = Math.floor(i / 3);
    const x = ((i % 3) - 1) * 2 * ROLL_RADIUS + (row % 2 === 0 ? -0.01 : 0.01);
    const light = random.between(0.8, 1.12);
    const along = random.between(-0.08, 0.08);
    roll(shape, light, ROLL_RADIUS, [x, ROLL_RADIUS + row * 1.8 * ROLL_RADIUS, along - ROLL_LONG / 2], 2);
  }
  return modelOf({ mesh: nothingLess(shape), width: 0.5, depth: ROLL_LONG, height: 0.9, windows: [] });
}

/** A thing without any corner has no size, so a speck stays where nothing lies. */
function nothingLess(shape: Shape): ReturnType<Shape['build']> {
  if (shape.count === 0) shape.use({ color: IRON }).box([0, -0.02, 0], [0.01, 0.01, 0.01], 0);
  return shape.build();
}

/** A roll that begins at a place and lies along an axis, with two straps around it. */
function roll(shape: Shape, light: number, radius: number, from: Point, axis: 0 | 2): void {
  const at = (along: number): Point =>
    axis === 0 ? [from[0] + along, from[1], from[2]] : [from[0], from[1], from[2] + along];
  shape
    .use({ color: [LINEN[0] * light, LINEN[1] * light, LINEN[2] * light], gloss: 0.03 })
    .bar(at(0), at(ROLL_LONG), radius, 9, radius);
  shape.use({ color: IRON, gloss: 0.05 });
  for (const along of [0.35, ROLL_LONG - 0.35])
    shape.bar(at(along - 0.02), at(along + 0.02), radius + 0.006, 9, radius + 0.006);
}

/** One roll as somebody carries it. It begins at the origin and lies along x. Each step is thinner. */
export function clothRoll(step: number): ObjectModel {
  const shape = new Shape();
  const radius = 1.35 * ROLL_RADIUS * Math.sqrt(1 - (0.94 * step) / (ROLL_STEPS - 1));
  roll(shape, 1, radius, [0, 0, 0], 0);
  return modelOf({ mesh: shape.build(), width: 2 * ROLL_LONG, depth: 0.25, height: 0.2, windows: [] });
}

/** From the end of the rake that somebody holds to the one with the teeth, in meters. */
export const RAKE_LONG = 1.75;
/** How long each part of a fork is, in meters, and how many there are. */
export const FORK_LONG = 1.95;
/** So many parts reach the roof of a foundry. For lower bars, they stay in each other. */
export const FORK_PARTS = 6;
/** One of the parts of a fork that slide in each other, from the lowest one up. */
export function forkPart(part: number): ObjectModel {
  const shape = new Shape();
  const thick = 0.026 - 0.0025 * part;
  shape.use({ color: IRON, gloss: 0.35 }).bar([0, 0, 0], [FORK_LONG, 0, 0], thick, 8);
  if (part === FORK_PARTS - 1)
    for (const side of [-1, 1])
      shape.bar([FORK_LONG - 0.03, 0, 0], [FORK_LONG + 0.06, 0, side * 0.06], 0.012, 6);
  return modelOf({
    ...{ mesh: shape.build(), width: 2 * FORK_LONG + 0.14, depth: 0.16, height: 0.06 },
    windows: [],
  });
}

/** A rake for the ground. Its handle begins at the origin, and its teeth look down at the other end. */
export function rake(): ObjectModel {
  const shape = new Shape();
  shape.use({ color: WOOD, gloss: 0.12 }).bar([0, 0, 0], [RAKE_LONG, 0, 0], 0.017, 6);
  shape.use({ color: IRON, gloss: 0.3 }).box([RAKE_LONG, -0.02, 0], [0.04, 0.05, 0.62], 0.006);
  for (let i = 0; i < 9; i += 1)
    shape.bar([RAKE_LONG, -0.02, (i - 4) * 0.07], [RAKE_LONG + 0.05, -0.1, (i - 4) * 0.07], 0.007, 4);
  return modelOf({ mesh: shape.build(), width: 2 * RAKE_LONG, depth: 0.7, height: 0.2, windows: [] });
}

/**
 * A low carriage with four small wheels. The foot of a panel stands between its two lips, so one person
 * can roll away what nobody could lift. It lies along x from its beginning, as sticks do, and hangs
 * below a cart or a wagon while nobody needs it. In meters.
 */
export const DOLLY = { long: 1, width: 0.3, up: 0.15, below: 0.05 } as const;
/** The dolly on which somebody rolls a panel. */
export function dolly(): ObjectModel {
  const shape = new Shape();
  const { long, width, up } = DOLLY;
  const half = width / 2;
  shape.use({ color: WOOD, gloss: 0.1 }).box([long / 2, up - 0.035, 0], [long, 0.035, width - 0.04], 0.006);
  shape.use({ color: IRON, gloss: 0.3 });
  for (const side of [-1, 1])
    shape.box([long / 2, up - 0.01, side * (half - 0.03)], [long, 0.07, 0.02], 0.004);
  for (const side of [-1, 1])
    for (const along of [0.13, long - 0.13]) {
      shape.use({ color: RUBBER, gloss: 0.12 });
      shape.bar([along, 0.055, side * (half - 0.06)], [along, 0.055, side * half], 0.055, 10, 0.055);
    }
  shape.use({ color: SIGNAL, gloss: 0.2 });
  for (const along of [0.02, long - 0.02])
    shape.bar([along, up - 0.01, -half + 0.03], [along, up - 0.01, half - 0.03], 0.018, 6);
  return modelOf({ mesh: shape.build(), width: 2 * long, depth: width, height: 0.2, windows: [] });
}

/** A rammer to make the soil firm around a pole. Its iron foot begins at the origin. In meters. */
export const RAMMER_LONG = 1.4;
/** The rammer with which somebody packs the soil at a pole. */
export function rammer(): ObjectModel {
  const shape = new Shape();
  shape.use({ color: WOOD, gloss: 0.12 }).bar([0.1, 0, 0], [RAMMER_LONG, 0, 0], 0.021, 7);
  shape.use({ color: IRON, gloss: 0.25 }).bar([0, 0, 0], [0.16, 0, 0], 0.07, 9, 0.062);
  return modelOf({ mesh: shape.build(), width: 2 * RAMMER_LONG, depth: 0.15, height: 0.15, windows: [] });
}

/**
 * A crate that one person carries out of the hold, with a grip on each side. Once it is empty, it
 * folds flat in a few steps. It stands on the origin, and its long side lies along x. In meters.
 */
export const CRATE = { width: 0.5, depth: 0.3, height: 0.32, flat: 0.06 } as const;
/** Steps from a whole crate to one that is folded flat. */
export const CRATE_FOLDS = 10;
const CRATES: readonly (readonly [paint: Rgb, rim: Rgb])[] = [
  [[0.5, 0.47, 0.4], SIGNAL],
  [[0.16, 0.22, 0.19], PALE],
  [[0.5, 0.47, 0.4], IRON],
];
export const CRATE_LOOKS = CRATES.length;
export const crateVariant = (look: number, folded: number): number =>
  (look % CRATE_LOOKS) * CRATE_FOLDS + Math.round(folded * (CRATE_FOLDS - 1));
export const crateHeight = (folded: number): number =>
  CRATE.height + (CRATE.flat - CRATE.height) * folded;

export function smallCrate(variant: number): ObjectModel {
  const shape = new Shape();
  const [paint, rim] = CRATES[Math.floor(variant / CRATE_FOLDS)]!;
  const { width, depth } = CRATE;
  const height = crateHeight((variant % CRATE_FOLDS) / (CRATE_FOLDS - 1));
  shape.use({ color: paint, gloss: 0.2 }).box([0, 0, 0], [width - 0.03, height, depth - 0.03], 0.012);
  shape.use({ color: rim, gloss: 0.15 });
  shape.box([0, height - 0.045, 0], [width, 0.035, depth], 0.008);
  const tall = height - 0.11;
  if (tall > 0.03)
    for (const side of [-1, 1]) {
      shape.use({ color: paint, gloss: 0.12 });
      for (const ahead of [-1, 1])
        shape.box([side * 0.17, 0.03, ahead * (depth / 2 - 0.012)], [0.05, tall, 0.018], 0.004);
      // The hands go in here.
      shape.use({ color: IRON, gloss: 0.05 });
      shape.box([side * (width / 2 - 0.014), 0.55 * tall, 0], [0.006, 0.3 * tall, 0.13], 0);
    }
  return modelOf({ mesh: shape.build(), width, depth, height, windows: [] });
}

/** What these crates are put down on beside a way, a low stand on three trestles. */
export const PALLET = { width: 1.16, depth: 0.42, height: 0.3 } as const;
export function pallet(): ObjectModel {
  const shape = new Shape();
  const { width, depth, height } = PALLET;
  const random = new RandomStream('pallet');
  for (const right of [-1, 0, 1])
    shape
      .use({ color: WOOD, gloss: 0.06 })
      .box([right * (width / 2 - 0.06), -0.06, 0], [0.1, height + 0.035, depth], 0.004);
  for (let i = 0; i < 4; i += 1) {
    const light = random.between(0.85, 1.3);
    shape
      .use({ color: [WOOD[0] * light, WOOD[1] * light, WOOD[2] * light], gloss: 0.08 })
      .box([0, height - 0.025, (i - 1.5) * 0.105], [width, 0.025, 0.09], 0.004);
  }
  return modelOf({ mesh: shape.build(), width, depth, height, windows: [] });
}

/** What people carry before their chest who move into a house, from its middle, in meters. */
export const BUNDLE = { width: 0.46, height: 0.32, depth: 0.3 } as const;
const BUNDLES: readonly Rgb[] = [
  [0.42, 0.36, 0.26],
  [0.17, 0.24, 0.21],
  [0.36, 0.17, 0.09],
  [0.55, 0.53, 0.47],
];
export const BUNDLE_VARIANTS = BUNDLES.length;
export function bundle(variant: number): ObjectModel {
  const shape = new Shape();
  const { width, height, depth } = BUNDLE;
  const isBox = variant % 2 === 1;
  shape
    .use({ color: BUNDLES[variant]!, gloss: isBox ? 0.25 : 0.05 })
    .box([0, -height / 2, 0], [width, height, depth], isBox ? 0.015 : 0.08);
  shape.use({ color: isBox ? IRON : PALE, gloss: 0.15 });
  for (const right of [-0.13, 0.13])
    shape.box([right, -height / 2 - 0.004, 0], [0.03, height + 0.008, depth + 0.008], 0.004);
  return modelOf({ mesh: shape.build(), width, depth, height, windows: [] });
}
