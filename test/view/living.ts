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
import type { Place } from '../../src/view/reading.ts';
import { atOnce } from '../../src/view/work.ts';
import type { WornPath } from '../../src/view/paths.ts';
import type { Placement, SettlementPlan } from '../../src/view/settlement.ts';
import { padLift, trampled, type Settling } from '../../src/view/settling.ts';
import { ShownColony } from '../../src/view/shown.ts';
import { isBehind } from '../../src/view/sites.ts';
import { Streets } from '../../src/view/streets.ts';
import type { Town } from '../../src/view/town.ts';
import type { Outsider } from '../../src/view/traffic.ts';
import { isCovered } from '../../src/view/unfolding.ts';
import type { Ring } from '../../src/view/warmth.ts';
import { nameOf, stretchesOf, wayNameOf, waysOf, type Stretch } from '../../src/view/ways.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

/** Seconds between two pictures of the small window. */
export const PICTURE_SECONDS = 1 / 12;
/** The hour at which everybody lands. See `SharedColony`. */
const LANDING_CLOCK = 0.5;
/** Seconds between two moments that the page sets. See `Visit.attend`. */
const MOMENT_SECONDS = 4;

/** Walks from one house that calm ground remembers. See `Treading.pressing`. */
const WALKS_KEPT = 300;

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
  /** What the ground shows of the streets. */
  stretches: readonly Stretch[] = [];
  readonly streets = new Streets();

  setSettlement(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    growth: (row: number) => number,
    wear: (row: number) => number,
    marks: (row: number) => number,
  ): void {
    const rows = placements.map((_, row) => row);
    this.placements = placements;
    this.growth = rows.map(growth);
    this.streets.lay(placements, paths, growth);
    this.wear = rows.map(wear);
    this.marks = rows.map(marks);
  }
  restate(rows: ReadonlyMap<number, { variant: number; grown: number }>): void {
    const growth = [...this.growth];
    this.placements = this.placements.map((p, row) => {
      const now = rows.get(row);
      if (!now) return p;
      growth[row] = now.grown;
      return { ...p, variant: now.variant };
    });
    this.growth = growth;
  }
  tread(seconds: number | null): boolean {
    const stretches = this.streets.at(seconds);
    if (stretches) this.stretches = stretches;
    return stretches !== null;
  }
  setTones(): void {}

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
  /** Whether the eye is close enough for the people in the rooms. */
  closeUp = false;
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
    this.colony.appear(this.closeUp, {
      walked: this.passed,
      ...{ seen: true, exact: false, playing: false, calm: false },
    });
  }

  /** How far the work on a thing has come, from 0 to 1, also where a cloth hides it. */
  risenAt(row: number): number {
    return (this.colony as unknown as { risen: { at: (row: number) => number } }).risen.at(row);
  }

  /** Who is drawn in the rooms of a house, in the order in which they found a place. */
  inRoom(house: number): number[] {
    const { rooms } = this.colony as unknown as {
      rooms: { rooms: ReadonlyMap<number, { people: readonly { key: string }[] }> };
    };
    const people = rooms.rooms.get(house)?.people ?? [];
    return people.map(({ key }) => Number(key.replace('person ', '')));
  }

  /** The crate in the hands of somebody who empties a hold. */
  crateOf(person: number): { id: number; folded: number } | null {
    const { unloading } = this.colony as unknown as {
      unloading: {
        carriers: ReadonlyMap<number, { crate: { id: number; folded: number } | null }>;
      };
    };
    return unloading.carriers.get(person)?.crate ?? null;
  }

  /** Everybody on foot. */
  get people(): Outsider[] {
    return this.colony.outside.filter(({ kind }) => kind === 'walker');
  }
}

/** What the picture shows of each thing that stands in the town. */
const FIELDS = [
  ...(['risen', 'walls', 'wreck', 'taken', 'up', 'heading', 'size', 'lean', 'ground'] as const),
  ...Array.from({ length: MAX_LAMPS }, (_, lamp) => `lamp ${lamp}` as const),
] as const;

/** The most that a number may change from one picture to the next. */
const LIMITS: Readonly<Record<string, number>> = {
  // How far a thing has risen, burns, or has fallen in, from 0 to 1.
  risen: 0.2,
  walls: 0.2,
  scaffold: 0.12,
  'site-cloth': 0.12,
  lamp: 0.5,
  wreck: 0.1,
  taken: 0.1,
  size: 0.01,
  // How far a door is open, and turns of a rotor.
  door: 0.12,
  turns: 0.12,
  // Radians.
  heading: 0.001,
  lean: 0.01,
  // Meters.
  up: 0.02,
  ground: 0.02,
  frost: 0.3,
  eye: 0.01,
  // How far feet have pressed the ground, from 0 to 1.
  street: 0.08,
  // The share of the prints on a way that are there.
  prints: 0.1,
};
/** The same for whatever moves: meters over the ground and upward, and radians. */
const MOVES: Readonly<Record<string, { goes: number; rises: number; turns: number }>> = {
  walker: { goes: 0.35, rises: 0.2, turns: 0.36 },
  rover: { goes: 0.45, rises: 0.2, turns: 0.5 },
  // The heap below it grows. The bench stands right beside the eye.
  bench: { goes: 0.01, rises: 0.01, turns: 0.01 },
  other: { goes: 0.35, rises: 0.2, turns: 0.5 },
};
/** This close to a door, somebody may come out of it, in meters. */
const AT_DOOR = 2.5;
/** Streets may bend this close to what is new, and nowhere else, in meters. */
const BENDS_WITHIN = 25;
/** Farther from the old streets than this, a street is another one, in meters. */
const SAME_STREET = 1;

/** Something that did not pass smoothly from one picture to the next. */
export interface Jump {
  what: string;
  /** How far it went, compared with the most that it may. */
  times: number;
  /** Seconds since the first picture. */
  at: number;
}

/** All that one picture shows. */
interface Sight {
  /** Things that stand are the same as long as this is. */
  plan: SettlementPlan;
  names: readonly string[];
  /** The numbers of each row, in the order of `FIELDS`. What is not there has only zeros. */
  values: Float64Array;
  /** What each row looks like, apart from its numbers. */
  shapes: readonly string[];
  /** Whatever else has a number, such as doors and frost. */
  others: ReadonlyMap<string, number>;
  /** What feet have left on the ground. */
  pressed: ReadonlyMap<string, number>;
  /** Whatever moves, by a name that it keeps. */
  moving: ReadonlyMap<string, Placement>;
}

/** Compares each picture with the last one. */
export class Watcher {
  readonly jumps: Jump[] = [];
  private before: Sight | null = null;
  private readonly living: Living;

  constructor(living: Living) {
    this.living = living;
  }

  /** Forgets the last picture, because nobody has looked for a while. */
  lookAway(): void {
    this.before = null;
  }

  look(): void {
    const now = sightOf(this.living);
    const { before } = this;
    this.before = now;
    if (!before) return;
    this.compareThings(before, now);
    for (const [key, is] of now.others) this.compare(key, before.others.get(key) ?? 0, is);
    for (const [key, was] of before.others) if (!now.others.has(key)) this.compare(key, was, 0);
    this.compareMoving(before.moving, now.moving);
    for (const cover of this.living.colony.covers)
      for (const [name, { kind, x, z }] of now.moving)
        if ((kind === 'walker' || kind === 'rover') && isBehind(cover, x, z))
          this.note(`${name} is in a cloth`, Infinity);
    if (before.plan !== now.plan) this.compareStreets(before, now);
    if (before.pressed !== now.pressed)
      for (const name of new Set([...before.pressed.keys(), ...now.pressed.keys()]))
        this.compare(name, before.pressed.get(name) ?? 0, now.pressed.get(name) ?? 0);
  }

  private note(what: string, times: number): void {
    this.jumps.push({ what, times, at: this.living.passed });
  }

  private compare(key: string, was: number, is: number): void {
    if (was === is) return;
    const [name] = key.split(' ') as [string];
    const change = Math.abs(is - was);
    // A rotor goes round and round.
    const way = name === 'turns' ? Math.min(change % 1, 1 - (change % 1)) : change;
    const most = LIMITS[name]!;
    if (way > most) this.note(`${key} from ${was.toFixed(2)} to ${is.toFixed(2)}`, way / most);
  }

  /** Nothing that stands moves. It rises and falls, and nothing else about it changes at once. */
  private compareThings(before: Sight, now: Sight): void {
    const rows =
      before.plan === now.plan ? null : new Map(before.names.map((name, row) => [name, row]));
    const count = FIELDS.length;
    const compareRow = (name: string, was: number, is: number): void => {
      const [old, risen] = [before.values[was * count] ?? 0, now.values[is * count] ?? 0];
      if (old !== risen) this.compare(`risen ${name}`, old, risen);
      if (old <= 0 || risen <= 0) return;
      const [shape, wanted] = [now.shapes[is]!, before.shapes[was]!];
      if (shape !== wanted) this.note(`${name} turns from ${wanted} into ${shape}`, Infinity);
      for (let i = 1; i < count; i += 1) {
        const [a, b] = [before.values[was * count + i]!, now.values[is * count + i]!];
        // Under a cloth, the ground is leveled for whatever rises there.
        if (a !== b && !Number.isNaN(a) && !Number.isNaN(b))
          this.compare(`${FIELDS[i]} ${name}`, a, b);
      }
    };
    now.names.forEach((name, row) => compareRow(name, rows ? (rows.get(name) ?? NaN) : row, row));
    if (!rows) return;
    const names = new Set(now.names);
    before.names.forEach((name, row) => {
      if (!names.has(name)) compareRow(name, row, NaN);
    });
  }

  private compareMoving(
    before: ReadonlyMap<string, Placement>,
    now: ReadonlyMap<string, Placement>,
  ): void {
    const doors = doorsOf(this.living);
    /** Whether somebody may come or go there: people at a door, and visitors of the bench. */
    const mayCome = (name: string, { kind, x, z }: Placement): boolean =>
      kind !== 'walker' ||
      name.startsWith('walker -') ||
      doors.some(([doorX, doorZ]) => Math.hypot(doorX - x, doorZ - z) < AT_DOOR);
    for (const [name, one] of now) {
      const old = before.get(name);
      if (!old) {
        if (!mayCome(name, one)) this.note(`${name} comes`, Infinity);
        continue;
      }
      const most = MOVES[one.kind] ?? MOVES['other']!;
      const goes = Math.hypot(one.x - old.x, one.z - old.z);
      const turns = Math.abs(Math.sin((one.heading - old.heading) / 2)) * 2;
      if (goes > most.goes) this.note(`${name} moves ${goes.toFixed(2)} m`, goes / most.goes);
      const rises = Math.abs(one.y - old.y);
      if (rises > most.rises) this.note(`${name} rises ${rises.toFixed(2)} m`, rises / most.rises);
      if (turns > most.turns) this.note(`${name} turns`, turns / most.turns);
      if (Math.abs(one.scale - old.scale) > 0.05) this.note(`${name} grows`, one.scale / old.scale);
    }
    for (const [name, one] of before)
      if (!now.has(name) && !mayCome(name, one)) this.note(`${name} goes`, Infinity);
  }

  /** Streets stay in the ground. They only bend around what is new. */
  private compareStreets(before: Sight, now: Sight): void {
    const old = new Set(before.names);
    const added = now.plan.placements.filter((_, row) => !old.has(now.names[row]!));
    const [was, is] = [before, now].map(({ plan, values }) =>
      stretchesOf(waysOf(plan.placements, plan.paths), (row) => values[row * FIELDS.length]!),
    ) as [Stretch[], Stretch[]];
    let gone = 0;
    for (const { from, to } of was) {
      const [x, z] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      if (added.some((one) => Math.hypot(one.x - x, one.z - z) < BENDS_WITHIN)) continue;
      if (is.some((stretch) => awayFrom(stretch, x, z) < SAME_STREET)) continue;
      gone += Math.hypot(to[0] - from[0], to[1] - from[1]);
    }
    if (gone > 0) this.note(`${gone.toFixed(0)} m of streets move`, gone);
  }
}

/** How far a place is from a piece of a street, in meters. */
function awayFrom({ from: [ax, az], to: [bx, bz] }: Stretch, x: number, z: number): number {
  const [dx, dz] = [bx - ax, bz - az];
  const share = ((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz);
  const at = Math.min(1, Math.max(0, share));
  return Math.hypot(ax + dx * at - x, az + dz * at - z);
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
const doorsOf = ({ colony, told }: Living): (readonly [number, number])[] => [
  ...waysOut(colony.plan).flatMap((ways, row) => (told.growth[row]! > 0 ? ways : [])),
  // In the hold of a ship, people go behind the load or behind the wall beside its door.
  ...(colony.hold?.points.slice(-1).map(([x, , z]) => [x, z] as const) ?? []),
];

/** Nothing that stands ever moves, so its place says which one it is. */
const namesIn = oncePerPlan(({ placements }) => {
  const count = new Map<string, number>();
  return placements.map(({ kind, x, z }) => {
    const place = `${kind} ${x.toFixed(2)} ${z.toFixed(2)}`;
    const nth = count.get(place) ?? 0;
    count.set(place, nth + 1);
    return `${place} ${nth}`;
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
 * How far feet have pressed each piece of a street, as the shader has it (see `WAYS` in
 * `settled.ts`), and how much of the prints on each way is there.
 */
const pressed = new WeakMap<readonly Stretch[], ReadonlyMap<string, number>>();
function pressedOn({ stretches, streets }: Told): ReadonlyMap<string, number> {
  const known = pressed.get(stretches);
  if (known) return known;
  const all = new Map([
    ...stretches.map((stretch): [string, number] => {
      const { load } = stretch;
      const worn = trampled(WALKS_KEPT * load) * (0.22 + (0.78 * load) / (load + 0.8));
      return [`street ${nameOf(stretch)}`, worn];
    }),
    ...streets
      .inUse(() => 1)
      .map(({ what, used }): [string, number] => [`prints ${wayNameOf(what)}`, used]),
  ]);
  pressed.set(stretches, all);
  return all;
}

/** All that the picture was told last, called by what it is about and never by a row. */
function sightOf(living: Living): Sight {
  const { colony, told } = living;
  const { plan } = colony;
  const names = namesIn(plan);
  const grounds = groundsOf(living);
  const count = FIELDS.length;
  const values = new Float64Array(names.length * count);
  /** Rows that a closed cloth hides. */
  const closed = new Set(colony.covers.flatMap(({ over, cover }) => (cover >= 1 ? [over] : [])));
  const shapes = names.map((_, row) => {
    const { kind, variant, y, heading, scale, roll = 0 } = told.placements[row]!;
    // The walls behind a closed cloth change at once, and only the work on them goes on evenly.
    const shown = isCovered(kind) ? living.risenAt(row) : told.growth[row]!;
    if (shown <= 0) return '';
    const walls = closed.has(row) ? NaN : told.growth[row]!;
    const wreck = wreckIn(told.wear[row]!);
    // What people have taken apart lies there in another way than what fell in.
    const taken = isTakenApart(told.marks[row]!) ? wreck : 0;
    const ground = shown >= 1 ? grounds[row]! : NaN;
    // A ship flies as fast as it has to, in the air far above the picture.
    const up = kind === 'landing-ship' ? NaN : y;
    values.set([shown, walls, wreck, taken, up, heading, scale, roll, ground], row * count);
    values.set(
      told.lights.subarray(row * MAX_LAMPS, (row + 1) * MAX_LAMPS),
      (row + 1) * count - MAX_LAMPS,
    );
    // Every morning, people come to the benches of the works.
    return `${kind.replace('staffed-', '')}/${variant}`;
  });

  const others = new Map<string, number>();
  for (const [row, act] of told.acts)
    if ('share' in act)
      others.set(`${act.name === 'door' ? 'door' : 'turns'} ${names[row]} ${act.name}`, act.share);
  for (const { x, z, radius } of told.rings)
    others.set(`frost ${x.toFixed(1)} ${z.toFixed(1)}`, radius);
  // Scaffolds stand around the sites, and come after everything else.
  told.placements.forEach(({ kind, variant, x, z }, row) => {
    if (kind === 'scaffold' || kind === 'site-cloth')
      others.set(`${kind} ${x.toFixed(2)} ${z.toFixed(2)} ${variant}`, told.growth[row]!);
  });

  const { eye } = colony.lookout() ?? {};
  if (eye) for (const axis of ['x', 'y', 'z'] as const) others.set(`eye ${axis}`, eye[axis]);

  const moving = new Map<string, Placement>();
  const nths = new Map<string, number>();
  for (const thing of told.moving) {
    const nth = nths.get(thing.kind) ?? 0;
    nths.set(thing.kind, nth + 1);
    moving.set(`${thing.kind} ${'figure' in thing ? thing.figure : nth}`, thing);
  }
  return { plan, names, values, shapes, others, pressed: pressedOn(told), moving };
}
