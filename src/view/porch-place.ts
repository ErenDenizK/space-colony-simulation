/** Where the porch of a site hangs, so that people get past the racks and the wagon beside it. */

import type { PorchAt } from './by-hand.ts';
import { OUT, wallsOf } from './objects/frame.ts';
import { RACK } from './objects/plots.ts';
import { PORCH } from './objects/porch.ts';
import type { Placement } from './settlement.ts';
import type { Ground } from './site-ground.ts';
import type { Cover } from './sites.ts';
import type { Spot } from './together.ts';

/** From a porch to the racks or the wagon beside it, in meters. */
export const BESIDE_PORCH = 1.6;
/** People hang a porch where the cloth behind it is at least so high, if they can, in meters. */
const PORCH_WALL = 2.9;

/** How far a place is to the right of a ground and ahead of its middle, in meters. */
export const inSpaceOf = (
  ground: Pick<Ground, 'x' | 'z' | 'heading'>,
  { x, z }: { x: number; z: number },
): Spot => {
  const [sin, cos] = [Math.sin(ground.heading), Math.cos(ground.heading)];
  const [dx, dz] = [x - ground.x, z - ground.z];
  return [cos * dx - sin * dz, sin * dx + cos * dz];
};

/** How far to each side of a gate a porch leaves room for whoever walks past the racks there. */
export const roomBetween = (racks: readonly Placement[], ground: Ground): number =>
  racks.length === 0
    ? 0
    : Math.min(...racks.map((rack) => Math.abs(inSpaceOf(ground, rack)[0]) - RACK.width / 2)) -
      PORCH.width / 2 -
      BESIDE_PORCH;

/**
 * Where the porch of a part hangs, in the space of its scaffold. Nobody hangs it where the cloth
 * behind it is lower than the porch, if there is a better place within `room` beside the middle.
 */
export function porchOn(
  frame: Cover['frame'],
  { side, toward }: PorchAt,
  room: number,
): { x: number; z: number; out: readonly [number, number] } {
  const wall = wallsOf(frame)[side]!;
  const [from, to] = [wall.lines[0]!, wall.lines.at(-1)!];
  const half = PORCH.width / 2;
  const highAt = (along: number): number =>
    Math.min(
      ...wall.lines.flatMap((line, i) =>
        line > along - half - 1.1 && line < along + half + 1.1 ? [wall.high(i)] : [],
      ),
    );
  let along = toward === undefined ? 0 : (from + to) / 2 + (toward * (to - from)) / 2;
  if (toward === undefined) {
    const places = Array.from({ length: 1 + 2 * Math.floor(Math.max(0, room) / 0.5) }, (_, i) => i);
    const costOf = (at: number): number =>
      Math.max(0, PORCH_WALL - highAt(at)) + 0.05 * Math.abs(at);
    along = places
      .map((i) => (i % 2 === 0 ? -1 : 1) * 0.5 * Math.ceil(i / 2))
      .reduce((best, one) => (costOf(one) < costOf(best) - 1e-6 ? one : best), 0);
  }
  const [x, , z] = wall.at(along, 0, 0);
  return { x, z, out: OUT[side]! };
}
