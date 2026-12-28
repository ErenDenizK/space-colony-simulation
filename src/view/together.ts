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
/** Way over which somebody alone goes to their own place there, in meters. */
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

/** The middle of some places. */
export const middleOf = (spots: readonly Spot[]): Spot => [
  spots.reduce((sum, [x]) => sum + x, 0) / spots.length,
  spots.reduce((sum, [, z]) => sum + z, 0) / spots.length,
];

/** How far a group has to turn as one to come from some places to others, as an angle from x to z. */
export function turnOf(from: readonly Spot[], to: readonly Spot[]): number {
  const [[ax, az], [bx, bz]] = [middleOf(from), middleOf(to)];
  let [along, across] = [0, 0];
  from.forEach(([x, z], i) => {
    const [dx, dz, ex, ez] = [x - ax, z - az, to[i]![0] - bx, to[i]![1] - bz];
    along += dx * ex + dz * ez;
    across += dx * ez - dz * ex;
  });
  return Math.atan2(across, along);
}

/**
 * Where a group is on its way from one way of being together to another. Its middle goes straight,
 * and they turn around it as one. If each went straight, two who change sides would meet halfway.
 * There are two ways around, and they take the one that is closer to `near`. While their path bends,
 * the shorter one may be another at every step.
 */
export function regrouped(
  from: readonly Spot[],
  to: readonly Spot[],
  share: number,
  near: number,
): readonly Spot[] {
  const [[ax, az], [bx, bz]] = [middleOf(from), middleOf(to)];
  const least = turnOf(from, to);
  const turn = least + 2 * Math.PI * Math.round((near - least) / (2 * Math.PI));
  const [sin, cos] = [Math.sin(turn * share), Math.cos(turn * share)];
  const [sinBack, cosBack] = [Math.sin(turn * (share - 1)), Math.cos(turn * (share - 1))];
  return from.map(([x, z], i) => {
    const [dx, dz, ex, ez] = [x - ax, z - az, to[i]![0] - bx, to[i]![1] - bz];
    return [
      ax +
        (bx - ax) * share +
        (dx * cos - dz * sin) * (1 - share) +
        (ex * cosBack - ez * sinBack) * share,
      az +
        (bz - az) * share +
        (dx * sin + dz * cos) * (1 - share) +
        (ex * sinBack + ez * cosBack) * share,
    ];
  });
}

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
  const [fromX, fromZ] = middleOf(people);
  const farness = (order: readonly number[]): number => {
    const places = placesFor(order);
    const [toX, toZ] = middleOf(places);
    const [dx, dz] = [toX - fromX, toZ - fromZ];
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
