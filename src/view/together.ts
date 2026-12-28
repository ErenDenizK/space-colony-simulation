/** How those who go together walk: who leads, who follows, and who goes to which place. */

import { lengthOf, pointAt, type Line } from './walk-line.ts';

/** How somebody walks who goes with others, in meters. */
export interface Company {
  /** How far to the left of the first one, and how far behind. */
  readonly left: number;
  readonly behind: number;
}
/** Of the way from one to the next, these shares are to the side and behind. */
const [BESIDE, BEHIND] = [0.8, 0.6];
/**
 * What each one is behind the one before at a door, where they go one behind the other, in meters.
 * That is as close as suits with packs come, whoever wears them. A door waits for all of them.
 */
export const IN_LINE = 0.7;

/**
 * How a group walks in which `apart` tells the meters between two of them. The second one walks
 * beside the first and half a step behind, so that they do not come to one place where a corner is
 * sharp. A third one walks behind the gap between both, as close as the nearer tie allows.
 */
export function companyFor(
  count: number,
  apart: (one: number, other: number) => number,
): readonly Company[] {
  const company: Company[] = [{ left: 0, behind: 0 }];
  if (count < 2) return company;
  const pair = apart(0, 1);
  const second = { left: BESIDE * pair, behind: BEHIND * pair };
  company.push(second);
  for (let i = 2; i < count; i += 1) {
    const left = second.left / 2;
    const behind = Math.max(
      ...company.map((other, k) => {
        const meters = Math.max(apart(k, i), Math.abs(other.left - left));
        return other.behind + Math.sqrt(meters ** 2 - (other.left - left) ** 2);
      }),
    );
    company.push({ left, behind });
  }
  return company;
}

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
export function inCompany(line: Line, at: number, company: readonly Company[]): Spot[] {
  const [ax, , az] = pointAt(line, Math.max(0, at - SPREADS));
  const [bx, , bz] = pointAt(line, Math.min(lengthOf(line), at + SPREADS));
  const away = Math.max(1e-3, Math.hypot(bx - ax, bz - az));
  const [sin, cos] = [(bx - ax) / away, (bz - az) / away];
  return company.map(({ left, behind }) => [cos * left - sin * behind, -sin * left - cos * behind]);
}

/**
 * Who of some people goes to which of as many places, so that their ways are the shortest: for each
 * place, the row of a person. Where the places are depends on who stands beside whom.
 */
export function shortestOrder(
  people: readonly Spot[],
  placesFor: (order: readonly number[]) => readonly Spot[],
): readonly number[] {
  const middle = (all: readonly Spot[], axis: 0 | 1): number =>
    all.reduce((sum, spot) => sum + spot[axis], 0) / all.length;
  const farness = (order: readonly number[]): number => {
    const places = placesFor(order);
    const [dx, dz] = [middle(places, 0) - middle(people, 0), middle(places, 1) - middle(people, 1)];
    return order.reduce((sum, row, i) => {
      const [[ax, az], [bx, bz]] = [people[row]!, places[i]!];
      return sum + (bx - dx - ax) ** 2 + (bz - dz - az) ** 2;
    }, 0);
  };
  let [best, least]: [readonly number[], number] = [[], Infinity];
  for (const order of ORDERS) {
    if (order.length !== people.length) continue;
    const far = farness(order);
    if (far >= least) continue;
    [best, least] = [order, far];
  }
  return best;
}
