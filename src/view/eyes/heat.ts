/**
 * Where a colony loses its warmth, on any day of a finished run.
 *
 * Everything here follows from what the simulation knows: how much power a house needs to stay warm,
 * what the machines draw, how much of it arrives, what people eat, and how cold it is outside. What
 * goes in as power comes out as heat, so each wall gives off what its building takes in. The result
 * is a flow in watts per square meter. `thermal.ts` turns it into the temperature that a camera sees.
 *
 * Decision 0050 says what is computed and what is not.
 */

import { clamp } from '../../core/math.ts';
import {
  FOOD_USE,
  OXYGEN_KILOWATT_HOURS,
  OXYGEN_PLANT_OUTPUT,
  STRUCTURE_TYPES,
  WATER_PLANT_OUTPUT,
} from '../../core/colony/content.ts';
import { heatingLeft } from '../../core/colony/heat.ts';
import { climateKilowatts } from '../../core/colony/systems/power.ts';
import {
  STEP_DAYS,
  type ColonyState,
  type Structure,
  type StructureKind,
} from '../../core/colony/types.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { seasonOn } from '../../core/planet/seasons.ts';
import { UNITS, type Placement } from '../settlement.ts';
import type { SignRecord } from '../signs.ts';
import {
  bareRadius,
  givenOff,
  passedOn,
  RADIATOR_KELVIN,
  radiatedShare,
  SKIN,
  wallKelvin,
  wasteWatts,
  type Outside,
} from '../warmth.ts';

/** Warmth of a room, as `climateKilowatts` has it. */
export const ROOM_KELVIN = 292;
/** Halls have as much more skin than a house as `warmth.ts` says. */
const HALL_SKINS = 2;
/** Joules in a kilogram of dry food, about 4 kcal for each gram (from memory). */
const JOULES_PER_FOOD = 1.7e7;
/**
 * Watts per square meter and kelvin that a good pane with three sheets lets through (from memory).
 * The simulation has only one number for a whole house, so what the panes let through is a part of
 * that number, and the walls get the rest.
 */
const PANE_LETS_THROUGH = 1;
/** Joules that a kilogram of a building takes up for each kelvin: rock, soil, steel (rounded). */
const JOULES_PER_KELVIN = 850;
/** Hour of the day at which the ground is warmest, a little after noon (from memory). */
const WARMEST_HOUR = 0.56;
const DAY_SECONDS = 86_400;
/** Days after which nobody can tell any more that something was warm. */
const REMEMBERS = 400;
/** Steps between cold and warm. */
const STEPS = 64;

/** What one thing in the plan does with warmth, in watts per square meter where not said otherwise. */
export interface Warmth {
  /** What its walls give off. Below 0, they take in heat, because it is hotter outside. */
  wall: number;
  /** What its panes give off. */
  pane: number;
  /** Watts per square meter that a pane lets through for each kelvin, or 0 where nobody knows. */
  paneLets: number;
  /** Temperature of its rooms. As cold as the land where nothing heats them. */
  roomKelvin: number;
  /** Temperature of a machine that has to get rid of its heat, or 0. */
  radiatorKelvin: number;
}

/** A place that warms the ground around it. */
export interface Source {
  x: number;
  z: number;
  /** Watts that it sends out as light. */
  watts: number;
  /** What each square meter of its walls sends out, and the ground that they stand on, in meters. */
  wall: number;
  width: number;
  depth: number;
  heading: number;
}

/** What has to be known about the shape of a thing in the plan, in meters and square meters. */
export interface Shape {
  glass: number;
  width: number;
  depth: number;
}

/** Warmth of a whole town at one moment. */
export interface TownWarmth {
  outside: Outside;
  /** By row of the plan. */
  rows: Warmth[];
  sources: Source[];
}

/**
 * Temperature outside at a moment, as far as the record tells. The slow drift of years is not in it.
 * Without an hour, it is the mean of the day.
 */
export function outsideAt(facts: PlanetFacts, day: number, clock: number | null): Outside {
  const { site, yearDays } = facts;
  const season = seasonOn(site.seasons, yearDays, day).kelvin;
  const hour =
    clock === null
      ? 0
      : Math.cos((clock - WARMEST_HOUR) * Math.PI * 2) * 0.5 * site.temperatureSwingKelvin;
  return {
    temperatureKelvin: Math.max(20, site.temperatureKelvin + season + hour),
    pressureBar: site.pressureBar,
    windMetersPerSecond: site.windMetersPerSecond,
  };
}

/** Walls and roof of one thing in the plan, in square meters. `Warmth.wall` counts for all of it. */
export const skinOf = (kind: StructureKind): number =>
  SKIN * (STRUCTURE_TYPES[kind].form === 'hall' ? HALL_SKINS : 1);

/** What a pane gives off between a room and the outside. Its own warmth settles in between. */
export function throughPane(roomKelvin: number, outside: Outside): number {
  let [low, high] = [0, PANE_LETS_THROUGH * (roomKelvin - outside.temperatureKelvin)];
  if (high <= 0) return high;
  for (let i = 0; i < 24; i += 1) {
    const flow = (low + high) / 2;
    const left = PANE_LETS_THROUGH * (roomKelvin - wallKelvin(flow, outside));
    if (left > flow) low = flow;
    else high = flow;
  }
  return (low + high) / 2;
}

/** Watts of a body that burns what it eats. */
export const BODY_WATTS = (FOOD_USE * JOULES_PER_FOOD) / DAY_SECONDS;

/** Something as cold as the land. */
const coldAt = (kelvin: number): Warmth => ({
  wall: 0,
  pane: 0,
  paneLets: 0,
  roomKelvin: kelvin,
  radiatorKelvin: 0,
});

/** A stretch of time in which a structure is kept warm, or at a share of that. */
interface Span {
  from: number;
  to: number;
  level?: number;
}

/** When a structure works, as long as anybody lives here to run it. */
function runs({ builtDay, timeline }: Structure, endedDay: number): Span[] {
  const spans: Span[] = [];
  let from: number | null = builtDay < endedDay ? builtDay : null;
  for (const { day, status } of timeline) {
    if (day >= endedDay) break;
    if (status === 'working') from ??= day;
    else if (from !== null) {
      if (day > from) spans.push({ from, to: day });
      from = null;
    }
  }
  if (from !== null) spans.push({ from, to: endedDay });
  return spans;
}

/** How warm something still or already is, from 0 to 1, if it follows its heater so slowly, in days. */
export function keptWarm(spans: readonly Span[], day: number, slowness: number): number {
  let warm = 0;
  let last = -Infinity;
  for (const { from, to, level = 1 } of spans) {
    if (from > day) break;
    // What was built came warm. After a repair, the rooms warm up again.
    const before = last === -Infinity ? level : warm * Math.exp(-(from - last) / slowness);
    const until = Math.min(day, to);
    warm = level - (level - before) * Math.exp(-(until - from) / slowness);
    last = until;
  }
  return last === -Infinity ? 0 : warm * Math.exp(-(day - last) / slowness);
}

/**
 * The most that a house still gets while the log says that frost creeps into it. The simulation
 * lets people die of cold below this share of the power for life support.
 */
const FREEZES_BELOW = 0.45;

/**
 * Share of the need for life support that was met, from the first day to the last. The record holds
 * means over a hundred days, and a frost can be over in thirty. So whatever a mean is short of has
 * to have been missing on the days for which the log tells of the frost.
 */
export function supplyOf({ log, history, clock }: ColonyState): Span[] {
  const frosts: { from: number; to: number }[] = [];
  for (const { kind, day, shortage } of log) {
    if (shortage !== 'warmth') continue;
    if (kind === 'shortage-ended') frosts.at(-1)!.to = day;
    // A line in the log speaks of the step that ends on its day.
    else if ((frosts.at(-1)?.to ?? 0) < Infinity)
      frosts.push({ from: day - STEP_DAYS, to: Infinity });
  }
  const spans: Span[] = [];
  let from = 0;
  for (const { day: to, lifeSupport } of history) {
    if (to <= from) continue;
    const cold = frosts
      .map((one) => ({ from: Math.max(from, one.from), to: Math.min(to, one.to) }))
      .filter((one) => one.to > one.from);
    const days = cold.reduce((sum, one) => sum + one.to - one.from, 0);
    const level =
      days > 0 ? clamp(1 - ((1 - lifeSupport) * (to - from)) / days, 0, FREEZES_BELOW) : 1;
    let at = from;
    for (const one of cold) {
      if (one.from > at) spans.push({ from: at, to: one.from, level: 1 });
      spans.push({ ...one, level });
      at = one.to;
    }
    if (to > at) spans.push({ from: at, to, level: days > 0 ? 1 : lifeSupport });
    from = to;
  }
  spans.push({ from, to: Math.max(clock.day, from) + 1, level: spans.at(-1)?.level ?? 1 });
  return spans;
}

/** Stretches in which something runs, cut by how much of its need arrives in each of them. */
function during(spans: readonly Span[], supply: readonly Span[]): Span[] {
  return spans.flatMap(({ from, to }) =>
    supply
      .filter((one) => one.to > from && one.from < to)
      .map((one) => ({ ...one, from: Math.max(from, one.from), to: Math.min(to, one.to) })),
  );
}

interface Row {
  structure: Structure;
  spans: Span[];
  /** Share of the structure that stands in this row. */
  share: number;
  shape: Shape;
}

/** What one thing does with its warmth, and what of it arrives elsewhere as light. */
interface Answer {
  warmth: Warmth;
  /** All of it in watts, and what one square meter of wall sends out. */
  radiated: number;
  shines: number;
}

/** Answers for one run what gives off warmth, and how much. */
export class HeatRecord {
  private readonly state: ColonyState;
  private readonly facts: PlanetFacts;
  private readonly signs: SignRecord;
  private readonly placements: readonly Placement[];
  private readonly rows: (Row | null)[];
  private readonly supply: readonly Span[];

  constructor(
    state: ColonyState,
    facts: PlanetFacts,
    placements: readonly Placement[],
    signs: SignRecord,
    shapeOf: (placement: Placement) => Shape,
  ) {
    this.state = state;
    this.facts = facts;
    this.signs = signs;
    this.placements = placements;
    this.supply = supplyOf(state);
    const ended = state.outcome && state.outcome.kind !== 'alive' ? state.outcome.day : Infinity;
    const spans = state.structures.map((structure) => runs(structure, ended));
    this.rows = placements.map((placement) => {
      const { structure, kind } = placement;
      if (structure === null) return null;
      return {
        structure: state.structures[structure]!,
        spans: spans[structure]!,
        share: 1 / (UNITS[kind]?.length ?? 1),
        shape: shapeOf(placement),
      };
    });
  }

  at(day: number, clock: number): TownWarmth {
    const { facts, signs } = this;
    const outside = outsideAt(facts, day, clock);
    // The simulation heats against the mean of the day, because walls are thick.
    const mean = outsideAt(facts, day, null);
    const lit = signs.lit(day);
    // Nothing remembers for longer than this how warm it was.
    const recent = this.supply.filter(({ from, to }) => to > day - 2 * REMEMBERS && from <= day);
    const served = recent.at(-1)?.level ?? 1;
    const { byPower, throughPipes } = this.heatingOn(day, mean);
    const heating = recent.map(({ level = 1, ...span }) => ({
      ...span,
      // Where people freeze, the warmth of the reactors has not reached them either.
      level: level <= FREEZES_BELOW ? level : 1 - byPower * (1 - level),
    }));
    const sources: Source[] = [];
    // Many things are alike, and each answer takes hundreds of steps to find.
    const known = new Map<string, Answer>();
    const cold = coldAt(mean.temperatureKelvin);
    const rows = this.rows.map((row, i) => {
      if (!row) return cold;
      const { structure, spans, shape } = row;
      const { kind } = structure;
      const { form, material, parts, powerGroup } = STRUCTURE_TYPES[kind];
      const isHome = form === 'home';
      const all = isHome
        ? 1000 * climateKilowatts(mean.temperatureKelvin, facts.site.airDensity)
        : this.wattsOf(kind, day) - (kind === 'reactor' ? throughPipes : 0);
      if (all <= 0) return cold;
      const colder = Math.max(20, Math.abs(ROOM_KELVIN - mean.temperatureKelvin));
      const slowness = Math.min(
        REMEMBERS / 4,
        ((material + parts) * JOULES_PER_KELVIN * colder) / all / DAY_SECONDS,
      );
      let level = keptWarm(isHome ? during(spans, heating) : spans, day, slowness);
      if (!isHome && form !== 'machine')
        level *= powerGroup === 'lifeSupport' ? served : (lit.get(i) ?? 1);
      level = Math.round(level * STEPS) / STEPS;
      if (level <= 0) return cold;
      const key = `${kind} ${level} ${shape.glass}`;
      let answer = known.get(key);
      if (!answer) {
        answer = this.answer(row, all * row.share * level, level, mean);
        known.set(key, answer);
      }
      const { x, z, heading } = this.placements[i]!;
      const { width, depth } = shape;
      if (answer.radiated > 0) {
        const wall = answer.shines;
        sources.push({ x, z, watts: answer.radiated, wall, width, depth, heading });
      }
      return answer.warmth;
    });
    const hasGround = facts.site.kind === 'ground';
    return { outside, rows, sources: hasGround ? sources : [] };
  }

  /** What something gives off that has so many watts to get rid of, and how much of it shines. */
  private answer(
    { structure, shape: { glass } }: Row,
    watts: number,
    level: number,
    outside: Outside,
  ): Answer {
    const { form } = STRUCTURE_TYPES[structure.kind];
    const cold = outside.temperatureKelvin;
    if (form === 'machine') {
      const kelvin = cold + (RADIATOR_KELVIN - cold) * level;
      const wall = givenOff(kelvin, outside);
      const warmth = { ...coldAt(cold), wall, radiatorKelvin: kelvin };
      const share = radiatedShare(kelvin, outside);
      return { warmth, radiated: watts * share, shines: warmth.wall * share };
    }
    const isHome = form === 'home';
    const skin = skinOf(structure.kind);
    const roomKelvin = cold + (ROOM_KELVIN - cold) * level;
    const pane = throughPane(roomKelvin, outside);
    // What the panes let through is a part of the same number, so that nothing is counted twice.
    const wall = (isHome ? Math.max(0, watts - Math.abs(pane) * glass) : watts) / skin;
    const outward = isHome && cold > ROOM_KELVIN ? -1 : 1;
    const share = outward > 0 ? radiatedShare(wallKelvin(wall, outside), outside) : 0;
    return {
      warmth: {
        wall: outward * wall,
        // Only for homes does the simulation know what it takes to keep them warm.
        pane: isHome ? pane : wall,
        paneLets: isHome ? PANE_LETS_THROUGH : 0,
        roomKelvin,
        radiatorKelvin: 0,
      },
      radiated: watts * share,
      shines: wall * share,
    };
  }

  /**
   * The share of their warmth that houses need as power, and the watts that each reactor sends them
   * through pipes instead of giving them off itself.
   */
  private heatingOn(day: number, outside: Outside): { byPower: number; throughPipes: number } {
    const { state, facts } = this;
    const works = ({ timeline, builtDay }: Structure): boolean =>
      builtDay <= day &&
      (timeline.findLast((change) => change.day <= day)?.status ?? 'working') === 'working';
    const count = (kind: StructureKind): number =>
      state.structures.filter((one) => one.kind === kind && works(one)).length;
    const reactors = count('reactor');
    if (reactors === 0 || outside.temperatureKelvin >= ROOM_KELVIN)
      return { byPower: 1, throughPipes: 0 };
    const needed =
      count('house') * climateKilowatts(outside.temperatureKelvin, facts.site.airDensity);
    if (needed <= 0) return { byPower: 1, throughPipes: 0 };
    const left = heatingLeft(needed, reactors);
    return { byPower: left / needed, throughPipes: (1000 * (needed - left)) / reactors };
  }

  /** Watts that a structure gives off while it runs with all the power it asks for. */
  private wattsOf(kind: StructureKind, day: number): number {
    const { facts, state } = this;
    const { form, power, draws } = STRUCTURE_TYPES[kind];
    if (form === 'machine') return wasteWatts(kind, facts);
    if (kind === 'water-plant')
      return (1000 * WATER_PLANT_OUTPUT * 0.6 * facts.waterKilowattHoursPerKilogram) / 24;
    if (kind === 'oxygen-plant')
      return (1000 * OXYGEN_PLANT_OUTPUT * 0.6 * OXYGEN_KILOWATT_HOURS) / 24;
    if (kind === 'greenhouse') {
      const known = state.history.findLast((sample) => sample.day <= day)?.technology ?? 0;
      // Whether the lamps or the star give the light, all of it ends as heat.
      return 1000 * (6 + power * (1 - 0.3 * known));
    }
    return draws === 'steady' || form === 'hall' ? 1000 * power : 0;
  }
}

/** How much warmer the ground is at a distance from a source, in kelvin. */
export function groundWarmer(watts: number, meters: number, outside: Outside): number {
  // The same fall as in `bareRadius`, softened below the source itself.
  const reach = bareRadius(watts, outside);
  return (reach / Math.max(meters, 6)) ** 3;
}

/** The ground around a town: what it gives off more than the open land, on a square grid. */
export interface GroundWarmth {
  /** Half the width of the square, in meters. */
  half: number;
  size: number;
  /** Watts per square meter. */
  values: Float32Array;
}

/** Nobody sees ground that is warmer by less than this, in kelvin. */
const LEAST_WARMER = 0.25;
const GRID = 512;
/** Height of a wall as the ground before it sees it, in meters. */
const WALL_HEIGHT = 3;
/** Farther than this from a wall, only the whole building counts, in meters. */
const BESIDE = 9;

/** Share of the view of level ground that a long wall takes up at a distance from its foot. */
const wallInView = (meters: number): number => 0.5 * (1 - meters / Math.hypot(meters, WALL_HEIGHT));

export function groundWarmth({
  sources,
  outside,
}: Pick<TownWarmth, 'sources' | 'outside'>): GroundWarmth {
  const reaches = sources.map(({ watts, width, depth }) =>
    Math.max(
      Math.min(120, bareRadius(watts, outside) / Math.cbrt(LEAST_WARMER)),
      Math.hypot(width, depth) / 2 + BESIDE,
    ),
  );
  const half = sources.reduce(
    (most, { x, z }, i) => Math.max(most, Math.abs(x) + reaches[i]!, Math.abs(z) + reaches[i]!),
    40,
  );
  const values = new Float32Array(GRID * GRID);
  const step = (2 * half) / GRID;
  const flow = passedOn(outside);
  sources.forEach(({ x, z, watts, wall, width, depth, heading }, i) => {
    const reach = reaches[i]!;
    const [left, top] = [(x + half) / step - 0.5, (z + half) / step - 0.5];
    const wide = reach / step;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    for (let v = Math.max(0, Math.ceil(top - wide)); v <= Math.min(GRID - 1, top + wide); v += 1)
      for (
        let u = Math.max(0, Math.ceil(left - wide));
        u <= Math.min(GRID - 1, left + wide);
        u += 1
      ) {
        const [dx, dz] = [(u - left) * step, (v - top) * step];
        const away = Math.hypot(dx, dz);
        if (away > reach) continue;
        // Fades to nothing at the edge, so that no circle shows there.
        const edge = 1 - (away / reach) ** 2;
        const beside = Math.hypot(
          Math.max(0, Math.abs(cos * dx - sin * dz) - width / 2),
          Math.max(0, Math.abs(sin * dx + cos * dz) - depth / 2),
        );
        const far = flow * groundWarmer(watts, away, outside);
        // Close to it, the ground sees a wall and no point. What it gets there is known as well.
        const near = beside < BESIDE ? wall * wallInView(beside) : 0;
        values[v * GRID + u]! += Math.max(Math.min(far, wall), near) * edge;
      }
  });
  return { half, size: GRID, values };
}
