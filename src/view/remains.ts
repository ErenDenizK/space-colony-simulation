/**
 * What a town has lived through, as things that stand in its streets because of it.
 *
 * `traces.ts` and `marks.ts` know what a blow does to ground and walls. This file knows what people
 * do about it and leave behind: props against a wall that a quake has cracked, beds that an illness
 * filled, tools that were thrown down. Each thing carries the number of the line in the log that
 * tells of it, so nothing stands here that the log does not know, and whoever asks hears that line.
 *
 * Like the traces, everything follows from the finished run and the day.
 */

import { clamp } from '../core/math.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyState } from '../core/colony/types.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { solidsOf, type Solid } from './beside.ts';
import { footOf, guessedFoot } from './foot.ts';
import { cracksOf } from './marks.ts';
import { objectModel } from './objects/catalog.ts';
import type { Opening } from './objects/manifest.ts';
import type { RemainKind, Who } from './objects/remains/kinds.ts';
import { remainKind, remainVariant } from './objects/remains.ts';
import type { Placement } from './settlement.ts';
import type { Way } from './ways.ts';

/** One blow, and the buildings beside which something of it may stand, the best one first. */
export interface Told {
  kind: RemainKind;
  /** Number of the line in the log that tells of it. */
  event: number;
  /** Days between which it stands there. */
  from: number;
  until: number;
  /** Structures at which it happened. Empty if it came over the whole town. */
  at: readonly number[];
  /** Those of whom something is left: whoever lived in the empty house, or died on that day. */
  who?: Who;
}

/** A house in which nobody has lived for so long after a death stays as it is, in days (invented). */
const LEFT_ALONE_DAYS = 200;
/**
 * For each kind: days until people have set it up, years until nobody needs the reminder any more,
 * how many stand in a town at once, at most, and
 * whether the newest or the first ones are kept (invented).
 */
const STAYS: Readonly<
  Record<RemainKind, { after: number; years: number; most: number; keeps: 'newest' | 'first' }>
> = {
  // Walls remember longer than people do: only a newer quake makes people move a prop.
  quake: { after: 12, years: Infinity, most: 3, keeps: 'newest' },
  hunger: { after: 20, years: 40, most: 2, keeps: 'newest' },
  illness: { after: 10, years: 30, most: 2, keeps: 'newest' },
  // One shelter is enough for many flares.
  flare: { after: 10, years: 40, most: 2, keeps: 'first' },
  fire: { after: 10, years: 60, most: 3, keeps: 'newest' },
  storm: { after: 15, years: 30, most: 2, keeps: 'newest' },
  emptied: { after: LEFT_ALONE_DAYS + 10, years: 60, most: 2, keeps: 'newest' },
  council: { after: 5, years: 40, most: 1, keeps: 'newest' },
  death: { after: 20, years: 60, most: 3, keeps: 'newest' },
  'burned-stores': { after: 5, years: 60, most: 1, keeps: 'newest' },
};
/** Whoever died no longer than this before the last one belonged to that household, in days (invented). */
const HOUSEHOLD_DAYS = 2 * DAYS_PER_YEAR;
/** Scenery is there 40 days before its own day. See `wantedOf` in `shown.ts`. */
const RISING_DAYS = 40;

/** Who dies of these is buried like anybody else. All others were torn from their lives by something. */
const IN_BED: ReadonlySet<string> = new Set(['old age', 'illness', 'cancer', 'hunger']);

/** Younger than this, somebody has a small chair, in years (invented). */
const SMALL_UNTIL = 12;

type Past = Pick<ColonyState, 'log' | 'people' | 'structures' | 'clock'>;

/** Where somebody lived on a day, or null. */
function homeOn(person: ColonyState['people'][number], day: number): number | null {
  return person.homes.findLast((home) => home.day <= day)?.house ?? null;
}

/** How many grown people and children are among some who have died. */
function whoOf(dead: readonly Pick<ColonyState['people'][number], 'bornDay' | 'end'>[]): Who {
  const small = dead.filter(
    ({ bornDay, end }) => (end!.day - bornDay) / DAYS_PER_YEAR < SMALL_UNTIL,
  ).length;
  return { grown: dead.length - small, small };
}

/** Everything that a town has lived through and that leaves something behind, the oldest first. */
export function toldBy(state: Past): Told[] {
  const { log, people, structures } = state;
  /** With the day on which others move in, where that ends it. */
  const found: (Omit<Told, 'from' | 'until'> & { until?: number })[] = [];
  const causes = new Map<number, ColonyEvent[]>();
  for (const event of log)
    if (event.kind === 'death' || event.kind === 'failure')
      for (const cause of event.causes)
        if ('event' in cause) causes.set(cause.event, [...(causes.get(cause.event) ?? []), event]);
  const causedBy = (event: number, kind: ColonyEvent['kind']): ColonyEvent[] =>
    (causes.get(event) ?? []).filter((one) => one.kind === kind);

  const cracked = new Map<number, number[]>();
  for (const [id, cracks] of cracksOf(state))
    for (const { day, isQuake } of cracks)
      if (isQuake) cracked.set(day, [...(cracked.get(day) ?? []), id]);

  let hungryUntil = -Infinity;
  for (const event of log) {
    const { id, day, kind, weight } = event;
    switch (kind) {
      case 'quake': {
        const at = cracked.get(day) ?? [];
        if (at.length > 0) found.push({ kind: 'quake', event: id, at });
        break;
      }
      case 'shortage': {
        if (event.shortage !== 'food' || weight < 1 || day < hungryUntil) break;
        const end = log.find(
          (one) => one.kind === 'shortage-ended' && one.shortage === 'food' && one.day >= day,
        );
        hungryUntil = end?.day ?? Infinity;
        found.push({ kind: 'hunger', event: id, at: [] });
        break;
      }
      case 'outbreak': {
        const dead = causedBy(id, 'death').flatMap((death) => death.people);
        const homes = dead.flatMap((person) => homeOn(people[person]!, day) ?? []);
        const clinics = structures.filter((one) => one.kind === 'clinic' && one.builtDay <= day);
        found.push({ kind: 'illness', event: id, at: [...homes, ...clinics.map((one) => one.id)] });
        break;
      }
      case 'flare': {
        const at = causedBy(id, 'failure').flatMap((failure) => failure.structures);
        if (at.length > 0) found.push({ kind: 'flare', event: id, at });
        break;
      }
      case 'fire':
        found.push({ kind: 'fire', event: id, at: event.structures });
        break;
      case 'storm':
        if (weight >= 2) found.push({ kind: 'storm', event: id, at: [] });
        break;
      case 'unrest':
        if (weight >= 2)
          found.push({
            ...{ kind: 'council', event: id },
            at: structures.flatMap((one) =>
              one.kind === 'workshop' && one.builtDay <= day ? [one.id] : [],
            ),
          });
        break;
      case 'intervention':
        if (event.text.startsWith('A fire burns the stores'))
          found.push({ kind: 'burned-stores', event: id, at: [] });
        break;
      case 'death': {
        const sudden = event.people.filter((one) => !IN_BED.has(people[one]!.end!.cause!));
        const homes = sudden.flatMap((one) => homeOn(people[one]!, day) ?? []);
        if (homes.length > 0)
          found.push({
            ...{ kind: 'death', event: id, at: [...event.structures, ...homes] },
            who: whoOf(sudden.map((one) => people[one]!)),
          });
        break;
      }
      default:
    }
  }
  for (const { house, event, until, who } of emptied(state))
    found.push({ kind: 'emptied', event, at: [house], who, until });

  const byKind = new Map<RemainKind, Told[]>();
  // Where only the newest ones stay, each has to know those that come after it.
  const inTurn = [
    ...found.filter(({ kind }) => STAYS[kind].keeps === 'newest').toReversed(),
    ...found.filter(({ kind }) => STAYS[kind].keeps === 'first'),
  ];
  for (const { until: end = Infinity, ...one } of inTurn) {
    const { after, years, most, keeps } = STAYS[one.kind];
    const { day } = log[one.event]!;
    const from = day + after;
    const others = byKind.get(one.kind) ?? [];
    // Something newer makes people clear the oldest away, or nobody needs another one yet.
    if (keeps === 'first' && others.filter((other) => other.until > from).length >= most) continue;
    const cleared = keeps === 'newest' ? (others.at(-most)?.from ?? Infinity) : Infinity;
    const until = Math.min(day + years * DAYS_PER_YEAR, cleared, end);
    byKind.set(one.kind, [...others, { ...one, from, until }]);
  }
  return [...byKind.values()]
    .flat()
    .filter(({ from, until }) => until > from + RISING_DAYS)
    .toSorted((a, b) => a.event - b.event);
}

/** Houses whose last people died there, with the line that tells of it, until somebody moves in. */
function emptied({ people, structures, clock }: Past): {
  house: number;
  event: number;
  until: number;
  who: Who;
}[] {
  interface Stay {
    person: ColonyState['people'][number];
    from: number;
    to: number;
    /** The line that tells how they died here, or null for whoever moved out. */
    event: number | null;
  }
  const stays = new Map<number, Stay[]>();
  for (const person of people)
    person.homes.forEach(({ day, house }, i) => {
      if (house === null) return;
      const { end } = person;
      const next = person.homes[i + 1]?.day ?? Infinity;
      const last = end?.day ?? Infinity;
      if (day >= Math.min(next, last)) return;
      const event = last <= next && end?.kind === 'died' ? end.event : null;
      const all = stays.get(house) ?? [];
      all.push({ person, from: day, to: Math.min(next, last), event });
      stays.set(house, all);
    });
  return [...stays].flatMap(([house, all]) => {
    const ruin = structures[house]!.timeline.find(({ status }) => status === 'ruined');
    return [...new Set(all.map((stay) => stay.to))].flatMap((to) => {
      const last = all.filter((stay) => stay.to === to);
      const { event } = last[0]!;
      if (event === null || last.some((stay) => stay.event === null)) return [];
      if (all.some((stay) => stay.from <= to && stay.to > to)) return [];
      const next = all.filter((stay) => stay.from > to).map((stay) => stay.from);
      const until = Math.min(ruin?.day ?? Infinity, ...next);
      if (Math.min(until, clock.day) - to < LEFT_ALONE_DAYS) return [];
      const household = all.filter(
        (stay) => stay.event !== null && stay.to <= to && stay.to > to - HOUSEHOLD_DAYS,
      );
      return [{ house, event, until, who: whoOf(household.map(({ person }) => person)) }];
    });
  });
}

// ---------------------------------------------------------------------------
// Where it stands

type Spot = readonly [x: number, z: number];

/**
 * From its back to a wall, from its edges to other things, to the middle of a way, to that of a new
 * way for what stands there already, and to what is built later, in meters.
 */
const GAP = { wall: 0.12, other: 0.5, way: 0.9, keeps: 0.5, scaffold: 2 } as const;
/** Half the width of the ground before a door that stays free, in meters. */
const DOORWAY = 1.5;
/** Free view to each side of a window, and how far before it nothing may stand, in meters. */
const VIEW = { aside: 0.1, ahead: 4 } as const;
/** Steps in which a place along a wall is looked for, in meters. */
const STEP = 0.8;
/** The ground below it may rise by so much from one corner to another, in meters. */
const UNEVEN = 0.45;
/** Buildings with walls that something can stand at. */
const WITH_WALLS: ReadonlySet<Placement['kind']> = new Set([
  ...(['house', 'greenhouse', 'clinic', 'school', 'workshop', 'foundry'] as const),
  ...(['electronics-works', 'oxygen-plant', 'water-plant', 'battery-bank', 'reactor'] as const),
]);
/** So many buildings are tried for one thing. */
const TRIES = 24;

/** Below this mean, a bed of greens freezes outside, in kelvin (estimate). */
const GREENS_LIVE = 273;

/**
 * Whether people can lie in the open and grow something there. Elsewhere, nobody sets up beds in
 * the street, and what they needed in there was carried out through the lock afterward.
 */
export const isMildOutside = ({ site }: Pick<PlanetFacts, 'site'>): boolean =>
  site.suit !== 'pressure' && site.temperatureKelvin >= GREENS_LIVE;

/** What decides where something can stand, and what it looks like. */
interface Around {
  /** See `Footing`. Without wind, no storm leaves anything. */
  windReach: number;
  /** Whether plants live and people lie outside there. See `isMildOutside`. */
  isMild: boolean;
  heightAt: (x: number, z: number) => number;
  ways: readonly Pick<Way, 'points'>[];
  /** Everything that the picture showed until now. What stands there already stays. */
  before: readonly Placement[];
}

/** Side of the squares into which ways and things are sorted, in meters. */
const SQUARE = 24;

/** Things by the squares of the ground that they reach into, so that few have to be asked. */
class Squares<T> {
  private readonly all = new Map<string, T[]>();

  add(thing: T, x: number, z: number, reach: number): void {
    const squareOf = (meters: number): number => Math.floor(meters / SQUARE);
    for (let i = squareOf(x - reach); i <= squareOf(x + reach); i += 1)
      for (let k = squareOf(z - reach); k <= squareOf(z + reach); k += 1) {
        const there = this.all.get(`${i} ${k}`);
        if (there) there.push(thing);
        else this.all.set(`${i} ${k}`, [thing]);
      }
  }

  /** Everything that was sorted into the square of a place. */
  at(x: number, z: number): readonly T[] {
    return this.all.get(`${Math.floor(x / SQUARE)} ${Math.floor(z / SQUARE)}`) ?? [];
  }
}

/** So many ways or things are sorted in one piece. */
const SORTED_AT_ONCE = 400;
/** Nothing farther from the middle of a building than this matters to what stands at its walls, in meters. */
const NEAR = 24;

/** Lays out what blows have left beside the buildings. There is room for a picture after each try. */
export function* remainsOf(
  /** Everything else that stands in the town. */
  standing: readonly Placement[],
  /** What `toldBy` has found. */
  all: readonly Told[],
  state: Past,
  { windReach, isMild, heightAt, ways, before: things }: Around,
): Generator<void, Placement[]> {
  const told = all.filter(({ kind }) => kind !== 'storm' || windReach > 0);
  if (told.length === 0) return [];
  yield;
  const solids = new Squares<Neighbor>();
  const addSolid = (solid: Neighbor): void => {
    solids.add(solid, solid.x, solid.z, Math.hypot(...solid.half) + NEAR);
  };
  for (const [i, p] of standing.entries()) {
    if (i % SORTED_AT_ONCE === SORTED_AT_ONCE - 1) yield;
    const { kind, variant, x, z, scale, structure, from = -Infinity } = p;
    const isPlanned = structure === null && p.plot !== undefined;
    const comes = isPlanned
      ? Infinity
      : structure === null
        ? from
        : state.structures[structure]!.builtDay;
    for (const solid of solidsOf([p])) addSolid({ ...solid, comes });
    if (kind !== 'boulder') continue;
    const half = (objectModel(kind, variant).width / 2) * scale;
    addSolid({ x, z, sin: 0, cos: 1, half: [half, half], comes });
  }
  yield;
  const pieces = new Squares<Piece>();
  let sorted = 0;
  for (const { points } of ways)
    for (let i = 1; i < points.length; i += 1) {
      const [[ax, az], [bx, bz]] = [points[i - 1]!, points[i]!];
      const half = Math.hypot(bx - ax, bz - az) / 2;
      pieces.add([ax, az, bx, bz], (ax + bx) / 2, (az + bz) / 2, half + NEAR);
      sorted += 1;
      if (sorted % SORTED_AT_ONCE === 0) yield;
    }
  yield;
  const buildings = standing.filter(({ structure }) => structure !== null);
  const houses = buildings.filter(({ kind }) => kind === 'house');
  const middle = { x: 0, z: 0 };
  for (const { x, z } of houses) {
    middle.x += x / houses.length;
    middle.z += z / houses.length;
  }
  const away = ({ x, z }: Placement): number => Math.hypot(x - middle.x, z - middle.z);
  const walled = buildings
    .filter(({ kind }) => WITH_WALLS.has(kind))
    .toSorted((a, b) => away(a) - away(b));
  const grown = new Map(
    standing.flatMap((p) => (p.kind === 'grown' && p.on !== undefined ? [[p.on, p] as const] : [])),
  );
  const rows = new Map(standing.map((p, row) => [p, row]));
  const kept = new Map(
    things.flatMap((p) =>
      p.kind === 'remains' ? [[nameOfTold(remainKind(p.variant), p.tells!), p] as const] : [],
    ),
  );
  const placed: Placement[] = [];
  /** Buildings that something stands at already. */
  const taken = new Set<Placement>();
  yield;
  const isThere = ({ structure }: Placement, { kind, from }: Told): boolean => {
    const { builtDay, timeline } = state.structures[structure!]!;
    const ruin = timeline.find(({ status }) => status === 'ruined')?.day ?? Infinity;
    return builtDay <= from && (kind === 'fire' || ruin > from);
  };
  const keptOf = ({ kind, event }: Told): Placement | undefined =>
    kept.get(nameOfTold(kind, event));
  // What stands there already stays where it is. Then comes what happened at one building, because it
  // has the least choice.
  const turnOf = (one: Told): number => (keptOf(one) ? 0 : one.at.length > 0 ? 1 : 2);
  const inTurn = told.toSorted((a, b) => turnOf(a) - turnOf(b));
  for (const one of inTurn) {
    const variant = remainVariant(one.kind, one.who, isMild);
    const near = walled.filter(({ kind, structure }) =>
      one.at.length > 0 ? one.at.includes(structure!) : kind === 'house',
    );
    // A blow to the whole town is told where most people pass, and not twice at one door.
    const before = keptOf(one);
    const isOld = ({ structure }: Placement): boolean =>
      before !== undefined && before.atWallOf === structure;
    const candidates = near
      .filter((p) => p.structure !== null && isThere(p, one))
      .toSorted(
        (a, b) =>
          Number(isOld(b)) - Number(isOld(a)) ||
          Number(taken.has(a)) - Number(taken.has(b)) ||
          away(a) - away(b),
      );
    const from = one.from + RISING_DAYS;
    for (const building of candidates.slice(0, TRIES)) {
      yield;
      const { x, z } = building;
      const room = {
        solids: solids.at(x, z).map(roomAround(from)),
        pieces: pieces.at(x, z),
        heightAt,
      };
      const walls = [building, grown.get(rows.get(building)!)].flatMap((p) => (p ? [p] : []));
      const spot = spotAt(walls, variant, room, isOld(building) ? before : undefined);
      if (!spot) continue;
      const { timeline } = state.structures[building.structure!]!;
      const ruin = timeline.find(({ status }) => status === 'ruined');
      // What stands at a wall goes with it, and at a burned one it stays until people build there.
      const gone = (one.kind === 'fire' ? building.until : ruin?.day) ?? Infinity;
      const until = Math.min(one.until, gone);
      if (until <= from) continue;
      const thing: Placement = {
        ...{ kind: 'remains', variant, structure: null, scale: 1, ...spot, from },
        ...{ tells: one.event, atWallOf: building.structure! },
        ...(until < Infinity && { until }),
      };
      placed.push(thing);
      taken.add(building);
      for (const solid of solidsOf([thing])) addSolid({ ...solid, comes: -Infinity });
      break;
    }
    yield;
  }
  return placed.toSorted((a, b) => a.tells! - b.tells!);
}

/** A thing beside which something else may stand, and the day on which it comes. */
interface Neighbor extends Solid {
  comes: number;
}

/** One line of the log may leave two things: the chairs of a household, and a cairn for who died last. */
const nameOfTold = (kind: RemainKind, event: number): string => `${kind} ${event}`;

/** What is built later needs room for its scaffold as well. See `yards.ts` and `sites.ts`. */
const roomAround =
  (day: number) =>
  ({ comes, ...solid }: Neighbor): Solid => {
    if (comes < day) return solid;
    const [right, ahead] = solid.half;
    return { ...solid, half: [right + GAP.scaffold, ahead + GAP.scaffold] };
  };

/** What keeps something from standing in a place. */
interface Room {
  solids: readonly Solid[];
  /** Every straight piece of a way. */
  pieces: readonly Piece[];
  heightAt: (x: number, z: number) => number;
}

/**
 * The best free place at the walls of a building, with the back to the wall: in front rather than at
 * a side, and close to a way, so that whoever passes sees it.
 */
function spotAt(
  /** The building, and what was added to it on the same ground. */
  [building, ...added]: readonly Placement[],
  variant: number,
  { solids, pieces: allPieces, heightAt }: Room,
  before: Placement | undefined,
): Pick<Placement, 'x' | 'y' | 'z' | 'heading'> | null {
  const { x: bx, z: bz, heading, scale } = building!;
  const { door } = objectModel(building!.kind, building!.variant);
  const { width, depth } = objectModel('remains', variant);
  const feet = [building!, ...added].map((p) => {
    const model = objectModel(p.kind, p.variant);
    return footOf(model) ?? guessedFoot(model);
  });
  const panes = [building!, ...added].flatMap((p) => objectModel(p.kind, p.variant).windows);
  const ends = (read: (foot: (typeof feet)[number]) => readonly [number, number]): Spot => [
    Math.min(...feet.map((foot) => read(foot)[0])) * scale,
    Math.max(...feet.map((foot) => read(foot)[1])) * scale,
  ];
  const [left, right] = ends(({ across }) => across);
  const [back, front] = ends(({ along }) => along);
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const others = solids.filter(
    (p) =>
      (p.x !== bx || p.z !== bz) &&
      Math.hypot(p.x - bx, p.z - bz) <
        2 * Math.hypot(right - left, front - back) + p.half[0] + p.half[1],
  );
  const reach = Math.hypot(right - left, front - back) / 2 + 8;
  const pieces = allPieces.filter((piece) => awayFrom(piece, bx, bz) < reach);
  /** How good a place is, the less the better, or infinity where it cannot be. */
  const costAt = (x: number, z: number, turn: number, gap: number = GAP.way): number => {
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    const at = (r: number, a: number): Spot => [x + c * r + s * a, z - s * r + c * a];
    const marks = [-1, 0, 1].flatMap((i) =>
      [-1, 0, 1].map((k) => at((i * width) / 2, (k * depth) / 2)),
    );
    for (const p of others) {
      // A small thing may stand inside of the marks.
      if (Math.abs(p.x - x) < width / 2 && Math.abs(p.z - z) < depth / 2) return Infinity;
      if (Math.hypot(p.x - x, p.z - z) > p.half[0] + p.half[1] + width + GAP.other) continue;
      for (const mark of marks) if (awayOf(p, mark) < GAP.other) return Infinity;
    }
    let way = Infinity;
    for (const piece of pieces) {
      // No mark is nearer to it than this.
      if (awayFrom(piece, x, z) - width > way) continue;
      for (const mark of marks) way = Math.min(way, awayFrom(piece, ...mark));
      if (way < gap) return Infinity;
    }
    const heights = marks.map((mark) => heightAt(...mark));
    if (Math.max(...heights) - Math.min(...heights) > UNEVEN) return Infinity;
    return Math.min(way, reach);
  };
  // Only a new way or a new building right there makes people move it.
  if (before && costAt(before.x, before.z, before.heading, GAP.keeps) < Infinity) {
    const { x, y, z, heading: turn } = before;
    return { x, y, z, heading: turn };
  }

  let best: { x: number; z: number; heading: number; cost: number } | null = null;
  const sides = [
    { turn: 0, from: left, to: right, wall: front, extra: 0 },
    { turn: Math.PI / 2, from: -front, to: -back, wall: right, extra: 2 },
    { turn: -Math.PI / 2, from: back, to: front, wall: -left, extra: 2 },
    { turn: Math.PI, from: -right, to: -left, wall: -back, extra: 9 },
  ];
  for (const { turn, from, to, wall, extra } of sides) {
    const center = (from + to) / 2;
    const [s, c] = [Math.sin(turn), Math.cos(turn)];
    for (let off = 0; off <= Math.max(0, (to - from) / 2); off += STEP)
      for (const along of off === 0 ? [center] : [center - off, center + off]) {
        const out = wall + GAP.wall + depth / 2;
        // To the right of the building and ahead of it.
        const [r, a] = [c * along + s * out, -s * along + c * out];
        if (door) {
          const [dr, da] = [r / scale - door.at[0], a / scale - door.at[2]];
          const [ds, dc] = [Math.sin(door.heading), Math.cos(door.heading)];
          const isOutside = ds * dr + dc * da > -1 - depth / 2;
          if (isOutside && Math.abs(dc * dr - ds * da) < DOORWAY + width / 2) continue;
        }
        if (panes.some((pane) => isBefore(pane, [r / scale, a / scale], width, depth, turn)))
          continue;
        const [x, z] = [bx + cos * r + sin * a, bz - sin * r + cos * a];
        // At a rounded or a stepped wall, the middle is where a thing really stands close.
        const cost = costAt(x, z, heading + turn) + extra + 0.3 * off;
        if (cost < (best?.cost ?? Infinity)) best = { x, z, heading: heading + turn, cost };
      }
  }
  if (!best) return null;
  const { x, z } = best;
  return { x, y: heightAt(x, z), z, heading: best.heading };
}

/**
 * Whether something would stand in the view out of a window, and in the light that falls from it. What
 * people do behind their windows is the life of a street, so nobody puts beds or props before one.
 */
function isBefore(
  { center, heading, width }: Opening,
  [right, ahead]: Spot,
  wide: number,
  deep: number,
  turn: number,
): boolean {
  const [dr, da] = [right - center[0], ahead - center[2]];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const off = turn - heading;
  const across = Math.abs(Math.cos(off)) * wide + Math.abs(Math.sin(off)) * deep;
  const along = Math.abs(Math.sin(off)) * wide + Math.abs(Math.cos(off)) * deep;
  const before = sin * dr + cos * da;
  return (
    before > -along / 2 &&
    before < VIEW.ahead + along / 2 &&
    Math.abs(cos * dr - sin * da) < (across + width) / 2 + VIEW.aside
  );
}

type Piece = readonly [ax: number, az: number, bx: number, bz: number];

/** How far a place is from a straight piece of a way. */
function awayFrom([ax, az, bx, bz]: Piece, x: number, z: number): number {
  const [dx, dz] = [bx - ax, bz - az];
  const share = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(ax + share * dx - x, az + share * dz - z);
}

/** How far a place is from the walls of something, or 0 inside of it. */
function awayOf({ x, z, sin, cos, half }: Solid, [px, pz]: Spot): number {
  const [dx, dz] = [px - x, pz - z];
  return Math.hypot(
    Math.max(0, Math.abs(cos * dx - sin * dz) - half[0]),
    Math.max(0, Math.abs(sin * dx + cos * dz) - half[1]),
  );
}
