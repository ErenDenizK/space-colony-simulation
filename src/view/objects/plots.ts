/**
 * What lies on the ground of a town before anybody lives in it: wall panels in stacks, and stakes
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
export const PANEL = { width: 2.2, depth: 1.6, height: 0.2, kilograms: 1700 } as const;
/** So many lie on each other at most. Nobody reaches higher without a crane. */
export const PANELS_IN_STACK = 10;
/** Two beams keep them off the ground, and thin boards keep them apart. In meters. */
const BEAM = 0.14;
const BOARD = 0.035;

const WOOD: Rgb = [0.24, 0.18, 0.11];
const PALE: Rgb = [0.62, 0.58, 0.5];
const SIGNAL: Rgb = [0.78, 0.17, 0.04];
const CORD: Rgb = [0.85, 0.8, 0.68];
/** Cast stone is a little lighter than the loose ground that it is made of. */
const CAST: Rgb = [BROWN_LOAM[0] * 1.12, BROWN_LOAM[1] * 1.14, BROWN_LOAM[2] * 1.16];

/** A stack of so many panels. With none, the beams wait for the next ones. */
export function panelStack(panels: number): ObjectModel {
  const random = new RandomStream('panels', 'stack');
  const shape = new Shape();
  const { width, depth, height } = PANEL;
  for (const side of [-0.32, 0.32])
    shape
      .use({ color: WOOD, gloss: 0.05 })
      .box([side * width, -0.1, 0], [0.16, BEAM + 0.1, depth + 0.24], 0.015);
  for (let i = 0; i < panels; i += 1) {
    const foot = BEAM + i * (height + BOARD);
    // Nobody lays a heavy panel exactly on the last one.
    const [right, ahead] = [random.between(-0.04, 0.04), random.between(-0.035, 0.035)];
    const light = random.between(0.92, 1.1);
    const color: Rgb = [CAST[0] * light, CAST[1] * light, CAST[2] * light];
    shape
      .use({ color, finish: FINISH.earth, gloss: 0.72, soiled: 0.12 })
      .box([right, foot, ahead], [width, height, depth], 0.022);
    // A rib runs around the edge, where one panel grips the next.
    if (i === panels - 1)
      for (const side of [-1, 1])
        shape
          .use({ color: [0.2, 0.19, 0.18], gloss: 0.4 })
          .box([right + side * width * 0.3, foot + height - 0.01, ahead], [0.18, 0.035, 0.05], 0);
    else
      for (const side of [-0.32, 0.32])
        shape
          .use({ color: WOOD, gloss: 0.05 })
          .box([side * width, foot + height, 0], [0.09, BOARD, depth * 0.96], 0);
  }
  return modelOf({
    ...{ mesh: shape.build(), width, depth, windows: [] },
    height: BEAM + Math.max(0.05, panels * (height + BOARD)),
  });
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
