/**
 * Who walks outside just now, and where: people on their errands, and rovers on the wide tracks.
 * Everyone keeps to a path that is really there.
 *
 * A hundred years can pass while somebody crosses the town. So a figure stays when the days run on,
 * and only what it stands for changes: whoever is on the same way on that day. Figures come out of
 * a door and go in at a door, and none of them appears or vanishes in between.
 */

import { growthAt, outlineFor } from '../../objects/src/body/stature.ts';
import { clamp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { INNER_DOOR, lockSeconds, momentOf, tripSeconds, type Trip } from './doors.ts';
import { GROWN, RARE, type Errand, type Outings } from './errands.ts';
import { objectModel } from './objects/catalog.ts';
import type { Movement } from './objects/motions.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { restOf, type HeightProbe, type Place, type Places } from './places.ts';

/** Most people whom the picture shows outside. */
export const MOST_WALKERS = 44;
/** While years fly by, no more figures than this come on top of those who have an errand today. */
const SPARE_WALKERS = 4;
/** Most groups that set out at once while years fly by. */
const MOST_STARTS = 2;
/** Seconds within which everybody sets out whom a new day or hour sends out. */
const START_SECONDS = 25;
const MOST_ROVERS = 4;
const PEOPLE_PER_ROVER = 35;
/** How far to the right of the middle of a path people walk, and over which way they get there. */
const ASIDE = 0.45;
const ASIDE_WITHIN = 5;
/** How far to the left of the first one the others of a group walk, and how far behind, in meters. */
const COMPANY = [
  { left: 0, behind: 0, atDoor: 0 },
  { left: 0.75, behind: 0.3, atDoor: 1.1 },
  { left: 0.35, behind: 1.2, atDoor: 2.2 },
] as const;
/**
 * In front of a door, a group walks in single file for so many meters, because there may be a gate
 * in a scaffold. Before that, it closes up over as many meters.
 */
const SINGLE_FILE = 4;
const DOOR_METERS = 2.5;
/** Seconds in which a figure that takes another way gets there. */
const EASE_SECONDS = 2.5;
/** What one figure's walk is ahead of the next one's, in meters. */
const STRIDE_APART = 0.55;
/** Way over which a bend turns somebody, in meters. */
const BEND = 0.6;
/** Most that a figure grows from one plan to the next. */
const GROWTH = 0.02;

interface Shift {
  x: number;
  z: number;
  heading: number;
  since: number;
}
const NO_SHIFT: Shift = { x: 0, z: 0, heading: 0, since: -Infinity };

interface Figure {
  readonly id: number;
  person: number;
  scale: number;
  /** How far it stood beside its place when it went over to another way, and when that was. */
  shift: Shift;
}

/** The corners of a way with the meters from its start to each. */
interface Line {
  points: Float32Array;
  along: Float32Array;
}

interface Walk {
  /** What they are out for, or null if nobody is left whom they could be. */
  errand: Errand | null;
  figures: Figure[];
  home: Place;
  goal: Place;
  /** Both ends of the way that they are on. */
  from: Place;
  to: Place;
  line: Line;
  trip: Trip;
  /** When this way began, in seconds. */
  began: number;
  /** Meters that they had walked before. */
  walked: number;
  /** Whether they are gone once they go in somewhere. */
  isOver: boolean;
}

/** Somebody outside, with what they are out for. */
export interface Outsider extends Placement {
  /** Number of the figure. It stays the same, whoever it stands for. */
  figure: number;
  person: number;
  errand: Errand | null;
  /** Whether they are on the way home. */
  homeward: boolean;
}

interface Rover {
  line: Line;
  speed: number;
  began: number;
  /** When its last lap ends, or null while it stays. */
  until: number | null;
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

/** By height, compared with somebody grown-up. */
const isChild = (scale: number): boolean => scale < 0.985;
export const scaleAt = (ageYears: number): number =>
  ageYears >= GROWN ? 1 : Math.min(0.98, growthAt(ageYears));

function lineOf(corners: readonly number[], height: HeightProbe): Line {
  const flat: number[] = [];
  for (let i = 0; i < corners.length; i += 2) {
    const [x, z] = [corners[i]!, corners[i + 1]!];
    const n = flat.length;
    if (n === 0 || Math.hypot(x - flat[n - 2]!, z - flat[n - 1]!) > 0.05) flat.push(x, z);
  }
  if (flat.length < 4) flat.push(flat[0]! + 0.1, flat[1]!);
  const count = flat.length / 2;
  const points = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1)
    points.set([flat[2 * i]!, height(flat[2 * i]!, flat[2 * i + 1]!), flat[2 * i + 1]!], 3 * i);
  return measured(points);
}

function measured(points: Float32Array): Line {
  const along = new Float32Array(points.length / 3);
  for (let i = 1; i < along.length; i += 1)
    along[i] =
      along[i - 1]! +
      Math.hypot(
        points[3 * i]! - points[3 * i - 3]!,
        points[3 * i + 1]! - points[3 * i - 2]!,
        points[3 * i + 2]! - points[3 * i - 1]!,
      );
  return { points, along };
}

const lengthOf = ({ along }: Line): number => along.at(-1)!;

/** The place at some meters along a line. */
function pointAt({ points, along }: Line, at: number): [x: number, y: number, z: number] {
  let i = 1;
  while (i < along.length - 1 && along[i]! < at) i += 1;
  const from = along[i - 1]!;
  const t = clamp((at - from) / Math.max(1e-3, along[i]! - from), 0, 1);
  const a = 3 * (i - 1);
  const value = (axis: number): number =>
    points[a + axis]! + (points[a + 3 + axis]! - points[a + axis]!) * t;
  return [value(0), value(1), value(2)];
}

/**
 * Direction of a line at some meters, as an angle around y, and how straight it is there, from 0
 * to 1. Bends are walked in a curve.
 */
function directionAt(line: Line, at: number): { heading: number; straight: number } {
  const length = lengthOf(line);
  const middle = clamp(at, Math.min(BEND, length / 2), Math.max(length - BEND, length / 2));
  const [ax, , az] = pointAt(line, middle - BEND);
  const [bx, , bz] = pointAt(line, middle + BEND);
  const [dx, dz] = [bx - ax, bz - az];
  const straight = Math.min(1, Math.hypot(dx, dz) / Math.min(2 * BEND, length));
  return { heading: Math.atan2(dx, dz), straight };
}

/** The shorter way around from one angle to another. */
const turnTo = (from: number, to: number): number => {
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

interface Drawn {
  x: number;
  y: number;
  z: number;
  heading: number;
  pace: number;
  walked: number;
  hidden: boolean;
}

/** Where one figure of a group is. */
function drawn(walk: Walk, index: number, seconds: number): Drawn {
  const { trip, line, figures, to } = walk;
  const t = seconds - walk.began;
  const first = momentOf(trip, t);
  const { left, behind, atDoor } = COMPANY[index]!;
  const { outMeters, wayMeters, inMeters, speed } = trip;
  const front = outMeters + wayMeters;
  const all = front + inMeters;
  /** In front of a door they fall in behind each other. This tells how far they are with it. */
  const inLineAt = (at: number): number =>
    Math.max(
      outMeters > 0 ? smoothstep(DOOR_METERS, 0, at - outMeters - SINGLE_FILE) : 0,
      inMeters > 0 ? smoothstep(DOOR_METERS, 0, front - SINGLE_FILE - at) : 0,
    );
  const late = (behind + (atDoor - behind) * inLineAt(first.atMeters)) / speed;
  const now = index === 0 ? first : momentOf(trip, t - late);
  const at = now.atMeters;
  const fromStart = trip.moving ? ASIDE_WITHIN : at - outMeters;
  const fromEnd = Math.min(fromStart, front - at);

  const [x, y, z] = pointAt(line, at);
  const { straight, heading: ahead } = directionAt(line, at);
  // Where a way doubles back, everybody turns in the middle of it.
  const middle = Math.max(0, fromEnd - (trip.outMeters + trip.inMeters > 0 ? SINGLE_FILE : 0));
  const right =
    (ASIDE * smoothstep(0, ASIDE_WITHIN, middle) - left * (1 - inLineAt(at))) * straight;
  let heading = ahead;
  // Whoever has arrived turns to what they came for, and whoever sets out turned that way before.
  if (inMeters === 0) heading += turnTo(heading, to.heading) * smoothstep(front - 0.8, front, at);
  const eased = figures[index]!.shift;
  const kept = 1 - smoothstep(0, EASE_SECONDS, seconds - eased.since);
  const isOut = outMeters > 0 && at <= 0;
  const isIn = inMeters > 0 && at >= all;
  return {
    x: x - Math.cos(heading) * right + eased.x * kept,
    y,
    z: z + Math.sin(heading) * right + eased.z * kept,
    heading: heading + eased.heading * kept,
    pace: now.pace,
    walked: walk.walked + at,
    hidden:
      (isOut && (trip.outOpens === 0 || first.outOpen <= 0)) ||
      (isIn && (trip.inOpens === 0 || first.inOpen <= 0)),
  };
}

/** Where somebody is on their way, as far as it matters for where they could go instead. */
type Stage = 'waiting' | 'door' | 'from' | 'to' | 'there' | 'inside';

/** Keeps the figures outside one town. */
export class Traffic {
  private walks: Walk[] = [];
  private rovers: Rover[] = [];
  private made = 0;
  /** Which buildings stood and were used on the day of the last plan. */
  private stands: Plan['stands'] = () => true;
  private readonly places: Places;
  private readonly height: HeightProbe;
  private readonly tracks: Float32Array[];
  private readonly rowOf = new Map<number, number>();
  private readonly speedOf: (person: number) => number;

  constructor(
    plan: SettlementPlan,
    places: Places,
    height: HeightProbe,
    /** Meters per second at which somebody walks on this world. */
    speedOf: (person: number) => number,
  ) {
    this.speedOf = speedOf;
    this.places = places;
    this.height = height;
    this.tracks = [];
    for (const { placement, points, width } of plan.paths) {
      const { structure, kind } = plan.placements[placement]!;
      if (structure !== null) this.rowOf.set(structure, placement);
      if (width > 2 && kind !== 'landing-pad') this.tracks.push(points);
    }
  }

  get isEmpty(): boolean {
    return this.walks.length + this.rovers.length === 0;
  }

  /** Whom the figures stand for, by person. */
  get people(): ReadonlySet<number> {
    return new Set(this.walks.flatMap(({ figures }) => figures.map(({ person }) => person)));
  }

  // -------------------------------------------------------------------------
  // Ways

  private lineBetween(corners: number[], out: Place | null, into: Place | null): Line {
    const ground = lineOf(corners, this.height);
    const flat: number[] = [];
    // From the last place inside to the ground, and at the end the other way around.
    if (out?.passage)
      for (const point of out.passage.points.slice(1).toReversed()) flat.push(...point);
    flat.push(...ground.points);
    if (into?.passage) for (const point of into.passage.points.slice(1)) flat.push(...point);
    return measured(Float32Array.from(flat));
  }

  /** Sends a walk from one of its ends to the other, or from where it is. */
  private setOut(
    walk: Walk,
    from: Place,
    to: Place,
    seconds: number,
    here?: { rest: number[]; moving: boolean },
  ): void {
    const corners = this.places.between(here?.rest ?? from.path, to.path, this.stands);
    walk.from = from;
    walk.to = to;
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
    const speed = luck.between(0.93, 1.07) * slowest;
    const [openSeconds, innerSeconds] = [
      to.passage?.openSeconds ?? 0,
      to.passage?.innerSeconds ?? 0,
    ];
    const behind = COMPANY[Math.min(walk.figures.length, COMPANY.length) - 1]!.atDoor / speed;
    walk.trip = {
      outMeters,
      inMeters,
      wayMeters: Math.max(0.05, lengthOf(walk.line) - outMeters - inMeters),
      speed,
      outOpens: here ? 0 : (from.passage?.openSeconds ?? 0),
      inOpens: openSeconds,
      innerOpens: innerSeconds,
      moving: here?.moving ?? false,
      behind,
      staySeconds:
        to.staySeconds * luck.between(0.8, 1.2) + lockSeconds(openSeconds, innerSeconds, behind),
    };
    walk.began = seconds;
  }

  /** Does something to a walk without letting anybody jump. */
  private smoothly(walk: Walk, seconds: number, change: () => void): void {
    const before = walk.figures.map((figure, i) => ({ figure, was: drawn(walk, i, seconds) }));
    change();
    const strides = before[0]!.was.walked;
    const order = new Map(before.map(({ figure, was }) => [figure, was]));
    for (const figure of walk.figures) figure.shift = NO_SHIFT;
    walk.walked = strides - momentOf(walk.trip, seconds - walk.began).atMeters;
    walk.figures.forEach((figure, i) => {
      const was = order.get(figure)!;
      const now = drawn(walk, i, seconds);
      if (was.hidden || now.hidden) return;
      figure.shift = {
        x: was.x - now.x,
        z: was.z - now.z,
        heading: turnTo(now.heading, was.heading),
        since: seconds,
      };
    });
  }

  private stageOf(walk: Walk, seconds: number): Stage {
    const { trip, from, to, line } = walk;
    const t = seconds - walk.began;
    const { atMeters, hidden } = momentOf(trip, t);
    if (atMeters <= 0) return trip.outMeters > 0 && hidden ? 'waiting' : 'door';
    if (atMeters < trip.outMeters) return 'door';
    const front = trip.outMeters + trip.wayMeters;
    if (atMeters >= front + trip.inMeters) return trip.inMeters > 0 ? 'inside' : 'there';
    if (atMeters >= front - 0.5) return 'door';
    const [x, , z] = pointAt(line, atMeters);
    return nearnessTo(from.path, x, z) <= nearnessTo(to.path, x, z) ? 'from' : 'to';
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
      const goal = this.places.of(to, people[0]!, kind === 'repair');
      if (!home || !goal || (goal.rafts && !goal.rafts.some(stands))) continue;
      const away = Math.min(...[home, goal].map(({ path }) => farFrom(near, path)));
      wanted.push({ errand, home, goal, ages: people.map(ageOf), away });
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
    while (count > outings.living && this.walks.length > 0)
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
    this.planRovers(outings.living, seconds, anew);
  }

  /** Lets a new group come out of a door, or puts it somewhere along its way. */
  private start(one: Wanted, seconds: number, anywhere: boolean, within: number): void {
    const { errand, home, goal, ages } = one;
    const walk: Walk = {
      errand,
      figures: errand.people.map((person, i) => ({
        id: (this.made += 1),
        person,
        scale: scaleAt(ages[i]!),
        shift: NO_SHIFT,
      })),
      ...{ home, goal, from: home, to: goal },
      line: { points: new Float32Array(6), along: new Float32Array(2) },
      trip: {} as Trip,
      began: 0,
      walked: 0,
      isOver: false,
    };
    const luck = new RandomStream('round', errand.people[0]!, goal.key);
    const [from, to] = errand.kind === 'from the ship' ? [goal, home] : [home, goal];
    this.setOut(walk, from, to, seconds);
    if (anywhere) {
      // Somewhere on the way there, on the way back, or at one of its ends.
      walk.began = seconds - luck.uniform() * 2 * tripSeconds(walk.trip);
      this.advance(walk, seconds);
    } else walk.began += luck.uniform() * within;
    this.walks.push(walk);
  }

  private get count(): number {
    return this.walks.reduce((sum, { figures }) => sum + figures.length, 0);
  }

  /** Gives a walk another errand on the way that it is on. Its end is one of the errand's places. */
  private take(
    walk: Walk,
    errand: Errand,
    home: Place,
    goal: Place,
    ages: readonly number[],
  ): void {
    const small = walk.figures.filter(({ scale }) => isChild(scale));
    const large = walk.figures.filter(({ scale }) => !isChild(scale));
    walk.figures = errand.people.map((person, i) => {
      const from = ages[i]! < GROWN && small.length > 0 ? small : large.length > 0 ? large : small;
      const figure = from.find((one) => one.person === person) ?? from[0]!;
      from.splice(from.indexOf(figure), 1);
      const wanted = scaleAt(ages[i]!);
      const scale = figure.scale + clamp(wanted - figure.scale, -GROWTH, GROWTH);
      figure.person = person;
      figure.scale = scale;
      return figure;
    });
    walk.errand = errand;
    walk.home = home;
    walk.goal = goal;
    walk.isOver = false;
  }

  /** Those who are out for the same thing as before go on. */
  private keepSame(waiting: Set<Wanted>, free: Set<Walk>): void {
    const byKey = new Map([...waiting].map((one) => [keyOf(one.errand), one]));
    for (const walk of free) {
      const same = walk.errand && !walk.isOver && byKey.get(keyOf(walk.errand));
      if (!same || !waiting.has(same) || !sameShape(walk, same.ages)) continue;
      if (same.home.key !== walk.home.key) continue;
      this.take(walk, same.errand, same.home, same.goal, same.ages);
      waiting.delete(same);
      free.delete(walk);
    }
  }

  /** Other figures on the same ways take over the errands of the day. */
  private handOver(waiting: Set<Wanted>, free: Set<Walk>, seconds: number, fast: boolean): void {
    const stages = new Map([...free].map((walk) => [walk, this.stageOf(walk, seconds)]));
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
        this.take(walk, errand, home, goal, ages);
        const from = stage === 'from' ? walk.from : walk.to;
        if (most < 3) this.redirect(walk, from, from.key === goal.key ? home : goal, seconds);
      });
    }
  }

  /** Sends a walk another way from where it is, on the path of `from`. */
  private redirect(walk: Walk, from: Place, to: Place, seconds: number): void {
    const { atMeters, pace } = momentOf(walk.trip, seconds - walk.began);
    const [x, , z] = pointAt(walk.line, atMeters);
    this.setOut(walk, from, to, seconds, { rest: restOf(from.path, x, z), moving: pace > 0.5 });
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
          ({ person, ageYears }) => isChild(scale) === ageYears < GROWN && !chosen.includes(person),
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
        this.take(walk, errand, home, home, people.map(ageOf));
        if (from) this.redirect(walk, from, home, seconds);
        walk.isOver = true;
      });
    };
    this.walks = this.walks.filter((walk) => {
      if (!isFree(walk)) return true;
      const stage = this.stageOf(walk, seconds);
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

  private planRovers(living: number, seconds: number, anew: boolean): void {
    const wanted = Math.min(MOST_ROVERS, Math.ceil(living / PEOPLE_PER_ROVER), this.tracks.length);
    // While a town shrinks, a rover finishes its lap. When nobody is left, nobody drives it.
    if (anew || living === 0) this.rovers = [];
    this.rovers.forEach((rover, i) => {
      const lap = (2 * lengthOf(rover.line)) / rover.speed;
      if (i < wanted) rover.until = null;
      else rover.until ??= rover.began + Math.ceil((seconds - rover.began) / lap) * lap;
    });
    for (let i = this.rovers.length; i < wanted; i += 1) {
      const luck = new RandomStream('rover', i);
      const track = [...this.tracks[(i * 7) % this.tracks.length]!];
      const rover = {
        line: lineOf(track, this.height),
        speed: luck.between(2.6, 3.6),
        began: seconds - (anew ? luck.between(0, 900) : 0),
        until: null,
      };
      if (lengthOf(rover.line) > 12) this.rovers.push(rover);
    }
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
        this.setOut(walk, walk.to, isHome ? walk.goal : walk.home, at);
      });
    }
    return true;
  }

  /** Where everybody is who can be seen after some seconds. Time only runs forward. */
  at(seconds: number): Outsider[] {
    this.walks = this.walks.filter((walk) => this.advance(walk, seconds));
    this.rovers = this.rovers.filter(({ until }) => until === null || seconds < until);
    const seen: Outsider[] = [];
    const thing = { variant: 0, structure: null };
    for (const walk of this.walks)
      walk.figures.forEach(({ id, person, scale }, i) => {
        const { x, y, z, heading, pace, walked, hidden } = drawn(walk, i, seconds);
        if (hidden) return;
        // A child has a figure of its own, with a large head and short legs.
        const { stature, size } = outlineFor(scale);
        seen.push({
          ...{ structure: null, variant: stature.version },
          ...{ kind: 'walker', x, y, z, heading, scale: size },
          // Nobody walks in step.
          motion: gait(walked / size + id * STRIDE_APART, pace, stature.version),
          figure: id,
          person,
          errand: walk.errand,
          homeward: walk.to.key === walk.home.key,
        });
      });
    for (const { line, speed, began } of this.rovers) {
      // Whoever reaches the end of a track turns back.
      const length = lengthOf(line);
      const lap = ((seconds - began) * speed) % (2 * length);
      const homeward = lap > length;
      const at = homeward ? 2 * length - lap : lap;
      const [x, y, z] = pointAt(line, at);
      const direction = directionAt(line, at);
      const heading = direction.heading + (homeward ? Math.PI : 0);
      // Rovers keep to the right as well.
      const aside = 1.6 * direction.straight;
      seen.push({
        ...thing,
        ...{ kind: 'rover', x: x - Math.cos(heading) * aside, y, z: z + Math.sin(heading) * aside },
        ...{ heading, scale: 1, figure: -1, person: -1, errand: null, homeward },
      });
    }
    return seen;
  }

  /** How far each door is open for those who walk through it, by the row of its building. */
  doorsAt(seconds: number): Map<number, Movement> {
    const doors = new Map<number, number>();
    const open = (row: number, share: number): void => {
      doors.set(row, Math.max(doors.get(row) ?? 0, share));
    };
    for (const { trip, from, to, began } of this.walks) {
      const { outOpen, inOpen } = momentOf(trip, seconds - began);
      if (trip.outOpens > 0) open(from.passage!.row, outOpen);
      if (trip.inOpens > 0) open(to.passage!.row, inOpen);
    }
    const moves = new Map<number, Movement>();
    for (const [row, share] of doors) moves.set(row, { name: 'door', share });
    // One motion plays in a building at a time, so an inner door waits for an outer one that is open.
    for (const { trip, to, began } of this.walks) {
      const row = to.passage?.row;
      const share = trip.innerOpens ? momentOf(trip, seconds - began).innerOpen : 0;
      if (row !== undefined && share > 0 && !doors.get(row))
        moves.set(row, { name: INNER_DOOR, share });
    }
    return moves;
  }
}

/** An errand whose places are known. */
interface Wanted {
  errand: Errand;
  home: Place;
  goal: Place;
  ages: readonly number[];
  /** Meters from where the eye is going to the nearer of both. */
  away: number;
}

const keyOf = ({ kind, people, to }: Errand): string =>
  `${people.join('+')} ${kind} ${JSON.stringify(to)}`;

const structureOf = ({ key }: Place): number | null => {
  const found = /^structure (\d+)$/.exec(key);
  return found ? Number(found[1]) : null;
};

/** Whether the figures of a walk could be people of these ages. */
function sameShape({ figures }: Walk, ages: readonly number[]): boolean {
  if (figures.length !== ages.length) return false;
  const children = figures.filter(({ scale }) => isChild(scale)).length;
  return children === ages.filter((age) => age < GROWN).length;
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

const farFrom = (near: { x: number; z: number }, path: ArrayLike<number>): number =>
  Math.hypot(path[0]! - near.x, path[1]! - near.z);
