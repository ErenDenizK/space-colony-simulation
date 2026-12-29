/**
 * Some people who go out together, and where each of them is at any moment of their way.
 *
 * Their way follows from the time alone (`doors.ts`). What others make of it is kept beside it: how
 * much slower they go, how far to the side, and where they wait.
 */

import { clamp, smoothstep } from '../core/math.ts';
import { figureFor, growthOf, type Appearance } from './appearance.ts';
import type { Advice } from './crowd.ts';
import { momentOf, TURN_SECONDS, timesOf, type Trip } from './doors.ts';
import type { InLine } from './doorways.ts';
import type { Errand } from './errands.ts';
import { objectModel } from './objects/catalog.ts';
import type { Movement } from './objects/motions.ts';
import type { Place } from './places.ts';
import {
  IN_LINE,
  middleOf,
  regrouped,
  SPREADS,
  turnOf,
  type Company,
  type Spot,
} from './together.ts';
import { curveAt, lengthOf, pointAt, turnBetween, type Line } from './walk-line.ts';

/** How far to the right of the middle of a path people walk, and over which way they get there. */
const ASIDE = 0.45;
const ASIDE_WITHIN = 5;
/** What each one is behind the one before while they walk one behind the other, in meters. */
export const IN_FILE = 1;
/**
 * In front of a door, everybody walks in single file for so many meters, because there may be a gate
 * in a scaffold. Before that, a group closes up over as many meters.
 */
const SINGLE_FILE = 4;
const DOOR_METERS = 2.5;
/** Way in which a figure that takes another way gets there, in meters. */
const EASE_METERS = 3.5;
/** Way over which a group takes up the places where it will stand, in meters. */
const TAKES_PLACES = 5;
/** Seconds in which somebody who stands turns around, and in which one who walks does. */
const EASE_SECONDS = { standing: TURN_SECONDS, walking: 0.8 };
/** People begin to turn this far before a corner, in meters. */
export const BEND = 0.6;
/**
 * Whoever walks beside the middle of a way sees a corner this far ahead, in meters. On the inner
 * side of a sharp corner, they would all but stop and turn on the spot otherwise.
 */
const BEND_BESIDE = 1.2;
/** In a sharp bend, people are still this share of the usual distance beside each other. */
const LEAST_AHEAD = 0.8;
/** Where somebody looks follows from two places on their way so far apart, in meters. */
const LOOKS = 0.1;
/** Whoever goes aside at less than this many meters per second does not look to that side. */
const LOOKS_ASIDE = 0.4;
/** Most that somebody is beside the middle of a way, in meters. Decks are not much wider. */
const MOST_ASIDE = 0.85;
/** The same for whoever goes around a cart. Those are only where there is ground. */
const AROUND_CART = 1.7;
/** A way that comes closer than this to the middle of a cart does not lead around it, in meters. */
const PAST_CART = 0.75;
/** The same for a way that knows nothing of carts, so that it may only happen to miss one. */
const PAST_ITS_END = 1.7;
/** How fast somebody goes aside for others and comes back, in meters per second. */
const ASIDE_SPEED = { away: 0.5, back: 0.2 };
/** How fast that speed changes, in meters per second in a second. */
const ASIDE_GAIN = 1.2;
/** How fast somebody slows down for others, and goes on again, as a share of their speed. */
const PACE_GAIN = 1.4;
/** Seconds in which a group falls in behind each other. */
const FILE_SECONDS = 1.8;
/** After standing so long for others, people go on, in seconds. Nobody waits forever. */
const PATIENCE = 7;
/** Whoever waits in a line stops within this way, in meters. */
const STOPS_WITHIN = 1.2;

/**
 * Where a figure was when it went over to another way, from where the middle of its group would be
 * on that way.
 */
interface Shift {
  x: number;
  z: number;
  heading: number;
  /** Meters on the new way, and seconds, at which that was. */
  from: number;
  since: number;
  isStanding: boolean;
}
export const NO_SHIFT: Shift = {
  x: 0,
  z: 0,
  heading: 0,
  from: 0,
  since: -Infinity,
  isStanding: false,
};

/** Somebody in the picture, whoever it stands for just now. */
export interface Figure {
  readonly id: number;
  person: number;
  /** What its person looks like. The figure comes to that while somebody sees it. */
  wanted: Appearance;
  /** How tall it is, and how far it has grown up. See `appearance.ts`. */
  height: number;
  growth: number;
  /** The suit that it wears. Nobody changes that in sight, whoever they become. */
  shade: number;
  shift: Shift;
  /** Meters that it had walked before this way, as its legs count them. See `growTo`. */
  walked: number;
  /** How far it goes to the right for others, in meters, and how fast that changes. */
  aside: number;
  drift: number;
  /** Where it looked in the last picture, as an angle around y, or null if nobody saw it. */
  facing: number | null;
}

/** Where somebody stands, and where they look, as an angle around y. */
export interface Stand {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

/** Some people who go out together. */
export interface Walk {
  /** What they are out for, or null if nobody is left whom they could be. */
  errand: Errand | null;
  figures: Figure[];
  home: Place;
  goal: Place;
  /** Where they fetch what they carry to the goal, or null where they come from home each time. */
  fetches: Place | null;
  /** Both ends of the way that they are on. */
  from: Place;
  to: Place;
  line: Line;
  trip: Trip;
  /** When this way began, in seconds. */
  began: number;
  /** How each of them walks beside the first one on this way. */
  company: readonly Company[];
  /** Where each of them stands at the end, or null behind a door. */
  stands: readonly Stand[] | null;
  /** How fast they go because of others, as a share of their speed. */
  pace: number;
  /** Seconds for which they have stood because of others. Below 0, they go on in any case. */
  stood: number;
  /** Their place in the line before the door where they are going, or null. See `doorways.ts`. */
  waits: InLine | null;
  /** Whether they walk one behind the other, from 0 to 1. */
  file: number;
  /** Whether something may be built on the rest of their way since they set out. */
  isOutdated: boolean;
  /** Where they go as soon as they have stopped. Side by side, nobody can turn back in a loop. */
  turn: { from: Place; to: Place } | null;
  /** Whether they are gone once they go in somewhere. */
  isOver: boolean;
}

/** The shorter way around from one angle to another. */
export const turnTo = (from: number, to: number): number => {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
};

/** What a walker does: a walk that fades into standing still as they slow down. */
export function gait(walkedMeters: number, pace: number, variant: number): Movement {
  const { walk } = objectModel('walker', variant).joints!.motions;
  return {
    name: 'walk',
    share: walkedMeters / walk!.meters!,
    from: { name: 'stand', share: 0, kept: 1 - smoothstep(0, 1, pace) },
  };
}

/**
 * Lets a figure grow by so much, or at once where nobody sees it. `total` is what it has walked, as
 * `Drawn` tells. Shorter legs take more steps for the same way, so that is counted anew. Otherwise
 * the legs of somebody who has come far would whirl while they grow by a finger's breadth.
 */
export function growTo(figure: Figure, most: number, total: number): void {
  const strideOf = ({ growth, height }: Figure): number => {
    const { variant, size } = figureFor(growth, height);
    return size * objectModel('walker', variant).joints!.motions.walk!.meters!;
  };
  const { wanted, height, growth } = figure;
  const grown = growthOf(wanted);
  if (height === wanted.height && growth === grown) return;
  const before = strideOf(figure);
  figure.height += clamp(wanted.height - height, -most, most);
  figure.growth += clamp(grown - growth, -most, most);
  figure.walked += total * (strideOf(figure) / before - 1);
}

interface Drawn {
  x: number;
  z: number;
  /** Null on open ground, where the ground itself tells. */
  y: number | null;
  heading: number;
  pace: number;
  walked: number;
  hidden: boolean;
  /** Direction of the way there, and how far to the right of its middle they walk. */
  ahead: number;
  right: number;
}

/** How far a way is from its last door, or from the first one if that is closer. */
export function doorAway({ outMeters, wayMeters, inMeters }: Trip, at: number): number {
  return Math.min(
    outMeters > 0 ? at - outMeters : Infinity,
    inMeters > 0 ? outMeters + wayMeters - at : Infinity,
  );
}

/** A place on the curve that people take, the same distance before and after it. */
function onCurve(line: Line, at: number): Spot {
  return curveAt(line, at, Math.min(BEND, at, lengthOf(line) - at));
}

/**
 * Where a way leads around some place, as x and z. In the middle of a bend, that is shorter, and so
 * those who go together come closer to each other there. But they never come to one place.
 */
function aheadAt(line: Line, at: number): Spot {
  const from = Math.max(0, at - BEND_BESIDE);
  const until = Math.min(lengthOf(line), at + BEND_BESIDE);
  const [[ax, az], [bx, bz]] = [onCurve(line, from), onCurve(line, until)];
  const span = Math.max(LOOKS, until - from);
  const long = Math.max(0.2, Math.hypot(bx - ax, bz - az) / span);
  const by = Math.max(1, LEAST_AHEAD / long) / span;
  return [(bx - ax) * by, (bz - az) * by];
}

/** How far those who walk along a line turn from one place of it to a later one. */
function turnAlong(line: Line, from: number, to: number): number {
  const [[ax, az], [bx, bz]] = [aheadAt(line, from), aheadAt(line, to)];
  const least = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
  const whole = 2 * Math.PI;
  return least + whole * Math.round((turnBetween(line, from, to) - least) / whole);
}

/**
 * How far a group that walks around some place of its line has to turn to stand at `goals`, as an
 * angle from x to z. See `turnOf`. Nobody counts here who goes aside or falls behind for a moment.
 */
function turnFrom({ line, company }: Walk, at: number, goals: readonly Spot[]): number {
  const [dx, dz] = aheadAt(line, at);
  const usual = company.map(({ left, behind }): Spot => [
    dz * left - dx * behind,
    -dx * left - dz * behind,
  ]);
  return turnOf(usual, goals);
}

/** How much of a group walks one behind the other because of a door, from 0 to 1. */
function lineAt({ outMeters, wayMeters, inMeters }: Trip, at: number): number {
  const front = outMeters + wayMeters;
  return Math.max(
    outMeters > 0 ? smoothstep(DOOR_METERS, 0, at - outMeters - SINGLE_FILE) : 0,
    inMeters > 0 ? smoothstep(DOOR_METERS, 0, front - SINGLE_FILE - at) : 0,
  );
}

/** How much of a group walks side by side, from 0 to 1. */
const besideAt = ({ trip, file }: Walk, at: number): number => (1 - lineAt(trip, at)) * (1 - file);

/**
 * Where one of a group walks beside the line, and how far to the right. `walked` are the meters that
 * each of them has come. Side by side, they turn as one around a corner: whoever is half a step
 * behind is that far behind the first one, and not farther back on the line. Otherwise the first
 * one would come back from a sharp corner right through the others.
 */
function besideLine(
  walk: Walk,
  index: number,
  walked: readonly number[],
): { spot: Spot; right: number } {
  const { trip, line, to } = walk;
  const { outMeters, wayMeters, inMeters, moving } = trip;
  const front = outMeters + wayMeters;
  const own = walked[index]!;
  const behind = (1 - lineAt(trip, own)) ** 2 * Math.max(0, walked[0]! - own);
  const at = own + behind;
  const [x, z] = onCurve(line, at);
  const [dx, dz] = aheadAt(line, at);
  const [after, before] = to.narrow ?? [walk.from.leaves ?? 0, 0];
  const fromStart = moving ? ASIDE_WITHIN : at - outMeters - after;
  const fromEnd = Math.min(fromStart, front - at - before);
  // In front of a door they fall in behind each other, in the middle of the way.
  const { left } = walk.company[index]!;
  const middle = Math.max(0, fromEnd - (outMeters + inMeters > 0 ? SINGLE_FILE : 0));
  const right = ASIDE * smoothstep(0, ASIDE_WITHIN, middle) - left * besideAt(walk, own);
  const { aside } = walk.figures[index]!;
  const beside = right + aside * smoothstep(0, DOOR_METERS, doorAway(trip, at));
  return { spot: [x - dz * beside - dx * behind, z + dx * beside - dz * behind], right };
}

/**
 * Where all of a group are, apart from everybody else outside, once each of them has come so many
 * meters of their way.
 */
function placesAt(walk: Walk, walked: readonly number[]): readonly Spot[] {
  const { trip, line, stands, figures } = walk;
  const front = trip.outMeters + trip.wayMeters;
  let spots: readonly Spot[] = walked.map((_, i) => besideLine(walk, i, walked).spot);
  // All of them turn together, so they have one share of the way to where they stand.
  const within = walked.length > 1 ? TAKES_PLACES : SPREADS;
  const share =
    walked.reduce((sum, at) => sum + smoothstep(front - within, front, at), 0) / walked.length;
  if (stands && share > 0) {
    const goals = stands.map(({ x, z }): Spot => [x, z]);
    const turn = turnFrom(walk, front, goals) + turnAlong(line, walked[0]!, front);
    spots = regrouped(spots, goals, share, turn);
  }
  const shifted = figures.map(({ shift }) => shift !== NO_SHIFT);
  const kept = Math.min(
    ...figures.map(({ shift }, i) => (shifted[i] ? keptOf(shift, trip, walked[i]!) : 1)),
  );
  const first = shifted.indexOf(true);
  if (kept === 0 || first < 0) return spots;
  const [x, z] = middleOf(spots);
  const were = figures.map(({ shift }, i): Spot =>
    shifted[i] ? [x + shift.x, z + shift.z] : spots[i]!,
  );
  const { from } = figures[first]!.shift;
  const turn = turnFrom(walk, from, were) - turnAlong(line, from, walked[first]!);
  return regrouped(spots, were, kept, turn);
}

/**
 * How much is left of a shift. It gets smaller only as they walk, so nobody glides on the spot. On a
 * way of a step or two, it is gone at the end, or they would do their work from beside their place.
 */
function keptOf({ x, z, from }: Shift, trip: Trip, at: number): number {
  const left = trip.outMeters + trip.wayMeters + trip.inMeters - from;
  const within = Math.min(EASE_METERS, Math.max(left, Math.hypot(x, z)));
  const gone = 1 - smoothstep(0, within, at - from);
  // A doorway is as wide as one person.
  const room = (meters: number): number => smoothstep(0, DOOR_METERS, doorAway(trip, meters));
  const before = room(from);
  return before > 0.02 ? gone * Math.min(1, room(at) / before) : gone;
}

/** How far each of a group has come along the line at `t` seconds of their way. */
function walkedBy(walk: Walk, t: number): number[] {
  const { trip, company, file } = walk;
  const { outMeters, wayMeters, gaps } = trip;
  const front = outMeters + wayMeters;
  const first = momentOf(trip, t).atMeters;
  return company.map(({ behind }, i) => {
    const { atMeters: at } = i === 0 ? { atMeters: first } : momentOf(trip, t, i);
    if (at <= outMeters || at >= front || i === 0) return at;
    // They are behind each other before they lose the room beside each other.
    const beside = besideAt(walk, at) ** 2;
    // Where they set out and where they stop, nobody is behind the others.
    const falls = clamp((first - at) / gaps[i]!, 0, 1);
    // Nobody is anywhere but on the line in front of a door, and all come to one place at the end.
    const isApart = clamp(Math.min(doorAway(trip, at), front - at) / DOOR_METERS, 0, 1);
    const back = file * i * (IN_FILE - IN_LINE) * isApart - (gaps[i]! - behind) * falls * beside;
    return Math.max(outMeters, at - back);
  });
}

/** Where one figure of a group is. */
export function drawn(walk: Walk, index: number, seconds: number): Drawn {
  const { trip, line, figures, to, stands, pace: share } = walk;
  const { outMeters, inMeters, speed } = trip;
  const t = seconds - walk.began;
  const now = momentOf(trip, t, index);
  const front = outMeters + trip.wayMeters;
  const isOut = now.atMeters > outMeters && now.atMeters < front;
  const walked = walkedBy(walk, t);
  const at = walked[index]!;
  const [x, z] = placesAt(walk, walked)[index]!;
  const { right } = besideLine(walk, index, walked);
  /** Where they are a little before or after this moment. */
  const near = (meters: number): Spot =>
    placesAt(
      walk,
      walked.map((one) => clamp(one + meters, 0, lengthOf(line))),
    )[index]!;
  const [[ax, az], [bx, bz]] = [near(-LOOKS), near(LOOKS)];
  const ahead = Math.atan2(bx - ax, bz - az);
  let heading = ahead;
  // Whoever has arrived turns to what they came for.
  if (inMeters === 0) {
    const looks = stands?.[index]!.heading ?? to.heading;
    heading += turnTo(heading, looks) * smoothstep(0, TURN_SECONDS, t - timesOf(trip).there);
  }
  const { shift, drift, walked: before } = figures[index]!;
  const turns = shift.isStanding ? EASE_SECONDS.standing : EASE_SECONDS.walking;
  heading += shift.heading * (1 - smoothstep(0, turns, seconds - shift.since));
  const goes = now.pace * share * speed;
  return {
    ...{ x, z },
    y: isOut || (outMeters === 0 && at <= 0) || inMeters === 0 ? null : pointAt(line, at)[1],
    // Whoever goes aside looks where they go, and whoever stands looks ahead.
    heading:
      heading - Math.atan((drift * Math.min(1, goes / LOOKS_ASIDE)) / Math.max(LOOKS_ASIDE, goes)),
    pace: now.pace * share,
    walked: before + at,
    hidden: now.hidden,
    ahead,
    right,
  };
}

/** Some of a group that has arrived, as a walk of their own. Each of them stays where they stand. */
export function onlyThose(walk: Walk, isOne: (figure: Figure) => boolean): Walk {
  const rows = [...walk.figures.keys()].filter((row) => isOne(walk.figures[row]!));
  const those = <T>(all: readonly T[]): T[] => rows.map((row) => all[row]!);
  const trip = { ...walk.trip, gaps: those(walk.trip.gaps) };
  return {
    ...walk,
    ...{ figures: those(walk.figures), company: those(walk.company), trip },
    stands: walk.stands && those(walk.stands),
    // Fewer people come out of a door sooner, and nobody has stood there for longer because of it.
    began: walk.began + timesOf(walk.trip).settled - timesOf(trip).settled,
  };
}

/** Where all of a group are. */
export const spotsOf = (walk: Walk, seconds: number): Spot[] =>
  walk.figures.map((_, i) => {
    const { x, z } = drawn(walk, i, seconds);
    return [x, z];
  });

/** Where somebody is on their way, as far as it matters for where they could go instead. */
export type Stage = 'waiting' | 'door' | 'from' | 'to' | 'there' | 'inside';

export function stageOf(walk: Walk, seconds: number): Stage {
  const { trip, from, to, line, began } = walk;
  const t = seconds - began;
  const { there, settled } = timesOf(trip);
  if (trip.outMeters > 0 && t <= 0) return 'waiting';
  if (isComingOut(walk, seconds)) return 'door';
  const isIn = trip.inMeters > 0;
  if (t >= there) return !isIn ? 'there' : t >= settled ? 'inside' : 'door';
  const { atMeters } = momentOf(trip, t);
  if (atMeters >= trip.outMeters + trip.wayMeters - 0.5) return 'door';
  const [x, , z] = pointAt(line, atMeters);
  return nearnessTo(from.path, x, z) <= nearnessTo(to.path, x, z) ? 'from' : 'to';
}

/** Whether some of a group are still behind the door that they come out of, or in it. */
export function isComingOut({ trip, began }: Walk, seconds: number): boolean {
  const { out, gathered } = timesOf(trip);
  const t = seconds - began;
  return trip.outMeters > 0 && t > 0 && t < Math.max(out, gathered);
}

/** Whether the line of a walk leads past a place at some distance, in meters. */
export function leadsPast(
  { to, line: { points } }: Walk,
  { x, z }: { x: number; z: number },
): boolean {
  const apart = to.isExact ? PAST_CART : PAST_ITS_END;
  for (let i = 0; i + 5 < points.length; i += 3) {
    const [ax, az] = [points[i]!, points[i + 2]!];
    const [bx, bz] = [points[i + 3]! - ax, points[i + 5]! - az];
    const t = clamp(((x - ax) * bx + (z - az) * bz) / Math.max(1e-6, bx * bx + bz * bz), 0, 1);
    if (Math.hypot(ax + bx * t - x, az + bz * t - z) < apart) return false;
  }
  return true;
}

function nearnessTo(path: ArrayLike<number>, x: number, z: number): number {
  let least = Infinity;
  for (let i = 0; i + 3 < path.length; i += 2) {
    const [ax, az] = [path[i]!, path[i + 1]!];
    const [bx, bz] = [path[i + 2]! - ax, path[i + 3]! - az];
    const t = clamp(((x - ax) * bx + (z - az) * bz) / Math.max(1e-6, bx * bx + bz * bz), 0, 1);
    least = Math.min(least, Math.hypot(ax + bx * t - x, az + bz * t - z));
  }
  return least;
}

/** Whether a group is between its two ends, where nobody stands at a door any more. */
export function isOnWay({ trip, began }: Walk, seconds: number): boolean {
  const { gathered, there } = timesOf(trip);
  return seconds - began > gathered && seconds - began < there;
}

/** Lets a group wait for others, or go on. */
export function slowDown(
  walk: Walk,
  advice: readonly Advice[],
  seconds: number,
  passed: number,
): void {
  const place = walk.waits?.meters ?? 0;
  const isInLine = place > 0;
  const isWalking = isOnWay(walk, seconds);
  let wanted = isWalking ? Math.min(1, ...advice.map(({ pace }) => pace)) : 1;
  // Whoever has stood for long goes on, or two could wait for each other all day.
  if (walk.stood > PATIENCE) walk.stood = -PATIENCE;
  if (walk.stood < 0) wanted = 1;
  // The door shuts behind them first. It would stay open for as long as they stand.
  if (walk.turn && !isComingOut(walk, seconds)) wanted = 0;
  if (isInLine)
    wanted = Math.min(wanted, clamp((metersLeft(walk, seconds) - place) / STOPS_WITHIN, 0, 1));
  walk.pace = clamp(wanted, walk.pace - PACE_GAIN * passed, walk.pace + PACE_GAIN * passed);
  const isHeld = walk.pace < 0.1 && !isInLine;
  walk.stood = isHeld || walk.stood < 0 ? walk.stood + passed : 0;
  const isInFile = isInLine || advice.some(({ inFile }) => inFile);
  // Whoever stands stays where they stand.
  const most = (passed / FILE_SECONDS) * walk.pace;
  walk.file = clamp(isInFile ? 1 : 0, walk.file - most / 2, walk.file + most);
  if (isWalking) walk.began += (1 - walk.pace) * passed;
}

/** How far the first of a group still has to walk to the end, or to the ground before the door. */
export function metersLeft({ trip, began }: Walk, seconds: number): number {
  return trip.outMeters + trip.wayMeters - momentOf(trip, seconds - began).atMeters;
}

/** Moves a figure to the side as others need it, and back again, while it walks. */
export function stepAside(
  figure: Figure,
  { left, right: most, isWide, isShut }: Advice,
  {
    right,
    speed,
    passed,
    room,
  }: { right: number; speed: number; passed: number; room: { left: number; right: number } },
): void {
  const { aside, drift } = figure;
  const farthest = isWide ? AROUND_CART : MOST_ASIDE;
  const low = Math.min(aside - left, farthest - right);
  const high = Math.max(aside + most, -farthest - right);
  // Nobody makes room by going into a wall. Their own way is always free.
  const sides = [isShut?.left ? 0 : -Infinity, isShut?.right ? 0 : Infinity] as const;
  const wished = clamp(Math.max(low, Math.min(0, high)), ...sides);
  const target = clamp(wished, Math.min(0, aside - room.left), Math.max(0, aside + room.right));
  const { away, back } = ASIDE_SPEED;
  const isPressed = target !== wished;
  const fastest = Math.abs(target) > Math.abs(aside) || isPressed ? away : back;
  // Whoever stands cannot glide to the side.
  const share = Math.min(1, speed / 0.5);
  const wanted = clamp((target - aside) * 2.5, -fastest, fastest) * share;
  figure.drift = clamp(wanted, drift - ASIDE_GAIN * passed, drift + ASIDE_GAIN * passed);
  if (share === 0) figure.drift = 0;
  figure.aside += figure.drift * passed;
}
