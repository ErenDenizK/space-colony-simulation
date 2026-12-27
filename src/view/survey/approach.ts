/**
 * The ground between a building and its street: where somebody walks who comes out of the door, and
 * where panels lie while people build.
 *
 * The sheet knows no doors, because people choose the form of a house only when they build it, and
 * its door may be on either side. So on each lot, ground stays free on both sides of the gate. The
 * panels lie on the side that has no door.
 */

import { beside, nearestOn, spotsIn, type Box, type Spot } from './plane.ts';
import { isEndways } from './sizes.ts';
import type { Lot } from './survey.ts';

/** A scaffold needs so much beyond the walls, in meters. See `objects/frame.ts`. */
export const SCAFFOLD_METERS = 0.55;
/** A way keeps so far from all walls: a scaffold, and room for a shoulder beside it. */
export const WAY_FROM_WALLS = 1.65;
/** Panels and crates at a site, in meters. They lie clear of the scaffold and of the way between. */
const PILE = { width: 4.6, depth: 1.8, ahead: 1.6, fromCorner: 0.3, fromWay: 1 };
/** From a gate, people walk straight ahead for so many meters, until they are past the pile. */
export const PORCH = 2.1;
/** Whoever leaves by a door in the side goes so far from it before they turn, in meters. */
const FROM_SIDE = 2.7;

type Ground = Pick<Lot, 'kind' | 'x' | 'z' | 'heading' | 'width' | 'depth'>;

/** The same ground, turned so that its doors look ahead. */
export const frontOf = ({ kind, x, z, heading, width, depth }: Ground): Box =>
  isEndways(kind)
    ? { x, z, heading: heading + Math.PI / 2, width: depth, depth: width }
    : { x, z, heading, width, depth };

/** A place so many meters to the right of the middle of the front, and so far before the walls. */
const before = ({ x, z, heading, depth }: Box, right: number, away: number): Spot =>
  beside([x, z], heading, right, depth / 2 + away);

/** Where the way to a building begins: in front of the side with its doors. */
export const gateOf = (ground: Ground): Spot =>
  // Two centimeters more, because places are rounded to one.
  before(frontOf(ground), 0, WAY_FROM_WALLS + 0.02);

/** The place where whoever went straight ahead from the gate is past the panels. */
export const porchOf = (ground: Ground): Spot => before(frontOf(ground), 0, WAY_FROM_WALLS + PORCH);

/** Both places for panels: to the right of the gate, and to the left of it. */
export function pilesOf(ground: Ground): readonly [right: Box, left: Box] {
  const front = frontOf(ground);
  const width = Math.min(PILE.width, front.width / 2 - PILE.fromCorner - PILE.fromWay);
  const aside = front.width / 2 - PILE.fromCorner - width / 2;
  const at = (right: number): Box => {
    const [x, z] = before(front, right, PILE.ahead);
    return { x, z, heading: front.heading, width, depth: PILE.depth };
  };
  return [at(aside), at(-aside)];
}

/** A door, and the direction out of it. See `doorOf` in `settling.ts`. */
export interface Door {
  x: number;
  z: number;
  heading: number;
}

/** How far to the right of the middle of the front somebody is who has left by a door. */
function leftAt(front: Box, { x, z, heading }: Door): number {
  const [dx, dz] = [x - front.x, z - front.z];
  const right = dx * Math.cos(front.heading) - dz * Math.sin(front.heading);
  const out = right + FROM_SIDE * Math.sin(heading - front.heading);
  return Math.max(-front.width / 2, Math.min(front.width / 2, out));
}

/** Where the panels for a building lie: on the side away from its door. */
export function pileOf(ground: Ground, door: Door | null): Box {
  const [right, left] = pilesOf(ground);
  return door && leftAt(frontOf(ground), door) > 0 ? left : right;
}

/**
 * The way from the door of a building to the middle of the square. It leads out to the street in
 * front of the door, and from there it is the way that the sheet has for this lot.
 */
export function wayFrom(door: Door | null, lot: Lot): Spot[] {
  const way = spotsIn(lot.way);
  if (!door) return way;
  const front = frontOf(lot);
  const out = before(front, leftAt(front, door), WAY_FROM_WALLS + PORCH);
  // Without the gate and the porch, a way begins on the street.
  const street = way.slice(2);
  if (street.length < 2) return [[door.x, door.z], out, ...street];
  const { at, along } = nearestOn(street, out);
  return [[door.x, door.z], out, at, ...after(street, along)];
}

/** The corners of a line that come later than so many meters. */
function after(line: readonly Spot[], along: number): Spot[] {
  let gone = 0;
  return line.filter((at, i) => {
    if (i > 0) gone += Math.hypot(at[0] - line[i - 1]![0], at[1] - line[i - 1]![1]);
    return gone > along + 0.5 || i === line.length - 1;
  });
}
