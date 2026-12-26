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
import { COMPANY, inCompany, shortestOrder, SPREADS, type Spot } from './together.ts';
import { makeRoom, type Advice, type Body } from './crowd.ts';
import { INNER_DOOR, momentOf, TURN_SECONDS, timesOf, tripSeconds, type Trip } from './doors.ts';
import { GROWN, RARE, type Errand, type Outings } from './errands.ts';
import { objectModel } from './objects/catalog.ts';
import type { Movement } from './objects/motions.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { restOf, type HeightProbe, type Place, type Places } from './places.ts';
import { Rovers } from './rovers.ts';
import { curveAt, lengthOf, lineOver, measured, pointAt, type Line } from './walk-line.ts';

/** Most people whom the picture shows outside. */
export const MOST_WALKERS = 44;
/** While years fly by, no more figures than this come on top of those who have an errand today. */
const SPARE_WALKERS = 4;
/** Most groups that set out at once while years fly by. */
const MOST_STARTS = 2;
/** Seconds within which everybody sets out whom a new day or hour sends out. */
const START_SECONDS = 25;
/** How far to the right of the middle of a path people walk, and over which way they get there. */
const ASIDE = 0.45;
const ASIDE_WITHIN = 5;
/** The same while they walk one behind the other. */
const IN_FILE = 1;
/** Nobody goes aside closer to a door than this, in meters. */
const ROOM_FROM = 0.8;
/** Way in which a group closes up in front of a door, in meters. */
const DOOR_METERS = 2.5;
/** Way in which a figure that takes another way gets there, in meters. */
const EASE_METERS = 3.5;
/** Seconds in which somebody who stands turns around, and in which one who walks does. */
const EASE_SECONDS = { standing: TURN_SECONDS, walking: 0.8 };
/** Those who go together stand this far apart at their goal, in meters. */
const STAND_APART = 0.8;
/** Whoever mends something stands this far beside its door, in meters. */
const BESIDE_DOOR = 1.4;
/** Two may stand this close to each other, in meters. */
const LEAST_APART = 0.7;
/** What one figure's walk is ahead of the next one's, in meters. */
const STRIDE_APART = 0.55;
/** People begin to turn this far before a corner, in meters. */
const BEND = 0.6;
/** Where somebody looks follows from two places on their way so far apart, in meters. */
const LOOKS = 0.1;
/** Most that somebody is beside the middle of a way, in meters. Decks are not much wider. */
const MOST_ASIDE = 0.85;
/** How fast somebody goes aside for others and comes back, in meters per second. */
const ASIDE_SPEED = { away: 0.5, back: 0.2 };
/** How fast that speed changes, in meters per second in a second. */
const ASIDE_GAIN = 1.2;
/** Whoever is faster than this walks, as a share of their usual speed. */
const MOVES = 0.5;
/** How fast somebody slows down for others, and goes on again, as a share of their speed. */
const PACE_GAIN = 1.4;
/** Seconds in which a group falls in behind each other. */
const FILE_SECONDS = 1.8;
/** After standing so long for others, people go on, in seconds. Nobody waits forever. */
const PATIENCE = 7;
/** Moments further apart than this have nothing to do with each other, in seconds. */
const LONGEST_STEP = 0.5;
/** Whoever wants to go in waits this far away while somebody comes out, in meters. */
const LETS_OUT = 4;
/** They stop within this way, in meters. */
const STOPS_WITHIN = 1.2;
/** After so many seconds, somebody inside looks again whether nobody is before the door. */
const ASKS_AGAIN = 1.5;
/** Most that a figure grows from one plan to the next. */
const GROWTH = 0.02;

/** How far a figure stood beside its place when it went over to another way. */
interface Shift {
  x: number;
  z: number;
  heading: number;
  /** Meters on the new way, and seconds, at which that was. */
  from: number;
  since: number;
  isStanding: boolean;
}
const NO_SHIFT: Shift = { x: 0, z: 0, heading: 0, from: 0, since: -Infinity, isStanding: false };

interface Figure {
  readonly id: number;
  person: number;
  scale: number;
  shift: Shift;
  /** Meters that it had walked before this way. */
  walked: number;
  /** How far it goes to the right for others, in meters, and how fast that changes. */
  aside: number;
  drift: number;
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
  /** Where each of them stands at the end, as x and z, or null behind a door. */
  spots: readonly Spot[] | null;
  /** How fast they go because of others, as a share of their speed. */
  pace: number;
  /** Seconds for which they have stood because of others. Below 0, they go on in any case. */
  stood: number;
  isQueuing: boolean;
  /** Whether they walk one behind the other, from 0 to 1. */
  file: number;
  /** Where they go as soon as they have stopped. Side by side, nobody can turn back in a loop. */
  turn: { from: Place; to: Place } | null;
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
function doorAway({ outMeters, wayMeters, inMeters }: Trip, at: number): number {
  return Math.min(
    outMeters > 0 ? at - outMeters : Infinity,
    inMeters > 0 ? outMeters + wayMeters - at : Infinity,
  );
}

/** Where one of a group is at some meters of their way, apart from everybody else outside. */
function spotAt(walk: Walk, index: number, at: number): [x: number, z: number, right: number] {
  const { trip, line, spots, file } = walk;
  const { outMeters, wayMeters, inMeters, moving } = trip;
  const front = outMeters + wayMeters;
  const length = lengthOf(line);
  const [x, z] = curveAt(line, at, Math.min(BEND, at, length - at));
  const [from, until] = [Math.max(0, at - BEND), Math.min(length, at + BEND)];
  const [ax, , az] = pointAt(line, from);
  const [bx, , bz] = pointAt(line, until);
  // In the middle of a bend, both places are closer to each other, and so is everybody.
  const span = Math.max(LOOKS, until - from);
  const [dx, dz] = [(bx - ax) / span, (bz - az) / span];
  const fromStart = moving ? ASIDE_WITHIN : at - outMeters;
  const fromEnd = Math.min(fromStart, front - at);
  // In front of a door they fall in behind each other.
  const { left, behind } = COMPANY[index]!;
  const inLine = Math.max(
    outMeters > 0 ? smoothstep(DOOR_METERS - behind, 0, at - outMeters) : 0,
    inMeters > 0 ? smoothstep(-behind, 0.4, at - front) : 0,
  );
  const right = ASIDE * smoothstep(0, ASIDE_WITHIN, fromEnd) - left * (1 - inLine) * (1 - file);
  const { shift, aside } = walk.figures[index]!;
  const beside = right + aside * smoothstep(0, DOOR_METERS, doorAway(trip, at));
  const spot: [number, number] = [x - dz * beside, z + dx * beside];
  if (spots) {
    const share = smoothstep(front - SPREADS, front, at);
    const [sx, sz] = spots[index]!;
    spot[0] += (sx - spot[0]) * share;
    spot[1] += (sz - spot[1]) * share;
  }
  const kept = keptOf(shift, trip, at);
  return [spot[0] + shift.x * kept, spot[1] + shift.z * kept, right];
}

/** How much is left of a shift. It gets smaller only as they walk, so nobody glides on the spot. */
function keptOf({ from, x, z }: Shift, trip: Trip, at: number): number {
  if (x === 0 && z === 0) return 0;
  const gone = 1 - smoothstep(0, EASE_METERS, at - from);
  // A doorway is as wide as one person.
  const room = (meters: number): number => smoothstep(0, DOOR_METERS, doorAway(trip, meters));
  const before = room(from);
  return before > 0.02 ? gone * Math.min(1, room(at) / before) : gone;
}

/** Where one figure of a group is. */
function drawn(walk: Walk, index: number, seconds: number): Drawn {
  const { trip, line, figures, to, file, pace: share } = walk;
  const { outMeters, wayMeters, inMeters, speed } = trip;
  const t = seconds - walk.began;
  const now = momentOf(trip, t, index);
  const front = outMeters + wayMeters;
  const isOut = now.atMeters > outMeters && now.atMeters < front;
  // Nobody is anywhere but on the line in front of a door, and all come to one place at the end.
  const fromDoor = doorAway(trip, now.atMeters) / DOOR_METERS;
  const atEnd = (front - now.atMeters) / DOOR_METERS;
  const gap = file * Math.max(0, index * IN_FILE - COMPANY[index]!.behind);
  const back = gap * clamp(Math.min(fromDoor, atEnd), 0, 1);
  const at = isOut ? Math.max(outMeters, now.atMeters - back) : now.atMeters;
  const [x, z, right] = spotAt(walk, index, at);
  const [ax, az] = spotAt(walk, index, Math.max(0, at - LOOKS));
  const [bx, bz] = spotAt(walk, index, Math.min(lengthOf(line), at + LOOKS));
  const ahead = Math.atan2(bx - ax, bz - az);
  let heading = ahead;
  // Whoever has arrived turns to what they came for.
  if (inMeters === 0)
    heading += turnTo(heading, to.heading) * smoothstep(0, TURN_SECONDS, t - timesOf(trip).there);
  const { shift, drift, walked } = figures[index]!;
  const turns = shift.isStanding ? EASE_SECONDS.standing : EASE_SECONDS.walking;
  heading += shift.heading * (1 - smoothstep(0, turns, seconds - shift.since));
  const goes = now.pace * share * speed;
  return {
    ...{ x, z },
    y: isOut || (outMeters === 0 && at <= 0) || inMeters === 0 ? null : pointAt(line, at)[1],
    // Whoever goes aside looks where they go.
    heading: heading - (goes > 0 ? Math.atan(drift / Math.max(0.4, goes)) : 0),
    pace: now.pace * share,
    walked: walked + at,
    hidden: now.hidden,
    ahead,
    right,
  };
}

/** Where somebody is on their way, as far as it matters for where they could go instead. */
type Stage = 'waiting' | 'door' | 'from' | 'to' | 'there' | 'inside';

/** The row of a door that is not there. */
const NOWHERE = -1;

/** Keeps the figures outside one town. */
export class Traffic {
  private walks: Walk[] = [];
  /** The last moment at which everybody made room for everybody else, in seconds. */
  private roomMade = 0;
  private readonly rovers: Rovers;
  private made = 0;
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
   * they are on, and the doors at its ends are found again.
   */
  resettle(plan: SettlementPlan, places: Places): void {
    const rows = new Map<number, number>();
    const tracks: Float32Array[] = [];
    for (const { placement, points, width } of plan.paths) {
      const { structure, kind } = plan.placements[placement]!;
      if (structure !== null) rows.set(structure, placement);
      if (width > 2 && kind !== 'landing-pad') tracks.push(points);
    }
    this.places = places;
    this.rowOf = rows;
    this.rovers.tracks = tracks;
    const again = (place: Place): Place => {
      const structure = structureOf(place);
      if (!place.passage || structure === null) return place;
      // Somebody may have stepped in, and then a house may never have been built.
      return { ...place, passage: { ...place.passage, row: rows.get(structure) ?? NOWHERE } };
    };
    for (const walk of this.walks)
      for (const end of ['home', 'goal', 'from', 'to'] as const) walk[end] = again(walk[end]);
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
    const speed = luck.between(0.93, 1.07) * slowest;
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
      staySeconds: to.staySeconds * luck.between(0.8, 1.2),
    };
    walk.spots = to.passage ? null : this.spotsAt(walk, to);
    walk.began = seconds;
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

  private stageOf({ trip, from, to, line, began }: Walk, seconds: number): Stage {
    const t = seconds - began;
    const { out, gathered, there, settled } = timesOf(trip);
    if (trip.outMeters > 0) {
      if (t <= 0) return 'waiting';
      if (t < Math.max(out, gathered)) return 'door';
    }
    const isIn = trip.inMeters > 0;
    if (t >= there) return !isIn ? 'there' : t >= settled ? 'inside' : 'door';
    const { atMeters } = momentOf(trip, t);
    if (atMeters >= trip.outMeters + trip.wayMeters - 0.5) return 'door';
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
    const { errand, home, goal, ages } = one;
    const walk: Walk = {
      errand,
      figures: errand.people.map((person, i) => ({
        id: (this.made += 1),
        person,
        scale: scaleAt(ages[i]!),
        ...{ shift: NO_SHIFT, walked: 0, aside: 0, drift: 0 },
      })),
      ...{ home, goal, from: home, to: goal },
      line: { points: new Float32Array(6), along: new Float32Array(2) },
      trip: {} as Trip,
      ...{ began: 0, spots: null, pace: 1, stood: 0, isQueuing: false, file: 0, turn: null },
      isOver: false,
    };
    const luck = new RandomStream('round', errand.people[0]!, goal.key);
    const [from, to] = errand.kind === 'from the ship' ? [goal, home] : [home, goal];
    this.setOut(walk, from, to, seconds);
    if (anywhere) {
      // Somewhere on the way there, on the way back, or at one of its ends, where nobody else is.
      for (let tries = 0; tries < 8; tries += 1) {
        walk.began = seconds - luck.uniform() * 2 * tripSeconds(walk.trip);
        this.advance(walk, seconds);
        if (!this.isInTheWay(walk, seconds)) break;
      }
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
    walk.isOver = false;
    walk.turn = null;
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

  /** Lets a group that has stopped turn around, each on their spot. */
  private turnBack(walk: Walk, { from, to }: { from: Place; to: Place }, seconds: number): void {
    this.smoothly(walk, seconds, () => {
      const stood = this.spotsOf(walk, seconds);
      walk.pace = 0;
      this.redirect(walk, from, to, seconds);
      regroup(walk, stood);
    });
  }

  private spotsOf(walk: Walk, seconds: number): Spot[] {
    return walk.figures.map((_, i) => {
      const { x, z } = drawn(walk, i, seconds);
      return [x, z];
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
        break;
      }
      return true;
    });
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
        const { to } = walk;
        const stood = to.passage ? null : this.spotsOf(walk, at);
        this.setOut(walk, to, isHome ? walk.goal : walk.home, at);
        if (stood) regroup(walk, stood);
      });
    }
    return true;
  }

  /** Whether somebody is where others are already, or in a door that others use. */
  private isInTheWay(walk: Walk, seconds: number): boolean {
    const doorOf = (one: Walk): number | undefined => {
      const isAtStart = seconds - one.began < timesOf(one.trip).out;
      if (this.stageOf(one, seconds) !== 'door') return undefined;
      return (isAtStart ? one.from : one.to).passage?.row;
    };
    const row = doorOf(walk);
    const spots = this.spotsOf(walk, seconds);
    return this.walks.some((other) => {
      if (row !== undefined && doorOf(other) === row) return true;
      return this.spotsOf(other, seconds).some(([x, z]) =>
        spots.some(([a, b]) => Math.hypot(a - x, b - z) < STAND_APART),
      );
    });
  }

  /** Whether nobody else uses a door just now, or is about to, for those who want to come out. */
  private isDoorFree(walk: Walk, seconds: number): boolean {
    const { row } = walk.from.passage!;
    const takes = timesOf(walk.trip).gathered;
    return this.walks.every((other) => {
      if (other === walk) return true;
      const { out, there, settled } = timesOf(other.trip);
      const t = seconds - other.began;
      if (other.from.passage?.row === row && t > 0 && t < out) return false;
      const near = there - LETS_OUT / other.trip.speed;
      return other.to.passage?.row !== row || t > settled || t + takes < near;
    });
  }

  /** Whether others are at the door that somebody comes to, or will be there before them. */
  private isDoorTaken(walk: Walk, seconds: number): boolean {
    const { row } = walk.to.passage!;
    const arrives = walk.began + timesOf(walk.trip).there;
    return this.walks.some((other) => {
      if (other === walk) return false;
      const { out, there, settled } = timesOf(other.trip);
      const t = seconds - other.began;
      if (other.from.passage?.row === row && t > 0 && t < out) return true;
      if (other.to.passage?.row !== row || t > settled) return false;
      const theirs = other.began + there;
      return theirs < arrives || (theirs === arrives && other.figures[0]!.id < walk.figures[0]!.id);
    });
  }

  /** Lets nobody come out of a door that somebody else needs, and those inside for good be gone. */
  private keepDoors(seconds: number): void {
    this.walks = this.walks.filter((walk) => {
      const { trip, began, to, isOver } = walk;
      return !(isOver && to.passage && seconds - began > timesOf(trip).settled);
    });
    for (const walk of this.walks) {
      const isAboutTo = walk.trip.outMeters > 0 && Math.abs(seconds - walk.began) < LONGEST_STEP;
      if (isAboutTo && walk.began >= this.roomMade && !this.isDoorFree(walk, seconds))
        walk.began = seconds + ASKS_AGAIN;
    }
  }

  /** Lets everybody make room for everybody else since the last moment. */
  private makeRoom(seconds: number): void {
    const passed = seconds - this.roomMade;
    if (passed <= 0 || passed > LONGEST_STEP) {
      // Nobody has seen how they got here.
      if (passed !== 0)
        for (const walk of this.walks) {
          if (walk.turn) this.turnBack(walk, walk.turn, seconds);
          Object.assign(walk, { pace: 1, stood: 0, isQueuing: false, file: 0 });
          for (const figure of walk.figures) Object.assign(figure, { aside: 0, drift: 0 });
        }
      this.roomMade = seconds;
      return;
    }
    this.keepDoors(seconds);
    this.roomMade = seconds;
    const bodies: (Body & { walk: Walk; figure: Figure; right: number })[] = [];
    for (const walk of this.walks) {
      const { trip, began, figures, isQueuing } = walk;
      const t = seconds - began;
      const { gathered, there } = timesOf(trip);
      figures.forEach((figure, i) => {
        const { x, z, ahead, heading, pace, hidden, right } = drawn(walk, i, seconds);
        if (hidden) return;
        const { atMeters, pace: usual } = momentOf(trip, t, i);
        const isFree = t > gathered && t < there && doorAway(trip, atMeters) > ROOM_FROM;
        bodies.push({
          ...{ group: walk, x, z, heading: isFree ? ahead : heading },
          ...{ speed: pace * trip.speed, usual: usual * trip.speed, isFree, isQueuing },
          ...{ walk, figure, right },
        });
      });
    }
    const advice = makeRoom(bodies);
    const byWalk = new Map<Walk, Advice[]>();
    bodies.forEach(({ walk, figure, right, speed }, i) => {
      byWalk.set(walk, [...(byWalk.get(walk) ?? []), advice[i]!]);
      stepAside(figure, advice[i]!, { right, speed, passed });
    });
    for (const walk of this.walks) this.slowDown(walk, byWalk.get(walk) ?? [], seconds, passed);
    this.rovers.makeRoom(bodies, seconds, passed);
  }

  /** Lets a group wait for others, or go on. */
  private slowDown(walk: Walk, advice: readonly Advice[], seconds: number, passed: number): void {
    const { trip } = walk;
    const t = seconds - walk.began;
    const { gathered, there } = timesOf(trip);
    const isOnWay = t > gathered && t < there;
    const left = trip.outMeters + trip.wayMeters - momentOf(trip, t).atMeters - LETS_OUT;
    const mayWait = isOnWay && walk.to.passage && left < STOPS_WITHIN && left > 2 - LETS_OUT;
    walk.isQueuing = Boolean(mayWait) && this.isDoorTaken(walk, seconds);
    if (walk.turn && (walk.pace < 0.05 || !isOnWay)) {
      this.turnBack(walk, walk.turn, seconds);
      return;
    }
    let wanted = isOnWay ? Math.min(1, ...advice.map(({ pace }) => pace)) : 1;
    // Whoever has stood for long goes on, or two could wait for each other all day.
    if (walk.stood > PATIENCE) walk.stood = -PATIENCE;
    if (walk.stood < 0) wanted = 1;
    if (walk.turn) wanted = 0;
    if (walk.isQueuing) wanted = Math.min(wanted, clamp(left / STOPS_WITHIN, 0, 1));
    walk.pace = clamp(wanted, walk.pace - PACE_GAIN * passed, walk.pace + PACE_GAIN * passed);
    const isHeld = walk.pace < 0.1 && !walk.isQueuing;
    walk.stood = isHeld || walk.stood < 0 ? walk.stood + passed : 0;
    const file = advice.some(({ inFile }) => inFile) ? 1 : 0;
    // Whoever stands stays where they stand.
    const most = (passed / FILE_SECONDS) * walk.pace;
    walk.file = clamp(file, walk.file - most / 2, walk.file + most);
    if (isOnWay) walk.began += (1 - walk.pace) * passed;
  }

  /** Where everybody is who can be seen after some seconds. Time only runs forward. */
  at(seconds: number): Outsider[] {
    this.walks = this.walks.filter((walk) => this.advance(walk, seconds));
    this.makeRoom(seconds);
    const seen: Outsider[] = [];
    for (const walk of this.walks)
      walk.figures.forEach(({ id, person, scale }, i) => {
        const { x, y, z, heading, pace, walked, hidden } = drawn(walk, i, seconds);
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
        });
      });
    for (const rover of this.rovers.at(seconds))
      seen.push({ ...rover, figure: -1, person: -1, errand: null, homeward: false });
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
    doors.delete(NOWHERE);
    for (const [row, share] of doors) moves.set(row, { name: 'door', share });
    // One motion plays in a building at a time, so an inner door waits for an outer one that is open.
    for (const { trip, to, began } of this.walks) {
      const row = to.passage?.row;
      const share = trip.innerOpens ? momentOf(trip, seconds - began).innerOpen : 0;
      if (row !== undefined && row !== NOWHERE && share > 0 && !doors.get(row))
        moves.set(row, { name: INNER_DOOR, share });
    }
    return moves;
  }
}

/** Lets somebody else lead where a group turns around, so that nobody walks through the others. */
function regroup(walk: Walk, stood: readonly Spot[]): void {
  const leaving = inCompany(walk.line, 0, stood.length);
  walk.figures = shortestOrder(leaving, stood).map((i) => walk.figures[i]!);
}

/** Moves a figure to the side as others need it, and back again, while it walks. */
function stepAside(
  figure: Figure,
  { left, right: most }: Advice,
  { right, speed, passed }: { right: number; speed: number; passed: number },
): void {
  const { aside, drift } = figure;
  const low = Math.min(aside - left, MOST_ASIDE - right);
  const high = Math.max(aside + most, -MOST_ASIDE - right);
  const target = Math.max(low, Math.min(0, high));
  const { away, back } = ASIDE_SPEED;
  const fastest = Math.abs(target) > Math.abs(aside) ? away : back;
  // Whoever stands cannot glide to the side.
  const share = Math.min(1, speed / 0.5);
  const wanted = clamp((target - aside) * 2.5, -fastest, fastest) * share;
  figure.drift = clamp(wanted, drift - ASIDE_GAIN * passed, drift + ASIDE_GAIN * passed);
  if (share === 0) figure.drift = 0;
  figure.aside += figure.drift * passed;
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
