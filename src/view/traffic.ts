/**
 * Who walks outside just now, and where they go: people on their errands, and rovers on the wide
 * tracks. Everyone keeps to a path that is really there.
 *
 * A hundred years can pass while somebody crosses the town. So a figure stays when the days run on,
 * and only what it stands for changes: whoever is on the same way on that day. Figures come out of
 * a door and go in at a door, and none of them appears or vanishes in between.
 */

import { growthAt, outlineFor } from '../../objects/src/body/stature.ts';
import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { COMPANY, inCompany, shortestOrder, type Spot } from './together.ts';
import { makeRoom, type Advice, type Body } from './crowd.ts';
import { INNER_DOOR, momentOf, timesOf, tripSeconds, type Trip } from './doors.ts';
import { Doorways } from './doorways.ts';
import { ABOARD, GROWN, RARE, type Errand, type Outings } from './errands.ts';
import type { Movement } from './objects/motions.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { restOf, type HeightProbe, type Place, type Places } from './places.ts';
import { Rovers } from './rovers.ts';
import {
  BEND,
  doorAway,
  drawn,
  gait,
  isOnWay,
  leadsPast,
  NO_SHIFT,
  regroup,
  slowDown,
  spotsOf,
  stageOf,
  stepAside,
  turnTo,
  type Figure,
  type Walk,
} from './walk.ts';
import { lengthOf, lineOver, measured, pointAt, spotsAlong, type Line } from './walk-line.ts';

/** Most people whom the picture shows outside. */
export const MOST_WALKERS = 44;
/** While years fly by, no more figures than this come on top of those who have an errand today. */
const SPARE_WALKERS = 4;
/** Most groups that set out at once while years fly by. */
const MOST_STARTS = 2;
/** Seconds within which everybody sets out whom a new day or hour sends out. */
const START_SECONDS = 25;
/** Nobody goes aside closer to a door than this, in meters. */
const ROOM_FROM = 0.8;
/** Those who go together stand this far apart at their goal, in meters. */
const STAND_APART = 0.8;
/** Whoever mends something stands this far beside its door, in meters. */
const BESIDE_DOOR = 1.4;
/** Two may stand this close to each other, in meters. */
const LEAST_APART = 0.7;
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
/** Most that a figure grows from one plan to the next. */
const GROWTH = 0.02;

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

/** By height, compared with somebody grown-up. */
const isChild = (scale: number): boolean => scale < 0.985;
export const scaleAt = (ageYears: number): number =>
  ageYears >= GROWN ? 1 : Math.min(0.98, growthAt(ageYears));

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
  /** Nobody asks for work while people are only put somewhere. */
  private isPlacing = false;
  foreman: Foreman | null = null;
  /** Which buildings stood and were used on the day of the last plan. */
  private stands: Plan['stands'] = () => true;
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
    this.rowOf = rows;
    this.rovers.lay(tracks);
    for (const walk of this.walks) walk.isOutdated = true;
  }

  get isEmpty(): boolean {
    return this.walks.length === 0 && this.rovers.isEmpty;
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
   * Where each of a group stands at its goal: side by side before it, and beside whoever is there
   * already or on the way there. Whoever mends something does not stand before its door.
   */
  private spotsAt(walk: Walk, { key, heading }: Place): Spot[] {
    const [x, , z] = pointAt(walk.line, lengthOf(walk.line));
    const taken = this.walks.flatMap((other) => (other === walk ? [] : (other.spots ?? [])));
    const from = key.startsWith('mend') ? BESIDE_DOOR : 0;
    // Nobody has to walk through the others to get to a place of their own.
    const arriving = inCompany(walk.line, lengthOf(walk.line), walk.figures.length);
    const last = (walk.figures.length - 1) / 2;
    const spotsFrom = (beside: number): Spot[] => {
      const row = walk.figures.map((_, i): Spot => {
        const right = beside + (i - last) * STAND_APART;
        return [x - Math.cos(heading) * right, z + Math.sin(heading) * right];
      });
      return shortestOrder(arriving, row).map((i) => row[i]!);
    };
    let spots = spotsFrom(from);
    for (let step = 0; step < 8; step += 1) {
      const beside = (from + Math.ceil(step / 2) * STAND_APART) * (step % 2 === 0 ? 1 : -1);
      spots = spotsFrom(beside);
      const isFree = spots.every(([a, b]) =>
        taken.every(([c, d]) => Math.hypot(a - c, b - d) > LEAST_APART),
      );
      if (isFree) break;
    }
    return spots;
  }

  /** Sends a walk from one of its ends to the other, or from where it is. */
  private setOut(
    walk: Walk,
    from: Place,
    to: Place,
    seconds: number,
    here?: { corners: number[]; moving: boolean },
  ): void {
    const corners = here?.corners ?? this.places.between(from.path, to.path, this.stands);
    walk.from = from;
    walk.to = to;
    walk.turn = null;
    walk.line = this.lineBetween(corners, here ? null : from, to);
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
      gaps: walk.figures.map((_, i) => COMPANY[i]!.behind),
      staySeconds: this.stayAt(walk, to, luck),
    };
    walk.spots = to.passage
      ? null
      : to.isExact
        ? [[to.path[0]!, to.path[1]!]]
        : this.spotsAt(walk, to);
    walk.began = seconds;
  }

  /** Seconds that a group stays at a place. Where somebody leads them, they begin at once. */
  private stayAt({ errand, figures, isOver }: Walk, to: Place, luck: RandomStream): number {
    const isLed = !!errand && !isOver && figures.length === 1 && this.foreman?.leads(errand.to);
    if (isLed && !to.isExact && !to.passage && to.key.startsWith('site')) return ARRIVES;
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
    walk.figures.forEach((figure, i) => {
      const { was } = before.get(figure)!;
      Object.assign(figure, { shift: NO_SHIFT, aside: 0, drift: 0 });
      const now = drawn(walk, i, seconds);
      figure.walked += was.walked - now.walked;
      if (was.hidden || now.hidden) return;
      figure.shift = {
        ...{ x: was.x - now.x, z: was.z - now.z, heading: turnTo(now.heading, was.heading) },
        ...{ from: now.walked - figure.walked + was.walked - now.walked, since: seconds },
        isStanding: !walk.trip.moving,
      };
    });
  }
  // -------------------------------------------------------------------------
  // Plans

  /** Fits the figures to a day. `ageOf` gives the age of a person in years. */
  plan(plan: Plan, ageOf: (person: number) => number): void {
    const { outings, seconds, near, anew, fast, stands } = plan;
    this.stands = stands;
    if (anew) this.walks = [];
    else this.at(seconds);
    const isUsed = (structure: number): boolean => {
      const row = this.rowOf.get(structure);
      return row !== undefined && stands(row);
    };
    const wanted: Wanted[] = [];
    for (const errand of outings.errands) {
      const { people, home: house, to, kind } = errand;
      if (!isUsed(house)) continue;
      if ('structure' in to && kind !== 'repair' && !isUsed(to.structure)) continue;
      const home = this.places.of({ structure: house }, people[0]!);
      const goal =
        this.places.of(to, people[0]!, kind === 'repair') ?? this.foreman?.placeOf(to) ?? null;
      if (!home || !goal || (goal.rafts && !goal.rafts.some(stands))) continue;
      const fetches = errand.from ? this.places.of(errand.from, people[0]!) : null;
      if (errand.from && !fetches) continue;
      const away = Math.min(...[home, goal].map(({ path }) => farFrom(near, path)));
      wanted.push({ errand, home, goal, fetches, ages: people.map(ageOf), away });
    }
    const rank = ({ errand, away }: Wanted): number => (RARE.has(errand.kind) ? -1 : away);
    wanted.sort((a, b) => rank(a) - rank(b));

    const waiting = new Set(wanted);
    const free = new Set(this.walks);
    this.keepSame(waiting, free);
    this.handOver(waiting, free, seconds, fast);
    this.letGo(free, plan, isUsed, ageOf);

    // Whoever has nobody left to be is gone.
    let count = this.count;
    while (fast && count > outings.living && this.walks.length > 0)
      count -= this.walks.pop()!.figures.length;

    const asked = wanted.reduce((sum, { ages }) => sum + ages.length, 0);
    const most = fast ? Math.min(MOST_WALKERS, asked + SPARE_WALKERS) : MOST_WALKERS;
    let starts = 0;
    for (const one of waiting) {
      const isRare = RARE.has(one.errand.kind);
      if (count + one.ages.length > most) continue;
      if (fast && !anew && starts >= MOST_STARTS) break;
      starts += 1;
      count += one.ages.length;
      this.start(one, seconds, anew, isRare || fast ? 1 : START_SECONDS);
    }
    this.rovers.plan(outings.living, seconds, anew);
  }

  /** Lets a new group come out of a door, or puts it somewhere along its way. */
  private start(one: Wanted, seconds: number, anywhere: boolean, within: number): void {
    const { errand, home, goal, fetches, ages } = one;
    const walk: Walk = {
      errand,
      figures: errand.people.map((person, i) => ({
        id: (this.made += 1),
        person,
        scale: scaleAt(ages[i]!),
        ...{ shift: NO_SHIFT, walked: 0, aside: 0, drift: 0, facing: null },
      })),
      ...{ home, goal, fetches, from: home, to: goal },
      line: { points: new Float32Array(6), along: new Float32Array(2) },
      trip: {} as Trip,
      ...{ began: 0, spots: null, pace: 1, stood: 0, waits: null, file: 0, turn: null },
      ...{ isOutdated: false, isOver: false },
    };
    const luck = new RandomStream('round', errand.people[0]!, goal.key);
    const [from, to] =
      errand.kind === 'from the ship' || errand.kind === 'move in'
        ? [goal, home]
        : // Whoever carries something has done so for a while when somebody looks.
          [anywhere && fetches ? fetches : home, goal];
    this.setOut(walk, from, to, seconds);
    let isPlaced = false;
    this.isPlacing = true;
    // Somewhere on the way there, on the way back, or at one of its ends, where nobody else is.
    for (let tries = 0; tries < 8 && anywhere && !isPlaced; tries += 1) {
      walk.began = seconds - luck.uniform() * 2 * tripSeconds(walk.trip);
      this.advance(walk, seconds);
      isPlaced = !this.isInTheWay(walk, seconds);
    }
    this.isPlacing = false;
    if (!isPlaced) {
      if (anywhere) this.setOut(walk, from, to, seconds);
      walk.began += luck.uniform() * within;
    }
    this.walks.push(walk);
  }

  private get count(): number {
    return this.walks.reduce((sum, { figures }) => sum + figures.length, 0);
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
    ages: readonly number[],
  ): void {
    const small = walk.figures.filter(({ scale }) => isChild(scale));
    const large = walk.figures.filter(({ scale }) => !isChild(scale));
    const known = new Set(walk.figures.map(({ person }) => person));
    const areSame = errand.people.every((person) => known.has(person));
    // Whoever goes on together keeps their order.
    const figures = areSame
      ? null
      : errand.people.map((person, i) => {
          const from =
            ages[i]! < GROWN && small.length > 0 ? small : large.length > 0 ? large : small;
          const figure = from.find((one) => one.person === person) ?? from[0]!;
          from.splice(from.indexOf(figure), 1);
          const wanted = scaleAt(ages[i]!);
          const scale = figure.scale + clamp(wanted - figure.scale, -GROWTH, GROWTH);
          figure.person = person;
          figure.scale = scale;
          return figure;
        });
    if (figures) walk.figures = figures;
    else
      for (const figure of walk.figures) {
        const wanted = scaleAt(ages[errand.people.indexOf(figure.person)]!);
        figure.scale += clamp(wanted - figure.scale, -GROWTH, GROWTH);
      }
    walk.errand = errand;
    walk.home = home;
    walk.goal = goal;
    walk.fetches = fetches;
    walk.isOver = false;
    walk.turn = null;
  }

  /** Those who are out for the same thing as before go on. */
  private keepSame(waiting: Set<Wanted>, free: Set<Walk>): void {
    // Whoever is in the middle of some work goes on with it, wherever they live by now.
    for (const walk of free) {
      const [figure] = walk.figures;
      if (!walk.to.isExact || walk.isOver || !figure || walk.figures.length > 1) continue;
      const site = walk.errand && siteOf(walk.errand);
      const own = [...waiting].find(
        ({ errand, ages }) =>
          errand.people.length === 1 &&
          errand.people[0] === figure.person &&
          siteOf(errand) === site &&
          sameShape(walk, ages),
      );
      if (site === null || !own) continue;
      this.take(walk, own.errand, own, own.ages);
      waiting.delete(own);
      free.delete(walk);
    }
    const byKey = new Map([...waiting].map((one) => [keyOf(one.errand), one]));
    for (const walk of free) {
      const same = walk.errand && !walk.isOver && byKey.get(keyOf(walk.errand));
      if (!same || !waiting.has(same) || !sameShape(walk, same.ages)) continue;
      if (same.home.key !== walk.home.key) continue;
      this.take(walk, same.errand, same, same.ages);
      waiting.delete(same);
      free.delete(walk);
    }
  }

  /** Other figures on the same ways take over the errands of the day. */
  private handOver(waiting: Set<Wanted>, free: Set<Walk>, seconds: number, fast: boolean): void {
    const stages = new Map([...free].map((walk) => [walk, stageOf(walk, seconds)]));
    for (const one of waiting) {
      if (free.size === 0) break;
      const { errand, home, goal, ages } = one;
      let best: Walk | null = null;
      let most = 0;
      for (const walk of free) {
        if (!sameShape(walk, ages)) continue;
        const stage = stages.get(walk)!;
        let fits = 0;
        if (stage === 'waiting') continue;
        // At a door, each of them has a turn, and nobody becomes somebody else.
        if (stage === 'door' && walk.figures.length > 1) continue;
        if (walk.to.key === goal.key) fits = 4;
        else if (walk.to.key === home.key) fits = 3;
        // Nobody is sent this way and that while the years fly by.
        else if (fast && RARE.has(errand.kind)) continue;
        else if (stage === 'from')
          fits = walk.from.key === home.key || walk.from.key === goal.key ? 2 : 1;
        else if (stage === 'there') fits = 0.5;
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
        this.take(walk, errand, one, ages);
        const from = stage === 'from' ? walk.from : walk.to;
        if (most < 3) this.redirect(walk, from, from.key === goal.key ? home : goal, seconds);
      });
    }
  }

  /** Sends a walk another way from where it is, on the path of `from`. */
  private redirect(walk: Walk, from: Place, to: Place, seconds: number): void {
    const { atMeters, pace } = momentOf(walk.trip, seconds - walk.began);
    const [x, , z] = pointAt(walk.line, atMeters);
    const cornersFrom = (atX: number, atZ: number): number[] =>
      this.places.between(restOf(from.path, atX, atZ), to.path, this.stands);
    if (pace * walk.pace < MOVES) {
      this.setOut(walk, from, to, seconds, { corners: cornersFrom(x, z), moving: false });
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
    if (isBack && walk.figures.length > 1) walk.turn = { from, to };
    else this.setOut(walk, from, to, seconds, { corners: [x, z, ...corners], moving: true });
  }

  /** Leads a walk around what was built on the rest of its way after it had begun. */
  private goAround(walk: Walk, seconds: number): void {
    const { trip, line, from, to, began, turn } = walk;
    const stage = stageOf(walk, seconds);
    // Whoever comes out of a door is led on as soon as everybody is there.
    if (stage === 'door' && seconds - began < timesOf(trip).gathered) return;
    walk.isOutdated = false;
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
      this.setOut(walk, from, to, began);
      return;
    }
    const isMoving = pace * walk.pace >= MOVES;
    this.smoothly(walk, seconds, () => {
      this.setOut(walk, from, to, seconds, { corners: led.flat(), moving: isMoving });
    });
  }

  /** Lets a group that has stopped turn around, each on their spot. */
  private turnBack(walk: Walk, { from, to }: { from: Place; to: Place }, seconds: number): void {
    this.smoothly(walk, seconds, () => {
      const stood = spotsOf(walk, seconds);
      walk.pace = 0;
      this.redirect(walk, from, to, seconds);
      regroup(walk, stood);
    });
  }

  /**
   * Finds out who those are whose errand is over. Whoever lives where they are going comes home.
   * Where nobody lives any more, they turn around.
   */
  private letGo(
    free: ReadonlySet<Walk>,
    { outings: { idle }, seconds, fast }: Plan,
    isUsed: (structure: number) => boolean,
    ageOf: (person: number) => number,
  ): void {
    const isFree = (walk: Walk): boolean => free.has(walk);
    const taken = new Set(
      this.walks.filter((walk) => !isFree(walk)).flatMap((walk) => walk.errand?.people ?? []),
    );
    /** People of a house who could be the figures of a walk. */
    const peopleOf = (walk: Walk, house: number): number[] | null => {
      const people = (idle.get(house) ?? []).filter(({ person }) => !taken.has(person));
      const chosen: number[] = [];
      for (const { scale, person: before } of walk.figures) {
        const fits = people.filter(
          ({ person, ageYears, apart }) =>
            isChild(scale) === ageYears < GROWN &&
            !chosen.some((other) => other === person || apart.includes(other)),
        );
        const next = fits.find(({ person }) => person === before) ?? fits[0];
        if (!next) return null;
        chosen.push(next.person);
      }
      return chosen;
    };
    const comeHome = (walk: Walk, people: number[], house: number, from: Place | null): void => {
      for (const person of people) taken.add(person);
      const home = this.places.of({ structure: house }, people[0]!)!;
      this.smoothly(walk, seconds, () => {
        const errand: Errand = { kind: 'home', people, home: house, to: { structure: house } };
        this.take(walk, errand, { home, goal: home }, people.map(ageOf));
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
      // While the years fly by, nobody turns around for a day that is over at once.
      const goesOn = house === null ? fast && isUsed(structureOf(walk.home)!) : isUsed(house);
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
      if (walk.isOver && (isHome || walk.to.passage)) return false;
      this.smoothly(walk, at, () => {
        const { to, goal, home, fetches, isOver } = walk;
        const stood = to.passage ? null : spotsOf(walk, at);
        const back = isOver ? home : (fetches ?? home);
        const { errand, figures } = walk;
        const step =
          isOver || this.isPlacing || !errand || figures.length > 1
            ? null
            : this.foreman?.next(figures[0]!.person, errand.to, to);
        if (step) {
          const { place, corners } = step;
          this.setOut(walk, to, place, at, to.passage ? undefined : { corners, moving: false });
          if (stood) regroup(walk, stood);
          return;
        }
        this.setOut(walk, to, isHome || to.key === fetches?.key ? goal : back, at);
        if (stood) regroup(walk, stood);
      });
    }
    return true;
  }

  /** Whether somebody is where others are already, or at a door that others use or wait for. */
  private isInTheWay(walk: Walk, seconds: number): boolean {
    if (this.doorways.isBusy(walk, this.walks, seconds)) return true;
    const spots = spotsOf(walk, seconds);
    return this.walks.some((other) =>
      spotsOf(other, seconds).some(([x, z]) =>
        spots.some(([a, b]) => Math.hypot(a - x, b - z) < STAND_APART),
      ),
    );
  }

  /** Lets nobody come out of a door that somebody else needs, and those inside for good be gone. */
  private keepDoors(seconds: number): void {
    this.walks = this.walks.filter((walk) => !walk.isOver || stageOf(walk, seconds) !== 'inside');
    for (const walk of this.walks) {
      const isAboutTo = walk.trip.outMeters > 0 && Math.abs(seconds - walk.began) < LONGEST_STEP;
      if (!isAboutTo || walk.began < this.roomMade) continue;
      if (!this.doorways.maySetOut(walk, this.walks, seconds)) walk.began = seconds + ASKS_AGAIN;
    }
    this.doorways.lineUp(this.walks, seconds);
  }

  /** Lets everybody make room for everybody else since the last moment. */
  private makeRoom(seconds: number): void {
    const passed = seconds - this.roomMade;
    if (passed <= 0 || passed > LONGEST_STEP) {
      // Nobody has seen how they got here.
      if (passed !== 0)
        for (const walk of this.walks) {
          if (walk.turn) this.turnBack(walk, walk.turn, seconds);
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
          // Where the foreman leads, but for a cart that has got there since.
          ...(to.isExact && { leadsAround: (thing) => leadsPast(walk, thing) }),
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
      const room = this.foreman?.roomBeside(bodies[i]!) ?? { left: Infinity, right: Infinity };
      stepAside(figure, advice[i]!, { right, speed, passed, room });
    });
    for (const walk of this.walks) {
      const hasStopped = walk.pace < 0.05 || !isOnWay(walk, seconds);
      if (walk.turn && hasStopped) this.turnBack(walk, walk.turn, seconds);
      else slowDown(walk, byWalk.get(walk) ?? [], seconds, passed);
    }
    this.rovers.makeRoom(bodies, seconds, passed);
  }

  /** Where everybody is who can be seen after some seconds. Time only runs forward. */
  at(seconds: number): Outsider[] {
    this.walks = this.walks.filter((walk) => this.advance(walk, seconds));
    for (const walk of this.walks) if (walk.isOutdated) this.goAround(walk, seconds);
    this.makeRoom(seconds);
    const passed = seconds - this.seenAt;
    this.seenAt = seconds;
    const seen: Outsider[] = [];
    for (const walk of this.walks) {
      const stage = stageOf(walk, seconds);
      walk.figures.forEach((figure, i) => {
        const { id, person, scale } = figure;
        const { x, y, z, heading: wanted, pace, walked, hidden } = drawn(walk, i, seconds);
        const { facing } = figure;
        const isNew = facing === null || passed < 0 || passed > LONGEST_STEP;
        const most = TURNS * passed;
        const heading = isNew ? wanted : facing + clamp(turnTo(facing, wanted), -most, most);
        figure.facing = hidden ? null : heading;
        if (hidden) return;
        // A child has a figure of its own, with a large head and short legs.
        const { stature, size } = outlineFor(scale);
        seen.push({
          ...{ structure: null, variant: stature.version },
          ...{ kind: 'walker', x, y: y ?? this.height(x, z), z, heading, scale: size },
          // Nobody walks in step.
          motion: gait(walked / size + id * STRIDE_APART, pace, stature.version),
          figure: id,
          person,
          errand: walk.errand,
          homeward: walk.to.key === walk.home.key,
          there: stage === 'there' ? walk.to.key : null,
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

/** An errand whose places are known. */
interface Wanted {
  errand: Errand;
  home: Place;
  goal: Place;
  fetches: Place | null;
  ages: readonly number[];
  /** Meters from where the eye is going to the nearer of both. */
  away: number;
}

const keyOf = ({ kind, people, to, from }: Errand): string =>
  `${people.join('+')} ${kind} ${JSON.stringify(to)}${from ? JSON.stringify(from) : ''}`;

/** The plot of the site to which an errand leads, or null. */
const siteOf = ({ to }: Errand): number | null => ('site' in to ? to.site : null);

const structureOf = ({ key }: Pick<Place, 'key'>): number | null => {
  const found = /^structure (-?\d+)$/.exec(key);
  return found ? Number(found[1]) : null;
};

/** Whether the figures of a walk could be people of these ages. */
function sameShape({ figures }: Walk, ages: readonly number[]): boolean {
  if (figures.length !== ages.length) return false;
  const children = figures.filter(({ scale }) => isChild(scale)).length;
  return children === ages.filter((age) => age < GROWN).length;
}

const farFrom = (near: { x: number; z: number }, path: ArrayLike<number>): number =>
  Math.hypot(path[0]! - near.x, path[1]! - near.z);
