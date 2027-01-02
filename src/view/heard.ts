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
  Passer,
  Room,
  SoundWorld,
  Spot,
} from '../sound/moment.ts';
import { VOICES } from '../sound/town.ts';
import { dropsOf } from '../sound/water.ts';
import { gustiness } from '../sound/wind.ts';
import { inFrame } from './aloft.ts';
import { MAX_LAMPS } from './objects/model.ts';
import type { Movement } from './objects/motions.ts';
import type { Rotor } from './rotors.ts';
import { seaScale, seaState, surfPeriod, type SeaScale, type SeaState } from './sea.ts';
import { footprint, isSite, type Placement } from './settlement.ts';
import { coastAt, surfOf, tallOf } from './shore.ts';
import type { SignRecord } from './signs.ts';
import type { Terrain } from './terrain.ts';
import type { Outsider } from './traffic.ts';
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
  doors: ReadonlyMap<number, Movement>;
  /** Everybody who is outside. Tools leave it out, where nobody is. */
  outside?: readonly Outsider[];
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
  /** Millimeters of rain that fall in an hour. Without it, a storm rains all the time. */
  rains?: number;
  seaSeconds: number;
  playing: boolean;
}

/** Days for which something that happened can still be heard of. Years pass faster than sound. */
const RECENT_DAYS = 45;
/** Places on the shore that are heard one by one, and how far away the last of them may be. */
const MOST_BREAKERS = 4;
const SHORE_METERS = 700;
/** Looks at a moment after which machines are counted again while years pass. */
const RECOUNTS = 5;
/** Meters that an ear moves until it hears other places of the shore. */
const MOVED = 4;
/** Height of a window above the floor, and how far a house reaches in front of its middle. */
const WINDOW = { up: 2, ahead: 5 };

const HEARD: Partial<Record<ColonyState['log'][number]['kind'], Happening['kind']>> = {
  quake: 'quake',
  impact: 'impact',
  'ship-arrived': 'landing',
  fire: 'alarm',
};

const isVoice = (kind: Placement['kind']): kind is Machine['kind'] => kind in VOICES;

/** What a town gives to hear on one day. */
interface Counted extends Pick<Moment, 'machines' | 'rooms' | 'bell' | 'happened'> {
  /** The lamps are lit anew for each day and hour, so they tell whether anything has changed. */
  lights: Float32Array;
  day: number;
  populated: boolean;
  /** Looks since then. */
  asked: number;
}
const NOTHING = { machines: [], rooms: [], bell: null, happened: [] };

/** Rain in millimeters an hour that sounds as loud as rain can (estimate). */
const LOUDEST_RAIN = 25;

/** One world, and what it says to ears. It keeps what does not change. */
export class Hearing {
  private readonly facts: PlanetFacts;
  private readonly world: WorldData;
  private readonly terrain: Terrain;
  private readonly sounds: SoundWorld;
  private readonly sea: { scale: SeaScale; period: number; calm: SeaState } | null;
  private state: { storm: number; state: SeaState } | null = null;
  private shore: Spot[] | null = null;
  /** The search for the shore, until all of it is found. */
  private search: Generator<void, Spot[]> | null = null;
  private readonly rowsPerLook: number;
  private counted: Counted | null = null;
  /** Places on the shore that were heard last, and where the ear was then. */
  private chosen: { x: number; z: number; spots: readonly Spot[] } | null = null;

  /**
   * Looking through the whole map for its shore takes up to 90 ms on a busy machine. With
   * `rowsPerLook`, each look goes through only so many rows, and the surf is heard once all are done.
   */
  constructor(
    facts: PlanetFacts,
    world: WorldData,
    terrain: Terrain,
    rowsPerLook = Number.POSITIVE_INFINITY,
  ) {
    this.rowsPerLook = rowsPerLook;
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
    const { machines, rooms, bell, happened } = town ? this.countIn(town, playing) : NOTHING;
    const { rain } = this.sounds;
    const share = clamp((hearer.rains ?? LOUDEST_RAIN) / LOUDEST_RAIN, 0, 1);
    return {
      world: rain ? { ...this.sounds, rain: { ...rain, share } } : this.sounds,
      ear,
      hour: town?.hour ?? null,
      playing,
      storm,
      walked: town?.walked ?? 0,
      atWork: town !== null && town.populated && atWork(town.hour),
      machines,
      rooms,
      breakers: sea && this.world.lay ? this.breakersNear(ear, sea, hearer.seaSeconds) : [],
      swell: sea && {
        heightMeters: sea.heightMeters,
        period: this.sea!.period,
        whitecaps: sea.whitecaps,
      },
      doors: town ? doorsOf(town) : [],
      outside: town && !playing ? passersOf(town) : [],
      bell,
      happened,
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
        // Decks hang above each other, and the one right below the feet counts.
        const away = Math.hypot(p.x - x, p.y - y, p.z - z);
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

  /**
   * Counts what stands, runs, and has happened. While a day and its hour stand still, nothing of it
   * changes. Years pass so fast that nobody hears whether a machine stops half a second later.
   */
  private countIn(town: TownNow, playing: boolean): Counted {
    const { lights, day, populated } = town;
    const known = this.counted;
    if (known?.lights === lights && known.populated === populated) return known;
    if (known && playing && (known.asked += 1) < RECOUNTS) return known;
    // Years may pass between two counts. Whatever happened in them is still news.
    const since = Math.min(day, playing && known ? known.day : Infinity) - RECENT_DAYS;
    const homes = town.placements.filter((p) => p.kind === 'house' && !isSite(p));
    // Before there are houses, people live in their ship, and it has a bell too.
    const houses =
      homes.length > 0 ? homes : town.placements.filter(({ kind }) => kind === 'home-ship');
    this.counted = {
      lights,
      day,
      populated,
      asked: 0,
      machines: this.count(town),
      rooms: roomsOf(town),
      bell: populated && houses.length > 0 ? middleOf(houses) : null,
      happened: happenedIn(town, since),
    };
    return this.counted;
  }

  private count({ state, placements, day, signs, populated, stands, ...town }: TownNow): Machine[] {
    const levels = signs.lit(day);
    const { lifeSupport, whole } = signs.power(day);
    const rotors = new Map(town.rotors.map((rotor) => [rotor.row, rotor]));
    const machines: Machine[] = [];
    placements.forEach((placement, row) => {
      const { kind, structure, variant, scale, x, y, z } = placement;
      if (structure === null || !isVoice(kind) || !stands(placement)) return;
      const works = populated && statusAt(state.structures[structure]!, day) === 'working';
      const { width, depth } = footprint(kind, variant);
      // Power stations run whatever the others lack. The rest gets what it is served.
      const served = levels.get(row) ?? (kind === 'house' ? lifeSupport : Math.max(whole, 0.2));
      const { speed, offset } = rotors.get(row) ?? {};
      machines.push({
        kind,
        x,
        y,
        z,
        radius: ((width + depth) / 4) * scale,
        runs: works ? served : 0,
        ...(speed !== undefined && offset !== undefined && { speed, offset }),
      });
    });
    return machines;
  }

  /** Every place of the map where the waves of a calm day break. */
  private *shoreOf(): Generator<void, Spot[]> {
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
    for (let z = -reach; z <= reach; z += step) {
      yield;
      for (let x = -reach; x <= reach; x += step) {
        const here = coastAt(lay, x, z);
        if (!here || here.reach < 0.25 || here.sea > breaks) continue;
        const [right, ahead] = [coastAt(lay, x + step, z), coastAt(lay, x, z + step)];
        const [left, behind] = [coastAt(lay, x - step, z), coastAt(lay, x, z - step)];
        if ([right, ahead, left, behind].some((one) => one && one.sea > breaks))
          found.push({ x, y: 0, z });
      }
    }
    // The sea lies lower than the town.
    const [first] = found;
    const down = first ? groundAt(this.world, this.terrain, first.x, first.z) : 0;
    return found.map((spot) => ({ ...spot, y: down }));
  }

  /** The whole shore, or null while rows of the map are left. */
  private shoreSoFar(): readonly Spot[] | null {
    this.search ??= this.shoreOf();
    for (let row = 0; !this.shore && row < this.rowsPerLook; row += 1) {
      const { done, value } = this.search.next();
      if (done) this.shore = value;
    }
    return this.shore;
  }

  /** A few places on the shore near the ear, not too close to each other. */
  private spotsNear(ear: Ear): readonly Spot[] {
    const last = this.chosen;
    if (last && Math.hypot(last.x - ear.x, last.z - ear.z) < MOVED) return last.spots;
    const shore = this.shoreSoFar();
    if (!shore) return [];
    const near = shore
      .map((spot) => ({ spot, meters: Math.hypot(spot.x - ear.x, spot.z - ear.z) }))
      .filter(({ meters }) => meters < SHORE_METERS)
      .sort((a, b) => a.meters - b.meters);
    const spots: Spot[] = [];
    for (const { spot, meters } of near) {
      if (spots.length >= MOST_BREAKERS) break;
      const apart = Math.max(25, meters * 0.6);
      if (spots.every((one) => Math.hypot(one.x - spot.x, one.z - spot.z) > apart))
        spots.push(spot);
    }
    this.chosen = { x: ear.x, z: ear.z, spots };
    return spots;
  }

  /** The next wave at each of those places. */
  private breakersNear(ear: Ear, state: SeaState, seaSeconds: number): Breaker[] {
    const { lay, sea } = this.world;
    const { period } = this.sea!;
    const surf = surfOf(
      { gravity: sea!.gravity, period },
      state.heightMeters,
      state.lengthMeters,
      this.sea!.calm.heightMeters * this.sea!.calm.lengthMeters,
      lay!,
    );
    return this.spotsNear(ear).map((spot) => {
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
    gusty: gustiness(site.temperatureSwingKelvin),
    windReach: look.cloudWorld || look.landless ? 0 : footing.windReach,
    snow: footing.snow,
    rain: drops && { share: 1, drops },
    seaDensity: sea?.liquid.densityKilogramsPerCubicMeter ?? null,
    highWind:
      highWind.kilometers > 0
        ? { metersPerSecond: highWind.metersPerSecond, airDensity: highWind.airDensity }
        : null,
    suit: site.suit,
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

/** People whom the picture shows outside. Somebody at a place stands there, and others walk. */
const passersOf = ({ outside = [] }: TownNow): Passer[] =>
  outside.flatMap(({ kind, person, x, y, z, there }) =>
    kind === 'walker' && person >= 0 ? [{ key: person, x, y: y + 1.5, z, walks: !there }] : [],
  );

const doorsOf = ({ placements, doors }: TownNow): (Spot & { key: number; open: number })[] =>
  [...doors].map(([row, moved]) => {
    const { structure, x, y, z } = placements[row]!;
    return { key: structure ?? -1 - row, open: 'share' in moved ? moved.share : 0, x, y: y + 1, z };
  });

/** Entries of the log between two days that somebody could have heard. */
function happenedIn({ state, day, placements }: TownNow, since: number): Happening[] {
  return state.log.flatMap(({ id, day: at, kind, weight, structures }) => {
    const heard = HEARD[kind];
    if (!heard || at > day || at < since || (heard !== 'landing' && weight < 1)) return [];
    const place = placements.find((p) =>
      heard === 'landing' ? p.kind === 'landing-ship' : p.structure === structures[0],
    );
    return {
      id,
      kind: heard,
      force: weight / 3,
      at: place ? { x: place.x, y: place.y, z: place.z } : null,
    };
  });
}
