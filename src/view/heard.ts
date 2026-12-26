/**
 * Writes down what there is to hear at one moment of the picture, for `src/sound/`.
 *
 * The same numbers that turn rotors, light windows, and send waves to the shore say here what runs,
 * who is awake, and when the next wave breaks. So whatever is heard is also what is seen.
 */

import type { ColonyState } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { airSoundOf } from '../sound/air.ts';
import type {
  Breaker,
  Ear,
  Happening,
  Machine,
  Moment,
  Room,
  SoundWorld,
  Spot,
} from '../sound/moment.ts';
import { VOICES } from '../sound/town.ts';
import { dropsOf } from '../sound/water.ts';
import { inFrame } from './aloft.ts';
import { MAX_LAMPS } from './objects/model.ts';
import type { Rotor } from './rotors.ts';
import { seaScale, seaState, surfPeriod, type SeaScale, type SeaState } from './sea.ts';
import { footprint, type Placement } from './settlement.ts';
import { coastAt, surfOf, tallOf } from './shore.ts';
import type { SignRecord } from './signs.ts';
import type { Terrain } from './terrain.ts';
import { atWork, awakeAtHome, statusAt, type Stay } from './windows.ts';
import { groundAt, type WorldData } from './world.ts';

/** What stands and moves in a town at one moment. */
export interface TownNow {
  state: ColonyState;
  placements: readonly Placement[];
  day: number;
  /** Hour as a share of the day, or null where people keep shifts. */
  hour: number | null;
  stays: readonly Stay[];
  signs: SignRecord;
  /** Lamps of every placement, `MAX_LAMPS` each. */
  lights: Float32Array;
  rotors: readonly Rotor[];
  /** Whether anybody is left. */
  populated: boolean;
  /** Seconds that people have walked, and with them the rotors. */
  walked: number;
  /** How far doors stand open, by the row of their building. */
  doors: ReadonlyMap<number, { share?: number }>;
  /** Whether something stands there already, and still. */
  stands: (placement: Placement) => boolean;
}

export interface Hearer {
  town: TownNow | null;
  eye: Spot;
  /** Direction in which it looks, as for headings. */
  facing: number;
  /** Optical depth of the storm overhead. */
  storm: number;
  seaSeconds: number;
  playing: boolean;
}

/** Days for which something that happened can still be heard of. Years pass faster than sound. */
const RECENT_DAYS = 45;
/** Places on the shore that are heard one by one, and how far away the last of them may be. */
const MOST_BREAKERS = 4;
const SHORE_METERS = 700;
/** Height of a window above the floor, and how far a house reaches in front of its middle. */
const WINDOW = { up: 2, ahead: 5 };

const HEARD: Partial<Record<ColonyState['log'][number]['kind'], Happening['kind']>> = {
  quake: 'quake',
  impact: 'impact',
  'ship-arrived': 'landing',
  fire: 'alarm',
};

const isVoice = (kind: Placement['kind']): kind is Machine['kind'] => kind in VOICES;

/** One world, and what it says to ears. It keeps what does not change. */
export class Hearing {
  private readonly facts: PlanetFacts;
  private readonly world: WorldData;
  private readonly terrain: Terrain;
  private readonly sounds: SoundWorld;
  private readonly sea: { scale: SeaScale; period: number; calm: SeaState } | null;
  private state: { storm: number; state: SeaState } | null = null;
  private shore: Spot[] | null = null;
  private lit: { signs: SignRecord; day: number; levels: Map<number, number> } | null = null;

  constructor(facts: PlanetFacts, world: WorldData, terrain: Terrain) {
    this.facts = facts;
    this.world = world;
    this.terrain = terrain;
    this.sounds = soundWorldOf(facts, world);
    const scale = world.sea && seaScale(world.sea);
    this.sea = scale && {
      scale,
      period: surfPeriod(scale),
      calm: seaState(world.sea!, scale, 0),
    };
  }

  /** What the ear hears there now. */
  at(hearer: Hearer): Moment {
    const { town, playing } = hearer;
    const ear = this.earAt(hearer);
    const storm = clamp(hearer.storm / Math.max(this.facts.stormOpticalDepth, 0.1), 0, 1.25);
    const sea = this.seaIn(hearer.storm);
    const runs = town ? this.machinesOf(town) : [];
    const houses = town?.placements.filter(({ kind }) => kind === 'house') ?? [];
    return {
      world: this.sounds,
      ear,
      hour: town?.hour ?? null,
      playing,
      storm,
      atWork: town !== null && town.populated && atWork(town.hour),
      machines: runs,
      rooms: town ? roomsOf(town) : [],
      breakers: sea && this.world.lay ? this.breakersNear(ear, sea, hearer.seaSeconds) : [],
      swell: sea && {
        heightMeters: sea.heightMeters,
        period: this.sea!.period,
        whitecaps: sea.whitecaps,
      },
      doors: town ? doorsOf(town) : [],
      bell: town?.populated && houses.length > 0 ? middleOf(houses) : null,
      happened: town ? this.happenedOf(town) : [],
    };
  }

  private earAt({ eye, facing, town }: Hearer): Ear {
    const { x, y, z } = eye;
    const { look } = this.world;
    let ground = 0;
    if (look.cloudWorld || look.landless) {
      // Nothing is below a floating town. What counts is the deck under the eye.
      let nearest = 40;
      for (const p of town?.placements ?? []) {
        const away = Math.hypot(p.x - x, p.z - z);
        if (away >= nearest || p.y > y) continue;
        nearest = away;
        ground = p.y;
      }
    } else if (Math.hypot(x, z) < 4_000 && y < 4_000)
      ground = groundAt(this.world, this.terrain, x, z);
    const height = Math.max(0, y - ground);
    // The picture draws air lower than it is, so the ear leaves it where the eye does.
    const share = Math.exp(-Math.max(0, y) / look.gas.scaleHeight);
    return { x, y, z, facing, height, airShare: share < 0.003 ? 0 : share };
  }

  private seaIn(storm: number): SeaState | null {
    if (!this.sea || !this.world.sea) return null;
    const near = Math.round(storm * 20) / 20;
    if (this.state?.storm !== near)
      this.state = {
        storm: near,
        state: near === 0 ? this.sea.calm : seaState(this.world.sea, this.sea.scale, near),
      };
    return this.state.state;
  }

  private machinesOf(town: TownNow): Machine[] {
    const { state, placements, day, signs, populated, walked, stands } = town;
    if (this.lit?.signs !== signs || this.lit.day !== day)
      this.lit = { signs, day, levels: signs.lit(day) };
    const { levels } = this.lit;
    const { lifeSupport, whole } = signs.power(day);
    const rotors = new Map(town.rotors.map((rotor) => [rotor.row, rotor]));
    const machines: Machine[] = [];
    placements.forEach((placement, row) => {
      const { kind, structure, variant, scale, x, y, z } = placement;
      if (structure === null || !isVoice(kind) || !stands(placement)) return;
      const works = populated && statusAt(state.structures[structure]!, day) === 'working';
      const { width, depth } = footprint(kind, variant);
      const rotor = rotors.get(row);
      machines.push({
        kind,
        x,
        y,
        z,
        radius: ((width + depth) / 4) * scale,
        // Power stations run whatever the others lack. The rest gets what it is served.
        runs: works
          ? (levels.get(row) ?? (kind === 'house' ? lifeSupport : Math.max(whole, 0.2)))
          : 0,
        ...(rotor && { speed: rotor.speed, turns: rotor.offset + rotor.speed * walked }),
      });
    });
    return machines;
  }

  private happenedOf({ state, day, placements }: TownNow): Happening[] {
    const found: Happening[] = [];
    for (let i = state.log.length - 1; i >= 0; i -= 1) {
      const { id, day: at, kind, weight, structures } = state.log[i]!;
      if (at > day) continue;
      if (at < day - RECENT_DAYS) break;
      const heard = HEARD[kind];
      if (!heard || (heard !== 'landing' && weight < 1)) continue;
      const place = placements.find((p) =>
        heard === 'landing' ? p.kind === 'landing-ship' : p.structure === structures[0],
      );
      found.push({
        id,
        kind: heard,
        force: weight / 3,
        at: place ? { x: place.x, y: place.y, z: place.z } : null,
      });
    }
    return found.reverse();
  }

  /** Every place of the map where the waves of a calm day break. */
  private shoreOf(): Spot[] {
    const { lay, sea } = this.world;
    if (!lay || !sea || !this.sea) return [];
    const { heightMeters, lengthMeters } = this.sea.calm;
    const surf = surfOf(
      { gravity: sea.gravity, period: this.sea.period },
      heightMeters,
      lengthMeters,
      heightMeters * lengthMeters,
      lay,
    );
    const breaks = -Math.max(0.15, surf.train[3]);
    const step = Math.max(6, (2 * lay.half) / lay.size);
    const found: Spot[] = [];
    const reach = lay.half * 0.78;
    for (let z = -reach; z <= reach; z += step)
      for (let x = -reach; x <= reach; x += step) {
        const here = coastAt(lay, x, z);
        if (!here || here.reach < 0.25 || here.sea > breaks) continue;
        const [right, ahead] = [coastAt(lay, x + step, z), coastAt(lay, x, z + step)];
        const [left, behind] = [coastAt(lay, x - step, z), coastAt(lay, x, z - step)];
        if ([right, ahead, left, behind].some((one) => one && one.sea > breaks))
          found.push({ x, y: 0, z });
      }
    // The sea lies lower than the town.
    const [down] = found.map(({ x, z }) => groundAt(this.world, this.terrain, x, z));
    return found.map((spot) => ({ ...spot, y: down ?? 0 }));
  }

  /** A few places on the shore near the ear, not too close to each other, and their next waves. */
  private breakersNear(ear: Ear, state: SeaState, seaSeconds: number): Breaker[] {
    const { lay, sea } = this.world;
    this.shore ??= this.shoreOf();
    const away = (one: Spot): number => Math.hypot(one.x - ear.x, one.y - ear.y, one.z - ear.z);
    const near = this.shore
      .map((spot) => ({ spot, meters: away(spot) }))
      .filter(({ meters }) => meters < SHORE_METERS)
      .sort((a, b) => a.meters - b.meters);
    const chosen: Spot[] = [];
    for (const { spot, meters } of near) {
      if (chosen.length >= MOST_BREAKERS) break;
      const apart = Math.max(25, meters * 0.6);
      if (chosen.every((one) => Math.hypot(one.x - spot.x, one.z - spot.z) > apart))
        chosen.push(spot);
    }
    const { period } = this.sea!;
    const surf = surfOf(
      { gravity: sea!.gravity, period },
      state.heightMeters,
      state.lengthMeters,
      this.sea!.calm.heightMeters * this.sea!.calm.lengthMeters,
      lay!,
    );
    return chosen.map((spot) => {
      const { arrival, reach } = coastAt(lay!, spot.x, spot.z)!;
      const wave = Math.ceil(seaSeconds / period - arrival);
      return {
        ...spot,
        wave,
        inSeconds: (wave + arrival) * period - seaSeconds,
        heightMeters: state.heightMeters * reach * tallOf(wave, spot.x, spot.z, surf),
        period,
      };
    });
  }
}

function soundWorldOf(facts: PlanetFacts, world: WorldData): SoundWorld {
  const { site, gravity, highWind } = facts;
  const { footing, wind } = world.surface;
  const { look, sea } = world;
  // Clouds of a floating town hold vapor too.
  const air = airSoundOf(facts, footing.liquid === 'water' ? 1 : 0);
  const drops = look.stormFog > 0 ? dropsOf(footing, gravity, site.airDensity) : null;
  return {
    air,
    gravity,
    windMetersPerSecond: site.windMetersPerSecond,
    wind,
    windReach: look.cloudWorld || look.landless ? 0 : footing.windReach,
    snow: footing.snow,
    rain: drops && { share: 1, drops },
    seaDensity: sea?.liquid.densityKilogramsPerCubicMeter ?? null,
    highWind:
      highWind.kilometers > 0
        ? { metersPerSecond: highWind.metersPerSecond, airDensity: highWind.airDensity }
        : null,
    footing: look.cloudWorld ? 'air' : look.landless ? 'sea' : 'ground',
  };
}

function middleOf(places: readonly Placement[]): Spot {
  const sum = { x: 0, y: 0, z: 0 };
  for (const { x, y, z } of places) {
    sum.x += x / places.length;
    sum.y += y / places.length;
    sum.z += z / places.length;
  }
  return { ...sum, y: sum.y + 4 };
}

/** Homes with a lit window, and who is awake in them. */
function roomsOf({ placements, stays, lights, day, hour }: TownNow): Room[] {
  const awake = new Map<number, number>();
  for (const stay of stays)
    if (stay.from <= day && day < stay.to && awakeAtHome(stay, hour))
      awake.set(stay.house, (awake.get(stay.house) ?? 0) + 1);
  const rooms: Room[] = [];
  placements.forEach(({ kind, structure, x, y, z, heading }, row) => {
    if (kind !== 'house' || structure === null || !(lights[row * MAX_LAMPS]! > 0)) return;
    const people = awake.get(structure) ?? 0;
    if (people === 0) return;
    const glass = inFrame(heading, 0, WINDOW.ahead);
    rooms.push({ key: structure, people, x: x + glass.x, y: y + WINDOW.up, z: z + glass.z });
  });
  return rooms;
}

const doorsOf = ({ placements, doors }: TownNow): (Spot & { key: number; open: number })[] =>
  [...doors].map(([row, { share = 0 }]) => {
    const { x, y, z } = placements[row]!;
    return { key: row, open: share, x, y: y + 1, z };
  });
