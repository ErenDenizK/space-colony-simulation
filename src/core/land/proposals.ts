/**
 * Places that the program proposes on any planet, and the numbers for which it proposes each.
 *
 * It looks at the whole globe on a coarse map, walks from the most promising cells to the best ground
 * nearby, and keeps a few places that differ. Nothing is rated by hand, and nothing is said that the
 * ground does not show: every reason holds numbers that anybody can read off the same ground again. A
 * planet that has nothing of a kind proposes nothing of it.
 *
 * All of it is about the ground as nature made it. A town levels its place later.
 */

import { acos, asin, atan2, clamp, cos, DEGREES, sin, smoothstep, TAU } from '../math.ts';
import { hasGiant } from '../planet/neighbors.ts';
import type { Planet, Point } from '../planet/parameters.ts';
import { derivePlanet, groundKelvinAt, type PlanetFacts } from '../planet/physics.ts';
import { siteScore } from '../planet/generate.ts';
import { SIDES, type Crater } from './craters.ts';
import {
  allAround,
  bestOutlook,
  lookAround,
  metersBetween,
  sightMeters,
  walkFrom,
  type InSky,
  type LowStar,
  type Outlook,
} from './outlook.ts';
import { directionOf, FARTHEST_NORTH, homeOf, landedAt, pointOf } from './point.ts';
import { climateAt, landShape, safeHeight, type LandShape } from './shape.ts';
import { Terrain, type Vector } from './terrain.ts';

export type Kind = 'live' | 'rich' | 'beautiful' | 'daring';

/** Where the water for a town comes from. `coast` is also the shore of a frozen sea. */
export type WaterNear =
  | { from: 'coast'; meters: number; isFrozen: boolean; liquid: 'water' | 'methane' }
  | { from: 'frost'; share: number }
  | { from: 'ground'; share: number };

/** Why a place is proposed, in numbers. Meters and degrees, unless a name says otherwise. */
export type Reason =
  | {
      what: 'home';
      water: WaterNear;
      /** Between the lowest and the highest ground within `TOWN` meters. */
      uneven: number;
      /** Rise of the highest ground within `SHELTER` meters. 0 if it is no shelter. */
      shelter: number;
      /** Height of the star at noon in the middle between summer and winter. None where no star shines. */
      noon: number | null;
      /** Whether the star never moves. */
      isStill: boolean;
      kelvin: number;
    }
  | { what: 'wall'; laid: 'rock' | 'ice'; height: number; away: number }
  | { what: 'dug'; laid: 'rock' | 'ice'; radius: number; depth: number }
  | {
      what: 'view';
      outlook: Outlook;
      star: 'evening' | 'morning' | 'still' | null;
      giant: InSky | null;
    }
  | { what: 'cliff'; fall: number; away: number; isFrozen: boolean; isSafe: boolean }
  | { what: 'ice edge'; frozenNorth: boolean; liquid: 'water' }
  | { what: 'lip'; radius: number; depth: number }
  | { what: 'twilight'; star: number; kelvin: number; hottest: number }
  | { what: 'volcano'; away: number; rise: number }
  | { what: 'polar night'; days: number }
  | { what: 'summit'; height: number; over: 'sea' | 'land' };

export interface Proposal {
  kind: Kind;
  point: Point;
  because: Reason;
  /** Where to look, in degrees from north over east, and an hour that suits it, from 0 to 1. */
  heading: number;
  clock: number;
  /** How far below the level of the eye the middle of the picture lies then, in degrees. */
  down: number;
  score: number;
}

/** Radius of the ground that a town needs level, in meters. */
export const TOWN = 170;
/** How far from its middle a town changes the ground, and what it can level there, in meters. */
export const ROOM = 430;
export const ROOM_FALL = 45;
/** How near a wall has to be to keep off wind, in meters, and how high it has to rise. */
export const SHELTER = 900;
const SHELTER_RISE = 30;
/** What a town puts up with between its lowest and its highest ground, in meters. */
export const LEVEL_ENOUGH = 16;
/** A coast farther away is no source of water, in meters. */
export const WATER_NEAR = 450;
/** Height of a star that draws the land best, in degrees. */
const LOW_STAR = 8;
/** Degrees between two rows of the map. */
const STEP = 2.4;
/** Two places of one planet are at least so many degrees apart. */
export const APART = 14;

interface Cell {
  up: Vector;
  height: number;
  aboveSea: number;
  rock: number;
  /** Between this cell and its neighbors, in meters. */
  drop: number;
  /** Whether some neighbors are sea and others are land. */
  isCoast: boolean;
}

interface Best<T> {
  up: Vector;
  score: number;
  of: T;
}

/** Where a star stands at an hour, as seen from a latitude, in degrees. The year is at its middle. */
export function starAt(latitude: number, clock: number): { heading: number; height: number } {
  const [north, hour] = [latitude * DEGREES, (clock - 0.5) * TAU];
  const [x, y, z] = [-sin(hour), cos(north) * cos(hour), sin(north) * cos(hour)];
  return { heading: (atan2(x, -z) / DEGREES + 360) % 360, height: asin(clamp(y, -1, 1)) / DEGREES };
}

/** Hour of the evening at which the star stands low, or as low as it can. */
function lowClock(latitude: number): number {
  return 0.5 + acos(clamp(sin(LOW_STAR * DEGREES) / cos(latitude * DEGREES), 0, 1)) / TAU;
}

/** The ground of a planet without anybody on it, and what the search knows about it. */
class Scout {
  readonly terrain: Terrain<LandShape>;
  readonly look: LandShape;
  readonly cells: Cell[] = [];
  readonly planet: Planet;
  readonly facts: PlanetFacts;
  readonly sight: number;
  highest = -Infinity;

  constructor(planet: Planet, facts: PlanetFacts) {
    this.planet = planet;
    this.facts = facts;
    this.look = landShape(planet, facts);
    this.terrain = new Terrain(this.look).leaveWild();
    this.sight = sightMeters(planet.parameters, facts);
  }

  private get lowest(): number {
    return this.planet.parameters.tidallyLocked ? 90 - FARTHEST_NORTH : -FARTHEST_NORTH;
  }

  isEnterable(up: Vector): boolean {
    const { latitude } = pointOf(up);
    return latitude >= this.lowest && latitude <= FARTHEST_NORTH;
  }

  /** One coarse map of the globe. */
  map(): void {
    const { terrain } = this;
    const rows: Cell[][] = [];
    const spacing = STEP * DEGREES * this.look.radius * 0.35;
    for (let latitude = this.lowest; latitude <= FARTHEST_NORTH; latitude += STEP) {
      const count = Math.max(6, Math.round((360 * cos(latitude * DEGREES)) / STEP));
      const row = Array.from({ length: count }, (_, i): Cell => {
        const up = directionOf({ latitude, longitude: (i / count) * 360 - 180 });
        const { height, aboveSea, rock } = terrain.sample(up, spacing);
        this.highest = Math.max(this.highest, height);
        return { up, height, aboveSea, rock, drop: 0, isCoast: false };
      });
      rows.push(row);
    }
    rows.forEach((row, r) =>
      row.forEach((cell, i) => {
        const beside = [row[(i + 1) % row.length]!, row[(i + row.length - 1) % row.length]!];
        for (const other of [rows[r - 1], rows[r + 1]])
          if (other) beside.push(other[Math.floor((i / row.length) * other.length)]!);
        cell.drop = Math.max(...beside.map(({ height }) => Math.abs(cell.height - height)));
        cell.isCoast = beside.some(({ aboveSea }) => aboveSea > 0 !== cell.aboveSea > 0);
        this.cells.push(cell);
      }),
    );
    // Walls that the coarse map rounds off may stand higher.
    this.highest += 120;
  }

  /** The best cells by a score, none close to another. */
  spread(score: (cell: Cell) => number, count: number, degrees: number): Cell[] {
    const rated = this.cells
      .map((cell) => ({ cell, score: score(cell) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score);
    const kept: Cell[] = [];
    for (const { cell } of rated) {
      if (kept.length >= count) break;
      if (kept.every(({ up }) => !isNear(up, cell.up, degrees))) kept.push(cell);
    }
    return kept;
  }

  walk(up: Vector, heading: number, meters: number): Vector {
    return walkFrom(up, this.look.radius, heading, meters);
  }

  /** Moves to the best place around, first in long steps and then in short ones. */
  climb<T>(
    from: Vector,
    steps: readonly number[],
    rate: (up: Vector) => Best<T> | null,
  ): Best<T> | null {
    let best = rate(from);
    for (const step of steps) {
      const middle = best?.up ?? from;
      for (let i = 0; i < 6; i += 1) {
        const up = this.walk(middle, i * 60 + step, step);
        if (!this.isEnterable(up)) continue;
        const found = rate(up);
        if (found && (!best || found.score > best.score)) best = found;
      }
    }
    return best;
  }

  /** Whether somebody can stand at ease: no steep ground at their feet, and no wall before their eyes. */
  isFirm(up: Vector): boolean {
    const { height } = this.terrain.sample(up, 2);
    for (let i = 0; i < 6; i += 1) {
      if (Math.abs(this.terrain.sample(this.walk(up, i * 60, 5), 2).height - height) > 2.4)
        return false;
      const near = this.terrain.sample(this.walk(up, i * 60 + 30, 38), 6);
      if (near.rock > 0.5 || Math.abs(near.height - height) > 13) return false;
    }
    return true;
  }

  /** Between the lowest and the highest ground of a town, in meters. */
  uneven(up: Vector, radius = TOWN): number {
    let [low, high] = [Infinity, -Infinity];
    for (const [heading, meters] of [[0, 0], ...ring(8, radius), ...ring(5, radius / 2)] as const) {
      const { height } = this.terrain.sample(this.walk(up, heading, meters), 12);
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
    return high - low;
  }

  /** The nearest sea, in meters, no farther than asked. */
  toSea(up: Vector, most: number): number {
    if (this.look.sea.kind === 'none') return Infinity;
    for (let meters = 40; meters <= most; meters += 30)
      for (let i = 0; i < 12; i += 1)
        if (this.terrain.sample(this.walk(up, i * 30, meters), 8).aboveSea < 0) return meters;
    return Infinity;
  }
}

const ring = (count: number, meters: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => [(i / count) * 360, meters]);

const isNear = (a: Vector, b: Vector, degrees: number): boolean =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > cos(degrees * DEGREES);

/** Whether a planet has ground on which anybody could stand. */
export function hasGround(facts: PlanetFacts): boolean {
  return facts.site.kind !== 'floating' && !facts.landless;
}

/** The water that a town at a place would live from. */
export function waterNear(
  planet: Planet,
  look: LandShape,
  up: Vector,
  toSea: number,
): WaterNear | null {
  const { kind } = look.sea;
  if (kind !== 'none' && toSea <= WATER_NEAR)
    return {
      from: 'coast',
      meters: toSea,
      isFrozen: climateAt(look.climate.ice, up[1]) > 0.5,
      liquid: kind,
    };
  const { groundIceShare } = planet.parameters;
  const frost = climateAt(look.climate.snow, up[1]);
  // The snow of a world so cold that its air freezes is no water.
  if (frost > 0.4 && groundIceShare + planet.parameters.waterCoverage > 0.02)
    return { from: 'frost', share: frost };
  return groundIceShare >= 0.05 ? { from: 'ground', share: groundIceShare } : null;
}

type Found = Omit<Proposal, 'clock' | 'heading' | 'down' | 'point'> & {
  up: Vector;
  heading: number | null;
  /** What makes it differ from others of its kind. */
  mark: string;
};

/**
 * Looks for places step by step, so that a page can go on in between. Each step says what stands so
 * far, and the last one is the answer.
 */
export function* search(planet: Planet): Generator<Proposal[], Proposal[]> {
  const home = homeOf(planet);
  const facts = derivePlanet(home.parameters);
  if (!hasGround(facts)) return [];
  const scout = new Scout(home, facts);
  scout.map();
  const found: Found[] = [];
  const kept: Found[] = [];
  const finish = (): Proposal[] => kept.map((one) => finished(scout, one));
  for (const [step, most] of [
    [homes, 1],
    [riches, 1],
    [dares, 2],
    [views, 2],
  ] as const) {
    found.length = 0;
    found.push(...step(scout));
    found.sort((a, b) => b.score - a.score);
    const own: Found[] = [];
    for (const one of found) {
      if (own.length >= most) break;
      if (own.some(({ mark }) => mark === one.mark)) continue;
      if ([...kept, ...own].some(({ up }) => isNear(up, one.up, APART))) continue;
      own.push(one);
    }
    kept.push(...own);
    yield finish();
  }
  return finish();
}

/** All places that the program proposes on a planet. */
export function proposePlaces(planet: Planet): Proposal[] {
  const steps = search(planet);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

/** How to look from a place at any latitude and longitude, with the best heading and hour. */
export function lookFrom(
  planet: Planet,
  point: Point,
): { outlook: Outlook; down: number; clock: number; aboveSea: number } {
  const scout = new Scout(planet, derivePlanet(planet.parameters));
  const up = directionOf(point);
  // No ground is that much higher than the middle of it.
  scout.highest = 3 * scout.look.relief;
  const outlook = viewFrom(scout, up, 36, 1.18);
  return {
    outlook,
    ...framed(outlook, planet, point),
    aboveSea: scout.terrain.sample(up, 8).aboveSea,
  };
}

/** How far to look down, and the hour. */
function framed(
  outlook: Outlook,
  planet: Planet,
  { latitude }: Point,
): { down: number; clock: number } {
  return {
    // Two thirds of the picture are land, and a high skyline still leaves room for the sky.
    down: clamp((outlook.hasGiant ? -2 : 5) - outlook.skyline, -8, 16),
    clock: outlook.clock ?? clockFor(planet, latitude, outlook.heading),
  };
}

/** Ways to look, for places that are not proposed for their view. */
function finished(scout: Scout, found: Found): Proposal {
  const { up, heading, kind, because, score } = found;
  const point = pointOf(up);

  const outlook =
    because.what === 'view' ? because.outlook : viewFrom(scout, up, 36, 1.18, heading);
  return {
    kind,
    because,
    score,
    point,
    heading: heading ?? outlook.heading,
    ...framed(outlook, scout.planet, point),
  };
}

/** The low hour with the best light for a place that lies in shadow at both of them. */
function clockFor({ parameters }: Planet, latitude: number, heading: number): number {
  if (parameters.tidallyLocked) return 0.5;
  const evening = lowClock(latitude);
  const off = (clock: number): number => {
    const away = Math.abs(((starAt(latitude, clock).heading - heading + 540) % 360) - 180);
    return Math.abs(away - 65);
  };
  return off(1 - evening) < off(evening) ? 1 - evening : evening;
}

function giantFrom({ planet, facts }: Scout, { latitude, longitude }: Point): InSky | null {
  if (!facts.giant || !hasGiant(planet.parameters)) return null;
  const [north, turn] = [latitude * DEGREES, longitude * DEGREES];
  const heading = atan2(-sin(turn), -sin(north) * cos(turn)) / DEGREES;
  return {
    heading: (heading + 360) % 360,
    height: asin(clamp(cos(north) * cos(turn), -1, 1)) / DEGREES,
    width: facts.giant.widthDegrees,
  };
}

function starsFrom({ planet: { parameters }, facts }: Scout, latitude: number): LowStar[] {
  if (!facts.star) return [];
  if (parameters.tidallyLocked)
    // A star that stands high never draws long shadows.
    return latitude < 40 ? [{ heading: 0, height: latitude, width: 0.5, clock: 0.5 }] : [];
  const evening = lowClock(latitude);
  return [evening, 1 - evening].map((clock) => ({ ...starAt(latitude, clock), width: 0.5, clock }));
}

function viewFrom(
  scout: Scout,
  up: Vector,
  rays: number,
  step: number,
  only: number | null = null,
): Outlook {
  const point = pointOf(up);
  const seen = lookAround(scout.terrain, up, {
    headings: allAround(rays),
    step,
    highest: scout.highest,
    sight: scout.sight,
  });
  return bestOutlook(seen, starsFrom(scout, point.latitude), giantFrom(scout, point), only);
}

// ---- One can live here ----

function homes(scout: Scout): Found[] {
  const { planet, look, terrain, facts } = scout;
  // The climate changes slowly along the axis, so a few latitudes stand for all.
  const [from, to] = planet.parameters.tidallyLocked ? [2, 88] : [-88, 88];
  const rows = Array.from({ length: 12 }, (_, i) => from + ((to - from) * i) / 11);
  const ease = rows.map((latitude) =>
    siteScore(derivePlanet(landedAt(planet, { latitude, longitude: 0 }).parameters)),
  );
  const easeAt = (up: Vector): number => {
    const at = clamp((pointOf(up).latitude - from) / (to - from), 0, 1) * 11;
    const low = Math.min(Math.floor(at), 10);
    return ease[low]! + (ease[low + 1]! - ease[low]!) * (at - low);
  };
  const least = Math.min(...ease) - 1;
  const wet = look.sea.kind !== 'none';
  const starts = scout.spread(
    ({ up, drop, isCoast, aboveSea }) =>
      aboveSea < 0 && !isCoast
        ? 0
        : easeAt(up) - least + (wet && isCoast ? 0.8 : 0) + 0.4 * smoothstep(0, 60, drop),
    18,
    10,
  );
  const rate = (up: Vector): Best<Reason> | null => {
    const here = terrain.sample(up, 12);
    if (here.aboveSea < 2 || here.rock > 0.5) return null;
    const uneven = scout.uneven(up);
    if (uneven > 3 * LEVEL_ENOUGH) return null;

    const sea = scout.toSea(up, WATER_NEAR);
    const water = waterNear(planet, look, up, sea);
    if (!water) return null;
    const safe = wet ? safeHeight(look, up[1]) : 0;
    const shelter = highestAround(scout, up, here.height);
    const { latitude } = pointOf(up);
    const { tidallyLocked, starMassSolar } = planet.parameters;
    const height = tidallyLocked ? latitude : 90 - Math.abs(latitude);
    const noon = starMassSolar > 0 ? height : null;
    const score =
      easeAt(up) -
      least +
      (water.from === 'coast' ? 0.9 : 0) +
      0.5 * smoothstep(SHELTER_RISE, 120, shelter) -
      0.09 * Math.max(0, uneven - 6) -
      0.25 * Math.max(0, safe - here.aboveSea) -
      0.35 * inTheWay(scout, up);
    return {
      up,
      score,
      of: {
        what: 'home',
        water,
        uneven,
        shelter: shelter >= SHELTER_RISE ? shelter : 0,
        noon,
        isStill: planet.parameters.tidallyLocked,
        kelvin: groundKelvinAt(
          planet.parameters,
          facts,
          planet.parameters.tidallyLocked ? up[1] : Math.sqrt(1 - up[1] * up[1]),
        ),
      },
    };
  };
  return starts.flatMap(({ up }) => {
    const best = scout.climb(up, wet ? [900, 450, 200, 90] : [500, 200, 90], rate);
    if (best?.of.what !== 'home' || best.of.uneven > LEVEL_ENOUGH) return [];
    if (inTheWay(scout, best.up) > 0) return [];
    if (wet && terrain.sample(best.up, 12).aboveSea < safeHeight(look, best.up[1])) return [];
    return [
      { kind: 'live', up: best.up, because: best.of, score: best.score, heading: null, mark: '' },
    ];
  });
}

/** In how many directions a wall or a drop stands where a town would level its place. */
function inTheWay({ terrain, look }: Scout, up: Vector): number {
  const { height } = terrain.sample(up, 12);
  return [...ring(8, 300), ...ring(12, ROOM)].filter(([heading, meters]) => {
    const there = terrain.sample(walkFrom(up, look.radius, heading, meters), 12);
    return there.rock > 0.5 || Math.abs(there.height - height) > ROOM_FALL;
  }).length;
}

/** How far the highest ground nearby rises over a place, in meters. */
function highestAround({ terrain, look }: Scout, up: Vector, height: number): number {
  let most = 0;
  for (const meters of [250, 400, 600, SHELTER])
    for (let i = 0; i < 8; i += 1)
      most = Math.max(
        most,
        terrain.sample(walkFrom(up, look.radius, i * 45, meters), 30).height - height,
      );
  return most;
}

// ---- Rich ----

/** Bare rock within this distance is laid open beside whoever stands there, in meters. */
export const WALL_NEAR = 260;
/** Lower walls lay nothing open. */
export const WALL_LEAST = 40;
/** How deep an impact digs, as a share of the width of its crater: about a tenth (Melosh 1989). */
export const DUG_SHARE = 0.1;

function riches(scout: Scout): Found[] {
  const { terrain, facts } = scout;
  const laid = facts.iceBedrock ? 'ice' : 'rock';
  const rate = (up: Vector): Best<Reason> | null => {
    const here = terrain.sample(up, 8);
    if (here.aboveSea < 2 || here.rock > 0.5) return null;
    const wall = wallNear(scout, up, here.height);
    if (!wall) return null;
    if (!scout.isFirm(up)) return null;
    const uneven = scout.uneven(up, 50);
    return {
      up,
      score: Math.min(wall.height, 260) / 40 - 0.08 * uneven,
      of: { what: 'wall', laid, height: wall.height, away: wall.away },
    };
  };
  const walls = scout
    .spread(({ drop, aboveSea }) => (aboveSea > 2 ? drop : 0), 14, 6)
    .flatMap(({ up }): Found[] => {
      const best = scout.climb(up, [900, 450, 200, 90], rate);
      if (best?.of.what !== 'wall' || best.of.height < WALL_LEAST) return [];
      const { height } = terrain.sample(best.up, 8);
      const { heading } = wallNear(scout, best.up, height)!;
      return [
        { kind: 'rich', up: best.up, because: best.of, score: best.score, heading, mark: '' },
      ];
    });
  const dug = largeCraters(scout)
    .filter(({ age }) => age < 0.45)
    .slice(0, 6)
    .flatMap((crater): Found[] => {
      const lip = lipOf(scout, crater);
      if (!lip) return [];
      const depth = 2 * crater.radius * DUG_SHARE;
      return [
        {
          kind: 'rich',
          up: lip.up,
          because: { what: 'dug', laid, radius: crater.radius, depth },
          score: 1 + depth / 120 - 2 * crater.age,
          heading: lip.heading,
          mark: '',
        },
      ];
    });
  return [...walls, ...dug];
}

/** The highest bare wall close by: how high it rises, and how far away its rock begins. */
export function wallNear(
  { terrain, look }: Pick<Scout, 'terrain' | 'look'>,
  up: Vector,
  height: number,
): { height: number; away: number; heading: number } | null {
  let best: { height: number; away: number; heading: number } | null = null;
  for (let i = 0; i < 12; i += 1) {
    let away = 0;
    for (let meters = 40; meters <= WALL_NEAR + 160; meters += 40) {
      const { height: there, rock } = terrain.sample(walkFrom(up, look.radius, i * 30, meters), 8);
      if (rock > 0.5 && away === 0 && meters <= WALL_NEAR) away = meters;
      if (away > 0 && there - height > (best?.height ?? 0))
        best = { height: there - height, away, heading: i * 30 };
    }
  }
  return best;
}

// ---- Daring ----

/** Craters that a whole landscape belongs to, the freshest and largest first. */
function largeCraters({ terrain, look, planet }: Scout): Crater[] {
  if (look.craters <= 0) return [];
  const found: Crater[] = [];
  const least = planet.parameters.tidallyLocked ? sin(2 * DEGREES) : -1;
  for (let layer = 0; layer < 6; layer += 1)
    for (let face = 0; face < 6; face += 1)
      for (let i = 0; i < SIDES[layer]! * SIDES[layer]!; i += 1) {
        const side = SIDES[layer]!;
        const crater = terrain.craters.at(layer, face, i % side, Math.floor(i / side));
        if (crater && crater.radius > 350 && crater.radius < 5000 && crater.direction[1] > least)
          found.push(crater);
      }
  const worth = ({ radius, age }: Crater): number => Math.min(radius, 2200) * (1 - 0.7 * age);
  return found.sort((a, b) => worth(b) - worth(a)).slice(0, 24);
}

/** The place on the rim of a crater from which the ground falls deepest. */
function lipOf(
  scout: Scout,
  { direction, radius }: Crater,
): { up: Vector; heading: number; depth: number } | null {
  const { terrain, look } = scout;
  let best: { up: Vector; heading: number; depth: number } | null = null;
  for (let i = 0; i < 12; i += 1) {
    const middle = walkFrom(direction, look.radius, i * 30, 0.35 * radius);
    const floor = terrain.sample(middle, 20).height;
    let highest = -Infinity;
    // A worn rim is round, so whoever stands on its highest line sees nothing of the hole.
    for (const share of [1.1, 1.05, 1, 0.96, 0.92, 0.88, 0.84]) {
      const up = walkFrom(direction, look.radius, i * 30, share * radius);
      const { height, aboveSea } = terrain.sample(up, 8);
      highest = Math.max(highest, height);
      const depth = height - floor;
      if (height < highest - 0.35 * (highest - floor)) break;
      if (aboveSea < 1 || (best && depth <= best.depth) || !scout.isEnterable(up)) continue;
      const heading = headingTo(up, direction);
      const [ray] = lookAround(terrain, up, {
        headings: [heading],
        step: 1.15,
        highest: scout.highest,
        sight: 1e5,
      });
      if (ray!.fall < 0.75 * depth || !scout.isFirm(up)) continue;
      best = { up, heading, depth };
      break;
    }
  }
  return best;
}

/** Compass direction from one place to another, in degrees. */
export function headingTo(from: Vector, to: Vector): number {
  const [a, b] = [pointOf(from), pointOf(to)];
  const turn = (b.longitude - a.longitude) * DEGREES;
  const [north, there] = [a.latitude * DEGREES, b.latitude * DEGREES];
  const heading = atan2(
    sin(turn) * cos(there),
    cos(north) * sin(there) - sin(north) * cos(there) * cos(turn),
  );
  return (heading / DEGREES + 360) % 360;
}

/** Falls that take one's breath, in meters. */
export const CLIFF_LEAST = 35;
export const LIP_LEAST = 60;

function dares(scout: Scout): Found[] {
  const { planet, look, terrain, facts } = scout;
  const { parameters } = planet;
  const found: Found[] = [];
  const add = (up: Vector, because: Reason, score: number, heading: number | null = null): void => {
    found.push({ kind: 'daring', up, because, score, heading, mark: because.what });
  };

  for (const crater of largeCraters(scout).slice(0, 6)) {
    const lip = lipOf(scout, crater);
    if (lip && lip.depth >= LIP_LEAST)
      add(
        lip.up,
        { what: 'lip', radius: crater.radius, depth: lip.depth },
        2 + lip.depth / 130,
        lip.heading,
      );
  }

  const { kind } = look.sea;
  if (kind !== 'none') {
    const rate = (
      up: Vector,
    ): Best<{
      fall: number;
      away: number;
      heading: number;
      isSeen: boolean;
    }> | null => {
      const here = terrain.sample(up, 8);
      if (here.aboveSea < 8 || !scout.isFirm(up)) return null;
      for (let meters = 40; meters <= 200; meters += 40)
        for (let i = 0; i < 12; i += 1)
          if (terrain.sample(walkFrom(up, look.radius, i * 30, meters), 8).aboveSea < 0) {
            const [ray] = lookAround(terrain, up, {
              headings: [i * 30],
              step: 1.12,
              highest: scout.highest,
              sight: 1e5,
            });
            // The edge itself is round, so the sea hides from whoever stands too far back.
            const isSeen = smoothstep(0, 3, ray!.water);
            return {
              up,
              score: here.aboveSea * (1 - meters / 500) * (0.1 + 0.9 * isSeen),
              of: { fall: here.aboveSea, away: meters, heading: i * 30, isSeen: isSeen > 0.2 },
            };
          }
      return null;
    };
    for (const { up } of scout.spread(({ isCoast, drop }) => (isCoast ? 1 + drop : 0), 12, 8)) {
      const best = scout.climb(shoreFrom(scout, up), [300, 130, 60], rate);
      if (!best?.of.isSeen || best.of.fall < CLIFF_LEAST) continue;
      const { fall, away, heading } = best.of;
      const isFrozen = climateAt(look.climate.ice, best.up[1]) > 0.5;
      const isSafe = !isFrozen && fall > safeHeight(look, best.up[1]);
      add(best.up, { what: 'cliff', fall, away, isFrozen, isSafe }, 2.2 + fall / 70, heading);
    }
    if (kind === 'water') {
      const edge = iceEdge(scout);
      if (edge)
        add(edge.up, { what: 'ice edge', frozenNorth: edge.frozenNorth, liquid: kind }, 3.6);
    }
  }

  if (parameters.tidallyLocked && facts.star) {
    const cells = scout.spread(
      ({ up, aboveSea, drop }) => {
        const { latitude } = pointOf(up);
        return aboveSea > 3 && latitude < 9 ? 10 + drop / 40 - Math.abs(latitude - 5) : 0;
      },
      6,
      10,
    );
    const cell = fairest(scout, cells);
    if (cell)
      add(
        cell.up,
        {
          what: 'twilight',
          star: pointOf(cell.up).latitude,
          kelvin: groundKelvinAt(parameters, facts, cell.up[1]),
          hottest: groundKelvinAt(parameters, facts, 1),
        },
        4.4,
        0,
      );
  }

  for (const { direction, radius, rise } of terrain.vents.slice(0, 5)) {
    let best: Vector | null = null;
    let highest = -Infinity;
    for (let i = 0; i < 12; i += 1) {
      // The top has sunk in, so the highest ground around it looks down on the lava.
      for (let share = 0.1; share < 0.26; share += 0.03) {
        const up = walkFrom(direction, look.radius, i * 30, share * radius);
        const { height } = terrain.sample(up, 12);
        if (scout.isEnterable(up) && height > highest) [best, highest] = [up, height];
      }
    }
    if (best)
      add(
        best,
        { what: 'volcano', away: metersBetween(best, direction, look.radius), rise },
        3 + rise / 400,
        headingTo(best, direction),
      );
  }

  if (!parameters.tidallyLocked && facts.star) {
    const { yearDays } = facts;
    const far = scout.spread(
      ({ up, aboveSea, drop }) =>
        aboveSea > 3 && Math.abs(up[1]) > sin(72 * DEGREES) ? 1 + drop : 0,
      6,
      6,
    );
    const cell = fairest(scout, far);
    if (cell) {
      const { up } = cell;
      const { polarNight } = derivePlanet(landedAt(planet, pointOf(up)).parameters).site.seasons;
      const days = polarNight && yearDays ? (polarNight.to - polarNight.from) * yearDays : 0;
      if (days >= 10) add(up, { what: 'polar night', days }, 2.4 + 0.4 * smoothstep(10, 200, days));
    }
  }

  const top = scout.spread(({ height, aboveSea }) => (aboveSea > 0 ? height + 1e4 : 0), 1, 10)[0];
  if (top) {
    const best = scout.climb(top.up, [700, 400, 200, 100, 50, 25, 12, 6], (up): Best<number> => {
      const { height } = terrain.sample(up, 3);
      return { up, score: height, of: height };
    })!;
    const height = best.of - middleHeight(scout);
    if (height > 150)
      add(
        best.up,
        { what: 'summit', height, over: kind === 'none' ? 'land' : 'sea' },
        1.6 + height / 900,
      );
  }
  return found;
}

/** Of places that are equal otherwise, the one with the best view. */
function fairest(scout: Scout, cells: readonly Cell[]): Cell | null {
  const rated = cells
    .filter(({ up }) => scout.isFirm(up))
    .map((cell) => ({ cell, score: viewFrom(scout, cell.up, 16, 1.45).score }));
  return (
    rated.reduce<(typeof rated)[number] | null>((a, b) => (a && a.score >= b.score ? a : b), null)
      ?.cell ?? null
  );
}

/** Half of the ground of a planet, or all of its sea, lies lower than this, in meters. */
export function middleHeight({ cells, terrain, look }: Scout): number {
  if (look.sea.kind !== 'none') return terrain.seaLevel;
  const heights = cells.map(({ height }) => height).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)]!;
}

/** Walks from a cell to where land and sea meet. */
function shoreFrom({ terrain, look }: Scout, up: Vector): Vector {
  const isDry = (d: Vector): boolean => terrain.sample(d, 40).aboveSea > 0;
  const dry = isDry(up);
  for (let meters = 250; meters <= 2500; meters += 250)
    for (let i = 0; i < 8; i += 1) {
      const there = walkFrom(up, look.radius, i * 45, meters);
      if (isDry(there) === dry) continue;
      let [near, far] = [meters - 250, meters];
      while (far - near > 20) {
        const middle = (near + far) / 2;
        if (isDry(walkFrom(up, look.radius, i * 45, middle)) === dry) near = middle;
        else far = middle;
      }
      return walkFrom(up, look.radius, i * 45, dry ? near - 40 : far + 40);
    }
  return up;
}

/** A shore at the latitude where half of the sea is frozen. */
function iceEdge(scout: Scout): { up: Vector; frozenNorth: boolean } | null {
  const { look, terrain } = scout;
  const iceAt = (up: Vector): number => climateAt(look.climate.ice, up[1]);
  const { ice } = look.climate;
  if (Math.min(...ice) > 0.2 || Math.max(...ice) < 0.8) return null;
  for (const { up } of scout.spread(
    (cell) => (cell.isCoast ? 0.36 - Math.abs(iceAt(cell.up) - 0.5) : 0),
    12,
    8,
  )) {
    const shore = shoreFrom(scout, up);
    const best = scout.climb(shore, [160, 80], (at): Best<null> | null => {
      const { aboveSea } = terrain.sample(at, 8);
      if (aboveSea < 3 || scout.toSea(at, 250) === Infinity) return null;
      return { up: at, score: -Math.abs(iceAt(at) - 0.5) - aboveSea / 100, of: null };
    });
    if (!best || Math.abs(iceAt(best.up) - 0.5) > 0.4) continue;
    const step = 4 * DEGREES;
    const along = (by: number): number => climateAt(ice, sin(asin(best.up[1]) + by));
    return { up: best.up, frozenNorth: along(step) > along(-step) };
  }
  return null;
}

// ---- Beautiful ----

/** A view has to be worth the way. */
export const VIEW_LEAST = 52;

function views(scout: Scout): Found[] {
  const { terrain } = scout;
  const giant = (up: Vector): number => {
    const seen = giantFrom(scout, pointOf(up));
    return seen && seen.height > 3 && seen.height < 26 ? 40 : 0;
  };
  // Land that rises and falls makes views, and so does an edge of water.
  const starts = scout.spread(
    ({ up, drop, isCoast, aboveSea }) =>
      aboveSea < 0 && !isCoast ? 0 : 1 + drop + (isCoast ? 45 : 0) + giant(up),
    40,
    7,
  );
  const rate =
    (rays: number, step: number) =>
    (up: Vector): Best<Outlook> | null => {
      if (terrain.sample(up, 8).aboveSea < 1.5 || !scout.isFirm(up)) return null;
      const outlook = viewFrom(scout, up, rays, step);
      return { up, score: outlook.score, of: outlook };
    };
  const quick = rate(16, 1.45);
  const rims = largeCraters(scout)
    .slice(0, 8)
    .map((crater) => lipOf(scout, crater)?.up)
    .filter((up) => up !== undefined);
  const seen = [
    ...rims,
    ...starts.map(({ up, isCoast }) => (isCoast ? shoreFrom(scout, up) : up)),
  ].flatMap((up) => scout.climb(up, [500], quick) ?? []);
  seen.sort((a, b) => b.score - a.score);
  const found: Found[] = [];
  for (const { up } of seen.slice(0, 9)) {
    const near = scout.climb(up, [220, 90, 40], quick);
    const best = near && rate(36, 1.18)(near.up);
    if (!best || best.score < VIEW_LEAST) continue;
    const { latitude } = pointOf(best.up);
    const { fromStar, hasGiant: isSeen, heading, water, wall } = best.of;
    const clock = best.of.clock ?? clockFor(scout.planet, latitude, heading);
    const star =
      fromStar === null || !scout.facts.star
        ? null
        : scout.planet.parameters.tidallyLocked
          ? 'still'
          : clock > 0.5
            ? 'evening'
            : 'morning';
    found.push({
      kind: 'beautiful',
      up: best.up,
      because: {
        what: 'view',
        outlook: best.of,
        star,
        giant: isSeen ? giantFrom(scout, pointOf(best.up)) : null,
      },
      score: best.score,
      heading,
      mark: isSeen ? 'giant' : water > 0.8 ? 'water' : wall > 3 ? 'wall' : 'land',
    });
  }
  return found;
}
