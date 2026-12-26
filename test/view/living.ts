/**
 * Lets a colony live on by the calendar without drawing it, as the small window does, and notes
 * every number that the picture is told.
 */

import { Vector3 } from 'three';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { lastStepDay } from '../../src/core/shared.ts';
import { passageOf } from '../../src/view/doors.ts';
import { isTakenApart } from '../../src/view/marks.ts';
import { wreckIn } from '../../src/view/neglect.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import type { Movement } from '../../src/view/objects/motions.ts';
import { atOnce, type Place } from '../../src/view/reading.ts';
import type { Placement, SettlementPlan } from '../../src/view/settlement.ts';
import { padLift, type Settling } from '../../src/view/settling.ts';
import { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import type { Outsider } from '../../src/view/traffic.ts';
import { isCovered } from '../../src/view/unfolding.ts';
import type { Ring } from '../../src/view/warmth.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

/** Seconds between two pictures of the small window. */
export const PICTURE_SECONDS = 1 / 12;
/** The hour at which everybody lands. See `SharedColony`. */
const LANDING_CLOCK = 0.5;
/** Seconds between two moments that the page sets. See `Visit.attend`. */
const MOMENT_SECONDS = 4;

/** What the picture was told last. */
export class Told {
  flotilla: unknown = null;
  placements: readonly Placement[] = [];
  growth: readonly number[] = [];
  wear: readonly number[] = [];
  marks: readonly number[] = [];
  lights = new Float32Array(0);
  moving: readonly Placement[] = [];
  acts: ReadonlyMap<number, Movement> = new Map();
  settling: Settling | null = null;
  rings: readonly Ring[] = [];

  setSettlement(
    placements: readonly Placement[],
    _paths: unknown,
    growth: (row: number) => number,
    wear: (row: number) => number,
    marks: (row: number) => number,
  ): void {
    const rows = placements.map((_, row) => row);
    this.placements = placements;
    this.growth = rows.map(growth);
    this.wear = rows.map(wear);
    this.marks = rows.map(marks);
  }
  setWear(wear: readonly number[]): void {
    this.wear = wear;
  }
  setLights(lights: Float32Array): void {
    this.lights = Float32Array.from(lights);
  }
  setTraffic(moving: readonly Placement[]): void {
    this.moving = moving;
  }
  setSettling(settling: Settling): void {
    this.settling = settling;
  }
  setFlotilla(flotilla: unknown): void {
    this.flotilla = flotilla;
  }
  setWarmth(rings: readonly Ring[]): void {
    this.rings = rings;
  }
  act(acts: ReadonlyMap<number, Movement>): void {
    this.acts = acts;
  }
  windowPosition(): Vector3 {
    return new Vector3();
  }
}

/** A town that only listens. It says so when the picture tells it something that it cannot note. */
function listening(told: Told): Town {
  return new Proxy(told, {
    get(target, name): unknown {
      if (!(name in target)) throw new Error(`Living.ts does not know Town.${String(name)} yet.`);
      const value: unknown = Reflect.get(target, name);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as unknown as Town;
}

/** The ground of a world, as the page builds it for a small picture. */
export function placeOn(planet: Planet): Place {
  const world = buildWorld(planet, 120);
  return { planet, facts: derivePlanet(planet.parameters), world, terrain: terrainOf(world) };
}

export class Living {
  readonly told = new Told();
  readonly colony: ShownColony;
  /** Seconds for which somebody has been looking. */
  passed = 0;
  /** The day there, with its fraction. */
  day: number;
  private readonly daysPerSecond: number;
  private readonly dayHours: number;
  private sinceMoment = Infinity;

  constructor(place: Place, state: ColonyState, day: number, daysPerSecond: number) {
    this.colony = new ShownColony(place, listening(this.told), state, true);
    this.day = day;
    this.daysPerSecond = daysPerSecond;
    this.dayHours = place.facts.site.dayHours;
    this.colony.near = { x: 0, z: 0 };
  }

  /** The hour there, from 0 at midnight to 1. */
  get clock(): number {
    return this.dayHours > 0 ? (LANDING_CLOCK + (24 * this.day) / this.dayHours) % 1 : 0.5;
  }

  /** Lets time pass until it is some hour there. */
  skipTo(clock: number): void {
    this.skip((((clock - this.clock + 1) % 1) * this.dayHours) / 24);
  }

  /** Whether a step is over that the picture does not know of. */
  get isOld(): boolean {
    return lastStepDay(this.day) > this.colony.state.clock.day;
  }

  /** Goes on to a later state, as `ColonyView.grow` does. */
  grow(state: ColonyState): void {
    this.colony.grow(atOnce(this.colony.read(state)));
    this.sinceMoment = Infinity;
  }

  /** Lets some seconds pass, and looks at every picture. */
  watch(seconds: number, look: () => void = () => undefined): void {
    const { colony } = this;
    for (let i = Math.round(seconds / PICTURE_SECONDS); i > 0; i -= 1) {
      this.passed += PICTURE_SECONDS;
      this.day += PICTURE_SECONDS * this.daysPerSecond;
      this.sinceMoment += PICTURE_SECONDS;
      const isDue = this.sinceMoment >= MOMENT_SECONDS;
      if (isDue) this.sinceMoment = 0;
      if (isDue || colony.isUnfolding) this.show();
      colony.walk(this.passed, true);
      look();
    }
  }

  /** Lets time pass that nobody looks at. */
  skip(days: number): void {
    this.day += days;
    this.passed += days / this.daysPerSecond;
    // Whoever looks again finds the moment of now, and not the last one that somebody saw.
    this.sinceMoment = 0;
    this.show();
  }

  private shown = { day: 0, clock: 0 };
  private show(): void {
    if (this.sinceMoment === 0 || this.shown.day === 0)
      this.shown = { day: this.day, clock: this.clock };
    const { day, clock } = this.shown;
    this.colony.moveTo(day, clock, this.passed, false);
    this.colony.appear(false, {
      walked: this.passed,
      ...{ seen: true, exact: false, playing: false, calm: false },
    });
  }

  /** How far the work on a thing has come, from 0 to 1, also where a cloth hides it. */
  risenAt(row: number): number {
    return (this.colony as unknown as { risen: { at: (row: number) => number } }).risen.at(row);
  }

  /** Everybody on foot. */
  get people(): Outsider[] {
    return this.colony.outside.filter(({ kind }) => kind === 'walker');
  }
}

/** One number about one thing in the picture. */
type Numbers = ReadonlyMap<string, number>;

/** The most that a number may change from one picture to the next. */
const LIMITS: Readonly<Record<string, number>> = {
  // How far a thing has risen, burns, or has fallen in, from 0 to 1.
  risen: 0.2,
  lamp: 0.5,
  wreck: 0.1,
  // How far a door is open, and turns of a rotor.
  door: 0.12,
  turns: 0.12,
  // Radians.
  lean: 0.01,
  // Meters.
  ground: 0.02,
  frost: 0.3,
  walks: 0.35,
};
/** This close to a door, somebody may come out of it, in meters. */
const AT_DOOR = 2.5;

/** Something that did not pass smoothly from one picture to the next. */
export interface Jump {
  what: string;
  /** How far it went, compared with the most that it may. */
  times: number;
  /** Seconds since the first picture. */
  at: number;
}

/** Compares each picture with the last one. */
export class Watcher {
  readonly jumps: Jump[] = [];
  private before: Numbers | null = null;
  private people = new Map<number, Outsider>();
  private readonly living: Living;

  constructor(living: Living) {
    this.living = living;
  }

  /** Forgets the last picture, because nobody has looked for a while. */
  lookAway(): void {
    this.before = null;
  }

  look(): void {
    const now = numbersOf(this.living);
    const people = new Map(this.living.people.map((one) => [one.figure, one]));
    if (this.before) {
      for (const [key, is] of now) this.compare(key, this.before.get(key), is);
      for (const [key, was] of this.before) if (!now.has(key)) this.compare(key, was, undefined);
      this.comparePeople(people);
    }
    this.before = now;
    this.people = people;
  }

  private note(what: string, times: number): void {
    this.jumps.push({ what, times, at: this.living.passed });
  }

  private compare(key: string, was: number | undefined, is: number | undefined): void {
    if (was === is) return;
    const [name] = key.split(' ') as [string];
    // Under a cloth, the ground is leveled for whatever rises there.
    if (name === 'ground' && (was === undefined || is === undefined)) return;
    const [before, now] = [was ?? 0, is ?? 0];
    const change = Math.abs(now - before);
    // A rotor goes round and round.
    const way = name === 'turns' ? Math.min(change % 1, 1 - (change % 1)) : change;
    const most = LIMITS[name]!;
    if (way > most) this.note(`${key} from ${before.toFixed(2)} to ${now.toFixed(2)}`, way / most);
  }

  private comparePeople(people: ReadonlyMap<number, Outsider>): void {
    const doors = doorsOf(this.living);
    const isAtDoor = (one: Outsider): boolean =>
      one.figure < 0 || doors.some(([x, z]) => Math.hypot(x - one.x, z - one.z) < AT_DOOR);
    const { walks } = LIMITS;
    for (const [figure, one] of people) {
      const old = this.people.get(figure);
      const way = old && Math.hypot(one.x - old.x, one.z - old.z);
      if (way === undefined && !isAtDoor(one)) this.note(`somebody ${figure} comes`, Infinity);
      if (way !== undefined && way > walks!) this.note(`somebody ${figure} moves`, way / walks!);
    }
    for (const [figure, one] of this.people)
      if (!people.has(figure) && !isAtDoor(one)) this.note(`somebody ${figure} goes`, Infinity);
  }
}

/** Looks something up about each plan only once, because there are many pictures of each. */
function oncePerPlan<T>(find: (plan: SettlementPlan) => T): (plan: SettlementPlan) => T {
  const known = new WeakMap<SettlementPlan, { value: T }>();
  return (plan) => {
    const { value } = known.get(plan) ?? { value: find(plan) };
    known.set(plan, { value });
    return value;
  };
}

/** Where the door of each row leads out, along x and z. */
const waysOut = oncePerPlan(({ placements }) =>
  placements.map(
    (p, row) => passageOf(p, row, () => p.y)?.points.map(([x, , z]) => [x, z] as const) ?? [],
  ),
);
const doorsOf = ({ colony, told }: Living): (readonly [number, number])[] =>
  waysOut(colony.plan).flatMap((ways, row) => (told.growth[row]! > 0 ? ways : []));

/** Nothing that stands ever moves, so its place says which one it is. With what is always noted. */
const keysOf = oncePerPlan(({ placements }) => {
  const count = new Map<string, number>();
  return placements.map(({ kind, x, z }) => {
    const place = `${kind} ${x.toFixed(2)} ${z.toFixed(2)}`;
    const nth = count.get(place) ?? 0;
    count.set(place, nth + 1);
    const name = `${place} ${nth}`;
    return { name, risen: `risen ${name}`, ground: `ground ${name}` };
  });
});

/** Height that was added to or taken from the ground below everything, by row. */
let leveled: { settling: Settling | null; plan: SettlementPlan; lifts: number[] } | null = null;
function groundsOf({ colony: { plan }, told: { settling } }: Living): readonly number[] {
  if (leveled?.settling !== settling || leveled.plan !== plan) {
    const pads = settling?.pads ?? [];
    const lifts = plan.placements.map(({ x, z }) => padLift(pads, x, z));
    leveled = { settling, plan, lifts };
  }
  return leveled.lifts;
}

/**
 * Every number that the picture is told, called by what it is about and never by a row. What is not
 * there counts as 0.
 */
function numbersOf(living: Living): Numbers {
  const { colony, told } = living;
  const numbers = new Map<string, number>();
  const keys = keysOf(colony.plan);
  const grounds = groundsOf(living);
  colony.plan.placements.forEach((p, row) => {
    const { name, risen, ground } = keys[row]!;
    // The walls behind a closed cloth change at once, and only the work on them goes on evenly.
    const shown = isCovered(p.kind) ? living.risenAt(row) : told.growth[row]!;
    if (shown <= 0) return;
    const drawn = told.placements[row]!;
    numbers.set(risen, shown);
    const wreck = wreckIn(told.wear[row]!);
    if (wreck > 0) numbers.set(`wreck ${name}`, wreck);
    if (isTakenApart(told.marks[row]!)) numbers.set(`wreck ${name} apart`, 0.05);
    if (drawn.roll) numbers.set(`lean ${name}`, drawn.roll);
    if (shown >= 1) numbers.set(ground, grounds[row]!);
    for (let lamp = 0; lamp < MAX_LAMPS; lamp += 1) {
      const light = told.lights[row * MAX_LAMPS + lamp]!;
      if (light > 0) numbers.set(`lamp ${name} ${lamp}`, light);
    }
    const act = told.acts.get(row);
    if (act && 'share' in act)
      numbers.set(`${act.name === 'door' ? 'door' : 'turns'} ${name} ${act.name}`, act.share);
  });
  for (const { x, z, radius } of told.rings)
    numbers.set(`frost ${x.toFixed(1)} ${z.toFixed(1)}`, radius);
  for (const p of told.moving) if (p.kind === 'spoil-heap') numbers.set('risen heap', p.scale);
  return numbers;
}
