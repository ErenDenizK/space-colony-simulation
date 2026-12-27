/**
 * What warmth does on worlds where air lies frozen on the ground.
 *
 * The air there is always about to freeze, so frost settles on whatever is as cold as the ground.
 * The wall of a heated house stays bare. When nobody lives behind it any more, it turns white.
 * Reactors, wells, and homes without air around them also shine on the ground and keep it bare.
 * Like `signs.ts`, this depends only on the finished run and the day.
 */

import { smoothstep } from '../core/math.ts';
import { STRUCTURE_TYPES, WELL_DEPTH_KILOMETERS } from '../core/colony/content.ts';
import { climateKilowatts, generatorOutput } from '../core/colony/systems/power.ts';
import type { ColonyState, Structure, StructureKind } from '../core/colony/types.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { NeglectRecord } from './neglect.ts';
import { UNITS, type Placement } from './settlement.ts';
import type { SignRecord } from './signs.ts';

/** Watts that one square meter radiates at one kelvin, to the fourth power. */
const STEFAN_BOLTZMANN = 5.67e-8;
/** Share of that which real walls and ground give off. */
const EMISSIVITY = 0.9;
/** Share of the heat that moving air carries away: a bulk transfer coefficient, from memory. */
const CARRIED = 0.003;
/** A building breaks the wind and gives off about twice as much to it as flat ground. */
const EXPOSED = 2;
/** Middle of the warm walls above the ground, in meters. */
const HEIGHT = 4;
/** Walls and roof of a house or of one greenhouse, in square meters. */
export const SKIN = 164;
/** Temperature at which the radiator of a reactor or a well gets rid of heat (invented). */
export const RADIATOR_KELVIN = 400;
/** Ground that is this much warmer than its surroundings keeps no frozen air (invented). */
const WARMER_KELVIN = 1;
/** Joules that turn one kilogram of frozen air into gas. Nitrogen needs about this, hydrogen more. */
const JOULES_PER_KILOGRAM = 2.5e5;
/** Frost that hides what lies below it, in kilograms per square meter: one or two centimeters. */
const HIDING_FROST = 10;
/** A building cools slowly, so a wall never turns white faster than this (invented). */
const FEWEST_DAYS = 100;
/** Days in which a wall that is warm again sheds its frost, and thin frost leaves the ground. */
const THAW_DAYS = 60;
/** The map of the town has no room for wider rings, and nobody sees narrower ones, in meters. */
const WIDEST = 60;
const NARROWEST = 4;
/** Steps in which a ring grows, so that its map is not drawn anew for every day. */
const STEPS = 24;
const DAY_SECONDS = 86_400;

/** Halls and workshops lose about as much heat as so many houses, from as much more skin. */
const HALL_HOUSES = 2;
export interface Ring {
  x: number;
  z: number;
  /** Distance from the middle at which frost begins, in meters. */
  radius: number;
}

/** What the air and the ground of a place do with heat. */
export type Outside = Pick<
  PlanetFacts['site'],
  'temperatureKelvin' | 'pressureBar' | 'windMetersPerSecond'
>;

/**
 * Watts per square meter and kelvin that the wind takes from flat ground. Density times heat
 * capacity is `3.5 p / T` for a gas of molecules with two atoms. Hydrogen near 46 K has 2.5, which
 * would make rings there a tenth wider at most.
 */
const windTakes = ({ temperatureKelvin, pressureBar, windMetersPerSecond }: Outside): number =>
  (CARRIED * windMetersPerSecond * 3.5 * pressureBar * 1e5) / temperatureKelvin;

const radiated = (from: number, to: number): number =>
  EMISSIVITY * STEFAN_BOLTZMANN * (from ** 4 - to ** 4);

/** Watts per square meter that a wall of some temperature gives off, or takes in where it is colder. */
export const givenOff = (kelvin: number, outside: Outside): number =>
  radiated(kelvin, outside.temperatureKelvin) +
  EXPOSED * windTakes(outside) * (kelvin - outside.temperatureKelvin);

/** Temperature of an outer wall that gives off so many watts per square meter. */
export function wallKelvin(wattsPerSquareMeter: number, outside: Outside): number {
  const cold = outside.temperatureKelvin;
  const carried = EXPOSED * windTakes(outside);
  let [low, high] = [cold, cold + 400];
  for (let i = 0; i < 20; i += 1) {
    const middle = (low + high) / 2;
    if (radiated(middle, cold) + carried * (middle - cold) < wattsPerSquareMeter) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Share of the heat that leaves a surface as light. The wind takes the rest, and it is gone. */
export function radiatedShare(surfaceKelvin: number, outside: Outside): number {
  const cold = outside.temperatureKelvin;
  const light = radiated(surfaceKelvin, cold);
  const all = light + EXPOSED * windTakes(outside) * (surfaceKelvin - cold);
  return all > 0 ? light / all : 0;
}

/** Heat that one square meter of ground passes on for each kelvin above its surroundings. */
export const passedOn = (outside: Outside): number =>
  4 * STEFAN_BOLTZMANN * outside.temperatureKelvin ** 3 + windTakes(outside);

/**
 * How far around something the ground stays free of frozen air, in meters, if it radiates so many
 * watts. They fall on the ground at a distance `r` with `Q H / (4 pi r^3)` per square meter.
 */
export const bareRadius = (radiatedWatts: number, outside: Outside): number =>
  Math.cbrt((radiatedWatts * HEIGHT) / (4 * Math.PI * passedOn(outside) * WARMER_KELVIN));

/** Watts that one thing in the plan sends out as light while it runs. */
export function radiatedWatts(kind: StructureKind, facts: PlanetFacts): number {
  const { site } = facts;
  const skin = (watts: number): number =>
    watts * radiatedShare(wallKelvin(watts / SKIN, site), site);
  const house = 1000 * climateKilowatts(site.temperatureKelvin, site.airDensity);
  if (kind === 'house') return skin(house);
  if (STRUCTURE_TYPES[kind].form === 'hall') return HALL_HOUSES * skin(house);
  // All light of the lamps ends as heat.
  if (kind === 'greenhouse')
    return skin((1000 * STRUCTURE_TYPES.greenhouse.power) / UNITS.greenhouse!.length);
  return wasteWatts(kind, facts) * radiatedShare(RADIATOR_KELVIN, site);
}

/** Watts of heat that a generator has to get rid of. */
export const wasteWatts = (kind: StructureKind, facts: PlanetFacts): number =>
  1000 * generatorOutput(facts, kind) * wastePerPower(kind, facts);

/** Heat that a generator has to get rid of for each unit of power. */
function wastePerPower(kind: StructureKind, facts: PlanetFacts): number {
  // A quarter of the heat of a reactor becomes power.
  if (kind === 'reactor') return 3;
  if (kind !== 'heat-well') return 0;
  const warmer = facts.geothermalGradient * WELL_DEPTH_KILOMETERS;
  const efficiency = 0.5 * (warmer / (facts.site.temperatureKelvin + warmer));
  return efficiency > 0 ? 1 / efficiency - 1 : 0;
}

/** From `day` on, something is warm or cold. */
interface Turn {
  day: number;
  warm: boolean;
  /** How white its walls were by then, from 0 to 1. */
  hoar: number;
  /** How far its ring was open by then, and how far it had ever been open, from 0 to 1. */
  open: number;
  cleared: number;
}

/** How long frost takes on one world, in days. */
interface Pace {
  /** Until frost hides what is cold. */
  whitens: number;
  /** Until a ring has reached its edge. */
  clears: number;
}

function paceOf(facts: PlanetFacts): Pace {
  // Freezing gives off heat, and only what is radiated away lets more air freeze.
  const lost = STEFAN_BOLTZMANN * facts.site.temperatureKelvin ** 4;
  const frozen = (facts.frostBar * 1e5) / facts.gravity;
  return {
    whitens: Math.max(FEWEST_DAYS, (HIDING_FROST * JOULES_PER_KILOGRAM) / lost / DAY_SECONDS),
    clears: Math.max(
      THAW_DAYS,
      (frozen * JOULES_PER_KILOGRAM) / (passedOn(facts.site) * WARMER_KELVIN) / DAY_SECONDS,
    ),
  };
}

/** What has become of a turn on a later day. */
function since(turn: Turn, now: number, { whitens, clears }: Pace): Omit<Turn, 'day' | 'warm'> {
  const days = now - turn.day;
  let { hoar, open, cleared } = turn;
  if (!turn.warm) {
    hoar = Math.min(1, hoar + days / whitens);
    return { hoar, open: Math.max(0, open - days / whitens), cleared };
  }
  hoar = Math.max(0, hoar - days / THAW_DAYS);
  // Where the deep frost is gone already, only a thin new layer lies.
  const again = (cleared - open) * THAW_DAYS;
  if (days < again) return { hoar, open: open + days / THAW_DAYS, cleared };
  // Light falls off with the cube of the distance, so the ring grows with the cube root of time.
  open = Math.min(1, Math.cbrt(cleared ** 3 + (days - again) / clears));
  cleared = Math.max(cleared, open);
  return { hoar, open, cleared };
}

/** Answers for one run where the ground of its town is bare and which walls are white. */
export class WarmthRecord {
  private readonly sources: {
    row: number;
    x: number;
    z: number;
    /** 0 where the ring would not be seen. */
    radius: number;
    isHome: boolean;
    turns: Turn[];
  }[] = [];
  private readonly signs: SignRecord;
  private readonly pace: Pace;

  constructor(
    state: ColonyState,
    facts: PlanetFacts,
    placements: readonly Placement[],
    neglect: NeglectRecord,
    signs: SignRecord,
  ) {
    this.signs = signs;
    this.pace = paceOf(facts);
    const turns = new Map<number, Turn[]>();
    placements.forEach(({ structure, x, z }, row) => {
      if (structure === null) return;
      const one = state.structures[structure]!;
      const watts = radiatedWatts(one.kind, facts);
      if (watts <= 0) return;
      if (!turns.has(structure)) turns.set(structure, turnsOf(one, neglect, this.pace));
      const radius = Math.min(WIDEST, bareRadius(watts, facts.site));
      this.sources.push({
        row,
        x,
        z,
        radius: radius < NARROWEST ? 0 : radius,
        isHome: one.kind === 'house',
        turns: turns.get(structure)!,
      });
    });
  }

  rings(day: number): Ring[] {
    const lit = this.signs.lit(day);
    const { lifeSupport } = this.signs.power(day);
    return this.sources.flatMap(({ row, x, z, radius, isHome, turns }) => {
      const turn = radius > 0 && turns.findLast((one) => one.day <= day);
      if (!turn) return [];
      const left = lit.get(row) ?? (isHome ? Math.cbrt(lifeSupport) : 1);
      const steps = Math.round(since(turn, day, this.pace).open * left * STEPS);
      return steps > 0 ? [{ x, z, radius: (radius * steps) / STEPS }] : [];
    });
  }

  /** How white the walls of each building are, from 0 to 1, by its row. Bare ones are left out. */
  hoar(day: number): Map<number, number> {
    const lit = this.signs.lit(day);
    const white = new Map<number, number>();
    for (const { row, turns } of this.sources) {
      const turn = turns.findLast((one) => one.day <= day);
      if (!turn) continue;
      const share = Math.max(since(turn, day, this.pace).hoar, 1 - (lit.get(row) ?? 1));
      if (share > 0) white.set(row, smoothstep(0, 1, share));
    }
    return white;
  }
}

function turnsOf(structure: Structure, neglect: NeglectRecord, pace: Pace): Turn[] {
  const { id, kind, builtDay, timeline } = structure;
  const homes = kind === 'house' ? neglect.livedIn(id) : null;
  const days = [
    builtDay,
    neglect.endedDay,
    ...timeline.map(({ day }) => day),
    ...(homes ?? []).flatMap(({ from, to }) => [from, to]),
  ].filter((day) => day >= builtDay && day < Infinity);
  const turns: Turn[] = [];
  for (const day of [...new Set(days)].sort((a, b) => a - b)) {
    const status = timeline.findLast((change) => change.day <= day)?.status ?? 'working';
    const warm =
      day < neglect.endedDay &&
      status === 'working' &&
      (homes === null || homes.some(({ from, to }) => from <= day && day < to));
    const last = turns.at(-1);
    if (last?.warm === warm) continue;
    turns.push({
      day,
      warm,
      ...(last ? since(last, day, pace) : { hoar: 0, open: 0, cleared: 0 }),
    });
  }
  return turns;
}
