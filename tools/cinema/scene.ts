/**
 * Builds the scene that `src/view/vantage.ts` looks at, in Node and without a graphics card.
 *
 *   const world = openWorld('r7', 3, 25);
 *   const { evening } = clocksOf(world.planet);
 *   if (whyNot(world, 25) === null) world.sceneAt(25, evening);
 *
 * It lays out the same town as `tools/shoot.ts` draws for `{ planet, seed, years, quality: 'high' }`,
 * and all places are in the frame of the field `eye` of a shot in `src/app/lab.ts`: meters around the
 * settlement, x to the east, y up, z to the south.
 */

import { readFile } from 'node:fs/promises';
import type { Planet } from '../../src/core/planet/parameters.ts';
import type { DescentPath } from '../../src/view/descent.ts';
import type { ObjectKind } from '../../src/view/objects/catalog.ts';
import type { Place } from '../../src/view/reading.ts';
import type { Placement } from '../../src/view/settlement.ts';
import type { Pad, Settling } from '../../src/view/settling.ts';
import type { TargetWindow, Town } from '../../src/view/town.ts';
import type { Passer, Scene, Solid, Subject } from '../../src/view/vantage.ts';
import { giveObjects } from './objects.ts';

const meshFiles = await giveObjects();

// The list of objects has to be there before the first of these asks for it.
const { Vector3 } = await import('three');
const { smoothstep } = await import('../../src/core/math.ts');
const { runColony } = await import('../../src/core/colony/engine.ts');
const { STRUCTURE_TYPES } = await import('../../src/core/colony/content.ts');
const { DAYS_PER_YEAR, STEP_DAYS } = await import('../../src/core/colony/types.ts');
const { createExperiment } = await import('../../src/core/experiment.ts');
const { generatePlanet } = await import('../../src/core/planet/generate.ts');
const { settle } = await import('../../src/core/planet/neighbors.ts');
const { derivePlanet } = await import('../../src/core/planet/physics.ts');
const { PRESETS } = await import('../../src/core/planet/presets.ts');
const { Surroundings } = await import('../../src/view/company.ts');
const { descentPose, restOn } = await import('../../src/view/descent.ts');
const { drawnGround } = await import('../../src/view/drawn-ground.ts');
const { createLook } = await import('../../src/view/look.ts');
const { heightWithHeap } = await import('../../src/view/lookout.ts');
const { objectModel } = await import('../../src/view/objects/catalog.ts');
const { setReader } = await import('../../src/view/objects/library.ts');
const { MAX_LAMPS } = await import('../../src/view/objects/model.ts');
const { isSite } = await import('../../src/view/settlement.ts');
const { padLift } = await import('../../src/view/settling.ts');
const { ShownColony } = await import('../../src/view/shown.ts');
const { eveningClock, starDirection, trueDirection } = await import('../../src/view/sky.ts');
const { QUALITIES } = await import('../../src/view/stage.ts');
const {
  buildWorld,
  groundAt: openGroundAt,
  shoreAt,
  terrainOf,
} = await import('../../src/view/world.ts');

setReader(async (file) => {
  const bytes = await readFile(meshFiles.get(file)!);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
});

/** How far each object reaches from its origin, by its list of lamps, which its model shares. */
const extents = new Map(
  Object.values((await import('virtual:objects')).default).map(({ lamps, low, high }) => [
    lamps,
    { low, high },
  ]),
);

type Triple = [x: number, y: number, z: number];

/** An eye as the field `eye` of a shot takes it. */
export interface LabEye {
  from: Triple;
  to: Triple;
  /** From top to bottom, in degrees. */
  fov: number;
}

/** The eye of a shot with `rest: true`, with all that the field `eye` cannot say. */
export interface RestingEye extends LabEye {
  /** Moves the picture on the screen, as a share of its size: to the left, and down. */
  shift: [number, number];
  clearance: number;
  focus: number;
  height: number;
  /** Where on the way down that is, from 0 in orbit to 1 at the window. */
  s: number;
}

export interface TownScene extends Scene {
  /**
   * The eye of today with a plain lens. In the middle column, it shows exactly as much above and
   * below as the shifted one. Null where nobody has a place to stand.
   */
  today: LabEye | null;
  /** The same eye as the page has it. */
  resting: RestingEye | null;
}

/** Proportions of the picture: 16 to 10. */
const ASPECT = 1.6;
/** Sine of the height of a low star. */
export const LOW_STAR = 0.12;
/** Above this sine, nobody would call it a low star. */
const HIGHEST_LOW = 0.35;
/** Nobody looks for another place so close to the one of today, in meters. */
const AROUND_TODAY = 14;

/** The mesh of the ground is read this far from the settlement, in meters. */
const FARTHEST = 6000;
/** Distance between two places whose height above the sea is remembered, in meters. */
const SHORE_STEP = 2;
/** Places along each side of a square of them. */
const SHORE_TILE = 32;

/** Whatever reaches less far above its foot hides nothing, in meters. */
const LEAST_HEIGHT = 0.5;
/**
 * Smaller rocks hide nothing from the eyes of somebody who stands, in meters above their foot. Far
 * from the settlement, a rock has to be higher than this share of the distance as well.
 */
const LEAST_ROCK = 1;
const LEAST_ROCK_SHARE = 0.005;
/** Rocks of the open land farther away than this are left out, in meters. */
const ROCKS_WITHIN = 1200;
/** Height of a rock against its size, as its model has it. */
const ROCK_HEIGHT = 0.6;
/** A ship that is higher above its pad than this does not stand there, in meters. */
const IN_THE_AIR = 1;
/**
 * Most of the lot of these is empty above a meter or two. A box as wide as the lot would hide half of
 * a town, so they count as a tower of this width in meters.
 */
const SLIM: Partial<Record<ObjectKind, number>> = {
  'wind-turbine': 2,
  mast: 1,
  'heat-well': 3,
  pennant: 0.3,
};
/** What moves, lies flat, or is part of the ground already. The scaffold has the size of its cloth. */
const NO_SOLID: ReadonlySet<ObjectKind> = new Set([
  // A house counts as high as what has been built onto it. See `solidsNow`.
  'grown' as const,
  ...(['person', 'walker', 'rover'] as const),
  ...(['spoil-heap', 'stakes', 'scaffold'] as const),
]);
const HOMES: ReadonlySet<ObjectKind> = new Set(['house', 'home-ship', 'home-ship-cabins']);
/** A window looks to the front if it is turned aside by no more than this, in radians. */
const TO_FRONT = 1.05;

/** Moments at which passers are looked up, and the steps in which they walk there, in seconds. A picture shows only the first. */
const WALKED = [0];
const STEP = 0.1;

/** Takes notes of what the town is told, and draws nothing. */
class NotingTown {
  placements: readonly Placement[] = [];
  /** How much of each row stands, from 0 to 1. */
  growth: readonly number[] = [];
  lights: Float32Array = new Float32Array(0);
  moving: readonly Placement[] = [];
  pads: readonly Pad[] = [];
  flotilla: unknown = null;

  setSettlement(
    placements: readonly Placement[],
    _paths: unknown,
    growth: (row: number) => number,
  ): void {
    this.placements = placements;
    this.growth = placements.map((_, row) => growth(row));
  }
  restate(rows: ReadonlyMap<number, { grown: number }>): void {
    this.growth = this.growth.map((share, row) => rows.get(row)?.grown ?? share);
  }
  setLights(lights: Float32Array): void {
    this.lights = lights.slice();
  }
  setTraffic(moving: readonly Placement[]): void {
    this.moving = moving;
  }
  setSettling({ pads }: Settling): void {
    this.pads = [...pads];
  }
  setFlotilla(flotilla: unknown): void {
    this.flotilla = flotilla;
  }
  setWear(): void {}
  setTones(): void {}
  setWarmth(): void {}
  setStones(): void {}
  tread(): boolean {
    return false;
  }
  act(): void {}

  /** The same as in `Town`. */
  windowPosition({ placement, slot }: TargetWindow): InstanceType<typeof Vector3> {
    const p = this.placements[placement]!;
    const { lamps, windows } = objectModel(p.kind, p.variant);
    const [right, up, ahead] = windows.find(({ room }) => room === lamps[slot]!.room)!.center;
    const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
    return new Vector3(
      p.x + p.scale * (cos * right + sin * ahead),
      p.y + p.scale * up,
      p.z + p.scale * (cos * ahead - sin * right),
    );
  }

  /** Whether light falls out of a front window of a row. */
  isLit(row: number): boolean {
    const { kind, variant } = this.placements[row]!;
    const { lamps, windows } = objectModel(kind, variant);
    return lamps.some(
      ({ room }, lamp) =>
        this.lights[row * MAX_LAMPS + lamp]! > 0 &&
        windows.some((window) => window.room === room && Math.abs(window.heading) < TO_FRONT),
    );
  }
}

/** The planet as the lab names it: the id of a preset, or `r` and a number. */
export function planetByName(name: string): Planet {
  const base =
    PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.replace(/\D/g, '')));
  return { ...base, parameters: settle(base.parameters) };
}

export interface Clocks {
  /** Hours as shares of the day, from 0 at midnight to 1, as the field `clock` of a shot takes them. */
  evening: number;
  noon: number;
  /** Sine of the height at which the star stands then, or null without a star. */
  eveningSine: number | null;
  noonSine: number | null;
  /** Whether the star moves at all. It does not where one side of the world always faces it. */
  moves: boolean;
}

/** The hour of a low star, and noon. `eveningClock` knows 400 hours in a day, so its sine is not exact. */
export function clocksOf({ parameters }: Planet, sine = LOW_STAR): Clocks {
  const facts = derivePlanet(parameters);
  const sineAt = (clock: number): number | null =>
    facts.star ? trueDirection(parameters, facts, clock).y : null;
  const [evening, noon] = [eveningClock(parameters, facts, sine), 0.5];
  return {
    ...{ evening, noon, eveningSine: sineAt(evening), noonSine: sineAt(noon) },
    moves: facts.star !== null && !parameters.tidallyLocked,
  };
}

/** Why nobody can compare views on a planet, whoever lives there, or null. Costs next to nothing. */
export function whyNotOn(planet: Planet): string | null {
  const { cloudWorld, landless } = createLook(planet, derivePlanet(planet.parameters));
  if (cloudWorld) return 'the town floats in the air';
  if (landless) return 'there is no land';
  const { moves, noonSine } = clocksOf(planet);
  if (noonSine === null) return 'there is no star';
  if (!moves) return 'the star never moves';
  if (noonSine <= 2 * LOW_STAR) return 'the star never rises high';
  return null;
}

/** Why a world cannot take part in that year, or null. */
export function whyNot(world: OpenWorld, year: number): string | null {
  const why = whyNotOn(world.planet);
  if (why) return why;
  const day = year * DAYS_PER_YEAR;
  const { state } = world;
  const { outcome } = state;
  // A run that somebody lives through ends as well, and only says that they were still alive.
  const isOver = outcome !== null && outcome.kind !== 'alive' && outcome.day <= day;
  if (!isOver && day > state.clock.day + STEP_DAYS) return 'the run ends before that year';
  const people = state.people.filter(
    ({ bornDay, end }) => bornDay <= day && (end === null || end.day > day),
  );
  if (isOver || people.length === 0) return 'nobody lives there in that year';
  return world.hasHeap(year) ? null : 'there is no heap to compare with';
}

/** Heights above the sea, looked up once for each place of a grid. */
class Shore {
  private readonly tiles = new Map<number, Float32Array>();
  private readonly look: (x: number, z: number) => number;

  constructor(look: (x: number, z: number) => number) {
    this.look = look;
  }

  private corner(i: number, k: number): number {
    const [column, row] = [Math.floor(i / SHORE_TILE), Math.floor(k / SHORE_TILE)];
    const key = column * 65_536 + row;
    let tile = this.tiles.get(key);
    if (!tile) this.tiles.set(key, (tile = new Float32Array(SHORE_TILE ** 2).fill(NaN)));
    const at = (k - row * SHORE_TILE) * SHORE_TILE + i - column * SHORE_TILE;
    const known = tile[at]!;
    return Number.isNaN(known) ? (tile[at] = this.look(i * SHORE_STEP, k * SHORE_STEP)) : known;
  }

  aboveSea(x: number, z: number): number {
    const [u, v] = [x / SHORE_STEP, z / SHORE_STEP];
    const [i, k] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - k];
    return (
      (this.corner(i, k) * (1 - a) + this.corner(i + 1, k) * a) * (1 - b) +
      (this.corner(i, k + 1) * (1 - a) + this.corner(i + 1, k + 1) * a) * b
    );
  }
}

/** One world with its town, for as many moments as somebody asks for. */
export class OpenWorld {
  readonly planet: Planet;
  readonly place: Place;
  readonly colony: InstanceType<typeof ShownColony>;
  readonly town = new NotingTown();
  private readonly drawn: (x: number, z: number) => number;
  private readonly shore: Shore | null;
  private readonly around: InstanceType<typeof Surroundings>;

  constructor(planet: Planet, seed: number, years: number, segments: number) {
    this.planet = planet;
    const facts = derivePlanet(planet.parameters);
    const world = buildWorld(planet, segments);
    const terrain = terrainOf(world);
    this.place = { planet, facts, world, terrain, survey: null };
    const { state } = runColony(createExperiment(planet, seed, {}, years));
    this.colony = new ShownColony(this.place, this.town as unknown as Town, state);
    // As for a tool that draws single pictures: whatever has begun is done at once.
    this.colony.isExact = true;
    this.around = new Surroundings(planet, facts, world.look);
    this.drawn = drawnGround(world.mesh, FARTHEST);
    this.shore =
      world.look.sea.kind === 'none'
        ? null
        : new Shore((x, z) => shoreAt(world, terrain, x, z).aboveSea);
  }

  get state(): InstanceType<typeof ShownColony>['state'] {
    return this.colony.state;
  }

  /** Whether the heap is there from which one sees the town today. */
  hasHeap(year: number): boolean {
    if (!this.colony.plan.lookout) return false;
    this.colony.moveTo(year * DAYS_PER_YEAR, 0.5);
    return this.colony.heap > 0.05;
  }

  /** Lets the town stand as it does in the first picture that the lab draws of a moment. */
  private setMoment(day: number, clock: number): void {
    const { colony } = this;
    colony.target = null;
    colony.moveTo(day, clock);
    // As `ColonyView.aim` does it before anybody has seen a home.
    const chosen = colony.chooseTarget(new Set(), (house) => colony.rowOf(house) !== null);
    const house = chosen && colony.plan.placements[chosen.placement]!.structure;
    const row = house === null ? null : colony.rowOf(house);
    colony.target = chosen && row !== null ? { placement: row, slot: chosen.slot } : null;
    colony.appear(true, { walked: 0, seen: false, exact: true, playing: false, calm: false });
  }

  /**
   * The latest hour of the evening at which the star stands `over` radians above the land, as seen
   * from the homes, and no lower than `LOW_STAR`. Null if it is no low star any more by then.
   */
  lowStar(year: number, over = 0.044): { clock: number; sine: number } | null {
    const { planet, facts } = this.place;
    this.setMoment(year * DAYS_PER_YEAR, 0.5);
    const { x, y, z } = this.subjectNow();
    const ground = this.groundOf();
    for (let { evening: clock } = clocksOf(planet); clock > 0.5; clock -= 0.005) {
      const star = starDirection(planet.parameters, facts, clock);
      if (star.y > HIGHEST_LOW) return null;
      const level = Math.hypot(star.x, star.z);
      let land = -1;
      for (let far = 30; far < 9000; far *= 1.05) {
        const top = ground(x + (star.x / level) * far, z + (star.z / level) * far).y;
        land = Math.max(land, (top - y - 2) / far);
      }
      if (Math.atan2(star.y, level) - Math.atan(land) > over) return { clock, sine: star.y };
    }
    return null;
  }

  /** The ground as it is drawn with leveled lots and the heap, or the water over it. */
  private groundOf(): Scene['groundAt'] {
    const { world, terrain } = this.place;
    const { pads } = this.town;
    const { lookout } = this.colony.plan;
    const { heap } = this.colony;
    const { drawn, shore } = this;
    const level = (x: number, z: number): number =>
      Math.sqrt(Math.max(0, world.seaRadius ** 2 - x * x - z * z)) - world.frame.distance;
    const bare = (x: number, z: number): number =>
      (Math.hypot(x, z) < FARTHEST ? drawn(x, z) : openGroundAt(world, terrain, x, z)) +
      padLift(pads, x, z);
    // The shape reaches no farther than this from its edge.
    const heapReach = 180 * heap;
    return (x, z) => {
      const isNearHeap =
        lookout !== null && heap > 0.05 && Math.hypot(x - lookout.x, z - lookout.z) < heapReach;
      const y = isNearHeap ? heightWithHeap(lookout, heap, x, z, bare) : bare(x, z);
      const wet = shore !== null && shore.aboveSea(x, z) < 0;
      return { y: wet ? Math.max(y, level(x, z)) : y, wet };
    };
  }

  /** Everything that stands there now and can hide something. */
  private solidsNow(): Solid[] {
    const { town, place } = this;
    const solids: Solid[] = [];
    const builtOn = new Map<Placement, number>();
    town.placements.forEach((p, row) => {
      if (p.kind !== 'grown' || p.on === undefined || town.growth[row]! < 1) return;
      const house = town.placements[p.on]!;
      const top = p.y + objectModel(p.kind, p.variant).height * p.scale - house.y;
      builtOn.set(house, Math.max(builtOn.get(house) ?? 0, top));
    });
    const add = (p: Placement, share: number, isLit: boolean): void => {
      if (share <= 0 || NO_SOLID.has(p.kind)) return;
      const { width, height, depth, lamps } = objectModel(p.kind, p.variant);
      const high = height * p.scale * Math.min(1, share);
      if (high < (p.kind === 'boulder' ? leastRock(p.x, p.z) : LEAST_HEIGHT)) return;
      const slim = SLIM[p.kind];
      // Its origin need not be its middle.
      const reach = slim ? undefined : extents.get(lamps);
      const [right, ahead] = [0, 2].map((axis) =>
        reach ? ((reach.low[axis]! + reach.high[axis]!) / 2) * p.scale : 0,
      ) as [number, number];
      const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
      solids.push({
        x: p.x + cos * right + sin * ahead,
        y: p.y,
        z: p.z + cos * ahead - sin * right,
        heading: p.heading,
        height: Math.max(high, builtOn.get(p) ?? 0),
        width: slim ?? (reach ? reach.high[0] - reach.low[0] : width) * p.scale,
        depth: slim ?? (reach ? reach.high[2] - reach.low[2] : depth) * p.scale,
        group: p.structure ?? -1,
        kind: kindOf(p.kind),
        lit: isLit,
      });
    };
    town.placements.forEach((p, row) => {
      const planned = this.colony.plan.placements[row];
      if (p.kind === 'landing-ship' && planned && p.y - planned.y > IN_THE_AIR) return;
      add(p, town.growth[row]!, town.isLit(row));
    });
    // Blocks that came up with the soil lie on the heap and around it.
    for (const p of town.moving)
      if (['boulder', 'bench', 'sitter', 'pennant'].includes(p.kind)) add(p, 1, false);
    for (const { x, z, size, heading, deep } of place.world.mesh.blocks) {
      const height = (ROCK_HEIGHT - deep) * size;
      if (height < leastRock(x, z) || Math.hypot(x, z) > ROCKS_WITHIN) continue;
      const y = this.drawn(x, z);
      solids.push({
        ...{ x, y, z, heading, width: size, height, depth: size },
        ...{ kind: 'rock', lit: false, group: -1 },
      });
    }
    return solids;
  }

  /** Middle and reach of the homes that stand, or of the ship while there are none. */
  private subjectNow(): Subject {
    const { town, colony } = this;
    const stands = colony.plan.placements.filter((_, row) => town.growth[row]! >= 1);
    const houses = stands.filter((p) => p.kind === 'house' && !isSite(p));
    const homes = houses.length > 0 ? houses : stands.filter(({ kind }) => kind === 'home-ship');
    if (homes.length === 0) return { ...colony.middle, reach: 0 };
    const mean = (of: (p: Placement) => number): number =>
      homes.reduce((sum, p) => sum + of(p), 0) / homes.length;
    const [x, y, z] = [mean((p) => p.x), mean((p) => p.y), mean((p) => p.z)];
    const far = homes.map((p) => Math.hypot(p.x - x, p.z - z)).sort((a, b) => a - b);
    return { x, y, z, reach: far[Math.ceil(0.8 * far.length) - 1]! };
  }

  /** The way down as `ColonyView.updatePath` lays it, as far as the place to rest depends on it. */
  private pathNow(clock: number): DescentPath | null {
    const { colony, place, around } = this;
    const { world, terrain, facts, planet } = place;
    const among = colony.deserted && !colony.plan.watch;
    const stand = colony.lookout(colony.heap, among);
    if (!stand) return null;
    const home = colony.target && colony.plan.placements[colony.target.placement]!;
    const heading = home ? home.heading : world.front;
    let orbitHeading = heading + 0.5;
    if (facts.star) {
      const star = starDirection(planet.parameters, facts, clock);
      const toStar = Math.atan2(star.x, star.z);
      const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
      const [left, right] = [wrap(toStar - 1.75 - heading), wrap(toStar + 1.75 - heading)];
      orbitHeading = heading + (Math.abs(left) < Math.abs(right) ? left : right);
    }
    const sky = among ? null : around.sky;
    return {
      stand: { ...stand, ...(sky ? { sky } : {}) },
      window: colony.window ?? new Vector3(0, 2, 0),
      ...{ heading, orbitHeading },
      ...{ radius: world.look.radius, airTop: world.look.airTop, floating: world.look.cloudWorld },
      ...(around.rise ? { rise: around.rise } : {}),
      ground: (x, z) => openGroundAt(world, terrain, x, z),
    };
  }

  private restingNow(clock: number): RestingEye | null {
    const path = this.pathNow(clock);
    const s = path && restOn(path, ASPECT);
    if (!path || s === null) return null;
    const { position, target, fieldOfView, shift, clearance, focus, height } = descentPose(
      path,
      s,
      ASPECT,
    );
    return {
      from: position.toArray(),
      to: target.toArray(),
      fov: fieldOfView,
      shift: [shift[0], shift[1]],
      ...{ clearance, focus, height, s },
    };
  }

  /** The people outside during the next minute, who walk on as in a shot with `wait`. */
  private passersNow(): Passer[] {
    const { colony } = this;
    const found: Passer[] = [];
    let steps = 0;
    for (const seconds of WALKED) {
      for (; steps < Math.round(seconds / STEP); steps += 1) colony.walk((steps + 1) * STEP, false);
      for (const { kind, x, y, z } of colony.outside)
        if (kind === 'walker') found.push({ x, y, z });
    }
    return found;
  }

  /** The town in a year of its life and at an hour, from 0 at midnight to 1. */
  sceneAt(year: number, clock: number): TownScene {
    const { planet, facts, world } = this.place;
    if (world.look.cloudWorld || world.look.landless) throw new Error(whyNotOn(planet)!);
    this.setMoment(year * DAYS_PER_YEAR, clock);
    const star = facts.star ? starDirection(planet.parameters, facts, clock) : null;
    const resting = this.restingNow(clock);
    return {
      groundAt: this.groundOf(),
      solids: this.solidsNow(),
      star: star && [star.x, star.y, star.z],
      air: smoothstep(-3.2, -2, Math.log10(Math.max(facts.surfacePressureBar, 1e-9))),
      subject: this.subjectNow(),
      taken: resting ? [{ x: resting.from[0], z: resting.from[2], reach: AROUND_TODAY }] : [],
      today: resting && plainly(resting),
      resting,
      // Last, because the town walks on meanwhile.
      passers: this.passersNow(),
    };
  }
}

const leastRock = (x: number, z: number): number =>
  Math.max(LEAST_ROCK, LEAST_ROCK_SHARE * Math.hypot(x, z));

function kindOf(kind: ObjectKind): Solid['kind'] {
  if (HOMES.has(kind)) return 'home';
  if (kind === 'boulder') return 'rock';
  return kind in STRUCTURE_TYPES || kind === 'staffed-electronics-works' ? 'work' : 'other';
}

/**
 * The same eye with a lens that is not shifted. It looks at the middle between the upper and the lower
 * edge of the picture, and sees as far as both. So walls lean a little that stand upright today.
 */
export function plainly({ from, to, fov, shift }: RestingEye): LabEye {
  const position = new Vector3(...from);
  const ahead = new Vector3(...to).sub(position);
  const far = ahead.length();
  ahead.normalize();
  const right = ahead
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const up = right.clone().cross(ahead);
  const half = Math.tan((fov * Math.PI) / 360);
  // A picture that has moved down shows more of what is above.
  const [low, high] = [-1, 1].map((edge) => Math.atan(half * (2 * shift[1] + edge))) as [
    number,
    number,
  ];
  const target = ahead
    .addScaledVector(up, Math.tan((low + high) / 2))
    .addScaledVector(right, 2 * shift[0] * half * ASPECT)
    .multiplyScalar(far)
    .add(position);
  return { from: [...from], to: target.toArray(), fov: ((high - low) * 180) / Math.PI };
}

/** Opens a world as the lab does with `{ planet: name, seed, years, quality: 'high' }`. */
export function openWorld(
  name: string,
  seed: number,
  years: number,
  segments: number = QUALITIES.high.terrainSegments,
): OpenWorld {
  return new OpenWorld(planetByName(name), seed, years, segments);
}
