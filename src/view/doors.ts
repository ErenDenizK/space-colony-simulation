/**
 * How people walk from one place to another: out of a door, along a way, up to the next door, a
 * moment of waiting while it opens, and in. Everything follows from the time alone, so any moment
 * can be drawn again.
 */

import { clamp, smoothstep } from '../core/math.ts';
import { objectModel } from './objects/catalog.ts';
import { HOUSES } from './objects/homes.ts';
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
/** Way in which somebody falls behind by a meter, and in which a group closes up at its goal. */
const FALLS_BEHIND = 2.5;
const CLOSES_UP = 3;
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

/**
 * Some doors swing into their lock, and the leaf would go through whoever stands at its usual place.
 * So people go farther in there, or to the side where the leaf never comes, both in meters. To the
 * side is along the x-axis of a door that looks along z. Measured on the meshes. See
 * `test/view/doorway.test.ts`. The lock of a `strata-born` home is too small for such a place.
 */
function besideLeaf({ kind, variant }: Placement): { aside: number; deeper: number } {
  const name = kind === 'house' ? HOUSES[variant % HOUSES.length]! : '';
  if (name.includes('eaves-born')) return { aside: 0, deeper: 0.2 };
  if (/^house-\d+$/.test(name)) return { aside: -0.4, deeper: 0 };
  if (name.includes('coil-born')) return { aside: name.endsWith('0') ? 0.4 : -0.4, deeper: 0 };
  return { aside: 0, deeper: 0 };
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
  const place = (out: number, up: number | null, aside = 0): [number, number, number] => {
    const x = door.at[0] + Math.sin(door.heading) * out + Math.cos(door.heading) * aside;
    const z = door.at[2] + Math.cos(door.heading) * out - Math.sin(door.heading) * aside;
    const at = [
      building.x + (cos * x + sin * z) * scale,
      building.z + (cos * z - sin * x) * scale,
    ] as const;
    return [at[0], up === null ? height(...at) : y + (door.at[1] + up) * scale, at[1]];
  };
  const sill = door.sillMeters ?? 0;
  const { aside, deeper } = besideLeaf(building);
  return {
    row,
    openSeconds: door.seconds,
    innerSeconds: door.innerSeconds,
    heading: heading + door.heading,
    points: [
      place(door.outMeters, null),
      place(door.floorMeters, 0),
      ...(sill ? [place(SILL_REACH, 0), place(-SILL_REACH, sill)] : []),
      place(-door.inMeters - deeper, sill, aside),
    ],
  };
}

/**
 * A place behind a door that lies straight in front of its middle, as x and z. The last place of a
 * passage may lie to the side of it.
 */
export function straightBehind({ points, heading }: Passage): readonly [x: number, z: number] {
  const [[x, , z]] = points as [readonly [number, number, number]];
  const [lastX, , lastZ] = points.at(-1)!;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const deep = (x - lastX) * sin + (z - lastZ) * cos;
  return [x - deep * sin, z - deep * cos];
}

/** Where people wait in front of a door, where the path to it ends, and which way the door looks. */
export function doorstepOf(building: Placement): { x: number; z: number; heading: number } | null {
  const passage = passageOf(building, 0, () => 0);
  if (!passage) return null;
  const [[x, , z]] = passage.points as [readonly [number, number, number]];
  return { x, z, heading: passage.heading };
}

/**
 * One way from place to place, and the time that is spent there.
 *
 * Behind a door is a lock, and most locks hold one person in a suit. So whoever goes together goes
 * through a door one after the other. Those who are out wait for the rest a few steps in front of
 * it, and those who want to go in wait there for their turn.
 */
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
  /**
   * For each of those who go together, how far behind the first one they walk, in meters. The first
   * one leads.
   */
  gaps: readonly number[];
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

/** Whoever is out first waits this far in front of the door for the others, in meters. */
const GATHER_METERS = 2.4;
/** Where no door opens, they go up a stair this far apart, in meters. */
const APART_METERS = 1.2;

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
  if (seconds <= 0 && !moving) return [0, 0];
  return [
    seconds < left && !moving ? gained(seconds) : meters - gained(left),
    clamp((moving ? left : Math.min(seconds, left)) / PACE_SECONDS, 0, 1),
  ];
}

/** When each part of a way begins or ends, in seconds, and how long each person takes at a door. */
interface Parts {
  /** The first one sets out, or has the door open. */
  off: number;
  /** Between two of them who come out. */
  outEach: number;
  /** Where the first one waits for the others outside, in meters, and when all are there. */
  gatherMeters: number;
  gathered: number;
  /** The first one stands at the end, or in front of the door there. */
  there: number;
  inEach: number;
  /** Nobody is on the way any more, and no door moves. */
  settled: number;
  end: number;
}

function partsOf(trip: Trip): Parts {
  const { outMeters, wayMeters, inMeters, speed, outOpens, inOpens, moving, gaps } = trip;
  const { innerOpens = 0 } = trip;
  const others = gaps.length - 1;
  const off = moving ? 0 : outMeters > 0 ? outOpens : TURN_SECONDS;
  const following = APART_METERS / speed;
  const outEach =
    outOpens > 0
      ? 2 * outOpens + legSeconds(outMeters, speed, false) + HOLD_SECONDS
      : outMeters > 0
        ? following
        : 0;
  const gathers = outMeters > 0 && others > 0;
  const gatherMeters = gathers ? outMeters + Math.min(GATHER_METERS, 0.4 * wayMeters) : 0;
  const gathered = gathers
    ? others * outEach + off + legSeconds(gatherMeters, speed, false) + HOLD_SECONDS
    : off;
  const stops = stopsAtDoor(trip);
  const front = outMeters + wayMeters;
  const leg = front - gatherMeters + (stops ? 0 : inMeters);
  const there = gathered + legSeconds(leg, speed, moving);
  if (!stops)
    return {
      off,
      outEach,
      gatherMeters,
      gathered,
      there,
      inEach: 0,
      settled: there,
      end: there + trip.staySeconds,
    };
  const inside = (gap: number): number => inOpens + legSeconds(gap + inMeters, speed, false);
  const inEach =
    inOpens > 0
      ? inside(Math.max(...gaps)) + HOLD_SECONDS + inOpens + innerSecondsOf(innerOpens)
      : following;
  const settled = there + others * inEach + (inOpens > 0 ? inEach : inside(Math.max(...gaps)));
  return {
    off,
    outEach,
    gatherMeters,
    gathered,
    there,
    inEach,
    settled,
    end: settled + trip.staySeconds,
  };
}

/** Nobody stops in front of a door that does not open, unless they go up a stair in a row. */
const stopsAtDoor = ({ inMeters, inOpens, gaps }: Trip): boolean =>
  inMeters > 0 && (inOpens > 0 || gaps.length > 1);

/** The outer door is shut for a moment before the inner one opens, and that one closes again. */
const innerSecondsOf = (opens: number): number =>
  opens > 0 ? HOLD_SECONDS + 2 * opens + THROUGH_SECONDS : 0;

/** Seconds of a way, with the stay at its end. */
export const tripSeconds = (trip: Trip): number => partsOf(trip).end;

/** When a group does what, in seconds since a trip began. */
export interface TripTimes {
  /** Until then, they come out of a door, and the last one shuts it. 0 without a door. */
  out: number;
  /** They walk on together. */
  gathered: number;
  /** The first one is there, or in front of the door. */
  there: number;
  /** All of them are where they wanted to be, and every door is shut. */
  settled: number;
}

export function timesOf(trip: Trip): TripTimes {
  const { outEach, gathered, there, settled } = partsOf(trip);
  return { out: trip.gaps.length * outEach, gathered, there, settled };
}

/** Where somebody of a group is after some seconds. The first one has the rank 0. */
export function momentOf(trip: Trip, seconds: number, rank = 0): TripMoment {
  const { outMeters, wayMeters, inMeters, speed, outOpens, inOpens, moving, gaps } = trip;
  const { innerOpens = 0 } = trip;
  const parts = partsOf(trip);
  const gap = gaps[rank]!;
  const front = outMeters + wayMeters;
  const stops = stopsAtDoor(trip);
  const pulse = (from: number, opens: number, until: number): number =>
    opens > 0 ? clamp((seconds - from) / opens, 0, 1) - clamp((seconds - until) / opens, 0, 1) : 0;
  // A door opens for whoever stands in front of it, and closes behind them.
  const outFor = (nth: number): number =>
    outMeters > 0 ? pulse(nth * parts.outEach, outOpens, (nth + 1) * parts.outEach - outOpens) : 0;
  const opened = (nth: number): number => parts.there + nth * parts.inEach + inOpens;
  const inside = (nth: number): number =>
    opened(nth) + legSeconds(gaps[nth]! + inMeters, speed, false);
  const inFor = (nth: number): number =>
    stops ? pulse(opened(nth) - inOpens, inOpens, inside(nth) + HOLD_SECONDS) : 0;
  const innerFrom = (nth: number): number => inside(nth) + HOLD_SECONDS + inOpens + HOLD_SECONDS;
  const innerFor = (nth: number): number =>
    stops && innerOpens > 0
      ? pulse(innerFrom(nth), innerOpens, innerFrom(nth) + innerOpens + THROUGH_SECONDS)
      : 0;
  const most = (share: (nth: number) => number): number =>
    Math.max(...gaps.map((_, nth) => share(nth)));
  const doors = { outOpen: most(outFor), inOpen: most(inFor), innerOpen: most(innerFor) };
  const at = (atMeters: number, pace: number, hidden = false): TripMoment => ({
    ...doors,
    ...{ atMeters, pace, hidden },
  });

  if (seconds < parts.gathered) {
    const own = seconds - rank * parts.outEach - parts.off;
    if (own < 0) return at(0, 0, outMeters > 0 && outFor(rank) <= 0);
    const [gone, pace] = onLeg(own, parts.gatherMeters - gap, speed, false);
    return at(gone, pace);
  }
  if (seconds < parts.there || !stops) {
    // Side by side at first, and then each behind the first one.
    const start = parts.gatherMeters;
    const [gone, pace] = onLeg(
      seconds - parts.gathered,
      front - start + (stops ? 0 : inMeters),
      speed,
      moving,
    );
    const falls = start > 0 ? 1 : smoothstep(0, FALLS_BEHIND * Math.max(gap, 0.1), gone);
    const closes = inMeters > 0 ? 1 : 1 - smoothstep(front - CLOSES_UP, front, start + gone);
    const isIn = inMeters > 0 && start + gone >= front + inMeters;
    return at(start + gone - gap * Math.min(falls, closes), pace, isIn);
  }
  if (seconds < opened(rank)) return at(front - gap, 0);
  const [gone, pace] = onLeg(seconds - opened(rank), gap + inMeters, speed, false);
  // Behind two doors, windows show them in the lock until the inner one is open.
  const isGone =
    seconds > inside(rank) &&
    (innerOpens > 0 ? seconds >= innerFrom(rank) + innerOpens : inFor(rank) <= 0);
  return at(front - gap + gone, pace, isGone);
}
