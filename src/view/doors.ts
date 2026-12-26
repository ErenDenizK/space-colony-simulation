/**
 * How somebody walks from one place to another: out of a door, along a way, up to the next door, a
 * moment of waiting while it opens, and in. Everything follows from the time alone, so any moment
 * can be drawn again.
 */

import { clamp } from '../core/math.ts';
import { objectModel } from './objects/catalog.ts';
import type { Doorway } from './objects/manifest.ts';
import type { Placement } from './settlement.ts';

/** How long somebody takes to stop or to get going, in seconds. */
const PACE_SECONDS = 0.7;
/** The door closes this long after somebody is through, in seconds. */
const HOLD_SECONDS = 0.6;
/** How long somebody takes to turn around. */
export const TURN_SECONDS = 1.6;

/**
 * Motion of the inner door of a lock, in designs that have one. It opens once the outer one is shut,
 * because the air outside is no air to breathe.
 */
export const INNER_DOOR = 'inner';
/** The inner door of a lock stays open this long, in seconds. */
const THROUGH_SECONDS = 1.4;
/** Feet come up from a deck to a higher floor within this distance of the threshold, in meters. */
const SILL_REACH = 0.2;

interface Door extends Doorway {
  /** How long its door and the inner one of its lock take to open. 0 where none does. */
  seconds: number;
  innerSeconds: number;
}

function doorOf({ kind, variant }: Placement): Door | null {
  const { door, joints } = objectModel(kind, variant);
  const secondsOf = (motion = ''): number => joints?.motions[motion]?.seconds ?? 0;
  return door
    ? { ...door, seconds: secondsOf(door.motion), innerSeconds: secondsOf(INNER_DOOR) }
    : null;
}

/** Middle of the threshold of a door in the space of its building, and the way it looks, if any. */
export function floorOf(building: Placement): Pick<Doorway, 'at' | 'heading'> | null {
  const door = doorOf(building);
  return door && { at: door.at, heading: door.heading };
}

/** The way through a door, from the ground in front of it to where nobody outside sees anyone. */
export interface Passage {
  /** Row of the building. */
  row: number;
  /** How long its door takes to open. 0 where none opens. */
  openSeconds: number;
  /** The same for the inner door of its lock. */
  innerSeconds: number;
  /** x, y, and z of the ground in front, of the edge of the floor, and so on to the last place. */
  points: readonly (readonly [number, number, number])[];
  /** Direction in which the door looks, as an angle around y. */
  heading: number;
}

/** The way through the door of a building, or null if it has none. */
export function passageOf(
  building: Placement,
  row: number,
  height: (x: number, z: number) => number,
): Passage | null {
  const door = doorOf(building);
  if (!door) return null;
  const { scale, heading, y } = building;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const place = (out: number, up: number | null): [number, number, number] => {
    const x = door.at[0] + Math.sin(door.heading) * out;
    const z = door.at[2] + Math.cos(door.heading) * out;
    const at = [
      building.x + (cos * x + sin * z) * scale,
      building.z + (cos * z - sin * x) * scale,
    ] as const;
    return [at[0], up === null ? height(...at) : y + (door.at[1] + up) * scale, at[1]];
  };
  const sill = door.sillMeters ?? 0;
  return {
    row,
    openSeconds: door.seconds,
    innerSeconds: door.innerSeconds,
    heading: heading + door.heading,
    points: [
      place(door.outMeters, null),
      place(door.floorMeters, 0),
      ...(sill ? [place(SILL_REACH, 0), place(-SILL_REACH, sill)] : []),
      place(-door.inMeters, sill),
    ],
  };
}

/** Where people wait in front of a door, where the path to it ends, and which way the door looks. */
export function doorstepOf(building: Placement): { x: number; z: number; heading: number } | null {
  const passage = passageOf(building, 0, () => 0);
  if (!passage) return null;
  const [[x, , z]] = passage.points as [readonly [number, number, number]];
  return { x, z, heading: passage.heading };
}

/** One way from place to place, and the time that is spent there. */
export interface Trip {
  /** Meters from the last place inside to the ground in front of the door. 0 without a door. */
  outMeters: number;
  /** Meters over the ground. */
  wayMeters: number;
  /** Meters from the ground in front of the door to the last place inside. 0 without a door. */
  inMeters: number;
  speed: number;
  /** Seconds in which each door opens. 0 for a door that does not. */
  outOpens: number;
  inOpens: number;
  /** Seconds in which the inner door opens where they go in. */
  innerOpens?: number;
  /** Whether they are walking already when it begins. Otherwise they turn first. */
  moving: boolean;
  /** Seconds that the last of a group is behind the first at a door. */
  behind: number;
  /** Seconds that they spend at the end. */
  staySeconds: number;
}

export interface TripMoment {
  /** Meters from the start. */
  atMeters: number;
  /** 1 while they walk at their usual speed, and 0 while they stand. */
  pace: number;
  /** How far each door is open, from 0 to 1. */
  outOpen: number;
  inOpen: number;
  /** The same for the inner door where they go in. */
  innerOpen: number;
  /** Whether they have not come out yet, or are inside behind a closed door. */
  hidden: boolean;
}

/** Seconds from one standstill, or from a walk, to the next standstill. */
const legSeconds = (meters: number, speed: number, moving: boolean): number =>
  meters > 0 ? meters / speed + (moving ? 0.5 : 1) * PACE_SECONDS : 0;

/** How far somebody has come on such a leg, and their pace. */
function onLeg(
  seconds: number,
  meters: number,
  speed: number,
  moving: boolean,
): [gone: number, pace: number] {
  const gained = (t: number): number =>
    t < PACE_SECONDS ? (speed * t * t) / (2 * PACE_SECONDS) : speed * (t - PACE_SECONDS / 2);
  const left = legSeconds(meters, speed, moving) - seconds;
  if (left <= 0) return [meters, 0];
  return [
    seconds < left && !moving ? gained(seconds) : meters - gained(left),
    clamp((moving ? left : Math.min(seconds, left)) / PACE_SECONDS, 0, 1),
  ];
}

/** When each part of a way ends. */
function partsOf(trip: Trip): Record<'off' | 'there' | 'opened' | 'in' | 'end', number> {
  const { outMeters, wayMeters, inMeters, speed, outOpens, inOpens, moving, staySeconds } = trip;
  const off = moving ? 0 : outMeters > 0 ? outOpens : TURN_SECONDS;
  // Nobody stops in front of a door that does not open.
  const stops = inMeters > 0 && inOpens > 0;
  const there = off + legSeconds(outMeters + wayMeters + (stops ? 0 : inMeters), speed, moving);
  const opened = there + (stops ? inOpens : 0);
  const inside = opened + (stops ? legSeconds(inMeters, speed, false) : 0);
  return { off, there, opened, in: inside, end: inside + staySeconds };
}

/** Seconds of a way, with the stay at its end. */
export const tripSeconds = (trip: Trip): number => partsOf(trip).end;

/** Seconds from when they are in the lock to when nobody uses its doors any more. */
export const lockSeconds = (outer: number, inner: number, behind: number): number =>
  behind + HOLD_SECONDS + outer + (inner > 0 ? HOLD_SECONDS + 2 * inner + THROUGH_SECONDS : 0);

/** Where the first one of a group is after some seconds. */
export function momentOf(trip: Trip, seconds: number): TripMoment {
  const { outMeters, wayMeters, inMeters, speed, outOpens, inOpens, moving, behind } = trip;
  const { innerOpens = 0 } = trip;
  const parts = partsOf(trip);
  const stops = inMeters > 0 && inOpens > 0;
  const all = outMeters + wayMeters + inMeters;
  const move = (from: number, takes: number): number =>
    takes > 0 ? clamp((seconds - from) / takes, 0, 1) : 0;
  // A door opens for whoever stands in front of it, and closes behind the last one.
  const outOpen =
    outMeters > 0
      ? move(0, outOpens) -
        move(parts.off + outMeters / speed + PACE_SECONDS + behind + HOLD_SECONDS, outOpens)
      : 0;
  const inOpen = stops
    ? move(parts.there, inOpens) - move(parts.in + behind + HOLD_SECONDS, inOpens)
    : 0;
  // The outer door is shut for a moment before the inner one begins to open.
  const innerFrom = parts.in + behind + HOLD_SECONDS + inOpens + HOLD_SECONDS;
  const innerOpen = stops
    ? move(innerFrom, innerOpens) - move(innerFrom + innerOpens + THROUGH_SECONDS, innerOpens)
    : 0;
  const base = { outOpen, inOpen, innerOpen, pace: 0, hidden: false };
  if (seconds < parts.off) return { ...base, atMeters: 0, hidden: outMeters > 0 && outOpen <= 0 };
  if (seconds < parts.there) {
    const meters = outMeters + wayMeters + (stops ? 0 : inMeters);
    const [gone, pace] = onLeg(seconds - parts.off, meters, speed, moving);
    return { ...base, atMeters: gone, pace, hidden: outMeters > 0 && gone <= 0 };
  }
  if (seconds < parts.opened) return { ...base, atMeters: outMeters + wayMeters };
  if (seconds < parts.in) {
    const [gone, pace] = onLeg(seconds - parts.opened, inMeters, speed, false);
    return { ...base, atMeters: outMeters + wayMeters + gone, pace };
  }
  // Behind two doors, windows show them in the lock until the inner one is open.
  const isGone = innerOpens > 0 ? seconds >= innerFrom + innerOpens : inOpen <= 0;
  return { ...base, atMeters: all, hidden: inMeters > 0 && isGone };
}
