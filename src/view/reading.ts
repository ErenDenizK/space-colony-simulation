/**
 * Everything that the picture works out from one state of a colony: where things stand, what
 * happened to them, and how people live.
 *
 * A colony that lives on hands over a later state every few hours. Then all of this is replaced as
 * a whole. What somebody could see going on, such as a walk or a door that opens, is no part of it
 * and stays in `ShownColony`. So whatever follows from the state belongs here, and can never be out
 * of date.
 */

import { stonesOf, type Stone } from '../core/colony/stones.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { smoothstep } from '../core/math.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { outcropAt } from './cover.ts';
import type { Answering } from './asking.ts';
import { drawnGround } from './drawn-ground.ts';
import { circlesOf } from './circles.ts';
import { ErrandRecord } from './errands.ts';
import type { Bend } from './descent.ts';
import { Flotilla } from './flotilla.ts';
import { Leaning } from './graves.ts';
import { probeOf } from './ground-probe.ts';
import { additionsTo, homesOf, versionsOnPlots } from './homes.ts';
import { AgeRecord } from './ages.ts';
import { thingsBeside } from './beside.ts';
import { heapGrowth, type Stand } from './lookout.ts';
import { keepStreets } from './kept-ways.ts';
import { fitPattern } from './look.ts';
import { MarkRecord } from './marks.ts';
import { namesOf } from './names.ts';
import { NearStones, type Start } from './near-stones.ts';
import { NeglectRecord } from './neglect.ts';
import { objectModel } from './objects/catalog.ts';
import type { ObjectModel } from './objects/model.ts';
import { touchdownsOf } from './pad.ts';
import { Places, type HeightProbe } from './places.ts';
import { FARTHEST_BLOCK } from './scree.ts';
import {
  footprint,
  settlementInSteps,
  ROOM,
  type Placement,
  type SettlementPlan,
  versionOf,
} from './settlement.ts';
import type { Pad } from './settling.ts';
import type { OpenGround } from './sills.ts';
import { SignRecord } from './signs.ts';
import { Sites } from './sites.ts';
import { giantBearing, starDirection } from './sky.ts';
import { tentsIn } from './by-hand.ts';
import type { Survey } from './survey/survey.ts';
import { isMildOutside, remainsOf, toldBy } from './remains.ts';
import { planOnSurvey } from './survey/town.ts';
import type { Terrain } from './terrain.ts';
import { TraceRecord } from './traces.ts';
import { WarmthRecord } from './warmth.ts';
import { lotsOf } from './shaders/cut.ts';
import { nameOf, stretchesOf, waysInSteps, waysOf, type Stretch, type Way } from './ways.ts';
import { pathsInSteps, Yards } from './yards.ts';
import { groundAt, shoreAt, type WorldData } from './world.ts';

/** The planet that a colony stands on, as the picture knows it. */
export interface Place {
  planet: Planet;
  facts: PlanetFacts;
  world: WorldData;
  terrain: Terrain;
  /** Where everything goes, for people who build their town themselves. Null where nobody drew it. */
  survey?: Survey | null;
}

/** What the picture has made of the ground by now. */
export interface Grounds {
  /** How much higher the ground is where it has been leveled. */
  lift: HeightProbe;
  /** Height of what people walk on: the ground, or the decks of a town at sea. */
  floor: HeightProbe;
}

/** The town that was there before, for one that takes its place. */
export interface Earlier {
  reading: Reading;
  /** Whether anything of a row can be seen just now. */
  isThere: (row: number) => boolean;
}

/** Hour at which the last light stands beside the town, as a share of the day. */
const EVENING = 0.77;
/** Work on a building begins about so many days before it is done, where the record does not say it. */
const UNTOLD_WORK_DAYS = 90;
/** Share of the ground under frost below which nobody would see where it is gone. */
const LEAST_FROST = 0.02;
/** The mesh of the ground is exact this far from the town, in meters. Stones farther out lie on its triangles. */
const EXACT_WITHIN = 240;
/**
 * What wears and gets repaired about a structure, and who built it when. No plan of a town asks for
 * any of it.
 */
const WEARS: ReadonlySet<string> = new Set([
  ...['condition', 'repair', 'status', 'brokenBy', 'improvised'],
  ...['spells', 'growth', 'crew', 'lead', 'decision', 'begunDay', 'doneDay'],
]);

/** Children get smaller stones. */
function sizeOfStone({ bornDay, end }: Person): number {
  const ageYears = ((end?.day ?? bornDay) - bornDay) / DAYS_PER_YEAR;
  return 0.55 + 0.45 * smoothstep(2, 16, ageYears);
}

type Homes = ReturnType<typeof homesOf>;

/** What is known about a state before anything is laid out. */
interface Known {
  state: ColonyState;
  growing: boolean;
  homes: Homes;
  /** Size of the heap of soil on any day. */
  heap: (day: number) => number;
}

/** So many pieces of ways get their names before there is room for a picture. */
const NAMES_AT_ONCE = 500;

const streets = new WeakMap<SettlementPlan, readonly Way[]>();
/** The ways of a town before anybody puts anything beside a house. Each plan is worked out once. */
function* streetsOf(planned: SettlementPlan): Generator<void, readonly Way[]> {
  let ways = streets.get(planned);
  if (!ways) {
    const { placements } = planned;
    const paths = yield* pathsInSteps(new Yards(placements), planned.paths);
    ways = yield* waysInSteps(placements, paths);
    streets.set(planned, ways);
  }
  return ways;
}

/** Whether there is ground that wind, frost, and feet can shape. */
const isFirm = ({ look }: WorldData): boolean => !look.cloudWorld && !look.landless;

/** The town of one state, with all that takes long to work out. */
interface Layout {
  /** What it was laid out from. As long as that is the same, so is the town. */
  key: string;
  /** The town as it was planned, before anything else was added to it. */
  planned: SettlementPlan;
  /** What people added to their houses, and the rock around craters. */
  added: string;
  plan: SettlementPlan;
  names: readonly string[];
  sites: Sites;
  places: Places;
  /** Null where no ground is. */
  nearStones: NearStones | null;
  /**
   * Every piece of a street that has ever been shown, by name. No stone lies there. Those that have
   * gone since would let stones appear, while somebody looks.
   */
  cleared: ReadonlyMap<string, Stretch>;
  /** The rafts of a town at sea. */
  flotilla: Flotilla | null;

  // What the picture has worked out about this town, or was last told about it.
  /** Ways from the watch to houses that were looked for already. */
  bends: Map<number, Bend | null>;
  /** How the ground rises below things, by name. Nothing moves, so this is kept for good. */
  slopes: Map<string, readonly [number, number]>;
  settled: Settled;
  shownKey: string;
}

/** What was found out about the ground around a town while it was shaped the last time. */
interface Settled {
  key: string;
  pads: readonly Pad[];
  /** How many meshes had arrived when the foot of something was only a guess, or null. */
  guessedAt: number | null;
  /** Whether the foot of something is only a guess, and models that are not known exactly yet. */
  isGuessed: boolean;
  vague: readonly ObjectModel[];
}

/** What the ship brought, what was built, and who died decide where everything stands. */
function keyOf({ state, homes, growing }: Known, isAtSea: boolean, isSurveyed: boolean): string {
  const structures = state.structures.map(({ timeline, ...structure }) => ({
    ...Object.fromEntries(Object.entries(structure).filter(([name]) => !WEARS.has(name))),
    // On land, a wreck makes room for another building. At sea, also a joint of rafts that breaks
    // counts.
    timeline:
      isAtSea && structure.kind === 'raft'
        ? timeline
        : timeline.filter(({ status }) => status === 'ruined'),
  }));
  const key = [growing, structures, [...homes], stonesOf(state)];
  // On a survey, the picture also shows what people have only staked out.
  const sites = state.projects.map(({ kind, plot }) => [kind, plot]);
  const landed = state.log.some(({ kind }) => kind === 'ship-arrived');
  return JSON.stringify(isSurveyed ? [...key, sites, landed] : key);
}

/**
 * Lays out the town of a state, and finds what disasters have left on its ground. Each step takes
 * some milliseconds, so a picture fits in between.
 */
function* layOut(
  { planet, facts, world, terrain, survey = null }: Place,
  known: Known,
  { lift, floor }: Grounds,
  earlier?: Earlier,
): Generator<void, { layout: Layout; traces: TraceRecord | null }> {
  const { state, growing, homes, heap } = known;
  const { look, surface } = world;
  const firm = isFirm(world);
  const stones = stonesOf(state);
  const before = earlier?.reading.layout;
  const probe = probeOf(world, terrain);
  const drawn = firm ? drawnGround(world.mesh, FARTHEST_BLOCK) : null;
  /** Far from the town, a rock lies on the triangles of the mesh. */
  const lies = ({ x, z }: { x: number; z: number }): number =>
    drawn && Math.hypot(x, z) > EXACT_WITHIN ? drawn(x, z) - probe(x, z).y : 0;

  // Who came to a finished town lives in one that finds its own places.
  const drawnBefore = state.ship ? survey : null;
  const key = keyOf(known, look.landless, drawnBefore !== null);
  const remembered = stones.map(({ person, day }) => ({
    day,
    size: sizeOfStone(state.people[person]!),
  }));
  let planned = before?.planned;
  if (drawnBefore && (!planned || before!.key !== key))
    planned = planOnSurvey(
      state,
      drawnBefore,
      probe,
      versionsOnPlots(state, facts),
      remembered,
      world.front,
    );
  else if (!planned || before!.key !== key) {
    const evening = facts.star ? starDirection(planet.parameters, facts, EVENING) : null;
    planned = yield* settlementInSteps(
      state.structures,
      probe,
      look.landless ? 'sea' : look.cloudWorld ? null : fitPattern(look.pattern, world.against),
      world.front,
      planet.id,
      {
        glow: evening && Math.atan2(evening.x, evening.z),
        giant: giantBearing(planet.parameters, facts),
        bySea: look.sea.kind !== 'none',
        // While it grows, the place that suits the whole heap is the one that stays.
        scale: growing ? ROOM.scale : heap(state.clock.day),
        stones: remembered,
        growing,
      },
      surface.wind + Math.PI,
      homes,
    );
  }
  if (planned !== before?.planned) {
    for (const block of planned.placements) if (block.kind === 'boulder') block.y += lies(block);
    yield;
  }

  // Rafts sway, and only what carries the number of a structure sways with them.
  const additions = planned.fleet ? [] : additionsTo(planned.placements, state, facts);
  if (firm) {
    const streets = yield* streetsOf(planned);
    const old = before ? waysOf(before.plan.placements, before.plan.paths) : [];
    const beside = yield* thingsBeside(planned.placements, state, (x, z) => probe(x, z).y, {
      ways: [...streets, ...old],
      things: before?.plan.placements ?? [],
    });
    additions.push(...beside);
  }
  yield;
  const standing = [...planned.placements, ...additions];
  const traces = firm ? new TraceRecord(state, standing, surface.footing, planet.id) : null;
  const blocks: Placement[] = [];
  for (const block of traces?.blocks ?? []) {
    const { x, z } = block;
    blocks.push({ ...block, y: probe(x, z).y + (block.kind === 'boulder' ? lies(block) : 0) });
    yield;
  }
  const told = firm ? toldBy(state) : [];
  yield;
  const added = JSON.stringify([additions, blocks, traces?.holes, told]);
  if (before && planned === before.planned && added === before.added)
    return { layout: before, traces };

  const [placements, names] = [[...standing, ...blocks], namesOf([...standing, ...blocks])];
  for (const { name, thing } of earlier ? leavingFrom(earlier, names, (p) => !isRemain(p)) : []) {
    names.push(name);
    placements.push(thing);
  }
  // Every way leads around the buildings and what people add to them. The ways of a town at sea hang
  // on its rafts.
  const yards = new Yards(placements);
  const plan = { ...planned, placements };
  if (!planned.fleet) plan.paths = yield* pathsInSteps(yards, planned.paths);
  // Above the clouds, they hang on decks.
  if (before && drawn)
    plan.paths = yield* keepStreets(
      { placements: before.plan.placements, names: before.names, paths: before.plan.paths },
      { placements, names, paths: plan.paths },
      yards,
    );
  yield;
  const ways = yield* waysInSteps(placements, plan.paths);
  yield;
  // Nobody walks around these, so they come last, and find a place beside the ways.
  const remains = yield* remainsOf(placements, told, state, {
    windReach: surface.footing.windReach,
    isMild: isMildOutside(facts),
    heightAt: (x, z) => probe(x, z).y,
    ways,
    before: before?.plan.placements ?? [],
  });
  placements.push(...remains);
  names.push(...namesOf(remains));
  for (const { name, thing } of earlier ? leavingFrom(earlier, names, isRemain) : []) {
    names.push(name);
    placements.push(thing);
  }
  yield;

  const places = new Places(plan, stones, floor);
  // Whoever sets out first would have to wait for the net of all ways otherwise.
  const [path] = plan.paths;
  if (path && !plan.fleet) places.between(path.points, path.points, () => true);
  yield;

  let nearStones: NearStones | null = null;
  const cleared = new Map(before?.cleared);
  if (drawn) {
    nearStones = new NearStones({
      heightAt: (x, z) => drawn(x, z) + lift(x, z),
      aboveSea: (x, z) => shoreAt(world, terrain, x, z).aboveSea,
      footing: surface.footing,
      wind: surface.wind,
      blocks: world.mesh.blocks,
      key: planet.id,
      outcrop: outcropAt(lotsOf(world.look.key), surface.middle.rock),
    });
    yield;
    const stretches = stretchesOf(ways, () => 1);
    for (const [i, stretch] of stretches.entries()) {
      if (i % NAMES_AT_ONCE === 0) yield;
      cleared.set(nameOf(stretch), stretch);
    }
    yield;
    const known = new Set(before?.names);
    const begun = placements.map(({ kind, structure, from }, row): Start => {
      // It rises before somebody's eyes, however long ago the work on it began. Until then, stones have
      // been lying there in every picture.
      if (before && (structure !== null || from !== undefined) && !known.has(names[row]!))
        return { row };
      if (structure === null) return kind === 'boulder' ? -Infinity : (from ?? -Infinity);
      const { begunDay, builtDay } = state.structures[structure]!;
      return begunDay ?? builtDay - UNTOLD_WORK_DAYS;
    });
    const trodden = new Map<string, Start>();
    for (const { ends, points } of ways) {
      const starts = ends.map((row) => begun[row]!);
      const days = starts.filter((start) => typeof start === 'number');
      const start = starts.find((one) => typeof one !== 'number') ?? Math.max(-Infinity, ...days);
      points.slice(1).forEach((to, i) => {
        const name = nameOf({ from: points[i]!, to });
        const other = trodden.get(name);
        // Whoever goes there first decides, and what rises only now comes last.
        if (other === undefined || typeof other !== 'number') trodden.set(name, start);
        else if (typeof start === 'number') trodden.set(name, Math.min(start, other));
      });
      yield;
    }
    yield;
    const named = [...cleared.keys()];
    nearStones.avoid(placements, [...cleared.values()], traces?.holes, {
      placement: (row) => begun[row]!,
      way: (row) => trodden.get(named[row]!) ?? -Infinity,
    });
    yield;
    const spot = before?.nearStones?.spot;
    if (spot) yield* nearStones.gather(...spot);
  }
  const tents = tentsIn(plan.placements, state);
  const layout: Layout = {
    ...{ key, planned, added, plan, names, places, nearStones, cleared },
    sites: new Sites(plan, (x, z) => probe(x, z).y, {
      ...{ names, before: before?.sites },
      isInActs: (row) =>
        tents.has(row) ||
        (plan.placements[row]!.kind === 'house' && plan.placements[row]!.plot !== undefined),
      tentOf: (row) => tents.get(row)?.rows ?? [row],
    }),
    flotilla: plan.fleet ? new Flotilla(plan.fleet, world) : null,
    bends: new Map(),
    slopes: before?.slopes ?? new Map(),
    // The ground keeps its shape until it gets another one.
    settled: {
      ...{ key: '', guessedAt: null, isGuessed: false, vague: [] },
      pads: before?.settled.pads ?? [],
    },
    shownKey: '',
  };
  yield;
  yield* layout.sites.prepare();
  // Settling asks for all of them at once in the first picture of a town: 60 ms on a large one.
  if (!world.look.cloudWorld && !world.look.landless)
    for (const [row, p] of placements.entries()) {
      if (p.structure === null || layout.slopes.has(names[row]!)) continue;
      layout.slopes.set(names[row]!, slopeBelow({ world, terrain }, p));
      yield;
    }
  return { layout, traces };
}

/** How steeply the open ground rises below a thing along x and z. */
export function slopeBelow(
  { world, terrain }: Pick<Place, 'world' | 'terrain'>,
  { kind, variant, x, z, scale }: Placement,
): readonly [number, number] {
  const { width, depth } = objectModel(kind, variant);
  const half = 0.25 * (width + depth) * scale;
  const rise = (dx: number, dz: number): number =>
    (groundAt(world, terrain, x + dx, z + dz) - groundAt(world, terrain, x - dx, z - dz)) /
    (2 * half);
  return [rise(half, 0), rise(0, half)];
}

const isRemain = ({ kind }: Placement): boolean => kind === 'remains';

/**
 * What stood there before and is in the plan no more, such as a rock where people build now. It
 * keeps its name and gets a row at the end, so that it can go away instead of being gone.
 */
function leavingFrom(
  { reading, isThere }: Earlier,
  names: readonly string[],
  /** Which things are asked about. */
  isMeant: (placement: Placement) => boolean,
): { name: string; thing: Placement }[] {
  const known = new Set(names);
  return reading.plan.placements.flatMap((placement, row) => {
    const name = reading.names[row]!;
    if (!isMeant(placement) || known.has(name) || !isThere(row)) return [];
    const thing: Placement = { ...placement, structure: null, until: 0 };
    // The house that it belonged to has another row now.
    delete thing.on;
    return [{ name, thing }];
  });
}

export class Reading {
  readonly state: ColonyState;
  readonly layout: Layout;
  /** Size of the heap of soil on any day. */
  readonly heapOn: (day: number) => number;
  /** Whether later states of this colony will follow. */
  readonly isGrowing: boolean;
  /** The last day on which it is known who lives where. */
  readonly lastDay: number;
  readonly stones: readonly Stone[];
  readonly neglect: NeglectRecord;
  readonly marks: MarkRecord;
  /** Null where there is no ground. */
  readonly traces: TraceRecord | null;
  readonly leaning: Leaning;
  readonly ages: AgeRecord;
  readonly signs: SignRecord;
  /** Null where no air lies frozen on the ground. */
  readonly warmth: WarmthRecord | null;
  readonly touchdowns: readonly number[];
  readonly errands: ErrandRecord;
  /** Height of the open ground as its mesh has it, which rounds small humps off. */
  readonly openGround: OpenGround;

  /** What stood on the day that was asked about last. */
  stood: { day: number; things: readonly Answering[] } = { day: NaN, things: [] };
  lastStand: Stand | null | undefined;

  /** See `of`. */
  private constructor(
    { facts, world, terrain, planet }: Place,
    { state, growing, homes, heap }: Known,
    { layout, traces }: { layout: Layout; traces: TraceRecord | null },
  ) {
    const { placements } = layout.plan;
    this.state = state;
    this.isGrowing = growing;
    this.layout = layout;
    this.traces = traces;
    this.heapOn = heap;
    // Its days go on until the next state is there, and people stay at home until then.
    this.lastDay = growing && !state.outcome ? Infinity : state.clock.day;
    this.stones = stonesOf(state);
    this.neglect = new NeglectRecord(state);
    this.marks = new MarkRecord(state, (structure) => versionOf(structure, homes));
    this.leaning = new Leaning(
      placements.filter(({ kind }) => kind === 'stone'),
      state.log.filter(({ kind, weight }) => kind === 'quake' && weight > 0),
      facts.gravity,
      planet.id,
    );
    this.signs = new SignRecord(state, placements);
    this.ages = new AgeRecord(state);
    this.errands = new ErrandRecord(state, this.stones, circlesOf(state, facts.site.dayHours));
    this.touchdowns = touchdownsOf(state);
    this.openGround = isFirm(world)
      ? drawnGround(world.mesh, FARTHEST_BLOCK)
      : (x, z) => groundAt(world, terrain, x, z);
    this.warmth =
      !isFirm(world) || world.look.ground.frost < LEAST_FROST || facts.frostBar <= 0
        ? null
        : new WarmthRecord(state, facts, placements, this.neglect, this.signs);
  }

  /**
   * Reads a state step by step, with room for a picture after each. With `growing`, later states
   * of this colony will follow, and nothing may move until then.
   */
  static *of(
    place: Place,
    state: ColonyState,
    growing: boolean,
    grounds: Grounds,
    earlier?: Earlier,
  ): Generator<void, Reading> {
    const homes = homesOf(state, place.facts);
    const size = heapGrowth(state, (structure) => {
      const { width, depth } = footprint(structure.kind, versionOf(structure, homes));
      return width * depth;
    });
    const heap = growing ? (day: number) => Math.min(size(day), ROOM.scale) : size;
    const known = { state, growing, homes, heap };
    const laid = yield* layOut(place, known, grounds, earlier);
    return new Reading(place, known, laid);
  }

  get plan(): SettlementPlan {
    return this.layout.plan;
  }

  /** What each thing of the plan is called, by row. See `names.ts`. */
  get names(): readonly string[] {
    return this.layout.names;
  }
}
