/**
 * The streets of a town, as the ground shows them.
 *
 * A new building makes a street bend, and a few others become wider or narrower. While somebody
 * watches a town grow, this takes about a minute: feet wear the new piece into the ground, and
 * dust covers the old one with all prints on it.
 */

import { lerp, smoothstep } from '../core/math.ts';
import { shipWays } from './landing.ts';
import type { WornPath } from './paths.ts';
import type { InUse } from './prints.ts';
import type { Placement } from './settlement.ts';
import {
  nameOf,
  stretchesOf,
  troddenBy,
  wayNameOf,
  waysOf,
  widthFor,
  type Stretch,
  type Way,
} from './ways.ts';

/** How long that takes, in seconds, and in how many pieces. Each of them draws the ground anew. */
const WEARS_IN = 60;
const PIECES = 20;

/** Load of a way whose ground is half as worn as ground can be. The same as in `WAYS`. */
const HALF_WORN = 0.8;
/** A change of this share of the wear is not seen, so it comes at once. */
const UNSEEN = 0.01;

const wearOf = (load: number): number => load / (load + HALF_WORN);
const loadFor = (wear: number): number => (HALF_WORN * wear) / (1 - wear);

/**
 * A load on its way to another. The first people wear bare ground far more than the hundredth, so
 * the wear changes evenly, and not the number of people.
 */
function loadBetween(before: number, after: number, share: number): number {
  const [was, is] = [wearOf(before), wearOf(after)];
  return Math.abs(is - was) < UNSEEN ? after : loadFor(lerp(was, is, share));
}

/** Streets on their way from one state to another, of which `share` lies behind them. */
function between(before: readonly Stretch[], after: readonly Stretch[], share: number): Stretch[] {
  const old = new Map(before.map((stretch) => [nameOf(stretch), stretch]));
  const change = (was: Stretch, is: Stretch): Stretch => {
    const load = loadBetween(was.load, is.load, share);
    const isTurned = Math.hypot(was.from[0] - is.from[0], was.from[1] - is.from[1]) > 0.01;
    const [first, last] = isTurned ? [was.meets[1], was.meets[0]] : was.meets;
    return {
      ...{ from: is.from, to: is.to, load, half: load === is.load ? is.half : widthFor(load) },
      loads: loadBetween(was.loads, is.loads, share),
      meets: [lerp(first, is.meets[0], share), lerp(last, is.meets[1], share)],
    };
  };
  const unused = (stretch: Stretch): Stretch => ({ ...stretch, load: 0, loads: 0 });
  const now = after.map((is) => {
    const name = nameOf(is);
    const was = old.get(name) ?? unused(is);
    old.delete(name);
    return change(was, is);
  });
  return [...now, ...[...old.values()].map((was) => change(was, unused(was)))];
}

/** A way whose prints come or go: how many of them were there, and how many will be, from 0 to 1. */
interface Printed {
  name: string;
  way: Way;
  from: number;
  to: number;
  /** How much people still used it when it was last asked for. */
  used: number;
}

/** Knows the streets of one town, and what the ground shows of them. */
export class Streets {
  /** Every way that is ever walked, and how far each has been trodden in, from 0 to 1. */
  private ways: readonly Way[] = [];
  private trodden: readonly number[] = [];
  private printed: readonly Printed[] = [];
  private paths: readonly WornPath[] = [];
  /** Where the ways of the first ship begin. */
  private beatenKey = '';
  private before: readonly Stretch[] = [];
  private after: readonly Stretch[] = [];
  private shown: readonly Stretch[] = [];
  /** How many pieces of the change are done, and when it began, in seconds. */
  private done = PIECES;
  private began: number | null = null;

  /** Takes the paths of a town and tells how much of each thing in it stands, by row. */
  lay(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    grown: (row: number) => number,
  ): void {
    // The people of the first ship tread their own ways, where no plan of a town knows them.
    const led = new Set(paths.map(({ placement }) => placement));
    const beaten = shipWays(placements).filter(({ ends }) => !ends.some((row) => led.has(row)));
    const key = beaten.map(({ ends, points }) => [...ends, ...points[0]!].join()).join('/');
    const isNew = paths !== this.paths || key !== this.beatenKey;
    if (isNew) this.ways = [...(paths.length > 0 ? waysOf(placements, paths) : []), ...beaten];
    this.paths = paths;
    this.beatenKey = key;
    const trodden = this.ways.map((way) => troddenBy(way, grown));
    if (!isNew && trodden.every((one, i) => one === this.trodden[i])) return;
    this.trodden = trodden;
    const before = new Map(
      this.printed.map((one) => [one.name, { ...one, from: this.printsOn(one), to: 0 }]),
    );
    const printed = this.ways
      .filter((_, i) => trodden[i]! > 0)
      .map((way): Printed => {
        const name = wayNameOf(way);
        return { name, way, from: before.get(name)?.from ?? 0, to: 1, used: 1 };
      });
    for (const { name } of printed) before.delete(name);
    this.printed = [...printed, ...[...before.values()].filter(({ from }) => from > 0)];
    this.before = this.shown;
    this.after = stretchesOf(this.ways, grown);
    this.done = 0;
    this.began = null;
  }

  /** How much of the change lies behind the streets, from 0 to 1. */
  private get share(): number {
    return smoothstep(0, PIECES, this.done);
  }

  private printsOn({ from, to }: Printed): number {
    return lerp(from, to, this.share);
  }

  /** The ways with prints on them. `usedAt` tells how much people still use a thing, by row. */
  inUse(usedAt: (row: number) => number): InUse<Way>[] {
    return this.printed.map((one) => {
      // Whatever a street that is going led to has another row by now, or none.
      if (one.to > 0) one.used = Math.min(...one.way.ends.map(usedAt));
      return { what: one.way, used: one.used * this.printsOn(one) };
    });
  }

  /**
   * What the ground has to show after some seconds, or null if it shows that already. Without
   * seconds, all that has changed is there at once.
   */
  at(seconds: number | null): readonly Stretch[] | null {
    if (this.done === PIECES) return null;
    if (seconds !== null) this.began = Math.min(this.began ?? seconds, seconds);
    const passed = seconds === null ? Infinity : seconds - this.began!;
    const done = Math.min(PIECES, Math.floor((passed / WEARS_IN) * PIECES));
    if (done === this.done) return null;
    this.done = done;
    this.shown = done === PIECES ? this.after : between(this.before, this.after, this.share);
    if (done === PIECES) this.printed = this.printed.filter(({ to }) => to > 0);
    return this.shown;
  }
}
