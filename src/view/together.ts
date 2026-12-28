/** How those who go together walk: who leads, who follows, and who goes to which place. */

import { lengthOf, pointAt, type Line } from './walk-line.ts';

/**
 * How far to the left of the first one the others of a group walk, and how far behind, in meters.
 * What they are behind is enough to keep them apart where a sharp corner brings them to one line.
 */
export const COMPANY = [
  { left: 0, behind: 0 },
  { left: 0.75, behind: 0.55 },
  { left: 0.35, behind: 1.3 },
] as const;
/** Every order of one, two, and three. */
const ORDERS: number[][] = [
  [0],
  ...[
    [0, 1],
    [1, 0],
  ],
  ...[
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ],
];
/** Way over which people go to their own place there, in meters. */
export const SPREADS = 3.5;

/**
 * Puts people into groups for one way, in their order. Whoever does not speak with somebody of a
 * group goes with the next one.
 */
export function inGroups<T>(
  people: readonly T[],
  most: number,
  speak: (one: T, other: T) => boolean,
): T[][] {
  const groups: T[][] = [];
  for (const one of people) {
    const group = groups.find(
      (some) => some.length < most && some.every((other) => speak(one, other)),
    );
    if (group) group.push(one);
    else groups.push([one]);
  }
  return groups;
}

/** A place on the ground, as x and z. */
export type Spot = readonly [x: number, z: number];

/** Where those of a group walk around some place of their way, the first one first. */
export function inCompany(line: Line, at: number, count: number): Spot[] {
  const [ax, , az] = pointAt(line, Math.max(0, at - SPREADS));
  const [bx, , bz] = pointAt(line, Math.min(lengthOf(line), at + SPREADS));
  const away = Math.max(1e-3, Math.hypot(bx - ax, bz - az));
  const [sin, cos] = [(bx - ax) / away, (bz - az) / away];
  return COMPANY.slice(0, count).map(({ left, behind }) => [
    cos * left - sin * behind,
    -sin * left - cos * behind,
  ]);
}

/** For each of some places, the row of the other one to go to, so that the ways are the shortest. */
export function shortestOrder(places: readonly Spot[], others: readonly Spot[]): number[] {
  const middle = (all: readonly Spot[], axis: 0 | 1): number =>
    all.reduce((sum, spot) => sum + spot[axis], 0) / all.length;
  const [dx, dz] = [0, 1].map((axis) => middle(others, axis as 0) - middle(places, axis as 0)) as [
    number,
    number,
  ];
  const farness = (order: readonly number[]): number =>
    order.reduce((sum, row, i) => {
      const [[ax, az], [bx, bz]] = [places[i]!, others[row]!];
      return sum + (bx - dx - ax) ** 2 + (bz - dz - az) ** 2;
    }, 0);
  return ORDERS.filter(({ length }) => length === places.length).reduce((best, order) =>
    farness(order) < farness(best) ? order : best,
  );
}
