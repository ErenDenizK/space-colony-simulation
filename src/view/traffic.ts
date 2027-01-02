/**
 * Who walks outside just now, and where they go: people on their errands, and rovers on the wide
 * tracks. Everyone keeps to a path that is really there.
 *
 * A hundred years can pass while somebody crosses the town. So a figure stays when the days run on,
 * and only what it stands for changes: whoever is on the same way on that day. Figures come out of
 * a door and go in at a door, and none of them appears or vanishes in between.
 *
 * On a slow day, somebody could follow them with the eye. Then each figure is one person until a door
 * has shut behind it, and whoever is needed elsewhere goes there on their own feet.
 */

import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { figureAt } from './figures.ts';
import { figureFor, growthOf, isChild, type Appearance } from './appearance.ts';
import { apartInLine, apartOnTheWay, STRANGERS, type BondOf } from './stance.ts';
import { placeFor, seatsOf, standsFor } from './arriving.ts';
import { enoughOf, type Circle } from './circles.ts';
import { companyFor, IN_LINE, inCompany, middleOf, shortestOrder, type Spot } from './together.ts';
import { makeRoom, type Advice, type Body } from './crowd.ts';
import { INNER_DOOR, momentOf, timesOf, tripSeconds, type Trip } from './doors.ts';
import { Doorways } from './doorways.ts';
import {
  ABOARD,
  RARE,
  type Coming,
  type Errand,
  type Goal,
  type Idle,
  type Outings,
} from './errands.ts';
import type { Movement } from './objects/motions.ts';
import type { Playing } from './play.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import type { HeightProbe, Place, Places } from './places.ts';
import { Rovers } from './rovers.ts';
import {
  BEND,
  doorAway,
  drawn,
  gait,
  growTo,
  isComingOut,
  isOnWay,
  leadsPast,
  metersLeft,
  NO_SHIFT,
  onlyThose,
  slowDown,
  spotsOf,
  stageOf,
  stepAside,
  turnTo,
  type Figure,
  type Walk,
} from './walk.ts';
import { lengthOf, lineOver, measured, pointAt, spotsAlong, type Line } from './walk-line.ts';

/** Most people whom the picture shows outside. Whoever sits with a host or at a table is not. */
export const MOST_WALKERS = 44;
/** Most of them who meet in circles, so that others are out as well. */
const MOST_IN_CIRCLES = MOST_WALKERS / 2;
const MOST_CIRCLES = 5;
/** Whoever is on the way home and closer to it than this is as good as in, in meters. */
const SOON_IN = 30;
/** Whoever has a new place in a circle so close to the old one goes there straight, in meters. */
const CLOSES_UP = 3;
/** Seconds within which a circle parts once its hour is over. */
const PART_SECONDS = 20;
/** While years fly by, no more figures than this come on top of those who have an errand today. */
const SPARE_WALKERS = 4;
/** Most groups that set out at once while years fly by. */
const MOST_STARTS = 2;
/** Seconds within which everybody sets out whom a new day or hour sends out. */
const START_SECONDS = 25;
/**
 * Nobody comes out earlier than this. Until then, whoever looks into their room sees the lamp go out
 * and come on again without them, or they would be in it and outside at once. A living colony looks
 * at its rooms every 4 s, and the lamp takes one more. See `rooms.ts`.
 */
const LEAVES_ROOM = 5.5;
/** About how long somebody takes to come out of one door and to go in at another, in seconds. */
const AT_DOORS = 9;
/** So much later somebody comes home whom the eye would see appear, in seconds. */
const LATER = 2;
/** Nobody goes aside closer to a door than this, in meters. */
const ROOM_FROM = 0.8;
/** Nobody is put somewhere along their way closer to others than this, in meters. */
const FREE = 0.8;
/** Most guests who are on their way to a visit at one time, so that others are out as well. */
const MOST_GUESTS = 12;
/** Share of the guests who are still on their way there in a new picture (invented). */
const STILL_COMING = 0.35;
/** A guest stays for so long after a visit, in seconds, until the room is drawn without them. */
const TAKES_LEAVE = 12;
/** How much wider than a body a cart is on each side, in meters. */
const CART_WIDER = 0.3;
/** What one figure's walk is ahead of the next one's, in meters. */
const STRIDE_APART = 0.55;
/** Whoever is faster than this walks, as a share of their usual speed. */
const MOVES = 0.5;
/** Moments further apart than this have nothing to do with each other, in seconds. */
const LONGEST_STEP = 0.5;
/** After so many seconds, somebody inside looks again whether they may set out. */
const ASKS_AGAIN = 1.5;
/**
 * How fast somebody can turn while they walk, in radians per second. The way around a sharp corner
 * is only a few steps long, and a body does not follow it like a compass.
 */
const TURNS = 4;
/** Seconds after which somebody who arrives at a site is told what to do. */
const ARRIVES = 0.8;
/** When somebody looks, a circle has been together for longer than anybody needs to turn. */
const ARRIVED_BEFORE = 60;
/** Most that a figure grows within a second, as a share of somebody who has grown up. */
const GROWTH = 0.08;

/** Somebody outside, with what they are out for. */
export interface Outsider extends Placement {
  /** Number of the figure. It stays the same, whoever it stands for. */
  figure: number;
  person: number;
  errand: Errand | null;
  /** Whether they are on the way home. */
  homeward: boolean;
  /** The place at which they stand, by its key, or null on the way. */
  there: string | null;
  /** The places between which they are, by their keys. Someone who stands has come to the second. */
  leg?: { readonly from: string; readonly to: string };
}

/** What somebody has left home for, and whether they are on the way back. */
export interface Gone {
  readonly errand: Errand;
  readonly homeward: boolean;
}

/** What the day asks for, and how the picture stands to it. */
export interface Plan {
  outings: Outings;
  seconds: number;
  /** Where the eye is going. People near it come first. */
  near: { x: number; z: number };
  /** Puts everybody somewhere along their way at once, when nobody sees it or the year jumps. */
  anew: boolean;
  /** Whether so many days pass that nobody could follow a single errand. */
  fast: boolean;
  /** Whether a building stands and is used on this day. */
  stands: (row: number) => boolean;
  /** What two people are to each other on this day. */
  bondOf: BondOf;
  /** Seconds until an hour of this day, as fast as the days pass now. Without it, there is time. */
  secondsUntil?: (hour: number) => number;
}

/** Tells people who build where to go next. See `works.ts`. */
export interface Foreman {
  /** The next place of somebody at another one, and the way there. Null leaves it to the errand. */
  next: (person: number, to: Errand['to'], at: Place) => { place: Place; corners: number[] } | null;
  /** Whether it has something to do for whoever comes to a goal. */
  leads: (to: Errand['to']) => boolean;
  /** Where people work whom it still leads, although the plan of the town has nothing there any more. */
  placeOf: (to: Errand['to']) => Place | null;
  /**
   * How far somebody can go to each side before they are in what is built, in meters. It is below 0
   * where they have to come back from that side.
   */
  roomBeside: (by: { x: number; z: number; heading: number }) => { left: number; right: number };
  /** Carts, as a few places in a row each. Others go around them as they do around people. */
  readonly bodies: readonly { puller: number | null; x: number; z: number; heading: number }[];
}

/** Whether somebody whose errand is over is gone once they are in there. A hold leads into its ship. */
const staysIn = ({ to, home }: Walk): boolean =>
  !!to.passage && (!to.isHold || structureOf(home) === ABOARD);

/** Keeps the figures outside one town. */
export class Traffic {
  private walks: Walk[] = [];
  /** The last moment at which everybody made room for everybody else, in seconds. */
  private roomMade = 0;
  /** The last moment that was drawn, in seconds. */
  private seenAt = 0;
  private readonly rovers: Rovers;
  private readonly doorways = new Doorways();
  private made = 0;
  /** Errands of people who first have to come in from the last one. */
  private pending: Wanted[] = [];
  /** People of circles for whom there was no room yet at the last plan. */
  private kept = 0;
  /** Meters from houses to places of circles, by both. They only tell who can be there in time. */
  private readonly wayMeters = new Map<string, number>();
  /** Whether years flew by at the last plan. */
  private wasFast = false;
  /** Nobody asks for work while people are only put somewhere. */
  private isPlacing = false;
  foreman: Foreman | null = null;
  /** Which buildings stood and were used on the day of the last plan. */
  private stands: Plan['stands'] = () => true;
  private bondOf: BondOf = () => STRANGERS;
  private near: Plan['near'] = { x: 0, z: 0 };
  private places: Places;
  private readonly height: HeightProbe;
  private rowOf: ReadonlyMap<number, number> = new Map();
  private readonly speedOf: (person: number) => number;

  constructor(
    plan: SettlementPlan,
    places: Places,
    height: HeightProbe,
    /** Meters per second at which somebody walks on this world. */
    speedOf: (person: number) => number,
  ) {
    this.speedOf = speedOf;
    this.height = height;
    this.rovers = new Rovers(height);
    this.places = places;
    this.resettle(plan, places);
  }

  /**
   * Hands over the town as it is laid out anew. Whoever is on their way goes on along the line that
   * they are on, and only turns off it where something is built now. Places have names, so nothing
   * else has to be found again.
   */
  resettle(plan: SettlementPlan, places: Places): void {
    const rows = new Map<number, number>();
    const tracks = new Map<number | string, Float32Array>();
    for (const { placement, points, width } of plan.paths) {
      const { structure, kind } = plan.placements[placement]!;
      if (structure !== null) rows.set(structure, placement);
      else if (kind === 'home-ship') rows.set(ABOARD, placement);
      if (width > 2 && kind !== 'landing-pad') tracks.set(structure ?? kind, points);
    }
    this.places = places;
    this.wayMeters.clear();
    this.rowOf = rows;
    this.rovers.lay(tracks);
    for (const walk of this.walks) walk.isOutdated = true;
    // Their rows are those of the old town. The next plan asks for them again.
    this.pending = [];
  }

  get isEmpty(): boolean {
    return this.walks.length === 0 && this.rovers.isEmpty;
  }

  /**
   * Whoever is not at home just now, and those who sit at a table in a building, by structure. While
   * the years fly by, the figures change who they are, and nobody can say so.
   */
  whereabouts(seconds: number): {
    away: ReadonlySet<number>;
    guests: ReadonlyMap<number, readonly number[]>;
    /** Whom the guests in a house visit, by its structure. */
    hosts: ReadonlyMap<number, number>;
  } {
    const away = new Set<number>();
    const guests = new Map<number, number[]>();
    const hosts = new Map<number, number>();
    for (const walk of this.wasFast ? [] : this.walks) {
      const stage = stageOf(walk, seconds);
      const { to, home, figures } = walk;
      if (stage === 'inside' && to.key === home.key) continue;
      const people = figures.map(({ person }) => person);
      for (const person of people) away.add(person);
      // Whoever is about to leave has put on their suit.
      const stays = stage === 'inside' && walk.trip.staySeconds === Infinity;
      const table = stays ? structureOf(to) : null;
      if (table === null) continue;
      guests.set(table, [...(guests.get(table) ?? []), ...people]);
      if (walk.errand?.kind === 'visit') hosts.set(table, walk.errand.about!);
    }
    return { away, guests, hosts };
  }

  /**
   * Everybody who has left home, with what for. Whoever is still behind their own door has not, or
   * is in again. While the years fly by, nobody can say so, as in `whereabouts`.
   */
  gone(seconds: number): ReadonlyMap<number, Gone> {
    const gone = new Map<number, Gone>();
    for (const walk of this.wasFast ? [] : this.walks) {
      const { from, to, home, figures, errand } = walk;
      const stage = stageOf(walk, seconds);
      const behind = stage === 'waiting' ? from : stage === 'inside' ? to : null;
      if (!errand || behind?.key === home.key) continue;
      const homeward = to.key === home.key;
      for (const { person } of figures) gone.set(person, { errand, homeward });
    }
    return gone;
  }

  /** About how many seconds somebody needs from where they are, or from their errand, to be home. */
  secondsBack({ to, people: [person] }: Errand, homes: Outings['homes']): number {
    const walk = this.walks.find(({ figures }) => figures.some((one) => one.person === person));
    if (walk) return AT_DOORS + metersHome(walk, this.seenAt) / this.speedOf(person!);
    const structure = insideOf(to);
    if (structure === null || !this.isUsed(this.stands)(structure)) return Infinity;
    const place = this.places.of(to, person!);
    return place?.passage ? AT_DOORS + this.secondsTo(place, person!, homes) : Infinity;
  }

  /**
   * Lets people come back from their errand so that they are in at home after some seconds, between
   * the two that `within` names. In a town, that is a longer way, so they have to be on it already.
   * They may be at any place that `isHidden` from the eye, or else they come out of the door of
   * where they were, and arrive later. Returns false where there is no way or no room for them.
   */
  bringHome(
    errand: Errand,
    looks: readonly Appearance[],
    seconds: number,
    within: readonly [number, number],
    isHidden: (x: number, z: number) => boolean,
  ): boolean {
    const { people, home: house, to } = errand;
    const isUsed = this.isUsed(this.stands);
    const home = isUsed(house) ? this.places.of({ structure: house }, people[0]!) : null;
    const goal = this.places.of(to, people[0]!);
    if (!home?.passage || !goal?.passage) return false;
    if (this.countAt(seconds) + people.length + this.kept > MOST_WALKERS) return false;
    this.start({ errand, home, goal, fetches: null, looks, away: 0 }, seconds, 'door', 0);
    const walk = this.walks.pop()!;
    const soonest = walk.began;
    const { settled } = timesOf(walk.trip);
    const canBe = (): boolean =>
      walk.began >= soonest ||
      (stageOf(walk, seconds) !== 'door' &&
        spotsOf(walk, seconds).every(([x, z]) => isHidden(x, z)) &&
        !this.isInTheWay(walk, seconds));
    const luck = new RandomStream('comes home', people[0]!, house);
    walk.began = seconds + luck.between(...within) - settled;
    // Otherwise a little farther away, where nobody sees them.
    while (!canBe()) walk.began = Math.min(soonest, walk.began + LATER);
    this.walks.push(walk);
    return true;
  }

  /** Whether somebody is on the ramp of a ship or in its hold, where one can see them. */
  isSeenInHold(seconds: number): boolean {
    return this.walks.some(({ trip, from, to, began }) => {
      const { atMeters, hidden } = momentOf(trip, seconds - began);
      const isIn = !!to.isHold && atMeters > trip.outMeters + trip.wayMeters;
      return !hidden && (isIn || (!!from.isHold && atMeters < trip.outMeters));
    });
  }

  /** Leads everybody to another place in the hold who is not on the ramp, as something is gone there. */
  moveHold(): void {
    const hold = this.places.of({ place: 'hold' }, 0);
    if (!hold?.isHold) return;
    for (const walk of this.walks) {
      if (walk.fetches?.isHold) walk.fetches = hold;
      if (!walk.to.isHold) continue;
      const { trip, line } = walk;
      const front = trip.outMeters + trip.wayMeters;
      const corners = line.along.findLastIndex((at) => at < front - 1e-3) + 1;
      const before = line.points.slice(0, 3 * corners);
      const inside = hold.passage!.points;
      walk.to = hold;
      walk.line = measured(Float32Array.from([...before, ...inside.flat()]));
      walk.trip = { ...trip, inMeters: lengthOf(walk.line) - front };
    }
  }

  /** Whom the figures stand for, by person. */
  get people(): ReadonlySet<number> {
    return new Set(this.walks.flatMap(({ figures }) => figures.map(({ person }) => person)));
  }

  // -------------------------------------------------------------------------
  // Ways

  private lineBetween(corners: number[], out: Place | null, into: Place | null): Line {
    const ground = lineOver(corners, this.height);
    const flat: number[] = [];
    // From the last place inside to the ground, and at the end the other way around.
    if (out?.passage)
      for (const point of out.passage.points.slice(1).toReversed()) flat.push(...point);
    flat.push(...ground.points);
    if (into?.passage) for (const point of into.passage.points.slice(1)) flat.push(...point);
    return measured(Float32Array.from(flat));
  }

  /**
   * Sends a walk from one of its ends to the other, or from where it is. `stood` tells where they
   * stand before it. Then somebody else may lead, so that nobody walks through the others. Where
   * they stay outside, they look for room among those who are there, unless they keep to the spot
   * that they have found before.
   */
  private setOut(
    walk: Walk,
    from: Place,
    goal: Place,
    seconds: number,
    { here, stood, keepsSpot = false }: From = {},
  ): void {
    let to = goal;
    const lead = (): void => {
      const corners = here?.cornersTo(to) ?? this.places.wayTo(from, to, this.stands);
      walk.line = this.lineBetween(corners, here ? null : from, to);
    };
    walk.from = from;
    walk.turn = null;
    lead();
    const companyOf = (order: readonly number[]): Walk['company'] => {
      const people = order.map((row) => walk.figures[row]!.person);
      return companyFor(people.length, (one, other) =>
        apartOnTheWay(this.bondOf(people[one]!, people[other]!)),
      );
    };
    // Whoever comes out of a door can walk beside the others as they will stand at the end.
    const seats = here || stood ? null : seatsOf(walk, to);
    const ends = stood ?? seats?.map(({ x, z }): Spot => [x, z]);
    if (ends) {
      const at = stood ? 0 : lengthOf(walk.line);
      const order = shortestOrder(ends, (one) => inCompany(walk.line, at, companyOf(one)));
      walk.figures = order.map((row) => walk.figures[row]!);
    }
    walk.company = companyOf(walk.figures.map((_, row) => row));
    // Whoever is led on at once needs no spot of their own among the things of a site.
    if (!to.passage && !to.isExact && !keepsSpot && !this.isLed(walk, to)) {
      const others = this.walks.filter((other) => other !== walk);
      to = placeFor(walk, goal, others, this.bondOf, this.places);
      // The way itself leads there, or they would shoot to the side in its last meters.
      if (to !== goal) lead();
    }
    walk.to = to;
    const inside = (place: Place): number => {
      const points = place.passage?.points ?? [];
      return points.slice(1).reduce((sum, [x, y, z], i) => {
        const [ax, ay, az] = points[i]!;
        return sum + Math.hypot(x - ax, y - ay, z - az);
      }, 0);
    };
    const outMeters = here ? 0 : inside(from);
    const inMeters = inside(to);
    const luck = new RandomStream('pace', walk.figures[0]!.person);
    // Whoever goes together goes as fast as the slowest of them.
    const slowest = Math.min(...walk.figures.map(({ person }) => this.speedOf(person)));
    const speed = luck.between(0.93, 1.07) * slowest * (to.pace ?? 1);
    walk.trip = {
      outMeters,
      inMeters,
      wayMeters: Math.max(0.05, lengthOf(walk.line) - outMeters - inMeters),
      speed,
      outOpens: here ? 0 : (from.passage?.openSeconds ?? 0),
      inOpens: to.passage?.openSeconds ?? 0,
      innerOpens: to.passage?.innerSeconds ?? 0,
      moving: here?.moving ?? false,
      gaps: walk.company.map((_, i) => i * IN_LINE),
      staySeconds: this.stayAt(walk, to, luck),
    };
    // A child stops wherever the run has brought them, and takes no last step to a mark.
    const isAtPlay = !!walk.errand && 'play' in walk.errand.to && !!to.isExact;
    walk.stands =
      to.passage || isAtPlay
        ? null
        : to.isExact
          ? [{ x: to.path[0]!, z: to.path[1]!, heading: to.heading }]
          : standsFor(walk, to, this.bondOf);
    walk.began = seconds;
  }

  /** A pallet for what somebody carries out of a hold, which nobody else uses. */
  private palletFor({ from, to, people }: Errand, asked: readonly Wanted[]): Place | null {
    if (!from || !('place' in from) || from.place !== 'hold' || !('place' in to)) return null;
    const pallets =
      to.place === 'yard' || to.place === 'shelves' ? this.places.unloading[to.place] : [];
    const own = this.walks.find(({ figures }) => figures.some((one) => one.person === people[0]));
    const taken = new Set([
      ...asked.map(({ goal }) => goal.key),
      ...this.walks.filter((walk) => walk !== own).map(({ goal }) => goal.key),
    ]);
    const isFree = ({ key }: Place): boolean => !taken.has(key);
    return pallets.find(({ key }) => key === own?.goal.key) ?? pallets.find(isFree) ?? null;
  }

  /** Whether somebody is told what to do as soon as they come to a site. */
  private isLed({ errand, figures, isOver }: Walk, to: Place): boolean {
    const isAlone = !!errand && !isOver && figures.length === 1;
    const isSite = !to.isExact && !to.passage && to.key.startsWith('site');
    return isAlone && isSite && !!this.foreman?.leads(errand.to);
  }

  /** Seconds that a group stays at a place. Where somebody leads them, they begin at once. */
  private stayAt(walk: Walk, to: Place, luck: RandomStream): number {
    if (this.isLed(walk, to)) return ARRIVES;
    return to.staySeconds * (to.isExact ? 1 : luck.between(0.8, 1.2));
  }

  /** Does something to a walk without letting anybody jump. */
  private smoothly(walk: Walk, seconds: number, change: () => void): void {
    const { line } = walk;
    const before = new Map(
      walk.figures.map((figure, i) => [figure, { row: i, was: drawn(walk, i, seconds) }]),
    );
    change();
    // Whoever goes on as before does not get anywhere anew.
    if (walk.line === line && walk.figures.every((one, i) => before.get(one)?.row === i)) return;
    for (const figure of walk.figures)
      Object.assign(figure, { shift: NO_SHIFT, aside: 0, drift: 0 });
    const after = walk.figures.map((_, i) => drawn(walk, i, seconds));
    const [x, z] = middleOf(after.map((now) => [now.x, now.z]));
    walk.figures.forEach((figure, i) => {
      const { was } = before.get(figure)!;
      const now = after[i]!;
      const from = now.walked - figure.walked;
      figure.walked += was.walked - now.walked;
      if (was.hidden || now.hidden) return;
      figure.shift = {
        ...{ x: was.x - x, z: was.z - z, heading: turnTo(now.heading, was.heading) },
        ...{ from, since: seconds, isStanding: !walk.trip.moving },
      };
    });
  }
  // -------------------------------------------------------------------------
  // Plans

  /** Tells whether a structure stands and is used, if `stands` says so of its row. */
  private isUsed(stands: Plan['stands']): (structure: number) => boolean {
    return (structure) => {
      const row = this.rowOf.get(structure);
      return row !== undefined && stands(row);
    };
  }

  /** Fits the figures to a day. `looksOf` tells what a person looks like on it. */
  plan(plan: Plan, looksOf: (person: number) => Appearance): void {
    const { outings, seconds, near, anew, fast, stands, bondOf, secondsUntil } = plan;
    this.stands = stands;
    this.bondOf = bondOf;
    this.near = near;
    this.pending = [];
    if (anew) this.walks = [];
    else this.at(seconds);
    const isUsed = this.isUsed(stands);
    this.places.gather(outings.circles ?? [], outings.homes, bondOf, outings.playing);
    const asked: Wanted[] = [];
    for (const errand of outings.errands) {
      // Nobody could see a circle come together, or children play, while the years fly by.
      if (fast && ('circle' in errand.to || 'play' in errand.to)) continue;
      const { people, home: house, to, kind } = errand;
      if (!isUsed(house)) continue;
      const inside = insideOf(to);
      if (inside !== null && kind !== 'repair' && !isUsed(inside)) continue;
      const home = this.places.of({ structure: house }, people[0]!);
      const found =
        this.palletFor(errand, asked) ??
        this.places.of(to, people[0]!, kind === 'repair', people) ??
        this.foreman?.placeOf(to) ??
        null;
      // One visit is one visit. Only in a flight, where each evening is another one, do they go
      // back and forth.
      const goal = found && kind === 'visit' && !fast ? { ...found, staySeconds: Infinity } : found;
      if (!home || !goal || (goal.rafts && !goal.rafts.some(stands))) continue;
      const fetches = errand.from ? this.places.of(errand.from, people[0]!) : null;
      if (errand.from && !fetches) continue;
      const away = Math.min(...[home, goal].map(({ path }) => farFrom(near, path)));
      asked.push({ errand, home, goal, fetches, looks: people.map(looksOf), away });
    }
    const { meets, yields, kept } = this.wholeCircles(asked, outings, seconds);
    this.kept = kept;
    const wanted = asked.flatMap((one): Wanted[] => {
      const { errand } = one;
      if (!('circle' in errand.to)) return yields(one) ? [] : [one];
      const comers = meets.get(errand.to.circle);
      // Somebody may have been held up since the record told who comes.
      return comers ? [{ ...one, errand: { ...errand, comers } }] : [];
    });
    // A circle comes before others, so that all of it is there and they find room beside it.
    const rank = ({ errand, away }: Wanted): number =>
      RARE.has(errand.kind) ? -3 : 'circle' in errand.to ? -2 : 'play' in errand.to ? -1 : away;
    // Guests take up room only until they are in, so nobody waits long for them.
    const isVisit = ({ errand }: Wanted): number => Number(errand.kind === 'visit' && !fast);
    wanted.sort(
      (a, b) =>
        Math.min(0, rank(a)) - Math.min(0, rank(b)) || isVisit(b) - isVisit(a) || rank(a) - rank(b),
    );

    const waiting = new Set(wanted);
    const free = new Set(this.walks);
    this.keepSame(waiting, free);
    if (fast) {
      this.handOver(waiting, free, plan, sameShape);
      this.letGo(free, plan, isUsed, looksOf);
    } else {
      this.leaveGaps(waiting, free, plan);
      const strangers = this.tellApart(free, outings, looksOf);
      this.handOver(
        waiting,
        free,
        plan,
        (walk, _, one) =>
          !strangers.has(walk) &&
          areSame(walk, one.errand.people) &&
          !(closesGap(walk, one) && (walk.isOver || stageOf(walk, seconds) === 'there')),
      );
      this.walks = this.walks.filter(
        (walk) => !free.has(walk) || this.goHome(walk, plan, isUsed, looksOf, strangers.has(walk)),
      );
    }
    this.wasFast = fast;

    // Whoever has nobody left to be is gone.
    let count = this.countAt(seconds);
    while (fast && count > outings.living && this.walks.length > 0)
      count -= this.walks.pop()!.figures.length;

    const people = wanted.reduce((sum, { looks }) => sum + looks.length, 0);
    const most = fast ? Math.min(MOST_WALKERS, people + SPARE_WALKERS) : MOST_WALKERS;
    let starts = 0;
    const started = new Set<number>();
    const outside = this.people;
    let guests = countOf(
      this.walks.filter(
        (walk) => walk.errand?.kind === 'visit' && !walk.isOver && !isGuestAt(walk, seconds),
      ),
    );
    for (const one of waiting) {
      const { kind, about, people: goes, to, until, comers } = one.errand;
      if (kind === 'visit' && !fast) {
        const isComing = new RandomStream('coming', goes[0]!, about!).chance(STILL_COMING);
        const areEnough = guests + goes.length > MOST_GUESTS;
        const isFull = areEnough || count + goes.length + this.kept > most;
        // Nobody has seen the others come. Behind the door they take no room from anybody.
        if (anew && (!isComing || isFull)) {
          this.start(one, seconds, 'there', 0);
          continue;
        }
        const last =
          anew || until === undefined ? 0 : this.secondsTo(one.goal, goes[0]!, outings.homes);
        const isLate = last > 0 && last > (secondsUntil?.(until!) ?? Infinity);
        if (isLate || areEnough) continue;
        guests += goes.length;
      }
      // Children play as a group or not at all.
      const lacks =
        'play' in to ? comers!.filter((child) => child !== goes[0] && !outside.has(child)) : [];
      const yetToCome = lacks.filter((child) => !started.has(child)).length;
      if (count + goes.length + yetToCome > most) continue;
      const isHostOut = kind === 'visit' && outside.has(about!);
      if (!fast && (isHostOut || goes.some((person) => outside.has(person)))) {
        this.pending.push(one);
        continue;
      }
      const isRare = RARE.has(one.errand.kind);
      if (count + one.looks.length + this.keptFrom(one) > most) continue;
      if (fast && !anew && starts >= MOST_STARTS) break;
      starts += 1;
      count += one.looks.length;
      for (const person of goes) started.add(person);
      const where = !anew ? 'door' : kind === 'visit' ? 'way' : 'there';
      this.start(one, seconds, where, isRare || fast ? 1 : START_SECONDS);
    }
    this.rovers.plan(outings.living, seconds, anew);
  }

  /**
   * Which of the circles that could meet are seen, whether there is room for them by now or not.
   * They are those near the eye whose members do not have far to go: in a large town, an evening may
   * be over before somebody has walked from one end to the other. Whoever is in none of them has the
   * usual errands of the day. See `ErrandRecord.on`.
   */
  choose(
    coming: readonly Coming[],
    {
      circles,
      homes,
      near,
      stands,
      bondOf,
      anew,
      secondsLeft,
    }: Pick<Plan, 'near' | 'stands' | 'bondOf' | 'anew'> &
      Pick<Outings, 'homes'> & {
        circles: readonly Circle[];
        /** Until a circle goes home, as fast as the days pass now. */
        secondsLeft: (circle: Circle) => number;
      },
  ): ReadonlySet<Circle> {
    const isUsed = this.isUsed(stands);
    this.places.gather(circles, homes, bondOf);
    // In a new picture, nobody is out yet.
    const out: ReadonlySet<string> = anew ? new Set() : this.circlesOut;
    const able = coming.flatMap(({ circle, people }): Gathering[] => {
      const inside = insideOf({ circle });
      if (inside !== null && !isUsed(inside)) return [];
      const comers = people.filter((person) => isUsed(homes.get(person)!));
      if (comers.length < enoughOf(circle)) return [];
      const place = this.places.of({ circle }, comers[0]!, false, comers);
      if (!place || (place.rafts && !place.rafts.some(stands))) return [];
      const away = farFrom(near, place.path);
      // Nobody sees how the circles of a new picture came together.
      if (anew) return [{ circle, people: comers, away }];
      const isOut = out.has(circle.key);
      const last = isOut
        ? 0
        : Math.max(...comers.map((person) => this.secondsTo(place, person, homes)));
      if (last > secondsLeft(circle)) return [];
      return [{ circle, people: comers, away: away + last }];
    });
    return new Set(nearestOf(able, out).map(({ circle }) => circle));
  }

  /** About how long somebody takes to a place. Whoever is out has to go home first. */
  private secondsTo(place: Place, person: number, homes: Outings['homes']): number {
    const house = homes.get(person)!;
    const home = this.places.of({ structure: house }, person);
    if (!home) return Infinity;
    const [x, z] = [place.path[0]!, place.path[1]!];
    const key = `${house} ${x.toFixed(1)} ${z.toFixed(1)}`;
    let meters = this.wayMeters.get(key);
    if (meters === undefined) {
      const way = this.places.between(home.path, place.path, this.stands);
      meters = lengthOf(lineOver(way, flat));
      this.wayMeters.set(key, meters);
    }
    const walk = this.walks.find(({ figures }) => figures.some((one) => one.person === person));
    const back = walk ? metersHome(walk, this.seenAt) : 0;
    return (back + meters) / this.speedOf(person);
  }

  /** The keys of all circles of which somebody is out. */
  private get circlesOut(): ReadonlySet<string> {
    return new Set(
      this.walks.flatMap(({ errand }) =>
        errand && 'circle' in errand.to ? [errand.to.circle.key] : [],
      ),
    );
  }

  /**
   * The circles that come now, each as a whole or not at all, with those who come. In a town where
   * many are out, there is no room for one until some of the others are in. So whoever is on the way
   * to work or from it goes home, those first who are there soonest. `yields` tells of such errands,
   * and `kept` is the number of people for whom nobody else may set out.
   */
  private wholeCircles(
    asked: readonly Wanted[],
    { homes }: Outings,
    seconds: number,
  ): { meets: ReadonlyMap<Circle, number[]>; yields: (one: Wanted) => boolean; kept: number } {
    const gatherings = new Map<Circle, { circle: Circle; people: number[]; away: number }>();
    const outside = this.people;
    const areNew = (people: readonly number[]): boolean => !people.some((one) => outside.has(one));
    let rare = 0;
    for (const { errand, goal } of asked) {
      const { to, people, kind } = errand;
      if (RARE.has(kind) && areNew(people)) rare += people.length;
      if (!('circle' in to)) continue;
      const known = gatherings.get(to.circle);
      if (known) known.people.push(...people);
      else
        gatherings.set(to.circle, {
          ...{ circle: to.circle, people: [...people] },
          away: farFrom(this.near, goal.path),
        });
    }
    // Whoever lives where the table is does not have to come, but is there.
    const allOf = ({ circle, people }: Gathering): number[] => {
      const table = insideOf({ circle });
      const there = circle.members.filter((one) => table !== null && homes.get(one) === table);
      return circle.members.filter((one) => people.includes(one) || there.includes(one));
    };
    const whole = [...gatherings.values()].filter(
      (one) => allOf(one).length >= enoughOf(one.circle),
    );

    const wanted = new Set(asked.map(({ errand }) => keyOf(errand)));
    const stays = (walk: Walk): boolean =>
      !walk.isOver && !!walk.errand && wanted.has(keyOf(walk.errand));
    const canYield = this.walks
      .filter((walk) => stays(walk) && walk.errand!.kind === 'work')
      .map((walk) => ({ walk, meters: metersHome(walk, seconds) }))
      .sort((a, b) => a.meters - b.meters);
    const outdoors = this.walks.filter((walk) => !isGuestAt(walk, seconds));
    const most = MOST_WALKERS - rare - countOf(outdoors.filter(stays));
    const mostYield = countOf(canYield.map(({ walk }) => walk));

    const meets = new Map<Circle, number[]>();
    const out = this.circlesOut;
    let count = countOf(outdoors) + rare;
    let [coming, kept] = [0, 0];
    for (const one of nearestOf(whole, out)) {
      const { circle, people } = one;
      const more = people.filter((person) => !outside.has(person)).length;
      if (out.has(circle.key) || count + more <= MOST_WALKERS) {
        meets.set(circle, allOf(one));
        count += more;
        coming += more;
      } else if (coming + kept + more <= most + mostYield) kept += more;
    }
    const goHome = new Set(this.walks.filter((walk) => walk.isOver));
    // Those who are still far from home make no room before the evening is over.
    const isSoonIn = (walk: Walk): boolean => !stays(walk) && metersHome(walk, seconds) < SOON_IN;
    const left = outdoors.filter((walk) => !isSoonIn(walk));
    let lacks = coming + kept + rare + countOf(left) - MOST_WALKERS;
    for (const { walk } of kept > 0 ? canYield : []) {
      if (lacks <= 0) break;
      goHome.add(walk);
      lacks -= walk.figures.length;
    }
    const going = new Set(
      [...goHome].flatMap(({ figures }) => figures.map(({ person }) => person)),
    );
    return {
      ...{ meets, kept },
      yields: ({ errand: { kind, people } }) =>
        kept > 0 && kind === 'work' && people.some((person) => going.has(person)),
    };
  }

  /**
   * Lets a new group come out of a door within some seconds. In a new picture, it is somewhere along
   * its way, or there already if people stay where it goes.
   */
  private start(
    one: Wanted,
    seconds: number,
    where: 'door' | 'way' | 'there',
    within: number,
  ): void {
    const { errand, home, goal, fetches, looks } = one;
    const anywhere = where !== 'door';
    const leaves =
      errand.leaves === undefined
        ? null
        : this.places.of({ structure: errand.leaves }, errand.people[0]!);
    const walk: Walk = {
      errand,
      figures: errand.people.map((person, i) => {
        const id = (this.made += 1);
        const wanted = looks[i]!;
        return {
          ...{ id, person, wanted, height: wanted.height, growth: growthOf(wanted) },
          shade: wanted.shade,
          // Nobody walks in step.
          ...{ shift: NO_SHIFT, walked: id * STRIDE_APART, aside: 0, drift: 0, facing: null },
        };
      }),
      ...{ home, goal, fetches, from: home, to: goal },
      line: { points: new Float32Array(6), along: new Float32Array(2) },
      trip: {} as Trip,
      ...{
        began: 0,
        company: [],
        stands: null,
        pace: 1,
        stood: 0,
        waits: null,
        file: 0,
        turn: null,
      },
      ...{ isOutdated: false, isOver: errand.isReturn ?? false },
    };
    const luck = new RandomStream('round', errand.people[0]!, goal.key);
    const [from, to] =
      errand.isReturn || errand.kind === 'from the ship' || errand.kind === 'move in'
        ? [goal, home]
        : // Whoever carries something has done so for a while when somebody looks.
          [anywhere && fetches ? fetches : (leaves ?? home), goal];
    this.setOut(walk, from, to, seconds);
    let isPlaced = false;
    this.isPlacing = true;
    const { there, settled } = timesOf(walk.trip);
    // A circle has been together for a while, and so have most hosts and guests.
    if (where === 'there' && to.staySeconds === Infinity) {
      walk.began = seconds - settled - ARRIVED_BEFORE;
      isPlaced = true;
    }
    // Children are in the middle of their game, each at a spot of their own.
    if (anywhere && 'play' in errand.to) {
      walk.began = seconds - settled - luck.uniform() * to.staySeconds;
      isPlaced = true;
    }
    // Somewhere on the way there, on the way back, or at one of its ends, where nobody else is.
    for (let tries = 0; tries < 8 && anywhere && !isPlaced; tries += 1) {
      walk.began =
        seconds -
        luck.uniform() * (to.staySeconds === Infinity ? there : 2 * tripSeconds(walk.trip));
      this.advance(walk, seconds);
      isPlaced = !this.isInTheWay(walk, seconds);
    }
    this.isPlacing = false;
    if (!isPlaced) {
      if (anywhere) this.setOut(walk, from, to, seconds);
      walk.began += luck.uniform() * within + (this.wasFast ? 0 : LEAVES_ROOM);
    }
    this.walks.push(walk);
  }

  /** People for whom there has to be room outside. Those who stay with a host need none. */
  private countAt(seconds: number): number {
    return countOf(this.walks.filter((walk) => !isGuestAt(walk, seconds)));
  }

  /** Gives a walk another errand on the way that it is on. Its end is one of the errand's places. */
  private take(
    walk: Walk,
    errand: Errand,
    {
      home,
      goal,
      fetches = null,
    }: Pick<Wanted, 'home' | 'goal'> & Partial<Pick<Wanted, 'fetches'>>,
    looks: readonly Appearance[],
  ): void {
    const small = walk.figures.filter(({ wanted }) => isChild(wanted));
    const large = walk.figures.filter(({ wanted }) => !isChild(wanted));
    const known = new Set(walk.figures.map(({ person }) => person));
    // Whoever goes on together keeps their order.
    const figures = errand.people.every((person) => known.has(person))
      ? null
      : errand.people.map((person, i) => {
          const from =
            isChild(looks[i]!) && small.length > 0 ? small : large.length > 0 ? large : small;
          const figure = from.find((one) => one.person === person) ?? from[0]!;
          from.splice(from.indexOf(figure), 1);
          figure.person = person;
          return figure;
        });
    if (figures) walk.figures = figures;
    for (const figure of walk.figures) figure.wanted = looks[errand.people.indexOf(figure.person)]!;
    walk.errand = errand;
    walk.home = home;
    walk.goal = goal;
    walk.fetches = fetches;
    walk.isOver = false;
    // Whoever was about to leave a circle stays after all.
    if (walk.to.key !== goal.key || walk.to.isExact) return;
    walk.to = { ...walk.to, staySeconds: goal.staySeconds };
    if (goal.staySeconds === Infinity) walk.trip.staySeconds = Infinity;
    // And no visit lasts for a whole flight through the years.
    else this.part(walk, this.seenAt);
  }

  /** Lets a circle part, not all at one moment. Whoever is about to leave already does so. */
  private part(walk: Walk, seconds: number): void {
    if (walk.trip.staySeconds !== Infinity) return;
    const luck = new RandomStream('part', walk.figures[0]!.person, walk.to.key);
    const stayed = Math.max(0, seconds - walk.began - timesOf(walk.trip).settled);
    const least = walk.errand?.kind === 'visit' ? TAKES_LEAVE : 0;
    walk.trip.staySeconds = stayed + least + luck.uniform() * PART_SECONDS;
  }

  /** Those who are out for the same thing as before go on. */
  private keepSame(waiting: Set<Wanted>, free: Set<Walk>): void {
    // Whoever is in the middle of some work goes on with it, wherever they live by now.
    for (const walk of free) {
      const [figure] = walk.figures;
      if (!walk.to.isExact || walk.isOver || !figure || walk.figures.length > 1) continue;
      const site = walk.errand && siteOf(walk.errand);
      const own = [...waiting].find(
        ({ errand }) =>
          errand.people.length === 1 &&
          errand.people[0] === figure.person &&
          siteOf(errand) === site,
      );
      if (site === null || !own) continue;
      this.take(walk, own.errand, own, own.looks);
      waiting.delete(own);
      free.delete(walk);
    }
    const byKey = new Map([...waiting].map((one) => [keyOf(one.errand), one]));
    for (const walk of free) {
      const same = walk.errand && !walk.isOver && byKey.get(keyOf(walk.errand));
      if (!same || !waiting.has(same)) continue;
      if (same.home.key !== walk.home.key) continue;
      // Their circle meets at another spot now, so they walk there.
      const mayMove = same.goal.seats || 'play' in same.errand.to;
      if (mayMove && same.goal.key !== walk.goal.key) continue;
      this.take(walk, same.errand, same, same.looks);
      waiting.delete(same);
      free.delete(walk);
    }
  }

  /**
   * If somebody dies or leaves while their circle stands there, only they go home. Those of the same
   * house who came with them stay where they are, or whoever was closest would walk off and come
   * back. They have arrived, and each has a place of their own, so nobody sees the group part. On
   * the way, a group still goes home as a whole.
   */
  private leaveGaps(
    waiting: Set<Wanted>,
    free: Set<Walk>,
    { outings: { homes }, seconds }: Plan,
  ): void {
    for (const walk of [...free]) {
      const isMet = !!walk.errand && 'circle' in walk.errand.to && !walk.isOver;
      if (!isMet || !walk.stands || stageOf(walk, seconds) !== 'there') continue;
      const here = walk.figures.map(({ person }) => person).filter((person) => homes.has(person));
      if (here.length === walk.figures.length) continue;
      for (const one of waiting) {
        const { errand, goal, looks } = one;
        if (goal.key !== walk.to.key || !errand.people.every((id) => here.includes(id))) continue;
        const staying = onlyThose(walk, ({ person }) => errand.people.includes(person));
        Object.assign(
          walk,
          onlyThose(walk, ({ person }) => !errand.people.includes(person)),
        );
        this.take(staying, errand, one, looks);
        this.walks.push(staying);
        waiting.delete(one);
      }
    }
  }

  /**
   * Figures that are out already take over the errands of the day. `mayBe` tells which of them could
   * be the people of an errand: anybody while the years fly by, and only they themselves otherwise.
   */
  private handOver(
    waiting: Set<Wanted>,
    free: Set<Walk>,
    { seconds, fast }: Plan,
    mayBe: (walk: Walk, looks: readonly Appearance[], one: Wanted) => boolean,
  ): void {
    const stages = new Map([...free].map((walk) => [walk, stageOf(walk, seconds)]));
    for (const one of waiting) {
      if (free.size === 0) break;
      const { errand, home, goal, looks } = one;
      let best: Walk | null = null;
      let most = 0;
      for (const walk of free) {
        if (!mayBe(walk, looks, one)) continue;
        const stage = stages.get(walk)!;
        let fits = 0;
        if (stage === 'waiting') continue;
        // At a door, each of them has a turn, and nobody becomes somebody else.
        if (fast && stage === 'door' && walk.figures.length > 1) continue;
        if (walk.to.key === goal.key) fits = 4;
        else if (walk.to.key === home.key) fits = 3;
        // Nobody is sent this way and that while the years fly by.
        else if (fast && RARE.has(errand.kind)) continue;
        else if (stage === 'from')
          fits = walk.from.key === home.key || walk.from.key === goal.key ? 2 : 1;
        else if (stage === 'there') fits = 0.5;
        // Nobody else can go for them, so they leave their way wherever they are.
        else if (!fast && stage === 'to') fits = 0.25;
        if (fits <= most) continue;
        most = fits;
        best = walk;
      }
      if (!best) continue;
      const walk = best;
      const stage = stages.get(walk)!;
      free.delete(walk);
      waiting.delete(one);
      this.smoothly(walk, seconds, () => {
        this.take(walk, errand, one, looks);
        walk.turn = null;
        const from = stage === 'from' ? walk.from : walk.to;
        if (most < 3) this.redirect(walk, from, from.key === goal.key ? home : goal, seconds);
      });
    }
  }

  /**
   * Finds figures that stand for somebody who is outside already, or not here any more. That comes
   * from a flight through the years, so the first plan after it gives them the name of somebody who
   * is at home. Returns the walks of those for whom there is nobody.
   */
  private tellApart(
    free: ReadonlySet<Walk>,
    { homes, idle }: Outings,
    looksOf: (person: number) => Appearance,
  ): Set<Walk> {
    const strangers = new Set<Walk>();
    const known = new Set<number>();
    for (const walk of [...this.walks.filter((one) => !free.has(one)), ...free]) {
      const people = walk.figures.map(({ person }) => person);
      const isOdd = people.some((person) => known.has(person) || !homes.has(person));
      if (isOdd && free.has(walk)) strangers.add(walk);
      else for (const person of people) known.add(person);
    }
    if (!this.wasFast) return strangers;
    for (const walk of strangers) {
      const near = [walk.to, walk.home].map(structureOf);
      const houses = [...near.filter((house) => house !== null), ...idle.keys()];
      // Whoever was with somebody who is gone is still the same, whatever they are out for today.
      const same = walk.figures
        .filter(({ person }) => homes.has(person) && !known.has(person))
        .map(({ person }): Idle => ({ person, ageYears: looksOf(person).ageYears, apart: [] }));
      const people = houses.reduce<number[] | null>(
        (found, house) => found ?? standIns(walk, [...(idle.get(house) ?? []), ...same], known),
        null,
      );
      if (!people) continue;
      walk.figures.forEach((figure, i) => {
        figure.person = people[i]!;
        figure.wanted = looksOf(figure.person);
        known.add(figure.person);
      });
      // What it was out for was the errand of somebody else.
      walk.errand = null;
      strangers.delete(walk);
    }
    return strangers;
  }

  /**
   * Sends people home as themselves once their errand is over. A group stays together until the door
   * of one of them, and keeps to it, although another one leads after a turn. Returns false for those who are behind a door already.
   */
  private goHome(
    walk: Walk,
    { outings: { homes }, seconds }: Plan,
    isUsed: (structure: number) => boolean,
    looksOf: (person: number) => Appearance,
    isStranger: boolean,
  ): boolean {
    const stage = stageOf(walk, seconds);
    const { errand: last } = walk;
    if (last?.isReturn && !isStranger && isUsed(last.home))
      if (last.people.every((person) => homes.get(person) === last.home)) return true;
    // Whoever is just going in to a host or a table does so, and comes out again.
    const isGoingIn = stage === 'door' && !!walk.to.passage && !isComingOut(walk, seconds);
    const isGuest = (stage === 'inside' || isGoingIn) && walk.to.staySeconds === Infinity;
    const wasWithOthers =
      !!walk.errand && ('circle' in walk.errand.to || walk.errand.kind === 'visit');
    // Guests who wait for the door of their host have yet to be seen on their way home.
    const isLeaving = wasWithOthers && !!walk.from.passage && walk.from.key !== walk.home.key;
    if (stage === 'waiting' && isLeaving && walk.to.key === walk.home.key) {
      walk.isOver = true;
      return true;
    }
    if (stage === 'inside' && walk.to.isHold && !staysIn(walk)) {
      walk.isOver = true;
      return true;
    }
    if (stage === 'waiting' || (stage === 'inside' && !isGuest)) return false;
    const people = walk.figures.map(({ person }) => person);
    const usable = (house: number | null | undefined): house is number =>
      house !== null && house !== undefined && isUsed(house);
    const before = structureOf(walk.home);
    const houses = people.map((person) => homes.get(person));
    const own = houses.find((house) => house === before) ?? houses[0];
    const home =
      (usable(own) ? this.places.of({ structure: own }, people[0]!) : null) ??
      (usable(before) ? walk.home : this.openPlace(walk, isUsed));
    // Whoever has met with others stays for a moment, and then goes home from there. Those at a table
    // inside come out first, so their errand is not over yet. After a flight, nobody knows who met.
    const hasMet = !isStranger && wasWithOthers;
    if (home && hasMet && walk.to.staySeconds === Infinity && (isGuest || stage === 'there')) {
      this.part(walk, seconds);
      walk.home = home;
      walk.isOver = !isGuest;
      return true;
    }
    walk.isOver = true;
    if (isStranger) walk.errand = null;
    const goesOn = walk.to.key === home?.key;
    const comesOut = isComingOut(walk, seconds);
    // Whoever is on their way in is gone behind that door, wherever they live.
    const goesIn = stage === 'door' && !comesOut && walk.to.passage !== null;
    if (!home || (goesIn && !goesOn)) return true;
    this.smoothly(walk, seconds, () => {
      const to = { structure: structureOf(home)! };
      const errand: Errand = { kind: 'home', people, home: to.structure, to };
      Object.assign(walk, { errand: isStranger ? null : errand, home, goal: home, fetches: null });
      for (const figure of walk.figures) figure.wanted = looksOf(figure.person);
      if (goesOn) walk.turn = null;
      // Whoever comes out of a door gets through it first. No other plan may come to tell them then.
      else if (comesOut) walk.turn = { from: walk.from, to: home };
      else if (walk.turn?.to.key !== home.key)
        this.redirect(walk, stage === 'from' ? walk.from : walk.to, home, seconds);
    });
    return true;
  }

  /** The room that somebody has to leave free for a circle that waits until all of it can come. */
  private keptFrom({ errand: { kind, to } }: Wanted): number {
    return RARE.has(kind) || 'circle' in to ? 0 : this.kept;
  }

  /** Lets those set out who have come in from their last errand. */
  private startPending(seconds: number): void {
    const outside = this.people;
    this.pending = this.pending.filter((one) => {
      const { people, kind, about } = one.errand;
      const isHostOut = kind === 'visit' && outside.has(about!);
      const isIn = !isHostOut && !people.some((person) => outside.has(person));
      if (!isIn || this.countAt(seconds) + people.length + this.keptFrom(one) > MOST_WALKERS)
        return true;
      this.start(one, seconds, 'door', RARE.has(one.errand.kind) ? 1 : START_SECONDS);
      return false;
    });
  }

  /** Sends a walk another way from where it is, on the path of `from`. */
  private redirect(walk: Walk, from: Place, to: Place, seconds: number, stood?: Spot[]): void {
    const { atMeters, pace } = momentOf(walk.trip, seconds - walk.began);
    const [x, , z] = pointAt(walk.line, atMeters);
    // Those who only close up in their circle do not go out of it and come back.
    const closesUp =
      from.seats && to.seats && Math.hypot(to.path[0]! - x, to.path[1]! - z) < CLOSES_UP;
    const cornersFrom = (atX: number, atZ: number, goal = to): number[] =>
      closesUp
        ? [atX, atZ, goal.path[0]!, goal.path[1]!]
        : this.places.wayTo(from, goal, this.stands, [atX, atZ]);
    if (pace * walk.pace < MOVES) {
      const here = { cornersTo: (goal: Place) => cornersFrom(x, z, goal), moving: false };
      this.setOut(walk, from, to, seconds, { here, stood });
      return;
    }
    // Whoever walks goes on for a step, and then takes the bend.
    const [ax, , az] = pointAt(walk.line, Math.max(0, atMeters - BEND));
    const [bx, , bz] = pointAt(walk.line, Math.min(lengthOf(walk.line), atMeters + BEND));
    const step = BEND / Math.max(0.1, Math.hypot(bx - ax, bz - az));
    const [dx, dz] = [(bx - ax) * step, (bz - az) * step];
    const corners = cornersFrom(x + dx, z + dz);
    const [cx = x, cz = z] = corners.slice(2);
    const isBack = (cx - x - dx) * dx + (cz - z - dz) * dz < 0;
    // A bend needs room, and there is none where things stand close around a place.
    if (isBack && (walk.figures.length > 1 || from.lane)) walk.turn = { from, to };
    else
      this.setOut(walk, from, to, seconds, {
        here: {
          cornersTo: (goal) => [x, z, ...cornersFrom(x + dx, z + dz, goal)],
          moving: true,
        },
      });
  }

  /** Leads a walk around what was built on the rest of its way after it had begun. */
  private goAround(walk: Walk, seconds: number): void {
    const { trip, line, from, to, began, turn } = walk;
    const stage = stageOf(walk, seconds);
    // Whoever comes out of a door is led on as soon as everybody is there.
    if (isComingOut(walk, seconds)) return;
    walk.isOutdated = false;
    // Nobody builds on a way of a surveyed town, and around a site these know more than the town does.
    if (from.lane || to.lane) return;
    // Those who turn back, or have not set out from where they are, ask for the way anew.
    if (turn || stage === 'door' || stage === 'there' || stage === 'inside') return;
    const { atMeters, pace } = momentOf(trip, seconds - began);
    const rest = spotsAlong(
      line,
      Math.max(atMeters, trip.outMeters),
      trip.outMeters + trip.wayMeters,
    );
    const led = this.places.onward(rest);
    if (led === rest) return;
    if (stage === 'waiting') {
      this.setOut(walk, from, to, began, { keepsSpot: true });
      return;
    }
    const isMoving = pace * walk.pace >= MOVES;
    this.smoothly(walk, seconds, () => {
      const here = { cornersTo: () => led.flat(), moving: isMoving };
      this.setOut(walk, from, to, seconds, { here, keepsSpot: true });
    });
  }

  /** Lets a group that has stopped turn around, each on their spot. */
  private turnBack(walk: Walk, { from, to }: { from: Place; to: Place }, seconds: number): void {
    this.smoothly(walk, seconds, () => {
      const stood = spotsOf(walk, seconds);
      walk.pace = 0;
      this.redirect(walk, from, to, seconds, stood);
    });
  }

  /**
   * Finds out who those are whose errand is over while the years fly by. Whoever lives where they
   * are going comes home. Where nobody lives any more, they turn around.
   */
  private letGo(
    free: ReadonlySet<Walk>,
    { outings: { idle }, seconds }: Plan,
    isUsed: (structure: number) => boolean,
    looksOf: (person: number) => Appearance,
  ): void {
    const isFree = (walk: Walk): boolean => free.has(walk);
    const taken = new Set(
      this.walks.filter((walk) => !isFree(walk)).flatMap((walk) => walk.errand?.people ?? []),
    );
    /** People of a house who could be the figures of a walk. */
    const peopleOf = (walk: Walk, house: number): number[] | null =>
      standIns(walk, idle.get(house) ?? [], taken);
    const comeHome = (walk: Walk, people: number[], house: number, from: Place | null): void => {
      for (const person of people) taken.add(person);
      const home = this.places.of({ structure: house }, people[0]!)!;
      this.smoothly(walk, seconds, () => {
        const errand: Errand = { kind: 'home', people, home: house, to: { structure: house } };
        this.take(walk, errand, { home, goal: home }, people.map(looksOf));
        walk.turn = null;
        if (from) this.redirect(walk, from, home, seconds);
        walk.isOver = true;
      });
    };
    this.walks = this.walks.filter((walk) => {
      if (!isFree(walk)) return true;
      const stage = stageOf(walk, seconds);
      if (stage === 'waiting' || stage === 'inside') return false;
      const house = structureOf(walk.to);
      const people = house === null || !isUsed(house) ? null : peopleOf(walk, house);
      if (people) {
        comeHome(walk, people, house!, null);
        return true;
      }
      walk.errand = null;
      walk.isOver = true;
      if (stage === 'there') this.part(walk, seconds);
      // While the years fly by, nobody turns around for a day that is over at once.
      const goesOn = isUsed(house ?? structureOf(walk.home)!);
      if (goesOn || stage === 'door') return true;
      for (const other of idle.keys()) {
        const family =
          isUsed(other) && this.places.of({ structure: other }, 0) && peopleOf(walk, other);
        if (!family) continue;
        comeHome(walk, family, other, stage === 'from' ? walk.from : walk.to);
        return true;
      }
      const back = this.openPlace(walk, isUsed);
      if (back)
        this.smoothly(walk, seconds, () => {
          this.redirect(walk, stage === 'from' ? walk.from : walk.to, back, seconds);
        });
      return true;
    });
  }

  /** Where somebody can go in whom nobody knows: where they come from, or any house. */
  private openPlace({ from, to }: Walk, isUsed: (structure: number) => boolean): Place | null {
    const house = structureOf(from);
    if (house !== null && isUsed(house)) return from;
    for (const other of this.rowOf.keys()) {
      const place = isUsed(other) ? this.places.of({ structure: other }, 0) : null;
      if (place?.passage && place.key !== to.key) return place;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Moments

  /** Lets a walk turn back at its ends until it reaches a moment. Returns false once it is over. */
  private advance(walk: Walk, seconds: number): boolean {
    for (let guard = 0; guard < 1000; guard += 1) {
      const at = walk.began + tripSeconds(walk.trip);
      if (seconds < at) return true;
      const isHome = walk.to.key === walk.home.key;
      if (walk.isOver && (isHome || staysIn(walk))) return false;
      this.smoothly(walk, at, () => {
        const { to, goal, home, fetches, isOver } = walk;
        const stood = to.passage ? null : spotsOf(walk, at);
        const back = isOver ? home : (fetches ?? home);
        const { errand, figures } = walk;
        const step =
          isOver || this.isPlacing || !errand || figures.length > 1
            ? null
            : 'play' in errand.to
              ? this.playOn(figures[0]!.person, errand.to.play, to, at)
              : this.foreman?.next(figures[0]!.person, errand.to, to);
        if (step) {
          const { place, corners } = step;
          const here = to.passage ? undefined : { cornersTo: () => corners, moving: false };
          this.setOut(walk, to, place, at, { here, stood });
          return;
        }
        this.setOut(walk, to, isHome || to.key === fetches?.key ? goal : back, at, { stood });
      });
    }
    return true;
  }

  /** The spot to which a child runs who has stood at one for a moment, and the way there. */
  private playOn(
    child: number,
    playing: Playing,
    at: Place,
    seconds: number,
  ): { place: Place; corners: number[] } | null {
    const taken = new Set(this.walks.map(({ to }) => to.key));
    const luck = new RandomStream('play', child, seconds.toFixed(2));
    const place = this.places.playOn(playing, at, (key) => taken.has(key), luck);
    const [x, z] = [at.path[0]!, at.path[1]!];
    return place && { place, corners: [x, z, place.path[0]!, place.path[1]!] };
  }

  /** Whether somebody is where others are already, or at a door that others use or wait for. */
  private isInTheWay(walk: Walk, seconds: number): boolean {
    if (this.doorways.isBusy(walk, this.walks, seconds)) return true;
    const spots = spotsOf(walk, seconds);
    return this.walks.some((other) =>
      spotsOf(other, seconds).some(([x, z]) =>
        spots.some(([a, b]) => Math.hypot(a - x, b - z) < FREE),
      ),
    );
  }

  /** Lets nobody come out of a door that somebody else needs, and those inside for good be gone. */
  private keepDoors(seconds: number): void {
    this.walks = this.walks.filter(
      (walk) => !walk.isOver || !staysIn(walk) || stageOf(walk, seconds) !== 'inside',
    );
    for (const walk of this.walks) {
      const isAboutTo = walk.trip.outMeters > 0 && Math.abs(seconds - walk.began) < LONGEST_STEP;
      if (!isAboutTo || walk.began < this.roomMade) continue;
      // Guests come out on top of all others, so they may have to wait until some of these are in.
      const others = this.walks.filter((other) => other !== walk && isOutside(other, seconds));
      const isFull = countOf(others) + walk.figures.length > MOST_WALKERS;
      if (isFull || !this.doorways.maySetOut(walk, this.walks, seconds))
        walk.began = seconds + ASKS_AGAIN;
    }
    const isAtWork = ({ errand, to, goal }: Walk): boolean =>
      errand?.kind === 'work' && to.key === goal.key;
    this.doorways.lineUp(this.walks, seconds, (one, other) =>
      apartInLine(
        this.bondOf(one.figures[0]!.person, other.figures[0]!.person),
        isAtWork(one) && isAtWork(other),
      ),
    );
  }

  /** Lets everybody make room for everybody else since the last moment. */
  private makeRoom(seconds: number): void {
    const passed = seconds - this.roomMade;
    if (passed <= 0 || passed > LONGEST_STEP) {
      // Nobody has seen how they got here.
      if (passed !== 0)
        for (const walk of this.walks) {
          if (walk.turn && !isComingOut(walk, seconds)) this.turnBack(walk, walk.turn, seconds);
          Object.assign(walk, { pace: 1, stood: 0, waits: null, file: 0 });
          for (const figure of walk.figures) Object.assign(figure, { aside: 0, drift: 0 });
        }
      this.roomMade = seconds;
      return;
    }
    this.keepDoors(seconds);
    this.roomMade = seconds;
    const bodies: (Body & { walk: Walk; figure: Figure; right: number })[] = [];
    for (const walk of this.walks) {
      const { trip, began, figures, waits, to } = walk;
      const isWalking = isOnWay(walk, seconds);
      const line = { line: waits && to.key, ticket: waits?.ticket ?? 0 };
      figures.forEach((figure, i) => {
        const { x, z, ahead, heading, pace, hidden, right } = drawn(walk, i, seconds);
        if (hidden) return;
        const { atMeters, pace: usual } = momentOf(trip, seconds - began, i);
        const isFree = isWalking && doorAway(trip, atMeters) > ROOM_FROM;
        bodies.push({
          ...{ group: walk, x, z, heading: isFree ? ahead : heading },
          ...{ speed: pace * trip.speed, usual: usual * trip.speed, isFree },
          ...{ ...line, walk, figure, right },
          stopsIn: to.passage ? Infinity : metersLeft(walk, seconds),
          // Where the foreman leads, but for a cart that has got there since.
          leadsAround: (thing) => leadsPast(walk, thing),
        });
      });
    }
    // What somebody pulls goes with them, and is wider than they are.
    const carts = (this.foreman?.bodies ?? []).flatMap(({ puller, ...at }): Body[] => {
      const thing = { ...at, ...{ isFree: false, wide: CART_WIDER, line: null, ticket: 0 } };
      if (puller === null) return [{ ...thing, group: at, speed: 0, usual: 0, isThing: true }];
      const by = bodies.find(({ figure }) => figure.person === puller);
      return by ? [{ ...thing, group: by.group, speed: by.speed, usual: by.usual }] : [];
    });
    const advice = makeRoom([...bodies, ...carts]);
    const byWalk = new Map<Walk, Advice[]>();
    bodies.forEach(({ walk, figure, right, speed }, i) => {
      byWalk.set(walk, [...(byWalk.get(walk) ?? []), advice[i]!]);
      const site = this.foreman?.roomBeside(bodies[i]!) ?? { left: Infinity, right: Infinity };
      const pallet = this.places.roomBeside(bodies[i]!);
      const room = {
        left: Math.min(site.left, pallet.left),
        right: Math.min(site.right, pallet.right),
      };
      stepAside(figure, advice[i]!, { right, speed, passed, room });
    });
    for (const walk of this.walks) {
      const hasStopped = walk.pace < 0.05 || !isOnWay(walk, seconds);
      if (walk.turn && hasStopped && !isComingOut(walk, seconds))
        this.turnBack(walk, walk.turn, seconds);
      else slowDown(walk, byWalk.get(walk) ?? [], seconds, passed);
    }
    this.rovers.makeRoom(bodies, seconds, passed);
  }

  /** Where everybody is who can be seen after some seconds. Time only runs forward. */
  at(seconds: number): Outsider[] {
    this.walks = this.walks.filter((walk) => this.advance(walk, seconds));
    for (const walk of this.walks) if (walk.isOutdated) this.goAround(walk, seconds);
    this.makeRoom(seconds);
    if (this.pending.length > 0) this.startPending(seconds);
    const passed = seconds - this.seenAt;
    this.seenAt = seconds;
    const seen: Outsider[] = [];
    for (const walk of this.walks) {
      const stage = stageOf(walk, seconds);
      walk.figures.forEach((figure, i) => {
        const { id, person, facing, walked: before } = figure;
        const { x, y, z, heading: wanted, pace, walked, hidden } = drawn(walk, i, seconds);
        const isNew = facing === null || passed < 0 || passed > LONGEST_STEP;
        const most = TURNS * passed;
        const heading = isNew ? wanted : facing + clamp(turnTo(facing, wanted), -most, most);
        figure.facing = hidden ? null : heading;
        if (hidden || isNew) figure.shade = figure.wanted.shade;
        growTo(figure, hidden || isNew ? Infinity : GROWTH * passed, walked);
        if (hidden) return;
        // A child has a figure of its own, with a large head and short legs.
        const { variant: byHeight, size } = figureFor(figure.growth, figure.height);
        const variant = figureAt(byHeight, figure.wanted.ageYears);
        seen.push({
          ...{ structure: null, variant, shade: figure.shade },
          ...{ kind: 'walker', x, y: y ?? this.height(x, z), z, heading, scale: size },
          motion: gait((walked + figure.walked - before) / size, pace, variant),
          figure: id,
          person,
          errand: walk.errand,
          homeward: walk.to.key === walk.home.key,
          there: stage === 'there' ? walk.to.key : null,
          leg: { from: walk.from.key, to: walk.to.key },
        });
      });
    }
    for (const rover of this.rovers.at(seconds))
      seen.push({ ...rover, figure: -1, person: -1, errand: null, homeward: false, there: null });
    return seen;
  }

  /** How far each door is open for those who walk through it, by the row of its building. */
  doorsAt(seconds: number): Map<number, Movement> {
    const doors = new Map<string, number>();
    const inner = new Map<string, number>();
    const open = (which: Map<string, number>, { key }: Place, share: number): void => {
      which.set(key, Math.max(which.get(key) ?? 0, share));
    };
    for (const { trip, from, to, began } of this.walks) {
      const { outOpen, inOpen, innerOpen } = momentOf(trip, seconds - began);
      if (trip.outOpens > 0) open(doors, from, outOpen);
      if (trip.inOpens > 0) open(doors, to, inOpen);
      if (innerOpen > 0) open(inner, to, innerOpen);
    }
    const moves = new Map<number, Movement>();
    for (const [key, share] of doors) {
      // Somebody may have stepped in, and then a house may never have been built.
      const row = this.rowOf.get(structureOf({ key })!);
      if (row === undefined) continue;
      // One motion plays in a building at a time, so the inner door waits for the outer one to shut.
      const within = share > 0 ? undefined : inner.get(key);
      moves.set(row, within ? { name: INNER_DOOR, share: within } : { name: 'door', share });
    }
    return moves;
  }
}

/** Where people are who set out from where they stand or walk, and not from the end of a way. */
interface From {
  /** x and z of every corner from where they are to a place. */
  here?: { cornersTo: (to: Place) => number[]; moving: boolean } | undefined;
  stood?: Spot[] | null | undefined;
  /** Whether they go to the very spot that they have found before. */
  keepsSpot?: boolean;
}

/** A circle that could be seen, and how far away it is, in meters. The nearest ones come first. */
interface Gathering extends Coming {
  readonly away: number;
}

/** How far a walk is from home in a straight line. Whoever is behind a door is as good as there. */
function metersHome(walk: Walk, seconds: number): number {
  const stage = stageOf(walk, seconds);
  const [[x, z]] = spotsOf(walk, seconds) as [Spot];
  const [homeX, homeZ] = [walk.home.path[0]!, walk.home.path[1]!];
  return stage === 'waiting' || stage === 'inside' ? 0 : Math.hypot(x - homeX, z - homeZ);
}

const countOf = (walks: readonly Walk[]): number =>
  walks.reduce((sum, { figures }) => sum + figures.length, 0);

const isOutside = (walk: Walk, seconds: number): boolean =>
  !['waiting', 'inside'].includes(stageOf(walk, seconds));

/** Whether they are with a host or at a table, and stay there until it is over. */
const isGuestAt = (walk: Walk, seconds: number): boolean =>
  walk.trip.staySeconds === Infinity && stageOf(walk, seconds) === 'inside';

const flat = (): number => 0;

/**
 * The circles that are shown: those that are out already, and then the nearest ones. One in which
 * somebody is missing keeps its place, so it is as near as before and needs no turn of its own.
 */
function nearestOf(coming: readonly Gathering[], out: ReadonlySet<string>): Gathering[] {
  const isOut = ({ circle }: Gathering): number => Number(out.has(circle.key));
  let [count, inCircles] = [0, 0];
  return [...coming]
    .sort((a, b) => isOut(b) - isOut(a) || a.away - b.away)
    .filter(({ people }) => {
      if (count >= MOST_CIRCLES || inCircles + people.length > MOST_IN_CIRCLES) return false;
      count += 1;
      inCircles += people.length;
      return true;
    });
}

/** An errand whose places are known. */
interface Wanted {
  errand: Errand;
  home: Place;
  goal: Place;
  fetches: Place | null;
  looks: readonly Appearance[];
  /** Meters from where the eye is going to the nearer of both. */
  away: number;
}

const keyOf = ({ kind, people, to, from }: Errand): string =>
  `${people.join('+')} ${kind} ${JSON.stringify(to)}${from ? JSON.stringify(from) : ''}`;

/** The plot of the site to which an errand leads, or null. */
const siteOf = ({ to }: Errand): number | null => ('site' in to ? to.site : null);

/** The structure into which a goal leads, or null where it is outside. */
const insideOf = (to: Goal): number | null =>
  'structure' in to
    ? to.structure
    : 'circle' in to && typeof to.circle.at !== 'string'
      ? to.circle.at.inside
      : null;

const structureOf = ({ key }: Pick<Place, 'key'>): number | null => {
  const found = /^structure (-?\d+)$/.exec(key);
  return found ? Number(found[1]) : null;
};

/** Whether the figures of a walk could be other people: as many children, and as many grown up. */
function sameShape({ figures }: Walk, looks: readonly Appearance[]): boolean {
  if (figures.length !== looks.length) return false;
  const children = figures.filter(({ wanted }) => isChild(wanted)).length;
  return children === looks.filter(isChild).length;
}

/** Whether a walk is that of these people and nobody else. */
const areSame = ({ figures }: Walk, people: readonly number[]): boolean =>
  figures.length === people.length && figures.every(({ person }) => people.includes(person));

/**
 * Whether people of a circle would close up in it where somebody is missing. While days pass and the
 * hour stands still, no evening ends. So they go home first, and nobody sees a gap close.
 */
function closesGap({ errand, to }: Walk, { errand: next, goal }: Wanted): boolean {
  if (!errand || !('circle' in errand.to) || !('circle' in next.to)) return false;
  const [before, after] = [errand.to.circle, next.to.circle];
  const isClosed = before.missing?.some((id) => !after.missing?.includes(id)) ?? false;
  const isThere = after.key === before.key || isBeside(to, goal);
  return isClosed && isThere;
}

const isBeside = ({ path: a }: Place, { path: b }: Place): boolean =>
  Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) < CLOSES_UP;

/** Those among some people who could be the figures of a walk, or null where there are too few. */
function standIns(
  { figures }: Walk,
  people: readonly Idle[],
  taken: ReadonlySet<number>,
): number[] | null {
  const chosen: number[] = [];
  for (const { wanted, person: before } of figures) {
    const fits = people.filter(
      ({ person, ageYears, apart }) =>
        !taken.has(person) &&
        isChild(wanted) === isChild({ ageYears }) &&
        !chosen.some((other) => other === person || apart.includes(other)),
    );
    const next = fits.find(({ person }) => person === before) ?? fits[0];
    if (!next) return null;
    chosen.push(next.person);
  }
  return chosen;
}

const farFrom = (near: { x: number; z: number }, path: ArrayLike<number>): number =>
  Math.hypot(path[0]! - near.x, path[1]! - near.z);
