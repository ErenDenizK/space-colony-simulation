/**
 * People who empty the hold of their ship by hand.
 *
 * Each takes a crate where nobody sees it from outside, carries it down the ramp, and sets it down on
 * a pallet beside the way to the yard or the shelves. They go back with empty hands. Once a pallet
 * is full, they fold an empty crate flat and take it back with them, so nothing is ever taken away by
 * nobody. What is left in the hold and lies on the shelves changes while one of them is there.
 */

import { smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { Handling } from './holding.ts';
import { CRATE, CRATE_LOOKS, crateHeight, crateVariant, PALLET } from './objects/haulage.ts';
import { PALLET_AHEAD, type Place, type Unloaded } from './places.ts';
import type { Placement } from './settlement.ts';
import type { Outsider } from './traffic.ts';
import { turnTo } from './walk.ts';

/** Where somebody carries a crate: ahead of them, and its floor above the ground, in meters. */
const CARRIED = { ahead: 0.37, up: 0.87 };
/** Two columns of crates stand on a pallet, so far from its middle, in meters. */
const COLUMN = 0.27;
const COLUMNS = 2;
/** With so many crates, a pallet is full, and the next one has an empty crate to fold. */
export const FULL = 4;
/** Most crates on a pallet that somebody looks at for the first time. */
const AT_FIRST = 1;
/** Seconds until somebody stands still, and in which they do what they do there. */
const TAKES = { turn: 0.9, put: 1.8, reach: 0.9, fold: 1, lift: 1.5 };
/** A crate passes over another one with so much air, in meters. */
const OVER = 0.03;
/** What somebody holds a crate by, as a share of its height. */
const GRIP = 0.68;
/** After so many seconds without anybody, what is left changes by itself, as in `works.ts`. */
export const ALONE = 45;
/** Somebody who has not come out of the hold after so many seconds has gone another way. */
const INSIDE = 40;

interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}
interface Crate {
  /** Keeps its number for as long as it is seen. */
  readonly id: number;
  /** From 0 for a whole crate to 1 for a flat one. */
  folded: number;
}
/** Somebody on the way, with what they have in their hands. */
interface Carrier {
  leg: string;
  crate: Crate | null;
  /** When they came to the pallet, and since when they reach for an empty crate there. */
  there: number | null;
  reached: number | null;
  /** The column from which they have taken it. */
  column: number;
}
interface Pallet extends Pose {
  readonly columns: readonly Crate[][];
}
/** A crate or pallet, with a number that tells it from all others. */
export interface Stowed extends Placement {
  readonly figure: number;
}
/** A number that follows the state only while somebody is there. */
interface Lagging {
  shown: string;
  /** When it was last right, in seconds. */
  right: number;
}

const isPallet = (key: string): boolean => key.includes(' pallet ');
const isHold = (key: string): boolean => key.startsWith('hold');

/** The way of a crate between a pair of hands and a pallet: up, over the others, and down. */
function over(from: Pose, to: Pose, least: number, share: number): Pose {
  const top = Math.max(from.y, to.y, least);
  const part = (a: number, b: number): number => smoothstep(a, b, share);
  const along = part(0.15, 0.6);
  const up = from.y + (top - from.y) * part(0, 0.2);
  return {
    x: from.x + (to.x - from.x) * along,
    z: from.z + (to.z - from.z) * along,
    y: up + (to.y - top) * part(0.55, 1),
    heading: from.heading + turnTo(from.heading, to.heading) * along,
  };
}

/** From here to a pallet, somebody lifts a crate over what stands there, in meters. */
const LIFTS = [1.9, 1.2] as const;

/** Where somebody holds a crate. Whoever turns beside a pallet holds it over the others. */
function inHands(by: Outsider, pallet: Pallet | undefined): Pose {
  const pose = beforeChest(by);
  if (!pallet) return pose;
  const clear = Math.max(...pallet.columns.map((_, column) => topOf(pallet, column))) + OVER;
  const near = 1 - smoothstep(LIFTS[1], LIFTS[0], Math.hypot(pallet.x - by.x, pallet.z - by.z));
  return { ...pose, y: pose.y + Math.max(0, clear - pose.y) * near };
}
const beforeChest = ({ x, y, z, heading, scale }: Outsider): Pose => ({
  x: x + Math.sin(heading) * CARRIED.ahead * scale,
  y: y + CARRIED.up * scale,
  z: z + Math.cos(heading) * CARRIED.ahead * scale,
  heading,
});

const onPallet = ({ x, y, z, heading }: Pallet, column: number, layer: number): Pose => {
  const left = (column === 0 ? -1 : 1) * COLUMN;
  return {
    x: x + Math.cos(heading) * left,
    y: y + PALLET.height + layer * CRATE.height,
    z: z - Math.sin(heading) * left,
    heading,
  };
};
const topOf = (pallet: Pallet, column: number): number =>
  onPallet(pallet, column, pallet.columns[column]!.length).y;

/** Two hands at the sides of a crate. Whoever reaches down or far ahead leans over. */
function holding(by: Outsider, { x, y, z, heading }: Pose, folded: number): Handling {
  const grip = (side: number): [number, number, number] => [
    x + Math.cos(heading) * side * (CRATE.width / 2 + 0.005),
    y + GRIP * crateHeight(folded),
    z - Math.sin(heading) * side * (CRATE.width / 2 + 0.005),
  ];
  const ahead = Math.sin(by.heading) * (x - by.x) + Math.cos(by.heading) * (z - by.z);
  const isLow = 1 - smoothstep(0.55, 0.9, y - by.y);
  const isFar = smoothstep(CARRIED.ahead + 0.03, PALLET_AHEAD, ahead);
  return { grips: { L: grip(1), R: grip(-1) }, stoop: isFar * Math.max(0.7, isLow) };
}

export class Unloading {
  private readonly carriers = new Map<number, Carrier>();
  private readonly pallets = new Map<string, Pallet>();
  /** Those who are in the hold, and since when. */
  private readonly inside = new Map<number, number>();
  private atShelves = false;
  private made = 0;
  private load: Lagging | null = null;
  private shelves: Lagging | null = null;
  private readonly floor: (x: number, z: number) => number;

  constructor(floor: (x: number, z: number) => number) {
    this.floor = floor;
  }

  /** Everybody who has something in their hands. They bring it to where it goes. */
  get busy(): readonly number[] {
    return [...this.carriers].flatMap(([person, { crate }]) => (crate ? [person] : []));
  }

  /**
   * Puts the pallets where people unload. With `atOnce`, nobody has seen what was there before. No
   * pallet comes or goes while somebody looks.
   */
  lay(places: Readonly<Record<Unloaded, readonly Place[]>> | null, atOnce: boolean): void {
    if (!atOnce) return;
    this.pallets.clear();
    this.carriers.clear();
    this.inside.clear();
    for (const { key, path, heading } of places ? [...places.yard, ...places.shelves] : []) {
      const x = path[0]! + Math.sin(heading) * PALLET_AHEAD;
      const z = path[1]! + Math.cos(heading) * PALLET_AHEAD;
      const columns: Crate[][] = Array.from({ length: COLUMNS }, () => []);
      const count = new RandomStream('pallet', key).integer(0, AT_FIRST);
      for (let i = 0; i < count; i += 1) columns[i % COLUMNS]!.push(this.newCrate());
      this.pallets.set(key, { x, z, y: this.floor(x, z), heading, columns });
    }
  }

  private newCrate(): Crate {
    return { id: (this.made += 1), folded: 0 };
  }

  /**
   * The version of the load that shows, which goes step by step to the one that the state has.
   * With null, it has to wait.
   */
  loadAt(wanted: number | null, seconds: number, atOnce: boolean): number {
    if (wanted === null && this.load) return Number(this.load.shown);
    const next = (): string => String(this.nextLoad(wanted!));
    const isSomebodyIn = this.inside.size > 0;
    this.load = this.lag(this.load, String(wanted), seconds, isSomebodyIn, atOnce, next);
    return Number(this.load.shown);
  }

  /** The version that comes after the one that shows now. */
  nextLoad(wanted: number): number {
    const shown = this.load ? Number(this.load.shown) : wanted;
    return shown + Math.sign(wanted - shown);
  }

  /** The same for all shelves, which change together. */
  shelvesAt(wanted: readonly number[], seconds: number, atOnce: boolean): readonly number[] {
    const now = wanted.join(' ');
    this.shelves = this.lag(this.shelves, now, seconds, this.atShelves, atOnce, () => now);
    return this.shelves.shown.split(' ').map(Number);
  }

  private lag(
    known: Lagging | null,
    wanted: string,
    seconds: number,
    isSomebodyThere: boolean,
    atOnce: boolean,
    next: (shown: string) => string,
  ): Lagging {
    if (!known || atOnce || known.shown === wanted) return { shown: wanted, right: seconds };
    if (!isSomebodyThere && seconds - known.right < ALONE) return known;
    return { shown: next(known.shown), right: seconds };
  }

  /** Lets everybody do what they are at, and returns what is drawn and what their hands do. */
  at(
    seconds: number,
    outside: readonly Outsider[],
  ): { carried: Stowed[]; hands: Map<number, Handling> } {
    const hands = new Map<number, Handling>();
    const carried: Stowed[] = [];
    const draw = ({ id, folded }: Crate, pose: Pose): void => {
      const variant = crateVariant(id % CRATE_LOOKS, folded);
      carried.push({
        ...{ kind: 'small-crate', variant, structure: null, scale: 1 },
        ...{ ...pose, figure: id },
      });
    };
    const seen = new Set<number>();
    this.atShelves = false;
    for (const by of outside) {
      const { person, leg, there } = by;
      if (!leg || seen.has(person)) continue;
      const known = this.carriers.get(person);
      if (!known && by.errand?.kind !== 'carry') continue;
      seen.add(person);
      this.inside.delete(person);
      if (there?.startsWith('shelves')) this.atShelves = true;
      const carrier = known ?? { leg: '', crate: null, there: null, reached: null, column: 0 };
      this.carriers.set(person, carrier);
      const way = `${leg.from} > ${leg.to}`;
      if (way !== carrier.leg) {
        // Whoever comes out of the hold has taken a crate there.
        if (isHold(leg.from) && isPallet(leg.to) && there === null) carrier.crate = this.newCrate();
        Object.assign(carrier, { leg: way, there: null, reached: null });
      }
      const pallet = there === null ? undefined : this.pallets.get(there);
      const act = pallet ? this.stow(carrier, pallet, by, seconds, draw) : null;
      if (act) hands.set(person, act);
      else if (carrier.crate) {
        const pose = inHands(by, this.pallets.get(leg.to) ?? this.pallets.get(leg.from));
        draw(carrier.crate, pose);
        hands.set(person, holding(by, pose, carrier.crate.folded));
      }
      if (there !== null && isHold(there)) this.inside.set(person, seconds);
    }
    for (const [person, { leg }] of [...this.carriers]) {
      if (seen.has(person)) continue;
      // Nobody sees them any more, behind the door of their house or in the hold.
      this.carriers.delete(person);
      if (isHold(leg.split(' > ')[1]!)) this.inside.set(person, seconds);
    }
    for (const [person, since] of [...this.inside])
      if (seconds - since > INSIDE || seconds < since) this.inside.delete(person);
    let nth = 0;
    for (const pallet of this.pallets.values()) {
      const { x, y, z, heading, columns } = pallet;
      carried.push({
        ...{ kind: 'pallet', variant: 0, structure: null, scale: 1 },
        ...{ x, y, z, heading, figure: (nth += 1) },
      });
      columns.forEach((column, c) =>
        column.forEach((crate, layer) => draw(crate, onPallet(pallet, c, layer))),
      );
    }
    return { carried, hands };
  }

  /** What somebody does who stands at a pallet, or null where their hands just hold what they have. */
  private stow(
    carrier: Carrier,
    pallet: Pallet,
    by: Outsider,
    seconds: number,
    draw: (crate: Crate, pose: Pose) => void,
  ): Handling | null {
    const { columns } = pallet;
    const t = seconds - (carrier.there ??= seconds) - TAKES.turn;
    const { crate } = carrier;
    if (crate?.folded === 0) {
      if (t <= 0) return null;
      // On the lower one of the two.
      const column = columns[1]!.length < columns[0]!.length ? 1 : 0;
      const layer = columns[column]!.length;
      const share = Math.min(1, t / TAKES.put);
      const clear = topOf(pallet, 1 - column) + OVER;
      const pose = over(inHands(by, pallet), onPallet(pallet, column, layer), clear, share);
      const hold = holding(by, pose, 0);
      if (share < 1) draw(crate, pose);
      else {
        columns[column]!.push(crate);
        carrier.crate = null;
        if (columns.flat().length >= FULL) carrier.reached = seconds;
      }
      return hold;
    }
    if (carrier.reached === null) return null;
    // The older one of both that lie on top has been emptied by now.
    const tops = columns.flatMap((column, c) => {
      const top = column.at(-1);
      return top ? [{ c, top, layer: column.length - 1 }] : [];
    });
    const since = seconds - carrier.reached;
    const lifted = since - TAKES.reach - TAKES.fold;
    if (!crate) {
      const { c, top, layer } = tops.reduce((a, b) => (b.top.id < a.top.id ? b : a));
      const pose = onPallet(pallet, c, layer);
      // `draw` has it from the pallet until it is lifted.
      top.folded = smoothstep(0, 1, (since - TAKES.reach) / TAKES.fold);
      if (lifted >= 0) {
        Object.assign(carrier, { crate: columns[c]!.pop()!, column: c });
        draw(top, pose);
      }
      return holding(by, pose, top.folded);
    }
    const share = lifted / TAKES.lift;
    if (share >= 1) return null;
    const { column } = carrier;
    const from = onPallet(pallet, column, columns[column]!.length);
    const pose = over(from, inHands(by, pallet), topOf(pallet, 1 - column) + OVER, share);
    draw(crate, pose);
    return holding(by, pose, 1);
  }
}
