/**
 * Where an eye looks while it goes over from one sight to another.
 *
 * Between two streets that face each other, the shortest way from one look to the other leads
 * straight down, and there the picture would whirl around. So near the ground, an eye turns around
 * the vertical as somebody on foot does, and raises or lowers its look apart from that.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.ts';
import { swing } from './beyond.ts';
import { soften, spread, stepAt, STEPS } from './over-roofs.ts';

/** A look steeper than this has no direction on the map that anybody would notice. As a sine. */
const STEEP = 0.85;

/** Between houses, no eye turns its look by more than this, in radians per second. */
export const MOST_TURNING = 0.6;
/** Over so many steps on each side an eye slows down before a sharp turn. */
const SLOWS_OVER = 5;
/** Over so many it makes one soft turn out of a sharp one. */
const SOFTENS_OVER = 14;

const headingOf = ({ x, z }: Vector3): number => Math.atan2(x, z);
/** The same for how far a look of a length of one is raised. */
const steepOf = ({ y }: Vector3): number => Math.asin(clamp(y, -1, 1));

/** The angle from one heading to another, from -π to π. */
function between(from: Vector3, to: Vector3): number {
  const angle = headingOf(to) - headingOf(from);
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * How far the two looks are apart around the vertical at each step of a turn, or null where one of
 * them is so steep at an end that the shortest way of all is right.
 *
 * Both looks move while the eye goes back from its window. So the angle between them may pass half a
 * turn, and has to grow on instead of beginning anew from the other side. In the middle of the turn,
 * where both count alike, it is the shorter way around.
 */
export function apartOver(looks: readonly (readonly [Vector3, Vector3])[]): Float32Array | null {
  if ([...looks[0]!, ...looks.at(-1)!].some(({ y }) => Math.abs(y) > STEEP)) return null;
  const apart = Float32Array.from(looks, ([from, to]) => between(from, to));
  for (let k = 1; k < apart.length; k += 1) apart[k] = nearest(apart[k]!, apart[k - 1]!);
  const middle = apart[apart.length >> 1]!;
  const away = nearest(middle, 0) - middle;
  return apart.map((angle) => angle + away);
}

/** The same angle, by whole turns as close to another one as it can be. */
const nearest = (angle: number, to: number): number =>
  angle + 2 * Math.PI * Math.round((to - angle) / (2 * Math.PI));

/** The same angle for two looks that have moved on, as close to `last` as it can be. */
export const apartNow = (from: Vector3, to: Vector3, last: number): number =>
  nearest(between(from, to), last);

/** The look at a share of the turn. Both looks have a length of one. For `apart`, see `apartOver`. */
export function turnedLook(
  from: Vector3,
  to: Vector3,
  share: number,
  apart: number | null,
): Vector3 {
  if (apart === null) return swing(from, to, share);
  // Both sights still move a little, and must not change the side halfway.
  const heading = headingOf(from) + apartNow(from, to, apart) * share;
  const steep = lerp(steepOf(from), steepOf(to), share);
  return along(heading, steep);
}

function along(heading: number, steep: number): Vector3 {
  const flat = Math.cos(steep);
  return new Vector3(Math.sin(heading) * flat, Math.sin(steep), Math.cos(heading) * flat);
}

/** Where a look goes along a way without sharp turns, step by step, in radians. */
export interface Flow {
  turn: Float32Array;
  tilt: Float32Array;
}

/**
 * Softens all sharp turns of a look, given at every step of a way. An eye that goes back from a
 * window keeps it in the middle of the picture at first, and then has to look over a roof at once.
 */
export function flowOver(looks: readonly Vector3[]): Flow {
  const turn = Float32Array.from(looks, headingOf);
  for (let k = 1; k < turn.length; k += 1) turn[k] = nearest(turn[k]!, turn[k - 1]!);
  return { turn: soften(turn, SOFTENS_OVER), tilt: soften(looks.map(steepOf), SOFTENS_OVER) };
}

/**
 * The softened look at a share of the way. At both ends it is the one that it should be. `isKnown`
 * says from 0 to 1 how far the way is still the one that the flow was made for.
 */
export function flowingLook(look: Vector3, flow: Flow, share: number, isKnown: number): Vector3 {
  const much = isKnown * smoothstep(0, SOFTENS_OVER / STEPS, Math.min(share, 1 - share));
  const length = look.length();
  const heading = headingOf(look);
  const steep = steepOf(look.clone().normalize());
  return along(
    lerp(heading, nearest(stepAt(flow.turn, share), heading), much),
    lerp(steep, stepAt(flow.tilt, share), much),
  ).multiplyScalar(length);
}

/**
 * How fast an eye may go at each step of a turn that would take some seconds, from 0 to 1, so that
 * its look never turns faster than `MOST_TURNING`. `looks` holds the look at the end of every step.
 */
export function paceOver(looks: readonly Vector3[], seconds: number): Float32Array {
  const least = MOST_TURNING * (seconds / (looks.length - 1));
  const slower = looks.slice(1).map((look, k) => Math.max(1, look.angleTo(looks[k]!) / least));
  return spread(slower, SLOWS_OVER).map((times) => 1 / times);
}
