/**
 * The land around a landing place, as the rules know it: a square map of heights, and what slope,
 * water, wind, light, and ore make of each part of it.
 *
 * The heights are those of the picture (`terrain.ts`), before anybody has leveled a street. All that
 * follows from them is worked out here once, and nothing in it is chance. So the map answers what a
 * settler would ask on the first day: where is it level, where will the water run, what hangs above
 * me, what lies behind the hill? Distances are meters on the ground. Places are cells, row by row
 * from north to south, and from west to east in each row.
 */

import { atan2, clamp, cos, lerp, PI, power, sin, smoothstep, TAU, DEGREES } from '../math.ts';
import { deriveFooting, type Footing } from '../planet/footing.ts';
import type { Planet } from '../planet/parameters.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import { climateAt, highestReach, type LandShape } from './shape.ts';
import type { Site } from './site.ts';
import { directionFromSite, frameAt, type Terrain } from './terrain.ts';

/** Meters along each side of a cell: a house and the yard around it. */
export const CELL = 24;
/** Cells along each side of the map. */
export const SIDE = 72;
const COUNT = SIDE * SIDE;
/** The cell in which the ship stands. */
export const HUB = (SIDE / 2) * SIDE + SIDE / 2;

/** A wider and coarser map tells how much water arrives from outside. */
const WIDE_CELL = 144;
const WIDE_SIDE = 60;

/** So much ground feeds a stream, in square meters (textbook range is 10⁴ to 10⁶). */
const SPRING = 60_000;

/** Directions in which the skyline is measured, counted from the south toward the east. */
const TURNS = 16;
/** Steps from one step to the next along a line of sight, in cells. */
const SIGHT = [1, 2, 3, 4.5, 6.5, 9, 13, 18, 25, 34];

const NEIGHBORS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

export interface Land {
  site: Site;
  footing: Footing;
  gravity: number;
  /** Direction toward which the usual wind blows, as an angle around y. */
  wind: number;
  /** Height in meters, on a level of its own. */
  height: Float32Array;
  /** Rise per meter across a cell and its neighbors. */
  slope: Float32Array;
  /** Height above the still water of the sea, or 1e4 where no sea is near. Below 0 is water. */
  aboveSea: Float32Array;
  /** Height above the stream into which rain from here runs, or 1e4 without one. */
  aboveStream: Float32Array;
  /** That stream's catchment in square meters, or 0. */
  stream: Float32Array;
  /** 1 is a wall of bare rock, 0 is open ground. */
  rock: Float32Array;
  /** Meters of loose ground on the rock. */
  loose: Float32Array;
  /** Share of the sky that the land hides. */
  hidden: Float32Array;
  /** Share of a clear day's light that still arrives. */
  sun: Float32Array;
  /** Speed of the usual wind here, relative to open level ground. */
  windiness: Float32Array;
  /** The next cell on the way down that loose rock and water take, or -1. */
  down: Int32Array;
  /** The next cell on the easiest way to the ship, or -1 where no way leads. */
  way: Int32Array;
  /** Length of that way in meters, longer uphill and over rough ground. */
  wayMeters: Float32Array;
  /** Meters from the nearest bare rock, from water or buried ice. */
  toRock: Float32Array;
  toWater: Float32Array;
  /**
   * How ready a slope is to come down, from 0 to 1: soaked by the worst rain that is usual, or shaken.
   * A wall of rock sheds blocks without either.
   */
  soaked: Float32Array;
  shaken: Float32Array;
  crumbles: Float32Array;
  /** Danger that a slide from above reaches a cell, relative to the worst place on any planet. */
  below: Float32Array;
  /** How high the worst usual storm drives the sea up a beach here, in meters. */
  seaReach: number;
}

export const column = (cell: number): number => cell % SIDE;
export const row = (cell: number): number => Math.floor(cell / SIDE);
/** Meters east and south of the ship. */
export const placeOf = (cell: number): [x: number, z: number] => [
  (column(cell) - SIDE / 2) * CELL,
  (row(cell) - SIDE / 2) * CELL,
];
export function metersBetween(a: number, b: number): number {
  const dx = column(a) - column(b);
  const dz = row(a) - row(b);
  return Math.sqrt(dx * dx + dz * dz) * CELL;
}

/** Which cell lies next to one, or -1 beyond the edge. */
function beside(cell: number, [dx, dz]: readonly [number, number], side = SIDE): number {
  const x = (cell % side) + dx;
  const z = Math.floor(cell / side) + dz;
  return x < 0 || z < 0 || x >= side || z >= side ? -1 : z * side + x;
}

/** The smallest number first. A binary heap of cells. */
class Queue {
  private readonly cells: number[] = [];
  private readonly ranks: number[] = [];
  get size(): number {
    return this.cells.length;
  }
  push(cell: number, rank: number): void {
    const { cells, ranks } = this;
    let at = cells.length;
    cells.push(cell);
    ranks.push(rank);
    while (at > 0) {
      const above = (at - 1) >> 1;
      if (ranks[above]! <= rank) break;
      cells[at] = cells[above]!;
      ranks[at] = ranks[above]!;
      at = above;
    }
    cells[at] = cell;
    ranks[at] = rank;
  }
  pop(): number {
    const { cells, ranks } = this;
    const first = cells[0]!;
    const cell = cells.pop()!;
    const rank = ranks.pop()!;
    const size = cells.length;
    if (size === 0) return first;
    let at = 0;
    for (;;) {
      let next = 2 * at + 1;
      if (next >= size) break;
      if (next + 1 < size && ranks[next + 1]! < ranks[next]!) next += 1;
      if (ranks[next]! >= rank) break;
      cells[at] = cells[next]!;
      ranks[at] = ranks[next]!;
      at = next;
    }
    cells[at] = cell;
    ranks[at] = rank;
    return first;
  }
}

/**
 * Where water runs from each cell: the way over the lowest brim, filled hollow by hollow from the
 * edge inward (Barnes and others 2014). Returns the cells from the edge inward, and the next one down.
 */
function drain(
  height: Float32Array,
  side: number,
  isOut: (cell: number) => boolean,
): { order: number[]; next: Int32Array } {
  const next = new Int32Array(height.length).fill(-1);
  const seen = new Uint8Array(height.length);
  const level = Float64Array.from(height);
  const queue = new Queue();
  const order: number[] = [];
  for (let cell = 0; cell < height.length; cell += 1) {
    const x = cell % side;
    const z = Math.floor(cell / side);
    if (x > 0 && z > 0 && x < side - 1 && z < side - 1 && !isOut(cell)) continue;
    seen[cell] = 1;
    queue.push(cell, level[cell]!);
  }
  while (queue.size > 0) {
    const cell = queue.pop();
    order.push(cell);
    for (const step of NEIGHBORS) {
      const other = beside(cell, step, side);
      if (other < 0 || seen[other]) continue;
      seen[other] = 1;
      next[other] = cell;
      level[other] = Math.max(level[other]!, level[cell]! + 1e-3);
      queue.push(other, level[other]!);
    }
  }
  // Outside of hollows, water takes the steepest way.
  for (const cell of order) {
    if (next[cell]! < 0) continue;
    let steepest = 0;
    for (const step of NEIGHBORS) {
      const other = beside(cell, step, side);
      if (other < 0) continue;
      const fall = (level[cell]! - level[other]!) / (step[0] !== 0 && step[1] !== 0 ? 1.4142 : 1);
      if (fall > steepest) {
        steepest = fall;
        next[cell] = other;
      }
    }
  }
  return { order, next };
}

function catchments(order: readonly number[], next: Int32Array, area: Float64Array): void {
  // Down the filled ground, a later cell never feeds an earlier one's source.
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const cell = order[i]!;
    const to = next[cell]!;
    if (to >= 0) area[to]! += area[cell]!;
  }
}

/** Meters from every cell to the nearest one of some kind. */
function distances(isGoal: (cell: number) => boolean): Float32Array {
  const far = new Float32Array(COUNT).fill(1e4);
  const queue = new Queue();
  for (let cell = 0; cell < COUNT; cell += 1)
    if (isGoal(cell)) {
      far[cell] = 0;
      queue.push(cell, 0);
    }
  while (queue.size > 0) {
    const cell = queue.pop();
    for (const step of NEIGHBORS) {
      const other = beside(cell, step);
      if (other < 0) continue;
      const meters = far[cell]! + (step[0] !== 0 && step[1] !== 0 ? 1.4142 : 1) * CELL;
      if (meters >= far[other]!) continue;
      far[other] = meters;
      queue.push(other, meters);
    }
  }
  return far;
}

/** The easiest way from every cell to the ship. People and pipes go around walls and water. */
function ways(land: Pick<Land, 'height' | 'slope' | 'aboveSea'>): {
  way: Int32Array;
  wayMeters: Float32Array;
} {
  const way = new Int32Array(COUNT).fill(-1);
  const wayMeters = new Float32Array(COUNT).fill(1e5);
  const queue = new Queue();
  wayMeters[HUB] = 0;
  queue.push(HUB, 0);
  while (queue.size > 0) {
    const cell = queue.pop();
    for (const step of NEIGHBORS) {
      const other = beside(cell, step);
      if (other < 0) continue;
      const meters = (step[0] !== 0 && step[1] !== 0 ? 1.4142 : 1) * CELL;
      const rise = Math.abs(land.height[other]! - land.height[cell]!) / meters;
      const wet = land.aboveSea[other]! < 0 ? 12 : 1;
      const cost = wayMeters[cell]! + meters * wet * (1 + 3 * rise + 14 * rise * rise);
      if (cost >= wayMeters[other]!) continue;
      wayMeters[other] = cost;
      way[other] = cell;
      queue.push(other, cost);
    }
  }
  return { way, wayMeters };
}

/**
 * Share of a day's direct light that comes over the skyline, for a star over the equator, or for one
 * that never moves. North is where the axis points, or where such a star stands.
 */
function sunOver(horizon: Float32Array, cell: number, latitude: number, locked: boolean): number {
  const risesBy = (east: number, up: number, south: number): number => {
    const turn = ((atan2(east, south) / TAU + 1) * TURNS) % TURNS;
    const low = Math.floor(turn);
    const edge = lerp(
      horizon[cell * TURNS + (low % TURNS)]!,
      horizon[cell * TURNS + ((low + 1) % TURNS)]!,
      turn - low,
    );
    const slope = up / Math.max(Math.sqrt(east * east + south * south), 1e-6);
    return smoothstep(edge - 0.02, edge + 0.02, slope);
  };
  if (locked) return risesBy(0, sin(latitude), -cos(latitude));
  let all = 0;
  let left = 0;
  for (let hour = -7; hour <= 7; hour += 1) {
    const angle = (hour / 16) * PI;
    const up = cos(latitude) * cos(angle);
    all += up;
    left += up * risesBy(-sin(angle), up, sin(latitude) * cos(angle));
  }
  return left / all;
}

/**
 * How far a slope is from holding, after the textbook sum for a long slope: what pulls the loose
 * ground down against friction and the grip of its grains. Under 1, it slides. `water` is the share
 * of the loose ground that is full of water, and `shake` the push of a quake in shares of gravity.
 * In weak gravity the same grip holds much more.
 */
export function holds(
  slope: number,
  loose: number,
  gravity: number,
  grip: number,
  water: number,
  shake: number,
): number {
  if (slope < 0.05) return 10;
  const long = Math.sqrt(1 + slope * slope);
  const weight = 1700 * gravity * Math.max(loose, 0.5);
  const pull = (weight * slope) / (long * long) + (weight * shake) / (long * long);
  const press = (weight * (1 - (1000 / 1700) * water)) / (long * long);
  return (grip + Math.max(0, press - (weight * shake * slope) / (long * long)) * FRICTION) / pull;
}
/** Tangent of the angle at which dry broken ground comes to rest, about 35 degrees. */
const FRICTION = 0.7;
/** Grip of damp soil between its grains, and of soil that ice holds together, in pascals (estimates). */
const GRIP = { loose: 1_500, frozen: 40_000 };
/** A wall this steep sheds blocks. */
const WALL = 0.85;
/** Rise over run at which what has come down lies still: mud and earth, and blocks (from observed slides). */
export const RUNS_OUT = { earth: 0.22, blocks: 0.5 };

/** The cells that something takes on its way down from a place, until it is too flat for it. */
export function pathDown(
  { height, down, aboveSea }: Pick<Land, 'height' | 'down' | 'aboveSea'>,
  from: number,
  rest: number,
): number[] {
  const path = [from];
  let meters = 0;
  let cell = from;
  while (path.length < 60) {
    const next = down[cell]!;
    if (next < 0 || aboveSea[next]! < -2) break;
    meters += metersBetween(cell, next);
    if ((height[from]! - height[next]!) / meters < rest) break;
    path.push(next);
    cell = next;
  }
  return path;
}

export function surveyLand(
  terrain: Terrain<LandShape>,
  planet: Planet,
  facts: PlanetFacts,
  site: Site,
): Land {
  const { look } = terrain;
  const { parameters } = planet;
  const footing = deriveFooting(parameters, facts);
  const frame = frameAt(site.up, look.radius);
  const holes = terrain.craters.share > 0;
  // Where even the best place lies under the sea, the sea is a shell of ice. The town stands on that,
  // and the ice is level as far as anybody can walk.
  const onIce = terrain.sample(directionFromSite(frame, 0, 0, 0), 8).aboveSea < 0;
  const ask = (
    x: number,
    z: number,
    spacing: number,
  ): { height: number; aboveSea: number; rock: number; deep: number } => {
    if (onIce) return { height: 0, aboveSea: 1e4, rock: 0, deep: 0 };
    const d = directionFromSite(frame, x, 0, z);
    const { height, aboveSea, rock, deep } = terrain.sample(d, spacing);
    const hole = holes && aboveSea > 0 ? terrain.craters.heightAt(d, spacing) : 0;
    return { height: height + hole, aboveSea: aboveSea + hole, rock, deep };
  };
  const height = new Float32Array(COUNT);
  const aboveSea = new Float32Array(COUNT);
  const rock = new Float32Array(COUNT);
  const loose = new Float32Array(COUNT);
  for (let cell = 0; cell < COUNT; cell += 1) {
    const [x, z] = placeOf(cell);
    const here = ask(x, z, 8);
    height[cell] = here.height;
    aboveSea[cell] = Math.min(here.aboveSea, 1e4);
    rock[cell] = here.rock;
    loose[cell] = here.deep;
  }

  const slope = new Float32Array(COUNT);
  for (let cell = 0; cell < COUNT; cell += 1) {
    const at = (step: readonly [number, number]): number => {
      const other = beside(cell, step);
      return height[other < 0 ? cell : other]!;
    };
    const dx = (at([1, 0]) - at([-1, 0])) / (2 * CELL);
    const dz = (at([0, 1]) - at([0, -1])) / (2 * CELL);
    // A step right beside a house counts, even where the cell itself lies level.
    const step = Math.max(...NEIGHBORS.map((n) => Math.abs(at(n) - height[cell]!))) / (2 * CELL);
    slope[cell] = Math.max(Math.sqrt(dx * dx + dz * dz), step);
  }

  // Water: a wide map first, then the near one with what the wide one sends in.
  const wideHeight = new Float32Array(WIDE_SIDE * WIDE_SIDE);
  const wideSea = new Uint8Array(wideHeight.length);
  const { liquid } = footing;
  const sea = look.sea.kind !== 'none';
  const half = (SIDE * CELL) / 2;
  const widePlace = (cell: number): [number, number] => [
    ((cell % WIDE_SIDE) - WIDE_SIDE / 2) * WIDE_CELL,
    (Math.floor(cell / WIDE_SIDE) - WIDE_SIDE / 2) * WIDE_CELL,
  ];
  for (let cell = 0; cell < wideHeight.length; cell += 1) {
    const [x, z] = widePlace(cell);
    const here = ask(x, z, WIDE_CELL / 2);
    wideHeight[cell] = here.height;
    wideSea[cell] = here.aboveSea < 0 ? 1 : 0;
  }
  const area = new Float64Array(COUNT).fill(CELL * CELL);
  const { order, next: down } = drain(height, SIDE, (cell) => aboveSea[cell]! < 0);
  if (liquid) {
    const wide = drain(wideHeight, WIDE_SIDE, (cell) => wideSea[cell] === 1);
    const wideArea = new Float64Array(wideHeight.length).fill(WIDE_CELL * WIDE_CELL);
    catchments(wide.order, wide.next, wideArea);
    const inside = (cell: number): boolean => {
      const [x, z] = widePlace(cell);
      return Math.abs(x) < half - CELL && Math.abs(z) < half - CELL;
    };
    for (let cell = 0; cell < wideHeight.length; cell += 1) {
      const to = wide.next[cell]!;
      if (to < 0 || inside(cell) || !inside(to)) continue;
      const [x, z] = widePlace(to);
      const [i, k] = [Math.round(x / CELL) + SIDE / 2, Math.round(z / CELL) + SIDE / 2];
      // It arrives in the lowest place nearby.
      let lowest = -1;
      for (let a = -3; a <= 3; a += 1)
        for (let b = -3; b <= 3; b += 1) {
          const near = beside(k * SIDE + i, [a, b]);
          if (near >= 0 && (lowest < 0 || height[near]! < height[lowest]!)) lowest = near;
        }
      if (lowest >= 0) area[lowest]! += wideArea[cell]!;
    }
    catchments(order, down, area);
  }
  const aboveStream = new Float32Array(COUNT).fill(1e4);
  const stream = new Float32Array(COUNT);
  if (liquid)
    for (const cell of order) {
      // From the edge inward, the cell below is always known first.
      if (area[cell]! >= SPRING && aboveSea[cell]! > 0) {
        aboveStream[cell] = 0;
        stream[cell] = area[cell]!;
      }
      const to = down[cell]!;
      if (aboveStream[cell] === 0 || to < 0 || stream[to]! === 0) continue;
      aboveStream[cell] = Math.max(0, height[cell]! - height[to]! + aboveStream[to]!);
      stream[cell] = stream[to]!;
    }

  // Skylines. Beyond the map, the far land stands for every cell alike.
  const far = new Float32Array(TURNS);
  for (let turn = 0; turn < TURNS; turn += 1) {
    const angle = (turn / TURNS) * TAU;
    for (const meters of [1000, 1400, 1900, 2500, 3200]) {
      const there = ask(sin(angle) * meters, cos(angle) * meters, 60).height;
      const bend = (meters * meters) / (2 * look.radius);
      far[turn] = Math.max(far[turn]!, (there - height[HUB]! - bend) / meters);
    }
  }
  const horizon = new Float32Array(COUNT * TURNS);
  const windiness = new Float32Array(COUNT);
  const hidden = new Float32Array(COUNT);
  const sun = new Float32Array(COUNT);
  // By the water, the wind of the day comes from the sea. Elsewhere, homes turn their backs to it.
  // The picture has the same rule, in `surface.ts`.
  const wind = site.against === 'shore' ? site.front + PI + 0.35 : site.front + 0.5;
  const latitude =
    (parameters.tidallyLocked ? 90 - parameters.siteAngleDegrees : parameters.siteAngleDegrees) *
    DEGREES;
  for (let cell = 0; cell < COUNT; cell += 1) {
    const [x, z] = [column(cell), row(cell)];
    let shelter = 0;
    let around = 0;
    let looked = 0;
    let sky = 0;
    for (let turn = 0; turn < TURNS; turn += 1) {
      const angle = (turn / TURNS) * TAU;
      const [east, south] = [sin(angle), cos(angle)];
      let highest = far[turn]!;
      let upwind = 0;
      for (const step of SIGHT) {
        const i = Math.round(x + east * step);
        const k = Math.round(z + south * step);
        if (i < 0 || k < 0 || i >= SIDE || k >= SIDE) break;
        const there = height[k * SIDE + i]! - height[cell]!;
        const rise = (there - 2) / (step * CELL);
        highest = Math.max(highest, rise);
        // The calm behind a wall is about ten times as long as the wall is high.
        if (step <= 18) upwind = Math.max(upwind, rise);
        if (step > 2 && step <= 13) {
          around += there;
          looked += 1;
        }
      }
      horizon[cell * TURNS + turn] = highest;
      // Share of the half sphere under a skyline of this slope.
      sky += (highest * highest) / (1 + highest * highest) / TURNS;
      const from = cos(angle - (wind + PI));
      if (from > 0.7) shelter += (smoothstep(0.05, 0.35, upwind) * from) / RAYS_UPWIND;
    }
    hidden[cell] = clamp(sky + (rock[cell]! > 0.5 ? 0 : 0), 0, 0.9);
    const stands = looked > 0 ? -around / looked : 0;
    windiness[cell] = clamp(
      1 +
        0.4 * smoothstep(2, 30, stands) -
        0.25 * smoothstep(2, 30, -stands) -
        0.6 * Math.min(shelter, 1),
      0.3,
      1.4,
    );
  }
  for (let cell = 0; cell < COUNT; cell += 1)
    sun[cell] =
      0.3 * (1 - hidden[cell]!) + 0.7 * sunOver(horizon, cell, latitude, parameters.tidallyLocked);

  const { way, wayMeters } = ways({ height, slope, aboveSea });
  const toRock = distances((cell) => rock[cell]! > 0.5 || slope[cell]! > WALL);
  // Buried ice has lasted where little light falls: in hollows and at the foot of walls that face
  // away from the star. The best twentieth of the ground has it near the surface.
  const wet = (cell: number): boolean => aboveSea[cell]! < 0 || aboveStream[cell] === 0;
  let toWater: Float32Array;
  if (Array.from({ length: COUNT }, (_, cell) => cell).some(wet)) toWater = distances(wet);
  else {
    const lowest = height.reduce((a, b) => Math.min(a, b));
    const icy = Float32Array.from(
      { length: COUNT },
      (_, cell) => sun[cell]! + 0.004 * (height[cell]! - lowest) + 0.5 * rock[cell]!,
    );
    const edge = Float32Array.from(icy).sort()[Math.floor(COUNT / 20)]!;
    toWater = distances((cell) => icy[cell]! <= edge);
  }

  const { gravity } = facts;
  const grip = lerp(GRIP.loose, GRIP.frozen, footing.frozen);
  const soaked = new Float32Array(COUNT);
  const shaken = new Float32Array(COUNT);
  const crumbles = new Float32Array(COUNT);
  for (let cell = 0; cell < COUNT; cell += 1) {
    if (aboveSea[cell]! < 0) continue;
    // Within a cell, some parts are steeper than the whole.
    const steep = slope[cell]! * 1.15;
    const rocky = Math.max(rock[cell]!, smoothstep(0.6, 1, steep));
    if (liquid)
      soaked[cell] =
        smoothstep(1.5, 0.85, holds(steep, loose[cell]!, gravity, grip, 0.9, 0)) *
        (1 - 0.7 * rocky) *
        (1 - footing.frozen);
    shaken[cell] = smoothstep(1.4, 0.8, holds(steep, loose[cell]!, gravity, grip, 0.15, 0.18));
    crumbles[cell] = smoothstep(WALL * 0.8, WALL * 1.4, steep) * (0.3 + 0.7 * rocky);
  }
  const below = new Float32Array(COUNT);
  for (let cell = 0; cell < COUNT; cell += 1) {
    const earth = Math.max(soaked[cell]!, shaken[cell]!);
    if (earth > 0.05)
      for (const hit of pathDown({ height, down, aboveSea }, cell, RUNS_OUT.earth))
        below[hit]! += earth;
    if (crumbles[cell]! > 0.05)
      for (const hit of pathDown({ height, down, aboveSea }, cell, RUNS_OUT.blocks))
        below[hit]! += crumbles[cell]!;
  }
  for (let cell = 0; cell < COUNT; cell += 1) below[cell] = 1 - 1 / (1 + below[cell]! / 4);

  return {
    site,
    footing,
    gravity,
    wind,
    height,
    slope,
    aboveSea,
    aboveStream,
    stream,
    rock,
    loose,
    hidden,
    sun,
    windiness,
    down,
    way,
    wayMeters,
    toRock,
    toWater,
    soaked,
    shaken,
    crumbles,
    below,
    seaReach: sea
      ? highestReach(look, site.up[1]) * (1 - climateAt(look.climate.ice, site.up[1]))
      : 0,
  };
}
/** Weights of the lines of sight against the wind add up to about so much. */
const RAYS_UPWIND = 3.5;

/**
 * Depth of the water in a stream while so many millimeters fall in an hour, in meters. The depth of
 * rivers grows with the 0.4th power of what they carry (Leopold and Maddock 1953), and weak gravity
 * drives them more slowly.
 */
export function streamDepth(
  catchment: number,
  millimetersPerHour: number,
  gravity: number,
): number {
  const cubicMeters = (0.6 * catchment * millimetersPerHour) / 3.6e6;
  return 0.3 * power(cubicMeters, 0.4) * power(9.8 / gravity, 0.3);
}
