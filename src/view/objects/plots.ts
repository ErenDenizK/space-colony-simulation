/**
 * What lies on the ground of a town before anybody lives in it: wall panels on racks, and stakes
 * with a cord around the ground of a building that comes next.
 */

import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { BROWN_LOAM, FINISH, type ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';
import { modelOf } from './stand-in.ts';

/**
 * A wall panel, cast from what lies on the ground here. Its size is in meters. It weighs as much as
 * a car, so a cart or a rover brings it to a site (invented).
 */
export const PANEL = { width: 2.2, height: 2.3, thick: 0.12, kilograms: 1700 } as const;
/** Panels are stored on edge, as they will stand in a wall. Flat, their own weight would crack them. */
export const RACK = { width: 2.3, depth: 1.8, height: 2.52 } as const;
/** So many lean on one rack at most, half of them on each side. */
export const PANELS_IN_STACK = 10;
/** How far from the middle of the rack the first one stands, and from one to the next, in meters. */
const LEANS = { first: 0.25, step: 0.13, foot: 0.15, turn: 0.085 };
/** The holes in some panels, from their left edge and from their foot, in meters. */
const WINDOW = { left: 0.62, right: 1.52, foot: 0.95, top: 1.8 };
const DOOR = { left: 0.55, right: 1.6, foot: 0, top: 2 };
/** How high the lower edge of half a gable is, in meters. */
const EAVES = 1.15;
/**
 * Timbers of a frame that count as one panel, how long they are, and how thick, in meters. Upright on a
 * dolly, they have to pass below the front edge of a porch, see `porch.ts`.
 */
const TIMBER = { each: 3, long: 2.45, thick: 0.095 };
/** A roll of canvas, in meters. One lies there for every two panels. */
const ROLL = { radius: 0.15, long: 2.05 };

/**
 * What lies on a rack. A house is more than flat walls: it has gables, doors, and a roof of canvas on
 * a frame of timber. So whoever looks at the yard sees that houses come out of it.
 */
export const LOADS = ['walls', 'openings', 'gables', 'frames'] as const;
export type Load = (typeof LOADS)[number];

/** The version of `panels` with a load of so many pieces. */
export const loadVariant = (load: Load, pieces: number): number =>
  LOADS.indexOf(load) * (PANELS_IN_STACK + 1) + pieces;
/** What lies on a rack. */
export const loadOf = (variant: number): Load => LOADS[Math.floor(variant / (PANELS_IN_STACK + 1))]!;
/** How many pieces lie on a rack. */
export const piecesOn = (variant: number): number => variant % (PANELS_IN_STACK + 1);
/** The same rack with another number of pieces on it. */
export const withPieces = (variant: number, pieces: number): number =>
  variant - piecesOn(variant) + pieces;
export const LOAD_VARIANTS = LOADS.length * (PANELS_IN_STACK + 1);

const WOOD: Rgb = [0.24, 0.18, 0.11];
const PALE: Rgb = [0.62, 0.58, 0.5];
const SIGNAL: Rgb = [0.78, 0.17, 0.04];
const CORD: Rgb = [0.85, 0.8, 0.68];
const IRON: Rgb = [0.075, 0.09, 0.085];
const FOIL: Rgb = [0.03, 0.035, 0.04];
/** Cast stone is lighter and grayer than the loose ground that it is made of. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.05, BROWN_LOAM[1] * 1.24, BROWN_LOAM[2] * 1.75];

/** A rack with a load, see `loadVariant`. With no piece on it, it waits for the next ones. */
export function panelStack(variant: number): ObjectModel {
  const panels = piecesOn(variant);
  const load = loadOf(variant);
  const shape = new Shape();
  const { width, depth, height } = RACK;
  shape.use({ color: IRON, gloss: 0.3 });
  for (const right of [-0.72, 0.72]) {
    shape.box([right, -0.08, 0], [0.12, LEANS.foot + 0.08, depth], 0.012);
    for (const side of [-1, 1])
      shape.bar([right, 0.1, side * 0.19], [right, height - 0.04, side * 0.015], 0.035, 6);
  }
  shape.bar([-0.86, height - 0.04, 0], [0.86, height - 0.04, 0], 0.035, 6);
  shape.bar([-0.72, 0.85, 0.13], [0.72, 0.85, 0.13], 0.022, 5);
  shape.use({ color: SIGNAL, gloss: 0.2 });
  for (const right of [-0.9, 0.9])
    shape.bar([right - 0.05, height - 0.04, 0], [right + 0.05, height - 0.04, 0], 0.045, 6);
  for (let i = 0; i < panels; i += 1) piece(shape, load, i, i >= panels - 2);
  const high = load === 'frames' ? TIMBER.long : height;
  return modelOf({ mesh: shape.build(), width, depth, height: high, windows: [] });
}

/** Whether a piece leans on the front of its rack, and how far from the middle its foot stands. */
export function slotOf(load: Load, i: number): { isAhead: boolean; out: number; up: number } {
  const out = LEANS.first + (load === 'frames' ? 0 : Math.floor(i / 2) * LEANS.step);
  return { isAhead: i % 2 === 0, out, up: LEANS.foot };
}

/**
 * One piece without its rack, as it leans there: the version is that of a rack on which it is the
 * last one. Its foot is at the origin, and it shows its face toward +z.
 */
export function loosePiece(variant: number): ObjectModel {
  const i = Math.max(1, piecesOn(variant)) - 1;
  const load = loadOf(variant);
  const { isAhead, out, up } = slotOf(load, i);
  const shape = new Shape().at(0, -up, -out, isAhead ? 0 : Math.PI);
  piece(shape, load, i, true, true);
  const size = { width: PANEL.width, depth: 1, height: load === 'frames' ? TIMBER.long : PANEL.height };
  return modelOf({ mesh: shape.build(), ...size, windows: [] });
}

/** Draws the piece number `i` of a rack. Of those on one side, only the last one shows its hole. */
function piece(shape: Shape, load: Load, i: number, isLast: boolean, isLoose = false): void {
  // Each has its own luck, so nothing changes about those that lie there when another one comes.
  const random = new RandomStream('panels', 'piece', i);
  if (load === 'frames') {
    timbers(shape, i, random, isLoose);
    return;
  }
  const light = random.between(0.92, 1.08);
  // Nobody sets a heavy panel down exactly beside the last one.
  const aside = random.between(-0.035, 0.035);
  const { isAhead, out: at } = slotOf(load, i);
  const slab = (left: number, right: number, foot: number, top: number, low = top): void =>
    lean(shape, isAhead, at, [aside + left, aside + right], [foot, top, low], PANEL.thick);
  const [w, h] = [PANEL.width, PANEL.height];
  shape.use({
    ...{ color: [CAST[0] * light, CAST[1] * light, CAST[2] * light] },
    ...{ finish: FINISH.earth, gloss: 0.75, soiled: 0.25 },
  });
  const hole =
    load === 'gables' || !isLast ? null : !isAhead ? WINDOW : load === 'openings' ? DOOR : null;
  const low = load === 'gables' ? EAVES : h;
  if (hole) {
    if (hole.foot > 0) slab(0, w, 0, hole.foot);
    slab(0, w, hole.top, h);
    slab(0, hole.left, hole.foot, hole.top);
    slab(hole.right, w, hole.foot, hole.top);
  } else slab(0, w, 0, h, low);
  if (hole === WINDOW) {
    // Foil keeps the dust out of the frame of the window.
    shape.use({ color: FOIL, gloss: 0.5 });
    const inside: [number, number] = [aside + hole.left - 0.02, aside + hole.right + 0.02];
    lean(shape, false, at + 0.02, inside, [hole.foot - 0.02, hole.top + 0.02], 0.02);
  }
  // By these loops, a hoist takes hold of it.
  shape.use({ color: IRON, gloss: 0.4 });
  for (const along of [0.45, w - 0.45]) {
    const top = h + (low - h) * (along / w);
    const loop = [along - 0.07, along + 0.07].map((x) =>
      leant(isAhead, at, aside + x, top - 0.05, PANEL.thick / 2),
    ) as [Point, Point];
    const over = leant(isAhead, at, aside + along, top + 0.11, PANEL.thick / 2);
    shape.cord([loop[0], over, loop[1]], 0.014, 4);
  }
}

/** Timbers for frames that count as one piece, and with every other pair a roll of canvas. */
function timbers(shape: Shape, piece: number, random: RandomStream, isLoose: boolean): void {
  const isAhead = piece % 2 === 0;
  for (let i = 0; i < TIMBER.each; i += 1) {
    const light = random.between(0.8, 1.35);
    const row = Math.floor(piece / 2) * TIMBER.each + i;
    const along = 0.16 + ((row * 0.137 + random.between(0, 0.03)) % 1.9);
    const out = random.between(0, 0.05);
    const long = TIMBER.long * random.between(0.86, 1);
    shape.use({ color: [WOOD[0] * light, WOOD[1] * light, WOOD[2] * light], gloss: 0.1 });
    shape.bar(
      leant(isAhead, LEANS.first, along, 0, out),
      leant(isAhead, LEANS.first, along + random.between(-0.04, 0.04), long, out),
      TIMBER.thick / 2,
      4,
    );
  }
  if (piece % 4 > 1) return;
  const side = isAhead ? 1 : -1;
  const up = LEANS.foot + ROLL.radius * (1 + 1.75 * Math.floor(piece / 8));
  const out = side * (0.52 + 2 * ROLL.radius * (Math.floor(piece / 4) % 2));
  const aside = random.between(-0.06, 0.06);
  const light = random.between(0.85, 1.05);
  shape.use({ color: [PALE[0] * light, PALE[1] * light, PALE[2] * light], gloss: 0.05 });
  // On the ground it lies before the poles. Whoever carries both has it upright beside them, because
  // it would be where their legs are.
  const at = (along: number): Point =>
    isLoose
      ? leant(isAhead, LEANS.first, PANEL.width - ROLL.radius, along, 0)
      : [aside - ROLL.long / 2 + along, up, out];
  shape.bar(at(0), at(ROLL.long), ROLL.radius, 10);
  shape.use({ color: IRON, gloss: 0.1 });
  for (const along of [0.45, ROLL.long - 0.45])
    shape.bar(at(along - 0.03), at(along + 0.03), ROLL.radius + 0.008, 10);
}

/** A place in a panel that leans on a rack: from its left edge, from its foot, and from its back. */
function leant(isAhead: boolean, at: number, along: number, up: number, out: number): Point {
  const [sin, cos] = [Math.sin(LEANS.turn), Math.cos(LEANS.turn)];
  const side = isAhead ? 1 : -1;
  const right = along - PANEL.width / 2;
  return [side * right, LEANS.foot + up * cos + out * sin, side * (at - up * sin + out * cos)];
}

/** A slab, or a part of one, that leans on a rack. Its top may slope down to its right edge. */
function lean(
  shape: Shape,
  isAhead: boolean,
  at: number,
  [left, right]: readonly [number, number],
  [foot, top, low = top]: readonly [foot: number, top: number, low?: number],
  thick: number,
): void {
  const p = (along: number, up: number, out: number): Point =>
    leant(isAhead, at, along, up, out);
  shape
    .face([p(left, foot, thick), p(right, foot, thick), p(right, low, thick), p(left, top, thick)])
    .face([p(right, foot, 0), p(left, foot, 0), p(left, top, 0), p(right, low, 0)])
    .face([p(right, foot, thick), p(right, foot, 0), p(right, low, 0), p(right, low, thick)])
    .face([p(left, foot, 0), p(left, foot, thick), p(left, top, thick), p(left, top, 0)])
    .face([p(left, top, thick), p(right, low, thick), p(right, low, 0), p(left, top, 0)]);
}

/** Stakes around the ground of a building. The town asks for them, as it does for scaffolds. */
export interface Staked {
  width: number;
  depth: number;
  /** For each of `stakesAlong`, how high the ground is there against the middle, in meters. */
  rises: readonly number[];
}

/** From one stake to the next at most, in meters. */
const STAKE_STEP = 6;
/** Above the ground, in meters: a stake, one at a corner, and the cord between them. */
const STAKE = 0.75;
const CORNER = 1.15;
const CORDED = 0.6;

/** Where stakes stand around a building, to the right of its middle and ahead of it, in meters. */
export function stakesAlong({ width, depth }: Pick<Staked, 'width' | 'depth'>): {
  right: number;
  ahead: number;
  isCorner: boolean;
}[] {
  const [w, d] = [width / 2, depth / 2];
  const corners = [
    [w, d],
    [w, -d],
    [-w, -d],
    [-w, d],
  ] as const;
  return corners.flatMap(([fromX, fromZ], i) => {
    const [toX, toZ] = corners[(i + 1) % 4]!;
    const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / STAKE_STEP);
    return Array.from({ length: steps }, (_, k) => ({
      right: fromX + ((toX - fromX) * k) / steps,
      ahead: fromZ + ((toZ - fromZ) * k) / steps,
      isCorner: k === 0,
    }));
  });
}

const plots: Staked[] = [];
const numbers = new Map<string, number>();

/** The number of the stakes around a building with this ground. Heights count in centimeters. */
export function stakesAround({ width, depth, rises }: Staked): number {
  const plot = { width, depth, rises: rises.map((rise) => Math.round(rise * 100) / 100) };
  const key = JSON.stringify(plot);
  const known = numbers.get(key);
  if (known !== undefined) return known;
  numbers.set(key, plots.length);
  return plots.push(plot) - 1;
}

/** How many of them there are by now. There is always one. */
export function stakedPlots(): number {
  if (plots.length === 0) {
    const plot = { width: 10, depth: 8 };
    stakesAround({ ...plot, rises: stakesAlong(plot).map(() => 0) });
  }
  return plots.length;
}

/** Stakes with a cord. At each corner stands a higher one with a strip of cloth. */
export function stakes(number: number): ObjectModel {
  stakedPlots();
  const plot = plots[number]!;
  const random = new RandomStream('stakes', number);
  const shape = new Shape();
  const all = stakesAlong(plot).map((stake, i) => {
    const y = plot.rises[i]!;
    const lean = [random.between(-0.05, 0.05), random.between(-0.05, 0.05)] as const;
    const high = stake.isCorner ? CORNER : STAKE;
    const at = (up: number): Point => [
      stake.right + lean[0] * up,
      y + up,
      stake.ahead + lean[1] * up,
    ];
    const thick = stake.isCorner ? 0.035 : 0.024;
    shape.use({ color: stake.isCorner ? PALE : WOOD, gloss: 0.06 }).bar(at(-0.3), at(high), thick, 5);
    if (stake.isCorner) {
      shape.use({ color: SIGNAL, gloss: 0.1 }).bar(at(high - 0.3), at(high + 0.01), thick + 0.012, 5);
      // The strip hangs down on the lee side.
      const [x, top, z] = at(high - 0.05);
      const [dx, dz] = [random.between(0.1, 0.22), random.between(-0.16, 0.16)];
      const strip: Point[] = [
        [x, top, z],
        [x, top - 0.16, z],
        [x + dx, top - 0.42, z + dz],
        [x + dx * 0.9, top - 0.24, z + dz],
      ];
      shape.use({ color: SIGNAL, gloss: 0.05 }).face(strip).face(strip.toReversed());
    }
    return at(CORDED);
  });
  shape.use({ color: CORD, gloss: 0.05 });
  all.forEach((from, i) => {
    const to = all[(i + 1) % all.length]!;
    const middle: Point = [
      (from[0] + to[0]) / 2,
      (from[1] + to[1]) / 2 - random.between(0.03, 0.09),
      (from[2] + to[2]) / 2,
    ];
    shape.cord([from, middle, to], 0.008, 4);
  });
  const { width, depth } = plot;
  return modelOf({ mesh: shape.build(), width, depth, height: CORNER, windows: [] });
}
