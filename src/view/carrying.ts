/**
 * Things that somebody carries, puts in their place, or works with: poles, rolls of cloth, a rake.
 *
 * Each is a stick with two ends. It moves as one stiff thing from the wagon to a shoulder and from
 * there to its place, and the hands are where it is, see `holding.ts`.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Handling, Side } from './holding.ts';
import type { ObjectKind } from './objects/catalog.ts';
import { besideOf } from './routes.ts';
import type { Outsider } from './traffic.ts';
import { turnTo } from './walk.ts';

/** Where a stick begins, and the direction in which it goes on from there. */
export interface Rod {
  at: Triple;
  way: Triple;
}
/** What somebody carries. */
export interface Load {
  kind: ObjectKind;
  variant: number;
  /** In meters. */
  long: number;
  style: 'pole' | 'roll' | 'rake' | 'rammer' | 'fork' | 'lamp' | 'dolly';
  rod: Rod;
  /** Its own place on the wagon, if there are several like it. */
  slot?: number;
  /** Whether it is carried with its beginning at the upper end, because that will be higher. */
  isTurned?: boolean;
}
/** Somebody who carries a thing, and the height at which they stand. */
export type Bearer = Pick<Outsider, 'x' | 'z' | 'heading'> & { y: number };

/**
 * How somebody carries a thing at their right side: how far its lower end is ahead of them and above
 * the ground, how far to the right, how steep it is, and how far up it their hand is, in meters.
 */
const CARRIED = {
  pole: { ahead: 0.42, up: 0.6, right: 0.285, steep: 1.12, hand: 0.42 },
  roll: { ahead: 0.8, up: 1.44, right: 0.27, steep: 0.12, hand: 0.42 },
  rake: { ahead: 0.32, up: 0.75, right: 0.3, steep: 1.2, hand: 0.3 },
  rammer: { ahead: 0.42, up: 0.62, right: 0.29, steep: 1.12, hand: 0.42 },
  // Its deck lies level, as a case in a hand does.
  dolly: { ahead: 0.5, up: 0.66, right: 0.4, steep: 0, hand: 0.5 },
  fork: { ahead: 0.36, up: 0.6, right: 0.36, steep: 1.12, hand: 0.42 },
  lamp: { ahead: 0.36, up: 0.1, right: -0.02, steep: Math.PI / 2, hand: 1.05 },
} as const;
/** Two sticks on a shoulder lie so far apart, in meters. */
const BESIDE = 0.05;

/** A place between two others. */
export const between = (a: Triple, b: Triple, t: number): Triple => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
/** From this turn on, a rake goes around by one side and not by the shorter way, in radians. */
const HALF_AROUND = 2.4;

const unit = ([x, y, z]: Triple): Triple => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};
/** A place on a stick, so many meters from where it begins. */
export const alongRod = ({ at, way }: Rod, meters: number): Triple => [
  at[0] + way[0] * meters,
  at[1] + way[1] * meters,
  at[2] + way[2] * meters,
];

/** The same stick, told from its other end. */
export const turned = (rod: Rod, long: number): Rod => ({
  at: alongRod(rod, long),
  way: [-rod.way[0], -rod.way[1], -rod.way[2]],
});

/** Where the thing number `i` of those that somebody carries is while they walk. */
export function onShoulder(
  by: Bearer,
  { style, long, isTurned }: Pick<Load, 'style' | 'long' | 'isTurned'>,
  i = 0,
): Rod {
  const { ahead, up, right, steep } = CARRIED[style];
  // The left side of somebody is at +x, see `holding.ts`.
  // The parts of a fork are in each other.
  const [k, row] = style === 'fork' ? [0, 0] : [i % 3, Math.floor(i / 3)];
  const aside = -right - BESIDE * k;
  const higher = BESIDE * row;
  const [x, z] = besideOf(by, aside, ahead + higher);
  const [sin, cos] = [Math.sin(by.heading), Math.cos(by.heading)];
  const flat = -Math.cos(steep);
  const rod: Rod = {
    at: [x, by.y + up + higher * 0.4, z],
    way: [flat * sin, Math.sin(steep), flat * cos],
  };
  return isTurned ? turned(rod, long) : rod;
}

/** A stick on its way from one place to another, after a share of the time. */
export function swung(from: Rod, to: Rod, share: number): Rod {
  const t = smoothstep(0, 1, share);
  return { at: between(from.at, to.at, t), way: unit(between(from.way, to.way, t)) };
}

/**
 * The same for a rake, which has a front. It turns evenly around the upright, because on the
 * shortest way its teeth would look to the other side at once.
 */
export function swungAround(from: Rod, to: Rod, share: number): Rod {
  const t = smoothstep(0, 1, share);
  const headingOf = ({ way }: Rod): number => Math.atan2(way[0], way[2]);
  const steepOf = ({ way }: Rod): number => Math.asin(clamp(way[1], -1, 1));
  // Half a turn goes by the same side in every picture.
  const least = turnTo(headingOf(from), headingOf(to));
  const turn = least < -HALF_AROUND ? least + 2 * Math.PI : least;
  const heading = headingOf(from) + t * turn;
  const steep = lerp(steepOf(from), steepOf(to), t);
  const flat = Math.cos(steep);
  return {
    at: between(from.at, to.at, t),
    way: [flat * Math.sin(heading), Math.sin(steep), flat * Math.cos(heading)],
  };
}

/** A stick on its way from the ground below a cart: it comes out from there before it goes up. */
export function drawnOut(from: Rod, to: Rod, share: number): Rod {
  const [flat, up] = [smoothstep(0, 0.6, share), smoothstep(0.45, 1, share)];
  const { at } = to;
  return {
    at: [lerp(from.at[0], at[0], flat), lerp(from.at[1], at[1], up), lerp(from.at[2], at[2], flat)],
    way: unit(between(from.way, to.way, flat)),
  };
}

/** The hands of somebody on a stick, on both sides of the place that is nearest to their chest. */
export function gripsOn(rod: Rod, long: number, by: Bearer, apart = 0.2): Handling['grips'] {
  const [x, z] = besideOf(by, 0, 0.3);
  const chest: Triple = [x, by.y + 1.2, z];
  const near = rod.way.reduce((sum, w, k) => sum + w * (chest[k]! - rod.at[k]!), 0);
  const middle = clamp(
    near,
    Math.min(0.1 + apart, long / 2),
    Math.max(long - 0.1 - apart, long / 2),
  );
  const [a, b] = [alongRod(rod, middle - apart), alongRod(rod, middle + apart)];
  // The hand that is farther to the left takes the end that is, and the left one is the upper one.
  const left = (at: Triple): number =>
    Math.cos(by.heading) * at[0] - Math.sin(by.heading) * at[2] + 0.3 * at[1];
  return left(a) > left(b) ? { L: a, R: b } : { L: b, R: a };
}

/** What the hands do while somebody walks with a thing. */
export function carryingGrips(load: Load, by: Bearer): Handling['grips'] {
  const { style, long } = load;
  const rod = load.isTurned ? turned(load.rod, long) : load.rod;
  const { hand } = CARRIED[style];
  const grips: Record<Side, Triple | null> = {
    L: null,
    R: alongRod(rod, Math.min(hand, long / 2)),
  };
  if (style === 'lamp') grips.L = alongRod(rod, hand + 0.25);
  // The left hand steadies a pole before the chest.
  if (style === 'pole') {
    const [x, z] = besideOf(by, -0.12, 0.3);
    const held = alongRod(rod, 0.62);
    grips.L = [lerp(held[0], x, 0.2), held[1], lerp(held[2], z, 0.2)];
  }
  return grips;
}
