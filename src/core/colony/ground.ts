/**
 * What the land around the town means for the people on it: where a building goes, what the place
 * gives and costs, and what people remember of the ground that has struck them.
 *
 * The land itself is in `core/land`. It is the same for everybody who comes down at one place, and it
 * never changes. Here is what people make of it. Where there is no ground, in the air and on an open
 * sea, every number here is the one that changes nothing. Numbers are invented unless a source is
 * named.
 */

import { CELL, HUB, placeOf, SIDE, type Land } from '../land/around.ts';
import { landAt, type Landing } from '../land/places.ts';
import { clamp, smoothstep } from '../math.ts';
import type { Planet } from '../planet/parameters.ts';
import { ageYears, living, standing, structuresOf } from './colony.ts';
import { GENERATORS, STRUCTURE_TYPES } from './content.ts';
import type {
  ColonyContext,
  ColonyState,
  Experiment,
  LandBlow,
  Site,
  Structure,
  StructureKind,
} from './types.ts';

const lands = new WeakMap<Planet, Map<Landing, Land | null>>();

/** The land where this ship came down. Null in the air and on a sea without a shore. */
export function landOf({ experiment }: { experiment: Experiment }): Land | null {
  const landing = experiment.landing ?? 'view';
  let of = lands.get(experiment.planet);
  if (!of) {
    of = new Map();
    lands.set(experiment.planet, of);
  }
  let land = of.get(landing);
  if (land === undefined) {
    land = landAt(experiment.planet, landing);
    of.set(landing, land);
  }
  return land;
}

/** Steeper ground than this takes no building, whatever the work. */
const STEEPEST = 0.55;
/** People carry and lay pipes no farther than this, in meters of easy way. */
const FARTHEST = 2_600;

/**
 * Work on the ground before a building can stand there, as a share of the work on the building: people
 * cut a step into the slope and hold it with a wall. What has to be moved grows with the slope, and
 * the wall with its square.
 */
export function levelingShare(land: Land | null, cell: number | null): number {
  if (!land || cell === null) return 0;
  const slope = land.slope[cell]!;
  return slope + 7 * slope * slope;
}

/** All the work that a site takes, in person-days. */
export function laborFor(context: ColonyContext, site: Pick<Site, 'kind' | 'ground'>): number {
  return STRUCTURE_TYPES[site.kind].labor * (1 + levelingShare(landOf(context), site.ground));
}

/** What a place gives a generator, as a share of what it gives on open level ground. */
export function yieldAt(context: ColonyContext, kind: StructureKind, cell: number | null): number {
  const land = landOf(context);
  if (!land || cell === null) return 1;
  if (kind === 'solar-field') return land.sun[cell]!;
  if (kind === 'wind-turbine') {
    // The power of wind grows with the cube of its speed, up to what the machine can take.
    const speed = Math.min(context.facts.site.windMetersPerSecond, 14);
    // Without any wind, no place is better than another.
    if (speed <= 0) return 1;
    const here = Math.min(speed * land.windiness[cell]!, 14);
    return (here * here * here) / (speed * speed * speed);
  }
  return 1;
}

/** How dangerous a cell is from above and from the water, from 0 to 1, as somebody would draw it on a map. */
export function dangerAt(land: Land, cell: number, blow: LandBlow): number {
  switch (blow) {
    case 'slide':
      return land.below[cell]!;
    case 'flood': {
      // Whoever draws this line knows the storms of a year, and doubts that they are the worst.
      const sea =
        land.seaReach > 0
          ? smoothstep(1.4 * land.seaReach, 0.3 * land.seaReach, land.aboveSea[cell]!)
          : 0;
      const brook =
        smoothstep(1.8, 0.2, land.aboveStream[cell]!) * smoothstep(4e4, 6e5, land.stream[cell]!);
      return Math.max(sea, brook);
    }
    case 'drift':
      return smoothstep(0.75, 0.4, land.windiness[cell]!);
  }
}

/**
 * How much people think of a danger when they choose a place. Before anything has happened, most build
 * where it is level and close, as people do on every flood plain. Only a careful council listens to
 * its survey. After a blow, everybody knows. That lasts as long as those who saw it are alive, and
 * most of it goes with them.
 */
export function wariness(state: ColonyState, blow: LandBlow): number {
  const { caution } = state.society;
  const atFirst = 0.04 + 0.4 * caution * caution;
  const lesson = state.land?.lessons.findLast((one) => one.blow === blow);
  if (!lesson) return atFirst;
  return Math.max(atFirst, lesson.weight * (0.25 + 1.75 * witnesses(state, lesson.day)));
}

/** Share of the grown-ups who were here on a day, and old enough to remember it. */
export function witnesses(state: ColonyState, day: number): number {
  let all = 0;
  let saw = 0;
  for (const person of living(state)) {
    const age = ageYears(state, person);
    if (age < 16) continue;
    all += 1;
    if (person.arrivedDay <= day && age - (state.clock.day - day) / 365 > 7) saw += 1;
  }
  return all > 0 ? saw / all : 0;
}

/** Person-days that people pay to keep a home, or a machine that they breathe and drink from, safe. */
const FEAR = { house: 2_600, other: 1_100 };
/** What a meter of way costs over the years: pipes, cables, and carrying (person-days). */
const WAY_COST = 0.8;

/** What a place costs, all in all, in person-days. Infinity where nothing can stand. */
function costAt(
  context: ColonyContext,
  land: Land,
  kind: StructureKind,
  cell: number,
  wary: Readonly<Record<LandBlow, number>>,
): number {
  const slope = land.slope[cell]!;
  const meters = land.wayMeters[cell]!;
  if (slope > STEEPEST || meters > FARTHEST || cell === HUB) return Infinity;
  if (land.aboveSea[cell]! < 0.3 || land.aboveStream[cell]! === 0) return Infinity;
  const { labor } = STRUCTURE_TYPES[kind];
  const isGenerator = GENERATORS.includes(kind);
  let cost = labor * levelingShare(land, cell) + WAY_COST * meters * (isGenerator ? 0.6 : 1);
  const fear = kind === 'house' || STRUCTURE_TYPES[kind].priority === 0 ? FEAR.house : FEAR.other;
  for (const blow of BLOWS) {
    if (wary[blow] <= 0) continue;
    // Sand in the yard is a nuisance and no grave.
    cost += (blow === 'drift' ? 0.15 : 1) * fear * wary[blow] * dangerAt(land, cell, blow);
  }
  if (isGenerator) cost += 1.6 * labor * (1 - yieldAt(context, kind, cell));
  if (kind === 'water-plant') cost += Math.min(900, land.toWater[cell]!);
  if (kind === 'foundry') cost += 0.5 * Math.min(900, land.toRock[cell]!);
  // Nobody sleeps beside a reactor who has a choice.
  if (kind === 'reactor') cost += Math.max(0, 150 - meters) * 4;
  return cost;
}
export const BLOWS: readonly LandBlow[] = ['slide', 'flood', 'drift'];

/** Cells on which something stands or will stand. What has fallen to ruin leaves its cell free. */
export function takenCells(state: ColonyState): Set<number> {
  const taken = new Set<number>();
  for (const { ground, status } of state.structures)
    if (ground !== null && status !== 'ruined') taken.add(ground);
  for (const { ground } of state.projects) if (ground !== null) taken.add(ground);
  return taken;
}

/** The place where people would put another building, or null if no ground is left within reach. */
export function chooseGround(context: ColonyContext, kind: StructureKind): number | null {
  const land = landOf(context);
  if (!land) return null;
  const { state } = context;
  const taken = takenCells(state);
  const wary = {
    slide: wariness(state, 'slide'),
    flood: wariness(state, 'flood'),
    drift: wariness(state, 'drift'),
  };
  let best: number | null = null;
  let lowest = Infinity;
  for (let cell = 0; cell < SIDE * SIDE; cell += 1) {
    if (land.wayMeters[cell]! * WAY_COST * 0.6 >= lowest || taken.has(cell)) continue;
    const cost = costAt(context, land, kind, cell, wary);
    if (cost >= lowest) continue;
    lowest = cost;
    best = cell;
  }
  return best;
}

/** Whether there is any ground here at all to run out of. */
export const hasGround = (context: ColonyContext): boolean => landOf(context) !== null;

const nextYield = new WeakMap<ColonyState, { key: string; value: Map<StructureKind, number> }>();

/** What the next generator of a kind would get out of its place, as a share. */
export function yieldOfNext(context: ColonyContext, kind: StructureKind): number {
  if (kind !== 'solar-field' && kind !== 'wind-turbine') return 1;
  if (!landOf(context)) return 1;
  const { state } = context;
  const key = `${state.clock.step}/${state.counters.plot}`;
  let known = nextYield.get(state);
  if (known?.key !== key) {
    known = { key, value: new Map() };
    nextYield.set(state, known);
  }
  let value = known.value.get(kind);
  if (value === undefined) {
    value = yieldAt(context, kind, chooseGround(context, kind));
    known.value.set(kind, value);
  }
  return value;
}

/** Mean over what works of some kind, of a number that belongs to its cell. 1 without ground. */
function meanOf(
  context: ColonyContext,
  kind: StructureKind,
  read: (land: Land, cell: number) => number,
): number {
  const land = landOf(context);
  if (!land) return 1;
  let sum = 0;
  let count = 0;
  for (const { ground } of structuresOf(context.state, kind)) {
    if (ground === null) continue;
    sum += read(land, ground);
    count += 1;
  }
  return count > 0 ? sum / count : 1;
}

/** How much more work water takes, the farther its source lies from the plants. */
export const waterWay = (context: ColonyContext): number =>
  meanOf(context, 'water-plant', (land, cell) =>
    clamp(0.85 + land.toWater[cell]! / 900, 0.85, 1.9),
  );

/** Share of the water for a day that hands can win where it lies open or close under the ground (invented). */
const BY_HAND = 0.85;

/**
 * Share of the need for water that people can carry home, melt, and boil without any plant. By a
 * shore, a stream, or an old field of ice they can. Up on the dry land, the way is too long.
 */
export function waterByHand(context: ColonyContext): number {
  const land = landOf(context);
  return land ? BY_HAND * smoothstep(700, 100, land.toWater[HUB]!) : 0;
}

/**
 * What a foundry gets out of the ground beside it. Loose ground is poor stuff and has to be dug from
 * a pit, and good rock comes from a wall, if there is one within reach.
 */
export const rockNearby = (context: ColonyContext): number =>
  meanOf(context, 'foundry', (land, cell) =>
    clamp(Math.max(1 - 0.03 * land.loose[cell]!, 1.35 - land.toRock[cell]! / 550), 0.7, 1.35),
  );

/** Speed of the wind around the houses, relative to open ground. */
export const windAtHomes = (context: ColonyContext): number =>
  meanOf(context, 'house', (land, cell) => land.windiness[cell]!);

/** Share of the rays from the sky that still reach people here. A wall of rock stops the rest. */
export const skyOverHomes = (context: ColonyContext): number =>
  meanOf(context, 'house', (land, cell) => 1 - land.hidden[cell]!);

/** Walks between a home and its work in a day, there and back twice, and how fast in a suit. */
const WALKS = 4;
const WALK_METERS_PER_DAY = 0.8 * 3600 * 8;

/** Share of a working day that is left after the ways. */
export function dayLeft(context: ColonyContext): number {
  const land = landOf(context);
  if (!land) return 1;
  let sum = 0;
  let count = 0;
  for (const { ground, status } of context.state.structures) {
    if (ground === null || status === 'ruined') continue;
    sum += land.wayMeters[ground]!;
    count += 1;
  }
  return count > 0 ? 1 - Math.min(0.35, (WALKS * sum) / count / WALK_METERS_PER_DAY) : 1;
}

/** How hard a quake shakes a building: deep loose ground swings, and rock does not. */
export function shakenAt(context: ColonyContext, { ground }: Structure): number {
  const land = landOf(context);
  if (!land || ground === null) return 1;
  const soft = smoothstep(0.5, 8, land.loose[ground]!) * (1 - land.footing.frozen);
  return clamp(0.7 + 0.6 * soft + 0.5 * land.footing.wet + 1.2 * land.slope[ground]!, 0.6, 1.9);
}

/** Share of the light that dust and snow on the panels leave. */
export function clearOfDrifts(state: ColonyState): number {
  const lying = state.land?.drifts ?? 0;
  if (lying <= 0) return 1;
  const fields = standing(state, 'solar-field').length;
  return 1 - clamp(lying / (12 * (fields + 4)), 0, 0.5);
}

const WINDS = [
  'south',
  'southeast',
  'east',
  'northeast',
  'north',
  'northwest',
  'west',
  'southwest',
];

/** "200 meters north of the ship". */
export function whereIs(cell: number): string {
  const [x, z] = placeOf(cell);
  const meters = Math.max(50, Math.round(Math.sqrt(x * x + z * z) / 50) * 50);
  let best = 0;
  let most = -Infinity;
  WINDS.forEach((_, i) => {
    const [east, south] = COMPASS[i]!;
    if (x * east + z * south > most) {
      most = x * east + z * south;
      best = i;
    }
  });
  return `${meters} meters ${WINDS[best]!} of the ship`;
}
const DIAGONAL = 0.7071;
const COMPASS: readonly (readonly [number, number])[] = [
  [0, 1],
  [DIAGONAL, DIAGONAL],
  [1, 0],
  [DIAGONAL, -DIAGONAL],
  [0, -1],
  [-DIAGONAL, -DIAGONAL],
  [-1, 0],
  [-DIAGONAL, DIAGONAL],
];

/** Why somebody builds on ground like this, if it is worth a word. */
export function whyHere(context: ColonyContext, cell: number | null): string | null {
  const land = landOf(context);
  if (!land || cell === null) return null;
  const { state } = context;
  const steep = land.slope[cell]! > 0.2;
  for (const blow of ['flood', 'slide'] as const) {
    if (dangerAt(land, cell, blow) < 0.35) continue;
    const lesson = state.land?.lessons.findLast((one) => one.blow === blow);
    const danger =
      blow === 'flood'
        ? 'where the water has come before'
        : 'under the slope that has come down before';
    if (lesson)
      return witnesses(state, lesson.day) < 0.4
        ? `It stands ${danger}. Few are left who saw it.`
        : `It stands ${danger}. No better ground is left within reach.`;
    return blow === 'flood'
      ? 'The ground there is low and level, and close to the water.'
      : 'The ground there lies at the foot of a slope, out of the wind and close by.';
  }
  return steep
    ? 'The level ground near the ship is taken, so people cut a step into the slope.'
    : null;
}

export const METERS_PER_CELL = CELL;
