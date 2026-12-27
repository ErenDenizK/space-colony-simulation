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
/** The hole for a window in some panels, from their left edge and from their foot, in meters. */
const HOLE = { left: 0.62, right: 1.52, foot: 0.95, top: 1.8 };

const WOOD: Rgb = [0.24, 0.18, 0.11];
const PALE: Rgb = [0.62, 0.58, 0.5];
const SIGNAL: Rgb = [0.78, 0.17, 0.04];
const CORD: Rgb = [0.85, 0.8, 0.68];
const IRON: Rgb = [0.075, 0.09, 0.085];
const FOIL: Rgb = [0.03, 0.035, 0.04];
/** Cast stone is lighter and grayer than the loose ground that it is made of. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.05, BROWN_LOAM[1] * 1.24, BROWN_LOAM[2] * 1.75];

/** A rack with so many panels. With none, it waits for the next ones. */
export function panelStack(panels: number): ObjectModel {
  const random = new RandomStream('panels', 'rack', panels);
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
  for (let i = 0; i < panels; i += 1) {
    const light = random.between(0.92, 1.08);
    // Nobody sets a heavy panel down exactly beside the last one.
    const aside = random.between(-0.035, 0.035);
    const at = LEANS.first + Math.floor(i / 2) * LEANS.step;
    const slab = (left: number, right: number, foot: number, top: number): void =>
      lean(shape, i % 2 === 0, at, [aside + left, aside + right], [foot, top], PANEL.thick);
    const [w, h] = [PANEL.width, PANEL.height];
    shape.use({
      ...{ color: [CAST[0] * light, CAST[1] * light, CAST[2] * light] },
      ...{ finish: FINISH.earth, gloss: 0.75, soiled: 0.25 },
    });
    // Of those behind, only the last one shows its window. All others stand in front of theirs.
    if (i % 2 === 1 && i >= panels - 2) {
      slab(0, w, 0, HOLE.foot);
      slab(0, w, HOLE.top, h);
      slab(0, HOLE.left, HOLE.foot, HOLE.top);
      slab(HOLE.right, w, HOLE.foot, HOLE.top);
      // Foil keeps the dust out of the frame of the window.
      shape.use({ color: FOIL, gloss: 0.5 });
      const inside: [number, number] = [aside + HOLE.left - 0.02, aside + HOLE.right + 0.02];
      lean(shape, false, at + 0.02, inside, [HOLE.foot - 0.02, HOLE.top + 0.02], 0.02);
    } else slab(0, w, 0, h);
    // By these loops, a hoist takes hold of it.
    shape.use({ color: IRON, gloss: 0.4 });
    for (const along of [0.45, w - 0.45]) {
      const loop = [along - 0.07, along + 0.07].map((x) =>
        leant(i % 2 === 0, at, aside + x, h - 0.02, PANEL.thick / 2),
      ) as [Point, Point];
      const over = leant(i % 2 === 0, at, aside + along, h + 0.11, PANEL.thick / 2);
      shape.cord([loop[0], over, loop[1]], 0.014, 4);
    }
  }
  return modelOf({ mesh: shape.build(), width, depth, height, windows: [] });
}

/** A place in a panel that leans on a rack: from its left edge, from its foot, and from its back. */
function leant(isAhead: boolean, at: number, along: number, up: number, out: number): Point {
  const [sin, cos] = [Math.sin(LEANS.turn), Math.cos(LEANS.turn)];
  const side = isAhead ? 1 : -1;
  const right = along - PANEL.width / 2;
  return [side * right, LEANS.foot + up * cos + out * sin, side * (at - up * sin + out * cos)];
}

/** A slab, or a part of one, that leans on a rack. */
function lean(
  shape: Shape,
  isAhead: boolean,
  at: number,
  [left, right]: readonly [number, number],
  [foot, top]: readonly [number, number],
  thick: number,
): void {
  const p = (along: number, up: number, out: number): Point =>
    leant(isAhead, at, along, up, out);
  shape
    .face([p(left, foot, thick), p(right, foot, thick), p(right, top, thick), p(left, top, thick)])
    .face([p(right, foot, 0), p(left, foot, 0), p(left, top, 0), p(right, top, 0)])
    .face([p(right, foot, thick), p(right, foot, 0), p(right, top, 0), p(right, top, thick)])
    .face([p(left, foot, 0), p(left, foot, thick), p(left, top, thick), p(left, top, 0)])
    .face([p(left, top, thick), p(right, top, thick), p(right, top, 0), p(left, top, 0)]);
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
