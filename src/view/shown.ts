/** One colony in the picture: what has risen, who is at home, and how it has aged. */

import { celsiusAtHome } from '../../objects/src/body/life/temper.ts';
import { type BodyWorld, tiredness } from '../../objects/src/body/traits.ts';
import { grownId, grownOn, grownWorld } from '../../objects/src/homes/grown.ts';
import { type Guest, Indoors } from './indoors.ts';
import { Vector3, Vector4 } from 'three';
import { smoothstep } from '../core/math.ts';
import { stonesOf, type Stone } from '../core/colony/stones.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { companyOf, lifeAtHome, placeFor, poseOf, skinOf } from './household.ts';
import { fitPattern } from './look.ts';
import { standAmong } from './graves.ts';
import type { Answering, Asked } from './asking.ts';
import { ErrandRecord } from './errands.ts';
import { benchOn, feelLikeSitting, isEvening, pennantAt, sittersOn, type Sitter } from './bench.ts';
import { heapAt, heapGrowth, standOn, stonesOn, type Stand } from './lookout.ts';
import { MarkRecord } from './marks.ts';
import { NeglectRecord, neglectAfter, packNeglect, type Beds } from './neglect.ts';
import { objectModel } from './objects/catalog.ts';
import { meshesArrived } from './objects/library.ts';
import { MAX_LAMPS } from './objects/model.ts';
import { figureOf, RESIDENTS } from './objects/people.ts';
import { rotorOf, turned, type Rotor } from './rotors.ts';
import { builtFor, planHome } from '../../objects/src/homes/plan.ts';
import { homeId } from '../../objects/src/homes/versions.ts';
import { GROWN_IDS, HOME_IDS } from './objects/catalog.ts';
import {
  HOMES,
  footprint,
  planSettlement,
  rackStep,
  ROOM,
  type Placement,
  type SettlementPlan,
} from './settlement.ts';
import { giantBearing, starDirection } from './sky.ts';
import {
  bankOf,
  driftAfter,
  padLift,
  rainOf,
  settlingOf,
  stoneInWind,
  treadOf,
  type Pad,
} from './settling.ts';
import { SignRecord, outdoorsOn } from './signs.ts';
import { directionFromSite, type Terrain } from './terrain.ts';
import type { TargetWindow, Town } from './town.ts';
import { Traffic, type Outsider } from './traffic.ts';
import { WarmthRecord } from './warmth.ts';
import { drawnGround } from './near-ground.ts';
import { NearStones } from './near-stones.ts';
import { FARTHEST_BLOCK } from './scree.ts';
import { Places } from './places.ts';
import { stretchesOf, waysOf } from './ways.ts';
import { assignWindows, atWork, statusAt, windowLights, type Stay } from './windows.ts';
import { groundAt, shoreAt, type WorldData } from './world.ts';

/** Days that a new structure takes to rise in the picture. */
const RISE_DAYS = 40;
/** Hour at which the last light stands beside the town, as a share of the day. */
const EVENING = 0.77;
/** Least time between two plans for the people outside, in seconds. */
const PLAN_SECONDS = 0.25;
/** A longer step on the line of years is a jump, and puts everybody somewhere else at once, in days. */
const JUMP_DAYS = 100;
/** When more days than this pass from plan to plan, nobody can follow a single errand. */
const FAST_DAYS = 15;
/** How far from the target window people are drawn in their rooms, in meters. */
const SIGHT = 100;
/** Within this distance, families are drawn together, in meters. */
const COMPANY_SIGHT = 45;
/** Score for ending at the home of the last people alive, once nobody is left. */
const STORY = 10;
/** Days before the end after which a last resident counts only about a third as much. */
const STORY_DAYS = 500;
/** Share of the ground under frost below which nobody would see where it is gone. */
const LEAST_FROST = 0.02;
/** Days that a ship stands on its pad, days that it takes to come down or leave, and how high it goes. */
const SHIP_STAY = 420;
const SHIP_DAYS = 25;
const SHIP_TOP = 2600;

/** Days after which the ground around things is shaped anew. */
const SETTLING_DAYS = 90;

/** Height of a roof over the ground of its house, in meters. */
const ROOF = 4;
/** Children get smaller stones. */
function sizeOfStone({ bornDay, end }: Person): number {
  const ageYears = ((end?.day ?? bornDay) - bornDay) / DAYS_PER_YEAR;
  return 0.55 + 0.45 * smoothstep(2, 16, ageYears);
}

/** The planet that a colony stands on, as the picture knows it. */
export interface Place {
  planet: Planet;
  facts: PlanetFacts;
  world: WorldData;
  terrain: Terrain;
}

/** Height of what people leave of a building that they take apart, in meters. */
const FLOOR_HEIGHT = 1;

const placeOf = ({
  x,
  y,
  z,
  heading,
}: Placement): Pick<Placement, 'x' | 'y' | 'z' | 'heading'> => ({
  x,
  y,
  z,
  heading,
});

/** How a visitor sees the people outside just now. */
export interface Watch {
  /** Seconds for which the people outside have been walking. */
  walked: number;
  /** Whether they are seen and walk. Nobody notices if they stand somewhere else otherwise. */
  seen: boolean;
  /** Whether the years are passing. */
  playing: boolean;
}

/** Something that stands in a lit or dark room. */
interface Inside {
  guest?: { id: number; at: readonly [number, number, number]; heading: number };
  key: string;
  /** Row of the house. */
  house: number;
  placement: Placement;
}

/** A smaller stone gathers no sand that one could see, in meters. */
const GATHERS = 0.25;
/** The mesh of the ground is exact this far from the town, in meters. Stones farther out lie on its triangles. */
const EXACT_WITHIN = 240;

export class ShownColony {
  readonly state: ColonyState;
  readonly plan: SettlementPlan;
  /** The window that the descent ends at. */
  target: TargetWindow | null = null;
  /** Homes with a lit front window at this moment. */
  litHomes = 0;
  private readonly place: Place;
  readonly town: Town;
  private stays: Stay[];
  /** The last day on which it is known who lives where. */
  private readonly lastDay: number;
  /** Someone whose window the eye stays at for as long as they live, wherever they move. */
  private followed: number | null = null;
  private readonly neglect: NeglectRecord;
  private readonly marks: MarkRecord;
  private readonly signs: SignRecord;
  /** Null where no air lies frozen on the ground. */
  private readonly warmth: WarmthRecord | null;
  /** Days on which a ship came down. */
  private readonly landings: number[];
  private readonly stones: readonly Stone[];
  private readonly errands: ErrandRecord;
  private readonly traffic: Traffic;
  /** Everybody outside as last drawn, and what they are out for. */
  outside: readonly Outsider[] = [];
  /** What the figures outside were last fitted to. */
  private watched = { closeUp: false, playing: false };
  private walkedTo = 0;
  private planned: { key: string; day: number; seconds: number } | null = null;
  /** Things that a tool looks at. They stand on the ground. */
  beside: readonly Omit<Placement, 'y'>[] = [];
  private readonly indoors = new Indoors();
  private rotors: Rotor[] = [];
  /** Who comes to the bench on the heap in these evenings. */
  private sitters: Sitter[] = [];
  /** Those who sit there just now, as last drawn. */
  private seated: Placement[] = [];
  /** Where the wind comes from, as an angle around y. */
  private readonly windward: number;
  /** Size of the heap of soil on any day. */
  private readonly growth: (day: number) => number;
  private lights: Float32Array = new Float32Array(0);
  private shownKey = '';
  private readonly slopes = new Map<Placement, readonly [number, number]>();
  private pads: readonly Pad[] = [];
  /** Null where no ground is. */
  private readonly nearStones: NearStones | null = null;
  private settledKey = '';
  /** How many meshes had arrived when the foot of something was only a guess, or null. */
  private guessedAt: number | null = null;
  private day = 0;
  private clock = 0.8;
  private lastStand: Stand | null | undefined;

  /** With `growing`, later states of this colony will follow, and nothing may move until then. */
  constructor(place: Place, town: Town, state: ColonyState, growing = false) {
    this.place = place;
    this.town = town;
    this.state = state;
    const { planet, facts, world, terrain } = place;
    const growth = heapGrowth(state, ({ kind, id }) => {
      const { width, depth } = footprint(kind, kind === 'house' ? (HOMES.get(id) ?? id % 6) : id);
      return width * depth;
    });
    this.growth = growing ? (day) => Math.min(growth(day), ROOM.scale) : growth;
    HOMES.clear();
    const about = {
      gravity: facts.gravity,
      outsideBar: facts.site.pressureBar,
      kelvin: facts.site.temperatureKelvin,
      milliSievertPerYear: facts.site.radiationMilliSievertPerYear,
      floats: facts.site.kind === 'floating',
      icy: facts.water === 'ice',
      dry: facts.water === 'scarce',
    };
    const crew = state.people.filter((p) => !p.bornHere && p.homes[0] && p.homes[0].day < 30).length;
    state.structures
      .filter(({ kind }) => kind === 'house')
      .forEach(({ id }, number) => {
        const plan = planHome(about, { number, crew, bornHere: builtFor(id, state.people) ?? 0 });
        const at =
          plan.way === 'crate' ? -1 : HOME_IDS.indexOf(homeId({ ...plan, way: plan.way }, number));
        HOMES.set(id, at < 0 ? number % 6 : 6 + at);
      });
    const evening = facts.star ? starDirection(planet.parameters, facts, EVENING) : null;
    const stones = stonesOf(state);
    this.stones = stones;
    this.plan = planSettlement(
      state.structures,
      (x, z) => {
        const y = groundAt(world, terrain, x, z);
        const lean = Math.max(
          Math.abs(groundAt(world, terrain, x + 14, z) - y),
          Math.abs(groundAt(world, terrain, x, z + 14) - y),
        );
        const { wet, aboveSea } = shoreAt(world, terrain, x, z);
        // People build between the holes, not in them.
        const hollow = [-7, 0, 7].some((step) =>
          terrain.craters.isHollow(directionFromSite(world.frame, x + step, 0, z + step * 0.6)),
        );
        return {
          y,
          steep: lean > 5 || aboveSea < 0.75 || hollow,
          wet,
          aboveSea,
          blocks: () => terrain.blocksAt(directionFromSite(world.frame, x, 0, z)),
        };
      },
      world.look.cloudWorld ? null : fitPattern(world.look.pattern, world.against),
      world.front,
      planet.id,
      {
        glow: evening && Math.atan2(evening.x, evening.z),
        giant: giantBearing(planet.parameters, facts),
        scale: this.growth(state.clock.day),
        stones: stones.map(({ person, day }) => ({
          day,
          size: sizeOfStone(state.people[person]!),
        })),
        growing,
      },
      world.surface.wind + Math.PI,
    );
    for (const p of [...this.plan.placements]) {
      if (p.kind !== 'house' || p.structure === null || p.variant > 5) continue;
      const [first, second] = grownOn(p.structure, state.people, state.clock.day);
      const { x, y, z, heading, scale } = p;
      const at = { kind: 'grown' as const, structure: null, x, y, z, heading, scale };
      const variant = (stage: 1 | 2): number => GROWN_IDS.indexOf(grownId(grownWorld(about), stage, p.variant));
      if (first !== null)
        this.plan.placements.push({ ...at, variant: variant(1), from: first, ...(second !== null && { until: second }) });
      if (second !== null) this.plan.placements.push({ ...at, variant: variant(2), from: second });
    }
    this.windward = world.surface.wind + Math.PI;
    // Its days go on until the next state is there, and people stay at home until then.
    this.lastDay = growing && !state.outcome ? Infinity : state.clock.day;
    this.stays = assignWindows(state.people, this.lastDay);
    this.neglect = new NeglectRecord(state);
    this.marks = new MarkRecord(state);
    this.signs = new SignRecord(state, this.plan.placements);
    this.errands = new ErrandRecord(state, stones);
    this.traffic = new Traffic(this.plan, new Places(this.plan, stones, this.ground), this.ground);
    if (!world.look.cloudWorld) {
      const drawn = drawnGround(world.mesh, FARTHEST_BLOCK);
      for (const block of this.plan.placements)
        if (block.kind === 'boulder' && Math.hypot(block.x, block.z) > EXACT_WITHIN)
          block.y += drawn(block.x, block.z) - groundAt(world, terrain, block.x, block.z);
      this.nearStones = new NearStones({
        heightAt: (x, z) => drawn(x, z) + padLift(this.pads, x, z),
        aboveSea: (x, z) => shoreAt(world, terrain, x, z).aboveSea,
        footing: world.surface.footing,
        blocks: world.mesh.blocks,
        key: planet.id,
      });
      const { placements, paths } = this.plan;
      this.nearStones.avoid(
        placements,
        stretchesOf(waysOf(placements, paths), () => 1),
      );
    }
    this.warmth =
      world.look.cloudWorld || world.look.ground.frost < LEAST_FROST || facts.frostBar <= 0
        ? null
        : new WarmthRecord(state, facts, this.plan.placements, this.neglect, this.signs);
    this.landings = [
      0,
      ...state.log.filter((event) => event.kind === 'ship-arrived').map((event) => event.day),
    ];
  }

  /**
   * Height of the ship above its pad, or null while there is none. A ship stays until
   * its way home opens, and the last one leaves an empty pad.
   */
  private shipHeight(): number | null {
    const landed = this.landings.findLast((day) => day <= this.day + SHIP_DAYS);
    if (landed === undefined) return null;
    const since = this.day - landed;
    if (since > SHIP_STAY + SHIP_DAYS) return null;
    const away = Math.max(0, -since, since - SHIP_STAY) / SHIP_DAYS;
    return away * away * SHIP_TOP;
  }

  private growthOf(placement: Placement): number {
    if (placement.kind === 'landing-ship') return this.shipHeight() === null ? 0 : 1;
    if (placement.structure === null)
      return placement.until !== undefined && this.day >= placement.until
        ? 0
        : placement.from === undefined || placement.from <= 0
          ? 1
          : smoothstep(-2 * RISE_DAYS, -RISE_DAYS, this.day - placement.from);
    const structure = this.state.structures[placement.structure]!;
    let risen =
      structure.builtDay <= 0 ? 1 : smoothstep(-RISE_DAYS, 0, this.day - structure.builtDay);
    // What a platform cuts loose falls into the clouds below it, and nothing of it stays.
    const end = this.marks.endOf(structure.id, this.day);
    if (end?.ending === 'cut loose') risen *= smoothstep(RISE_DAYS, 0, this.day - end.day);
    if (placement.until === undefined) return risen;
    // The wreck is gone before the new walls rise.
    return risen * smoothstep(-RISE_DAYS, -2 * RISE_DAYS, this.day - placement.until);
  }

  /** The house that the descent ends at. */
  get house(): number | null {
    return this.target && this.plan.placements[this.target.placement]!.structure;
  }

  private isTakenApart(structure: number | null): boolean {
    return this.marks.endOf(structure, this.day)?.ending === 'taken apart';
  }

  /** Whether people have taken the house apart that the descent ends at. */
  get hasLostTarget(): boolean {
    return this.isTakenApart(this.house);
  }

  /** The place of a house in the plan, or null if it does not stand there now. */
  rowOf(house: number): number | null {
    if (this.isTakenApart(house)) return null;
    const row = this.plan.placements.findIndex(
      (p) => p.structure === house && p.kind === 'house' && this.growthOf(p) >= 1,
    );
    return row < 0 ? null : row;
  }

  /** Middle of all homes that this colony ever builds. */
  get middle(): Vector3 {
    const homes = this.plan.placements.filter((p) => p.kind === 'house');
    const middle = new Vector3();
    for (const { x, y, z } of homes) middle.add(new Vector3(x, y, z));
    return middle.divideScalar(Math.max(1, homes.length));
  }

  /** Takes over the window and whoever is followed from an earlier state of the same colony. */
  succeed(before: ShownColony): void {
    if (before.followed !== null) this.follow(before.followed);
    const { target, house } = before;
    const row = this.plan.placements.findIndex((p) => p.kind === 'house' && p.structure === house);
    if (target && row >= 0) this.target = { placement: row, slot: target.slot };
  }

  /** Gives someone the front window of every home that they ever live in. */
  follow(person: number | null): void {
    this.followed = person;
    this.stays = assignWindows(this.state.people, this.lastDay, person);
  }

  /** The house of whoever is followed, or the last one that they lived in. */
  get followedHouse(): number | null {
    let house: number | null = null;
    for (const stay of this.stays)
      if (stay.person === this.followed && (house === null || stay.from <= this.day))
        house = stay.house;
    return house;
  }

  /** Middle of the target window in the world, once `appear` has built the town. */
  get window(): Vector3 | null {
    return this.target && this.town.windowPosition(this.target);
  }

  /** The hour, or null where it makes no difference to people. */
  private get hour(): number | null {
    const { planet, facts } = this.place;
    return facts.star && !planet.parameters.tidallyLocked ? this.clock : null;
  }

  /** Moves to a moment and lights the lamps. What can be seen follows with `appear`. */
  moveTo(day: number, clock: number): void {
    const { state, plan } = this;
    this.day = day;
    this.clock = clock;
    const areUpToIt = feelLikeSitting(this.signs.morale(day), outdoorsOn(state, day));
    this.sitters = areUpToIt ? sittersOn(state, day) : [];
    const lights = windowLights({
      placements: plan.placements,
      structures: state.structures,
      stays: this.stays,
      signs: this.signs,
      populated: this.day < this.neglect.endedDay,
      day: this.day,
      clock: this.hour,
    });
    plan.placements.forEach((p, row) => {
      if (this.growthOf(p) < 1) lights.fill(0, row * MAX_LAMPS, (row + 1) * MAX_LAMPS);
    });
    this.litHomes = plan.placements.reduce(
      (sum, p, row) => sum + (p.kind === 'house' && lights[row * MAX_LAMPS]! > 0 ? 1 : 0),
      0,
    );
    this.lights = lights;
  }

  /** Puts everything into the picture. With `closeUp`, people stand in the rooms near the target. */
  appear(closeUp: boolean, watch: Watch): void {
    const { state, plan, lights } = this;
    const inside = closeUp ? this.households() : [];
    const flying = this.shipHeight();
    const wind = this.place.facts.site.windMetersPerSecond;
    this.rotors = [];
    const stores = this.signs.stores(this.day);
    const placements = [
      ...plan.placements.map((p, row) => {
        if (p.kind === 'landing-ship' && flying) return { ...p, y: p.y + flying };
        if (p.kind === 'stores-rack') return { ...p, variant: rackStep(p.variant, stores) };
        if (p.kind === 'electronics-works' && atWork(this.hour) && lights[row * MAX_LAMPS]! > 0)
          return { ...p, kind: 'staffed-electronics-works' as const };
        const rotor = p.kind === 'wind-turbine' ? rotorOf(p, row, state, this.day, wind) : null;
        if (rotor) this.rotors.push(rotor);
        return p;
      }),
      ...inside.map((p) => p.placement),
    ];
    const allLights = new Float32Array(placements.length * MAX_LAMPS);
    allLights.set(lights);
    inside.forEach((p, i) => {
      // Things in a room stand in the light of its house.
      const house = lights.subarray(p.house * MAX_LAMPS, (p.house + 1) * MAX_LAMPS);
      allLights.set(house, (plan.placements.length + i) * MAX_LAMPS);
    });

    // Neglect moves in small steps, so that the settlement is not rebuilt for every day.
    const wear = placements.map((p) => this.wearOf(p));
    const marks = placements.map(({ structure }) => this.marks.at(structure, this.day));
    const beds = this.signs.beds(this.day);
    const hoar = this.warmth?.hoar(this.day);
    const key = [
      placements
        .flatMap(({ kind, variant }) => (kind === 'stores-rack' ? [variant] : []))
        .join('/'),
      ...plan.placements.map((p) => {
        if (p.structure === null && p.from === undefined) return '';
        return `${Math.round(this.growthOf(p) * 20)}`;
      }),
      flying,
      placements.filter(({ kind }) => kind === 'staffed-electronics-works').length,
      ...wear,
      ...marks,
      ...inside.map(
        ({ key, placement }) => `${key}/${placement.variant}/${placement.scale.toFixed(2)}`,
      ),
    ].join();
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.town.setSettlement(
        placements,
        plan.paths,
        (row) => this.growthOf(placements[row]!),
        (row) => wear[row]!,
        (row) => marks[row]!,
      );
    }
    this.letLive(inside, plan.placements.length);
    this.town.setWarmth(this.warmth?.rings(this.day) ?? []);
    this.settleGround();
    // A disease changes the color of leaves and throws no other shadow, so nothing is built anew.
    this.town.setWear(
      placements.map((p, row) =>
        beds.has(row) || hoar?.has(row)
          ? this.wearOf(p, beds.get(row), hoar?.get(row))
          : wear[row]!,
      ),
    );
    this.town.setLights(allLights, this.target);
    this.sendOut(closeUp, watch);
    this.move(watch.walked, true);
  }

  /** Fits the people outside to the day. While years pass, that happens a few times a second. */
  private sendOut(closeUp: boolean, { walked, seen, playing }: Watch): void {
    const { state, plan, planned, target, day, hour } = this;
    this.watched = { closeUp, playing };
    const key = `${playing} ${day} ${hour?.toFixed(3)} ${closeUp && target?.placement} ${this.followed}`;
    const anew =
      !planned ||
      !seen ||
      walked < planned.seconds ||
      (!playing && Math.abs(day - planned.day) > JUMP_DAYS);
    if (planned?.key === key || (!anew && walked - planned.seconds < PLAN_SECONDS)) return;
    // Whoever is drawn in the room that the eye looks into is at home.
    const stayIn = new Set<number>();
    if (this.followed !== null) stayIn.add(this.followed);
    for (const { person } of this.sittersNow) stayIn.add(person);
    if (closeUp && target)
      for (const stay of this.stays)
        if (stay.house === this.house && stay.from <= day && day < stay.to) stayIn.add(stay.person);
    const outings = this.errands.on(day, hour, outdoorsOn(state, day), stayIn);
    this.traffic.plan(
      {
        outings: {
          ...outings,
          // Nobody climbs into a ship that is still in the air.
          errands: outings.errands.filter(
            ({ to }) => !('place' in to && to.place === 'pad') || this.shipHeight() === 0,
          ),
        },
        seconds: walked,
        near: target ? plan.placements[target.placement]! : { x: 0, z: 0 },
        anew,
        fast: playing && planned !== null && Math.abs(day - planned.day) > FAST_DAYS,
        stands: (row) => {
          const { structure, until } = plan.placements[row]!;
          const isThere =
            structure === null || statusAt(state.structures[structure]!, day) === 'working';
          return isThere && (until === undefined || until > day);
        },
      },
      (person) => (day - state.people[person]!.bornDay) / DAYS_PER_YEAR,
    );
    this.planned = { key, day, seconds: walked };
  }

  /** Lets wind, rain, and feet shape the ground around everything that stands. */
  private settleGround(): void {
    const { plan, state, day, place, neglect } = this;
    if (place.world.look.cloudWorld) return;
    const { footing } = place.world.surface;
    // A drift grows over years, so a few steps in each of them are enough.
    const step = Math.floor(day / SETTLING_DAYS);
    const key = [
      step,
      ...plan.placements.map((p) => (this.growthOf(p) >= 0.3 ? 1 : 0)),
      this.deserted,
    ].join('');
    if (key === this.settledKey) return;
    this.settledKey = key;
    const settling = settlingOf(
      plan.placements,
      (row) => {
        const p = plan.placements[row]!;
        const since =
          p.structure === null ? (p.from ?? 0) : state.structures[p.structure]!.builtDay;
        return {
          risen: this.growthOf(p),
          // Rocks have lain there since long before.
          years: p.kind === 'boulder' ? Infinity : (day - since) / DAYS_PER_YEAR,
          neglect: p.kind === 'boulder' ? 0 : neglect.at(p.structure, day).neglect,
          slope: p.structure === null ? [0, 0] : this.slopeAt(p),
        };
      },
      footing,
    );
    const gone = neglectAfter((day - neglect.endedDay) / DAYS_PER_YEAR);
    const { depth, rim } = treadOf(footing);
    const tread = new Vector4(depth, rim, 1 - gone, driftAfter(Infinity, footing));
    this.town.setSettling(settling, rainOf(footing), tread, bankOf(footing));
    this.pads = settling.pads;
    this.guessedAt = settling.isRough ? meshesArrived() : null;
  }

  /** How steeply the open ground rises below a thing along x and z. */
  private slopeAt(p: Placement): readonly [number, number] {
    let slope = this.slopes.get(p);
    if (!slope) {
      const { world, terrain } = this.place;
      const { width, depth } = objectModel(p.kind, p.variant);
      const half = 0.25 * (width + depth) * p.scale;
      const rise = (dx: number, dz: number): number =>
        (groundAt(world, terrain, p.x + dx, p.z + dz) -
          groundAt(world, terrain, p.x - dx, p.z - dz)) /
        (2 * half);
      slope = [rise(half, 0), rise(0, half)];
      this.slopes.set(p, slope);
    }
    return slope;
  }

  /** Looks again at what stands here once more of its meshes have arrived. */
  refine(): void {
    if (this.guessedAt === null || this.guessedAt === meshesArrived()) return;
    this.settledKey = '';
    this.settleGround();
  }

  /** Lays stones around the eye. Does nothing until the eye has gone on by a step. */
  strew({ x, y, z }: Vector3): void {
    if (!this.nearStones) return;
    const near = this.nearStones.around(x, z, y - this.ground(x, z));
    if (!near) return;
    const { footing } = this.place.world.surface;
    this.town.setStones(
      near,
      near.stones
        .filter(({ scale }) => scale > GATHERS)
        .map((stone) => stoneInWind(stone, objectModel(stone.kind, stone.variant), footing)),
    );
  }

  /** Lets people walk on and rotors turn. Returns false if nothing moves. */
  walk(walked: number, shadows: boolean): boolean {
    this.sendOut(this.watched.closeUp, { ...this.watched, walked, seen: true });
    if (this.traffic.isEmpty && this.rotors.length === 0 && !this.plan.lookout) return false;
    this.move(walked, shadows);
    return true;
  }

  private readonly ground = (x: number, z: number): number =>
    groundAt(this.place.world, this.place.terrain, x, z) + padLift(this.pads, x, z);

  /** Size of the heap of soil on the shown day, against its shape. */
  get heap(): number {
    return this.growth(this.day);
  }

  /** Whether everybody is gone. */
  get deserted(): boolean {
    const { outcome } = this.state;
    return outcome !== null && outcome.kind !== 'alive' && outcome.day <= this.day;
  }

  /**
   * Where somebody stands who looks at the town, and what they look at. With `among`, they stand
   * among the stones of the dead, if there are any, and otherwise on the heap.
   */
  lookout(heap = this.heap, among = false): { eye: Vector3; target: Vector3 } | null {
    const { lookout } = this.plan;
    if (!lookout) return null;
    const { eye, target } =
      (among ? this.amongStones(heap) : null) ?? standOn(lookout, heap, this.ground);
    return { eye: new Vector3(...eye), target: new Vector3(...target) };
  }

  /** Nobody sets another stone once all are gone, so the place is looked for only once. */
  private amongStones(heap: number): Stand | null {
    if (this.lastStand === undefined) {
      const { lookout, placements } = this.plan;
      const stands = placements.filter(({ from = 0 }) => from <= this.day);
      const homes = stands
        .filter(({ kind }) => kind === 'house')
        .map(({ x, y, z }) => ({ x, y: y + ROOF, z }));
      const stones = stands.filter(({ kind }) => kind === 'stone');
      this.lastStand = standAmong(stones, homes, lookout!, heap, this.ground);
    }
    return this.lastStand;
  }

  private move(walked: number, shadows: boolean): void {
    this.walkedTo = walked;
    const { lookout } = this.plan;
    this.town.act(
      new Map([
        ...this.traffic.doorsAt(walked),
        ...turned(this.rotors, walked),
        ...this.indoors.at(walked),
      ]),
      shadows,
    );
    this.outside = this.traffic.at(walked);
    const moving: Placement[] = [...this.outside];
    for (const thing of this.beside) moving.push({ ...thing, y: this.ground(thing.x, thing.z) });
    this.seated = [];
    const { heap } = this;
    if (lookout && heap > 0.05) {
      const scenery = { structure: null, variant: 0 };
      moving.push({ ...scenery, ...heapAt(lookout, heap, this.ground), kind: 'spoil-heap' });
      for (const stone of stonesOn(lookout, heap, this.ground))
        moving.push({ ...scenery, ...stone, kind: 'boulder' });
      const { facts } = this.place;
      const isDark = this.hour !== null && this.hour > 0.27 && this.hour < 0.7;
      const isLit = this.sitters.length > 0 && !isDark;
      const neglect = packNeglect(this.neglect.at(null, this.day));
      const bench = benchOn(lookout, heap, this.ground, {
        sitters: this.sittersNow.map(({ look }) => look),
        pennant: pennantAt(facts.site, facts.gravity, walked),
        wind: this.windward,
      });
      this.seated = bench.filter(({ kind }) => kind === 'sitter');
      for (const thing of bench)
        moving.push({ ...thing, dark: thing.kind === 'bench' && !isLit, neglect });
    }
    this.town.setTraffic(moving, shadows);
  }

  /** Whoever sits on the bench at this hour. */
  private get sittersNow(): Sitter[] {
    return isEvening(this.hour) ? this.sitters : [];
  }

  /** Gives everybody outside an errand of the day that is shown, however short ago the last came. */
  settle(): void {
    if (!this.planned) return;
    const { closeUp } = this.watched;
    const walked = this.planned.seconds;
    this.planned.seconds = -Infinity;
    this.sendOut(closeUp, { walked: Math.max(walked, this.walkedTo), seen: true, playing: false });
    if (this.planned.seconds === -Infinity) this.planned.seconds = walked;
    this.move(this.walkedTo, false);
  }

  /** Everything that a visitor can ask about just now, where it is drawn. */
  answering(): Answering[] {
    const { plan, day } = this;
    const things: Answering[] = [];
    const box = ({ kind, variant, scale }: Placement, high?: number): Answering['size'] => {
      const { width, height, depth } = objectModel(kind, variant);
      return [width * scale, high ?? height * scale, depth * scale];
    };
    for (const walker of this.outside) {
      const { person, errand, homeward } = walker;
      if (person < 0) continue;
      const asked = { kind: 'walker', person, errand, homeward } as const;
      things.push({ ...placeOf(walker), asked, size: box(walker) });
    }
    const people = this.sittersNow.map(({ person }) => person);
    this.seated.forEach((sitter, i) => {
      // Whoever is pointed at is named first.
      const all = [people[i]!, ...people.filter((_, k) => k !== i)];
      const asked = { kind: 'sitters', people: all } as const;
      things.push({ ...placeOf(sitter), asked, size: box(sitter) });
    });
    let stones = 0;
    for (const placement of plan.placements) {
      const isStone = placement.kind === 'stone';
      const stone = isStone ? this.stones[(stones += 1) - 1] : undefined;
      const { structure } = placement;
      if ((structure === null && !stone) || this.growthOf(placement) < 1) continue;
      if (placement.until !== undefined && placement.until <= day) continue;
      const asked: Asked =
        structure === null
          ? { kind: 'stone', person: stone!.person }
          : { kind: 'structure', structure };
      const size = box(placement, this.isTakenApart(structure) ? FLOOR_HEIGHT : undefined);
      things.push({ ...placeOf(placement), asked, size });
    }
    return things;
  }

  /** How neglected a thing looks, packed into one number. Rocks and people never do. */
  private wearOf(placement: Placement, beds?: Beds, hoar?: number): number {
    if (placement.kind === 'boulder' || placement.kind === 'person') return 0;
    return packNeglect(this.neglect.at(placement.structure, this.day), beds, hoar);
  }

  /** How much a house has to do with the end of the colony. 0 while people still live here. */
  private storyOf(placement: Placement): number {
    const { neglect, day } = this;
    if (placement.structure === null || day < neglect.endedDay) return 0;
    const last = neglect.lastResidentDay(placement.structure, day);
    const story = last === null ? 0 : STORY * Math.exp((last - neglect.endedDay) / STORY_DAYS);
    // A wreck leans, so its window is a poor place to end.
    return story - 4 * neglect.at(placement.structure, day).wreck;
  }

  /** Stands those who are awake in the rooms around the target window. */
  private letLive(inside: readonly Inside[], first: number): void {
    const { state, plan } = this;
    const { facts } = this.place;
    const sample = state.history.findLast((line) => line.day <= this.day);
    const power = sample ? sample.powerGeneration / Math.max(1, sample.powerDemand) : 1;
    const tired = sample ? tiredness(1, sample.foodDays, 1, 0.5) : 0.2;
    const world: BodyWorld = {
      gravity: facts.gravity,
      airDensity: facts.site.airDensity,
      windSpeed: facts.site.windMetersPerSecond,
      windHeading: this.windward + Math.PI,
      storm: 0,
      footing: 'deck',
    };
    const rooms = new Map<number, Guest[]>();
    inside.forEach(({ guest, house, placement }, i) => {
      if (!guest) return;
      const { id, at, heading } = guest;
      const person = state.people[id]!;
      const guests = rooms.get(house) ?? [];
      rooms.set(house, guests);
      guests.push({
        row: first + i,
        version: placement.variant,
        self: {
          key: id,
          female: person.female,
          ageYears: (this.day - person.bornDay) / DAYS_PER_YEAR,
          bornHere: person.parents !== null,
          yearsHere: (this.day - Math.max(0, person.bornDay)) / DAYS_PER_YEAR,
          health: 1,
          morale: sample?.morale ?? 0.7,
          tired,
          suitKilograms: 0,
        },
        at,
        heading,
        scale: placement.scale,
      });
    });
    this.indoors.settle(
      [...rooms].map(([row, guests]) => ({
        room: {
          seed: plan.placements[row]!.structure ?? row,
          world: { ...world, windHeading: world.windHeading - plan.placements[row]!.heading },
          celsius: celsiusAtHome(power),
          eye: [0, 1.6, 6],
        },
        guests,
      })),
    );
  }

  private households(): Inside[] {
    const { state, plan, target, lights } = this;
    if (!target) return [];
    const center = plan.placements[target.placement]!;
    const homes = new Map<number, { row: number; away: number; stays: Stay[]; last?: Stay }>();
    plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || p.structure === null) return;
      const away = Math.hypot(p.x - center.x, p.z - center.z);
      if (away < SIGHT) homes.set(p.structure, { row, away, stays: [] });
    });
    for (const stay of this.stays) {
      const home = homes.get(stay.house);
      if (!home || this.day < stay.from) continue;
      if (this.day < stay.to) home.stays.push(stay);
      else if (stay.slot === 0 && stay.to > (home.last?.to ?? 0)) home.last = stay;
    }
    const sample = state.history.findLast((line) => line.day <= this.day);
    const found: Inside[] = [];
    // Nobody is in a room and outside at once.
    const outside = new Set(this.traffic.people);
    for (const { person } of this.sittersNow) outside.add(person);
    for (const { row, away, stays, last } of homes.values()) {
      const lit = (stay: Stay): boolean => lights[row * MAX_LAMPS + stay.slot]! > 0;
      const resident = stays.find((stay) => stay.slot === 0);
      const owner = state.people[(resident ?? last)?.person ?? -1];
      if (!owner) continue;
      const home = plan.placements[row]!;
      const life = lifeAtHome(sample, resident !== undefined);
      const awake = stays
        .filter((stay) => lit(stay) && !outside.has(stay.person))
        .map((stay) => stay.person);
      if (!resident || !awake.includes(resident.person)) continue;
      const company = away < COMPANY_SIGHT ? companyOf(state, owner, awake, this.day) : [];
      const { stands } = objectModel(home.kind, home.variant);
      const sin = Math.sin(home.heading);
      const cos = Math.cos(home.heading);
      const taken: number[] = [];
      for (const [i, id] of [owner.id, ...company].entries()) {
        const person = state.people[id]!;
        const ageYears = (this.day - person.bornDay) / DAYS_PER_YEAR;
        if (ageYears < 2) continue;
        const pose = poseOf(
          person,
          {
            first: i === 0,
            company: company.length > 0,
            tasks: stands.map(({ task, low }) => (low ? undefined : task)),
          },
          life,
          ageYears,
        );
        const skin = skinOf(state.people, id);
        const looks = { key: id, skin, female: person.female, ageYears };
        const place = placeFor(RESIDENTS[figureOf(looks, pose).variant]!, stands, taken);
        const stand = stands[place];
        if (!stand) continue;
        taken.push(place);
        const figure = figureOf(looks, pose, stand.seated);
        const [dx, dy, dz] = stand.at;
        found.push({
          key: `person ${id}`,
          house: row,
          guest: { id, at: stand.at, heading: stand.heading },
          placement: {
            kind: 'person',
            variant: figure.variant,
            structure: null,
            x: home.x + cos * dx + sin * dz,
            y: home.y + dy,
            z: home.z - sin * dx + cos * dz,
            heading: home.heading + stand.heading,
            scale: figure.scale,
            host: row,
            dyes: figure.dyes,
          },
        });
      }
    }
    return found;
  }

  /**
   * Picks a lit front window with a free view, so that the eye can come close.
   * Once nobody is left, it prefers a home of the last people alive.
   * `visited` holds the houses that the eye has already been to.
   */
  chooseTarget(
    visited: ReadonlySet<number>,
    suits: (structure: number) => boolean = () => true,
  ): TargetWindow | null {
    const { plan, lights } = this;
    const { planet, facts } = this.place;
    const stands = (row: number): boolean => this.growthOf(plan.placements[row]!) >= 1;
    const star = facts.star
      ? starDirection(planet.parameters, facts, this.clock)
      : new Vector3(0, -1, 0);
    let best: TargetWindow | null = null;
    let bestScore = -Infinity;
    plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || !stands(row) || !suits(p.structure!)) return;
      if (this.isTakenApart(p.structure)) return;
      const lit = (lights[row * MAX_LAMPS] ?? 0) > 0;
      const sin = Math.sin(p.heading);
      const cos = Math.cos(p.heading);
      let blocked = 0;
      for (const [index, other] of plan.placements.entries()) {
        if (
          other === p ||
          !stands(index) ||
          other.kind === 'lifting-envelope' ||
          other.kind === 'mast' ||
          other.kind === 'stone'
        )
          continue;
        const dx = other.x - p.x;
        const dz = other.z - p.z;
        const ahead = dx * sin + dz * cos;
        const aside = Math.abs(dx * cos - dz * sin);
        const model = objectModel(other.kind, other.variant);
        const reach = Math.max(model.width, model.depth) * 0.5 * other.scale;
        if (other.kind === 'platform') {
          // Between decks, the eye needs a wide way in below their envelopes.
          if (ahead > 40 && ahead < 420 && aside < 42 + ahead * 0.22) blocked += 0.8;
        } else if (other.kind === 'boulder') {
          if (ahead > 4 && ahead < 45 && aside < reach + 2.5) blocked += other.scale * 0.5;
        } else if (ahead > 4 && ahead < 130 && aside < reach + 5 + ahead * 0.1) blocked += 1;
      }
      const facing = Math.cos(p.heading - plan.front);
      // A lit window shows best in a wall that the star does not reach.
      const shade = star.y > -0.02 ? -(sin * star.x + cos * star.z) : 0;
      const score =
        (lit ? 12 : 0) +
        this.storyOf(p) -
        (visited.has(p.structure!) ? 20 : 0) -
        blocked * 3 +
        facing * 2 +
        shade * 1.5 -
        Math.hypot(p.x, p.z) * 0.002;
      if (score > bestScore) {
        bestScore = score;
        best = { placement: row, slot: 0 };
      }
    });
    return best;
  }

  /** Person who lives behind the window that the descent ends at. */
  get resident(): number | null {
    if (!this.target) return null;
    const house = this.plan.placements[this.target.placement]!.structure;
    const stay = this.stays.find(
      (s) =>
        s.house === house && s.slot === this.target!.slot && s.from <= this.day && this.day < s.to,
    );
    return stay ? stay.person : null;
  }

  /** The person who lived behind the target window last, once the room is empty. */
  get lastResident(): number | null {
    if (!this.target) return null;
    const house = this.plan.placements[this.target.placement]!.structure;
    let last: Stay | null = null;
    for (const stay of this.stays) {
      if (stay.house !== house || stay.slot !== this.target.slot || stay.to > this.day) continue;
      if (!last || stay.to > last.to) last = stay;
    }
    return last?.person ?? null;
  }
}
