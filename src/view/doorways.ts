/**
 * Who goes through which door next, and where everybody else waits.
 *
 * A lock takes one person at a time, in or out. So whoever comes to a door that others use gets in
 * line: one behind the other, each at a place of their own, and in the order in which they came.
 * And nobody sets out for a door where they would have to wait for long.
 */

import { timesOf, type TripTimes } from './doors.ts';
import type { Place } from './places.ts';
import { IN_FILE, metersLeft, type Walk } from './walk.ts';

/** The first of a line stands this far from the ground in front of the door, in meters. */
const LETS_OUT = 4;
/** Whoever comes this close to the end of a line is in it, in meters. */
const JOINS = 3;
/** The last of a group has gone so long when the next ones are out of the door, in seconds. */
const LETS_GO = 1.5;
/** Nobody sets out for a door where they would wait longer than this, in seconds. */
const MAY_WAIT = 6;
/** Whoever comes down a ramp is out of the way so far after it, in meters. */
const PAST_RAMP = 1.5;

/** A place in the line before a door. */
export interface InLine {
  /** Whoever has a lower one goes first. */
  ticket: number;
  /** How far from the ground in front of the door they wait, or 0 for whoever goes in now. */
  meters: number;
}

/** The times of a walk, and the seconds since it began. */
type Timed = TripTimes & { walk: Walk; t: number };

function timed(walk: Walk, seconds: number): Timed {
  const times = timesOf(walk.trip);
  // No door shuts behind whoever comes out of a hold, and there is no room on the way to pass them.
  const out = walk.from.isHold ? times.out + secondsWithin(walk, walk.trip.outMeters) : times.out;
  return { ...times, out, ...{ walk, t: seconds - walk.began } };
}
const secondsWithin = ({ trip }: Walk, meters: number): number => (meters + PAST_RAMP) / trip.speed;

/** Whether somebody is on the ramp or in the hold on their way in. */
const isOnRamp = ({ walk, t, there }: Timed, { key, isHold }: Place): boolean =>
  !!isHold &&
  walk.to.key === key &&
  t < there &&
  there - t < secondsWithin(walk, walk.trip.inMeters);

/** Whether somebody comes out of a door just now. */
const comesOut = ({ walk, t, out }: Timed, { key }: Place): boolean =>
  walk.trip.outMeters > 0 && walk.from.key === key && t >= 0 && t < out;

/**
 * Whether a group still gathers in front of the door that it came out of, or will do so in some
 * seconds. Whoever comes out behind them would stand in their middle.
 */
const gathers = ({ walk, t, gathered }: Timed, { key }: Place, later = 0): boolean =>
  walk.trip.outMeters > 0 && walk.from.key === key && t >= 0 && t < gathered - later;

/** Whether somebody is on the way to a door, or goes in there. */
const goesIn = ({ walk, t, settled }: Timed, { key }: Place): boolean =>
  walk.trip.inMeters > 0 && walk.to.key === key && t > 0 && t < settled;

/** Meters from the first to the last of a group in a line. */
const depthOf = ({ figures, trip }: Walk): number =>
  Math.max((figures.length - 1) * IN_FILE, ...trip.gaps);

/** Keeps the lines before the doors of one town. */
export class Doorways {
  private tickets = 0;

  /**
   * Gives everybody a place who comes to a door, and lets those who wait move up. `apart` tells the
   * meters from the last of a group to the first of the next one.
   */
  lineUp(
    walks: readonly Walk[],
    seconds: number,
    apart: (ahead: Walk, behind: Walk) => number,
  ): void {
    const all = walks.map((walk) => timed(walk, seconds));
    const lines = new Map<string, Timed[]>();
    const coming: { one: Timed; left: number }[] = [];
    for (const one of all) {
      const { walk, t, gathered, settled } = one;
      const { trip, to, turn, waits } = walk;
      if (trip.inMeters <= 0 || turn || t <= gathered || t >= settled) walk.waits = null;
      else if (!waits) coming.push({ one, left: metersLeft(walk, seconds) });
      else lines.set(to.key, [...(lines.get(to.key) ?? []), one]);
    }
    const ticketOf = ({ walk }: Timed): number => walk.waits!.ticket;
    for (const line of lines.values()) line.sort((a, b) => ticketOf(a) - ticketOf(b));
    for (const { one, left } of coming.sort((a, b) => a.left - b.left)) {
      const { walk } = one;
      const line = lines.get(walk.to.key) ?? [];
      const last = line.at(-1)?.walk;
      const end = Math.max(
        LETS_OUT,
        last ? last.waits!.meters + depthOf(last) + apart(last, walk) : 0,
      );
      if (left > end + JOINS) continue;
      walk.waits = { ticket: (this.tickets += 1), meters: end };
      lines.set(walk.to.key, [...line, one]);
    }
    for (const line of lines.values()) {
      const [{ walk: first }] = line as [Timed];
      const isBlocked = all.some((one) => comesOut(one, first.to));
      let next = isBlocked ? LETS_OUT : 0;
      for (const [i, { walk, t, there, settled }] of line.entries()) {
        const behind = line[i + 1]?.walk;
        if (t >= there) {
          // Whoever comes next arrives when the door has shut behind this one.
          walk.waits!.meters = 0;
          next = (settled - t) * walk.trip.speed > LETS_OUT ? LETS_OUT : next;
          continue;
        }
        walk.waits!.meters = next;
        next = next < LETS_OUT || !behind ? LETS_OUT : next + depthOf(walk) + apart(walk, behind);
      }
    }
  }

  /** Whether some people may come out of their door now, and would not wait for long at the next. */
  maySetOut(walk: Walk, walks: readonly Walk[], seconds: number): boolean {
    const { trip, from } = walk;
    const { gathered: takes, there } = timesOf(trip);
    const others = othersOf(walk, walks, seconds);
    const reaches = Math.max(0, trip.outMeters / trip.speed - LETS_GO);
    const isFree = others.every((one) => {
      if (comesOut(one, from) || gathers(one, from, reaches)) return false;
      if (isOnRamp(one, from)) return false;
      // Whoever comes to this door goes first.
      return !goesIn(one, from) || takes < one.there - one.t - LETS_OUT / one.walk.trip.speed;
    });
    return isFree && waitOf(walk, there, others) <= MAY_WAIT;
  }

  /** Whether somebody is in a doorway that others use as well, or would wait for one for long. */
  isBusy(walk: Walk, walks: readonly Walk[], seconds: number): boolean {
    const one = timed(walk, seconds);
    const others = othersOf(walk, walks, seconds);
    const { trip, from, to } = walk;
    const uses = (who: Timed, door: Place): boolean =>
      gathers(who, door) || (goesIn(who, door) && who.t >= who.there);
    const isIn = (door: Place): boolean => uses(one, door) && others.some((who) => uses(who, door));
    if (isIn(from) || isIn(to)) return true;
    return trip.inMeters > 0 && goesIn(one, to) && waitOf(walk, one.there - one.t, others) > 0;
  }
}

const othersOf = (walk: Walk, walks: readonly Walk[], seconds: number): Timed[] =>
  walks.filter((one) => one !== walk).map((one) => timed(one, seconds));

/** Seconds that somebody would wait who is at the door of their goal in `comesIn` seconds. */
function waitOf({ to }: Walk, comesIn: number, others: readonly Timed[]): number {
  // Everybody who gets there first takes a while.
  const isFreeAt = others
    .filter((one) => goesIn(one, to))
    .map(({ t, there, settled }) => ({ comes: there - t, takes: settled - Math.max(t, there) }))
    .filter(({ comes }) => comes <= comesIn)
    .sort((a, b) => a.comes - b.comes)
    .reduce((at, { comes, takes }) => Math.max(at, comes) + takes, 0);
  return isFreeAt - comesIn;
}
