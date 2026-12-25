/**
 * How somebody walks through a door: up to it, a moment of waiting while it opens, in, and out
 * again after a while. Everything follows from the time alone, so any moment can be drawn again.
 */

import { clamp, smoothstep } from '../core/math.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';

/** How long somebody takes to stop or to get going, in seconds. */
const PACE_SECONDS = 0.7;
/** The door closes this long after somebody is through, in seconds. */
const HOLD_SECONDS = 0.6;
/** How long somebody takes to turn around. */
export const TURN_SECONDS = 1.6;

/** The way through a door, from the ground in front of it to where nobody outside sees anyone. */
export interface Passage {
  /** Row of the building. */
  row: number;
  /** How long its door takes to open. */
  openSeconds: number;
  /** x, y, and z of the ground in front, both ends of the floor, and the last place inside. */
  points: readonly (readonly [number, number, number])[];
}

/** The way through the door of a building, or null if it has none that opens. */
export function passageOf(
  building: Placement,
  row: number,
  height: (x: number, z: number) => number,
): Passage | null {
  const { door, joints } = objectModel(building.kind, building.variant);
  const motion = door && joints?.motions[door.motion];
  if (!motion) return null;
  const { scale, heading, y } = building;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const place = (out: number, floor: boolean): [number, number, number] => {
    const x = door.at[0] + Math.sin(door.heading) * out;
    const z = door.at[2] + Math.cos(door.heading) * out;
    const at = [
      building.x + (cos * x + sin * z) * scale,
      building.z + (cos * z - sin * x) * scale,
    ] as const;
    return [at[0], floor ? y + door.at[1] * scale : height(...at), at[1]];
  };
  return {
    row,
    openSeconds: motion.seconds,
    points: [
      place(door.outMeters, false),
      place(door.floorMeters, true),
      place(-door.inMeters, true),
    ],
  };
}

/** Where people wait in front of a door, and where the path to it ends: x and z. */
export function doorstepOf(building: Placement): readonly [x: number, z: number] | null {
  const point = passageOf(building, 0, () => 0)?.points[0];
  if (point) return [point[0], point[2]];
  const { doorstep } = objectModel(building.kind, building.variant);
  if (!doorstep) return null;
  const [sin, cos] = [Math.sin(building.heading), Math.cos(building.heading)];
  const [x, z] = [doorstep[0] * building.scale, doorstep[1] * building.scale];
  return [building.x + cos * x + sin * z, building.z + cos * z - sin * x];
}

/**
 * One round of somebody who walks to their goal and home again. If the goal has a door, they go
 * in and stay for a while.
 */
export interface Round {
  /** Meters from home to the goal, or to the ground in front of its door. */
  wayMeters: number;
  /** Meters from there to the last place inside. 0 without a door. */
  inMeters: number;
  speed: number;
  openSeconds: number;
  /** Time at the goal, with a closing and an opening door. */
  staySeconds: number;
}

export interface RoundMoment {
  /** Meters from home, along the way and through the door. */
  atMeters: number;
  /** Meters that their feet have covered in this round. */
  walkedMeters: number;
  /** 1 while they walk at their usual speed, and 0 while they stand. */
  pace: number;
  /** 0 on the way there, 1 on the way home, and up to 2 while they turn around at home. */
  turned: number;
  /** Whether they are inside, behind a closed door. */
  hidden: boolean;
  /** How far the door is open, from 0 to 1. */
  open: number;
}

/** Seconds from one standstill to the next. */
const legSeconds = (meters: number, speed: number): number =>
  meters > 0 ? meters / speed + PACE_SECONDS : 0;

/** How far somebody has come between two standstills, and their pace. */
function onLeg(seconds: number, meters: number, speed: number): [gone: number, pace: number] {
  const from = (t: number): number =>
    t < PACE_SECONDS ? (speed * t * t) / (2 * PACE_SECONDS) : speed * (t - PACE_SECONDS / 2);
  const left = legSeconds(meters, speed) - seconds;
  return [
    seconds < left ? from(seconds) : meters - from(left),
    clamp(Math.min(seconds, left) / PACE_SECONDS, 0, 1),
  ];
}

/** Seconds of a whole round. */
export const roundSeconds = (round: Round): number => Math.max(...endsOf(round));

/** When each part of a round ends: there, door open, inside, on the way home, home, turned. */
function endsOf({ wayMeters, inMeters, speed, openSeconds, staySeconds }: Round): number[] {
  let sum = 0;
  return [
    legSeconds(wayMeters, speed),
    openSeconds,
    legSeconds(inMeters, speed),
    staySeconds,
    legSeconds(inMeters + wayMeters, speed),
    TURN_SECONDS,
  ].map((seconds) => (sum += seconds));
}

/** What somebody does in their round after some seconds. */
export function momentOf(round: Round, seconds: number): RoundMoment {
  const { wayMeters, inMeters, speed, openSeconds } = round;
  const [there, opened, inside, off, home, end] = endsOf(round) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const all = wayMeters + inMeters;
  const opening = (from: number): number =>
    openSeconds > 0 ? clamp((seconds - from) / openSeconds, 0, 1) : 0;
  // It opens for whoever stands in front of it and closes behind them, both times.
  const open =
    seconds < off - openSeconds
      ? opening(there) - opening(inside + HOLD_SECONDS)
      : opening(off - openSeconds) -
        opening(off + inMeters / speed + PACE_SECONDS / 2 + HOLD_SECONDS);
  const base = { open, pace: 0, turned: 0, hidden: false };
  if (seconds < there) {
    const [gone, pace] = onLeg(seconds, wayMeters, speed);
    return { ...base, atMeters: gone, walkedMeters: gone, pace };
  }
  if (seconds < opened) return { ...base, atMeters: wayMeters, walkedMeters: wayMeters };
  if (seconds < inside) {
    const [gone, pace] = onLeg(seconds - opened, inMeters, speed);
    return { ...base, atMeters: wayMeters + gone, walkedMeters: wayMeters + gone, pace };
  }
  if (seconds < off) {
    const turned = smoothstep(off - TURN_SECONDS, off, seconds);
    const hidden = inMeters > 0 && open <= 0;
    return { ...base, atMeters: all, walkedMeters: all, turned, hidden };
  }
  if (seconds < home) {
    const [gone, pace] = onLeg(seconds - off, all, speed);
    return { ...base, atMeters: all - gone, walkedMeters: all + gone, pace, turned: 1 };
  }
  return {
    ...base,
    atMeters: 0,
    walkedMeters: 2 * all,
    turned: 1 + smoothstep(home, end, seconds),
  };
}
