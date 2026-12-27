/** One colony in the picture: what has risen, who is at home, and how it has aged. */

import { Vector3, Vector4 } from 'three';
import { lerp, smoothstep } from '../core/math.ts';
import { tradeOn } from '../core/colony/colony.ts';
import { stonesOf, type Stone } from '../core/colony/stones.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { additionsTo, homesOf } from './homes.ts';
import { companyOf, lifeAtHome, placeFor, poseOf, skinOf } from './household.ts';
import { BELLY, DECK, DECK_TOP, blockedBy, inFrame, levelAt } from './aloft.ts';
import { bendAround, type Bend } from './descent.ts';
import { fitPattern, highestReach } from './look.ts';
import { Leaning, standAmong } from './graves.ts';
import { risenAt, SINKING_DAYS } from './afloat.ts';
import type { Answering, Asked } from './asking.ts';
import { shipAt } from './berth.ts';
import { deckAt } from './deck-ways.ts';
import { ErrandRecord } from './errands.ts';
import type { Wall } from './camera/camera.ts';
import {
  benchAfloat,
  benchAloft,
  benchOn,
  feelLikeSitting,
  isEvening,
  pennantAt,
  sittersOn,
  type Pennant,
  type Sitter,
} from './bench.ts';
import { BenchVisit } from './bench-visit.ts';
import type { TownNow } from './heard.ts';
import { heapAt, heapGrowth, heightWithHeap, standOn, stonesOn, type Stand } from './lookout.ts';
import { Flotilla } from './flotilla.ts';
import { MarkRecord } from './marks.ts';
import { NeglectRecord, leftOfWreck, packAge, packNeglect, type Beds } from './neglect.ts';
import { objectModel } from './objects/catalog.ts';
import { meshesArrived } from './objects/library.ts';
import { MAX_LAMPS, type ObjectModel } from './objects/model.ts';
import { figureOf, RESIDENTS } from './objects/people.ts';
import { rotorOf, turned, type Rotor } from './rotors.ts';
import {
  footprint,
  planSettlement,
  rackStep,
  ROOM,
  type GroundProbe,
  type Placement,
  type SettlementPlan,
  versionOf,
} from './settlement.ts';
import { Sites, type Hall, type Turn } from './sites.ts';
import { giantBearing, starDirection } from './sky.ts';
import {
  bankOf,
  driftAfter,
  padLift,
  rainOf,
  SETTLES_FROM,
  settlingOf,
  stoneInWind,
  tracesAfter,
  treadOf,
  type Pad,
} from './settling.ts';
import { SHIP_DAYS, shipAwayOn, shipHeightAt, touchdownsOf } from './pad.ts';
import type { OpenGround } from './sills.ts';
import { SignRecord, outdoorsOn } from './signs.ts';
import { directionFromSite, type Terrain } from './terrain.ts';
import type { TargetWindow, Town } from './town.ts';
import { TraceRecord } from './traces.ts';
import { scaleAt, Traffic, type Outsider } from './traffic.ts';
import { Walkers, type Rehearsal } from './walkers.ts';
import { WarmthRecord } from './warmth.ts';
import { drawnGround } from './drawn-ground.ts';
import { NearStones } from './near-stones.ts';
import { FARTHEST_BLOCK } from './scree.ts';
import { isExact } from './contact.ts';
import { Places } from './places.ts';
import { Rooms, type Inside } from './rooms.ts';
import { stretchesOf, waysOf } from './ways.ts';
import {
  AT_ONCE,
  BUILDING_SECONDS,
  FALLING_SECONDS,
  HEAP_SECONDS,
  Following,
  LAMP_SECONDS,
  leftBefore,
  Pace,
  risenBy,
  secondsFor,
  Steady,
  STORES_SECONDS,
  STORES_SPAN,
} from './unfolding.ts';
import { assignWindows, atWork, statusAt, windowLights, type Stay } from './windows.ts';
import { groundAt, shoreAt, type WorldData } from './world.ts';

/** Days that a new structure takes to rise in the picture. */
const RISE_DAYS = 40;
/** What a household adds to its house is the work of two weeks. */
const ADDING_DAYS = 14;
/** Hours in which lamps burn at a building site, and those of full daylight, as shares of the day. */
const SITE_HOURS = [0.2, 0.93] as const;
const DAYLIGHT = [0.3, 0.7] as const;
/** How bright they are, against a lamp in a home: in the dark, and in daylight, which needs few. */
const SITE_LAMP = { dark: 0.36, day: 0.08 };
/** Steps in which a thing rises. In the largest one, a house next to the eye grows by a few pixels. */
const RISING_STEPS = 60;
/** The shelves waver by so much without anybody taking notice, as a share of what they hold. */
const WAVERS = 0.08;
/** Hour at which the last light stands beside the town, as a share of the day. */
const EVENING = 0.77;
/**
 * What went farther than this between two pictures has other people around it, in meters, or as a
 * share of how far it reaches.
 */
const EYE_JUMP = 5;
const JUMP_SHARE = 0.06;
/** How far a window may be from the middle of the picture for the eye to have come to it, in meters. */
const COMES_TO = 35;
/** Least time between two plans for the people outside, in seconds. */
const PLAN_SECONDS = 0.25;
/** A longer step on the line of years is a jump, and puts everybody somewhere else at once, in days. */
const JUMP_DAYS = 100;
/** When more days than this pass from plan to plan, nobody can follow a single errand. */
const FAST_DAYS = 2;
/** Homes and works: what makes a town, for whoever wants to see it. */
const LIVED_IN: ReadonlySet<string> = new Set([
  'house',
  'workshop',
  'foundry',
  'electronics-works',
  'clinic',
  'school',
]);
/** How far from what is looked at people are drawn in their rooms, in meters. */
const SIGHT = 100;
/** Within this distance, families are drawn together, in meters. */
const COMPANY_SIGHT = 45;
/** Score for ending at the home of the last people alive, once nobody is left. */
const STORY = 10;
/** Days before the end after which a last resident counts only about a third as much. */
const STORY_DAYS = 500;
/** Share of the ground under frost below which nobody would see where it is gone. */
const LEAST_FROST = 0.02;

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

/**
 * A thing that a tool puts on the ground. With `walks`, it is somebody with a body of their own. What
 * is part of something larger stands `up` meters above the ground below that thing, `over` there.
 *
 * What moves has neither lamps nor marks on the ground. A thing that is `fixed` belongs to the town
 * as if it were built there: it settles, its lamps burn, and it throws its shadow with all others.
 */
export type Staged = Omit<Placement, 'y'> & {
  walks?: Rehearsal;
  over?: { x: number; z: number };
  fixed?: boolean;
  /** The lamps of a fixed thing that burn, as bits. All of them do without it. */
  lit?: number;
};

/** A thing of a tool that stands in the town, and which of its lamps burn. */
interface Fixture {
  readonly placement: Placement;
  readonly lit: number;
}

/** How a visitor sees the people outside just now. */
export interface Watch {
  /** Seconds for which the people outside have been walking. */
  walked: number;
  /** Whether they are seen and walk. Nobody notices if they stand somewhere else otherwise. */
  seen: boolean;
  /** Whether they have to be at their places of this moment all the same, because a tool asks. */
  exact: boolean;
  /** Whether the years are passing. */
  playing: boolean;
  /** Whether the visitor asked for less movement. Then nobody walks. */
  calm: boolean;
}

/** A smaller stone gathers no sand that one could see, in meters. */
const GATHERS = 0.2;
/** After so many years, a raft looks as old as it ever will. */
const OLD_RAFT_YEARS = 40;
/** After so many broken joints, mended places are all over it. */
const MENDED_ALL_OVER = 10;

/** How far above the highest waves people put their floors, in meters (invented). */
const FREEBOARD_METERS = 0.5;

/** What people find out about a place before they build there. */
export function probeOf(world: WorldData, terrain: Terrain): GroundProbe {
  const { look, frame } = world;
  const dry =
    look.sea.kind === 'none' ? -Infinity : highestReach(look, frame.up[1]) + FREEBOARD_METERS;
  return (x, z) => {
    const y = groundAt(world, terrain, x, z);
    const lean = Math.max(
      Math.abs(groundAt(world, terrain, x + 14, z) - y),
      Math.abs(groundAt(world, terrain, x, z + 14) - y),
    );
    const { wet, aboveSea } = shoreAt(world, terrain, x, z);
    // People build between the holes, not in them.
    const hollow = [-7, 0, 7].some((step) =>
      terrain.craters.isHollow(directionFromSite(frame, x + step, 0, z + step * 0.6)),
    );
    return {
      y,
      steep: lean > 5 || aboveSea < 0.75 || hollow,
      wet,
      aboveSea,
      flooded: aboveSea < dry,
      blocks: () => terrain.blocksAt(directionFromSite(frame, x, 0, z)),
    };
  };
}

/** The mesh of the ground is exact this far from the town, in meters. Stones farther out lie on its triangles. */
const EXACT_WITHIN = 240;

export class ShownColony {
  readonly state: ColonyState;
  readonly plan: SettlementPlan;
  /** The window that the descent ends at. */
  target: TargetWindow | null = null;
  /** The place that a free eye looks at. People are drawn around it, and not around the target. */
  near: { x: number; z: number } | null = null;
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
  /** Null where there is no ground. */
  private readonly traces: TraceRecord | null;
  private readonly leaning: Leaning;
  private readonly signs: SignRecord;
  /** Null where no air lies frozen on the ground. */
  private readonly warmth: WarmthRecord | null;
  private readonly touchdowns: readonly number[];
  private readonly pace = new Pace();
  /** For each placement, how much of it stands and how far it has fallen in, and how each lamp burns. */
  private readonly risen = new Following();
  private readonly fallen = new Following();
  private readonly burning = new Following();
  private readonly stores = new Following();
  private readonly shelves = new Steady();
  private readonly heaped = new Following();
  /** How far the ship is away from its pad. */
  private readonly away = new Following();
  private readonly stones: readonly Stone[];
  private readonly errands: ErrandRecord;
  private readonly traffic: Traffic;
  /** The bodies of whoever is near the eye. */
  private readonly walkers: Walkers;
  /** Where the eye was in the last picture, or null as long as there was none. */
  private eye: Vector3 | null = null;
  private reach: number | undefined;
  /** Everybody outside as last drawn, and what they are out for. */
  outside: readonly Outsider[] = [];
  /** What the figures outside were last fitted to. */
  private watched = { closeUp: false, playing: false, calm: false };
  private walkedTo = 0;
  private planned: { key: string; day: number; seconds: number } | null = null;
  /** Whether the day has changed since then while nobody saw it. */
  private isOutdated = false;
  /** Things that a tool looks at. They stand on the ground. */
  beside: readonly Staged[] = [];
  /** Those of them that stand in the town, and the list that they come from. */
  private fixed: { from: readonly Staged[]; all: readonly Fixture[] } = { from: [], all: [] };
  /** Whether a tool draws single pictures. Then nobody waits for a body of their own. */
  isExact = false;
  private rotors: Rotor[] = [];
  private readonly sites: Sites;
  /** The halls of cloth over building sites, as last drawn. */
  private halls: readonly Hall[] = [];
  /** Who comes to the bench on the heap in these evenings. */
  private sitters: Sitter[] = [];
  private readonly visit = new BenchVisit();
  /** Whether the next picture has nothing to do with the last one. */
  private isNewPicture = true;
  /** Those who sit there just now, as last drawn. */
  private seated: Placement[] = [];
  /** Where the wind comes from, as an angle around y. */
  /** Ways from the watch to houses that were looked for already. */
  private readonly bends = new Map<number, Bend | null>();
  /** What stood on the day that was asked about last. */
  private stood: { day: number; things: readonly Answering[] } = { day: NaN, things: [] };
  private readonly windward: number;
  /** Size of the heap of soil on any day. */
  private readonly growth: (day: number) => number;
  /** How bright each lamp is, and how bright it should be on this day. */
  private lights: Float32Array = new Float32Array(0);
  private due: Float32Array = new Float32Array(0);
  private readonly rooms = new Rooms();
  /** Seconds for which somebody has been looking. */
  private passed = 0;
  private shownKey = '';
  private readonly slopes = new Map<Placement, readonly [number, number]>();
  /** Height of the open ground as its mesh has it, which rounds small humps off. */
  private openGround: OpenGround = (x, z) => groundAt(this.place.world, this.place.terrain, x, z);
  private pads: readonly Pad[] = [];
  /** Null where no ground is. */
  private readonly nearStones: NearStones | null = null;
  private settledKey = '';
  /** How many meshes had arrived when the foot of something was only a guess, or null. */
  private guessedAt: number | null = null;
  /** Whether the foot of something is only a guess, and models that are not known exactly yet. */
  private isGuessed = false;
  private vague: readonly ObjectModel[] = [];
  private day = 0;
  private clock = 0.8;
  private lastStand: Stand | null | undefined;
  /** The rafts of a town at sea. */
  private readonly flotilla: Flotilla | null;

  /** With `growing`, later states of this colony will follow, and nothing may move until then. */
  constructor(place: Place, town: Town, state: ColonyState, growing = false) {
    this.place = place;
    this.town = town;
    this.state = state;
    const { planet, facts, world, terrain } = place;
    const homes = homesOf(state, facts);
    const growth = heapGrowth(state, (structure) => {
      const { width, depth } = footprint(structure.kind, versionOf(structure, homes));
      return width * depth;
    });
    this.growth = growing ? (day) => Math.min(growth(day), ROOM.scale) : growth;
    const evening = facts.star ? starDirection(planet.parameters, facts, EVENING) : null;
    const stones = stonesOf(state);
    this.stones = stones;
    /** Whether there is ground that wind, frost, and feet can shape. */
    const firm = !world.look.cloudWorld && !world.look.landless;
    this.plan = planSettlement(
      state.structures,
      probeOf(world, terrain),
      world.look.landless
        ? 'sea'
        : world.look.cloudWorld
          ? null
          : fitPattern(world.look.pattern, world.against),
      world.front,
      planet.id,
      {
        glow: evening && Math.atan2(evening.x, evening.z),
        giant: giantBearing(planet.parameters, facts),
        bySea: world.look.sea.kind !== 'none',
        scale: this.growth(state.clock.day),
        stones: stones.map(({ person, day }) => ({
          day,
          size: sizeOfStone(state.people[person]!),
        })),
        growing,
      },
      world.surface.wind + Math.PI,
      homes,
    );
    // Rafts sway, and only what carries the number of a structure sways with them.
    if (!this.plan.fleet)
      this.plan.placements.push(...additionsTo(this.plan.placements, state, facts));
    this.sites = new Sites(this.plan.placements);
    this.windward = world.surface.wind + Math.PI;
    this.flotilla = this.plan.fleet ? new Flotilla(this.plan.fleet, world) : null;
    const { footing } = world.surface;
    this.traces = firm ? new TraceRecord(state, this.plan.placements, footing, planet.id) : null;
    for (const block of this.traces?.blocks ?? [])
      this.plan.placements.push({ ...block, y: groundAt(world, terrain, block.x, block.z) });
    this.leaning = new Leaning(
      this.plan.placements.filter(({ kind }) => kind === 'stone'),
      state.log.filter(({ kind, weight }) => kind === 'quake' && weight > 0),
      facts.gravity,
      planet.id,
    );
    // Its days go on until the next state is there, and people stay at home until then.
    this.lastDay = growing && !state.outcome ? Infinity : state.clock.day;
    this.stays = assignWindows(state.people, this.lastDay);
    this.neglect = new NeglectRecord(state);
    this.marks = new MarkRecord(state, (structure) => versionOf(structure, homes));
    this.signs = new SignRecord(state, this.plan.placements);
    this.errands = new ErrandRecord(state, stones);
    this.walkers = new Walkers(state, facts, world.surface.wind);
    this.traffic = new Traffic(
      this.plan,
      new Places(this.plan, stones, this.floor),
      this.floor,
      (person) => this.walkers.speedOf(person),
    );
    if (firm) {
      const drawn = drawnGround(world.mesh, FARTHEST_BLOCK);
      this.openGround = drawn;
      for (const block of this.plan.placements)
        if (block.kind === 'boulder' && Math.hypot(block.x, block.z) > EXACT_WITHIN)
          block.y += drawn(block.x, block.z) - groundAt(world, terrain, block.x, block.z);
      this.nearStones = new NearStones({
        heightAt: (x, z) => drawn(x, z) + padLift(this.pads, x, z),
        aboveSea: (x, z) => shoreAt(world, terrain, x, z).aboveSea,
        footing: world.surface.footing,
        wind: world.surface.wind,
        blocks: world.mesh.blocks,
        key: planet.id,
      });
      const { placements, paths } = this.plan;
      this.nearStones.avoid(
        placements,
        stretchesOf(waysOf(placements, paths), () => 1),
        this.traces?.holes,
      );
    }
    this.warmth =
      !firm || world.look.ground.frost < LEAST_FROST || facts.frostBar <= 0
        ? null
        : new WarmthRecord(state, facts, this.plan.placements, this.neglect, this.signs);
    this.touchdowns = touchdownsOf(state);
  }

  /** Everything about this moment that gives something to hear. */
  heard(walked: number): TownNow {
    const { state, plan, day, hour, stays, signs, lights, rotors } = this;
    return {
      state,
      placements: plan.placements,
      day,
      hour,
      stays,
      signs,
      lights,
      rotors,
      populated: day < this.neglect.endedDay,
      walked,
      doors: this.traffic.doorsAt(walked),
      stands: (placement) => this.wantedOf(placement) >= 1,
    };
  }

  private shipHeight(): number | null {
    return shipHeightAt(this.away.at(0));
  }

  /** How much of a thing stands in the picture, from 0 to 1. What has no row of the plan does. */
  private growthOf(row: number): number {
    return this.risen.at(row);
  }

  /** How much of a thing should stand on this day. */
  private wantedOf(placement: Placement): number {
    if (placement.kind === 'landing-ship') return this.shipHeight() === null ? 0 : 1;
    const least = placement.kind === 'grown' ? ADDING_DAYS : RISE_DAYS;
    const rising = this.pace.days(secondsFor(placement.kind), least);
    if (this.plan.fleet) return this.afloat(placement, rising);
    if (placement.structure === null) {
      const { from = 0, until = Infinity, on } = placement;
      if (this.day >= until) return 0;
      const risen = from <= 0 ? 1 : risenBy(from - RISE_DAYS, this.day, rising);
      // What people added to a house stands and falls with it.
      return on === undefined ? risen : risen * this.wantedOf(this.plan.placements[on]!);
    }
    const structure = this.state.structures[placement.structure]!;
    let risen = structure.builtDay <= 0 ? 1 : risenBy(structure.builtDay, this.day, rising);
    // What a platform cuts loose falls into the clouds below it, and nothing of it stays.
    const end = this.marks.endOf(structure.id, this.day);
    if (end?.ending === 'cut loose') risen *= smoothstep(RISE_DAYS, 0, this.day - end.day);
    risen *= leftOfWreck(structure, this.day);
    if (placement.until === undefined) return risen;
    // The wreck is gone before the new walls rise.
    return risen * leftBefore(placement.until - rising, this.day, rising);
  }

  /** In which direction the work on a row goes. See `sites.ts`. */
  private turnOf(row: number): Turn {
    const placement = this.plan.placements[row]!;
    if (!this.isGoing(placement)) return 'comes';
    const { structure, until } = placement;
    const isCleared =
      structure === null || leftOfWreck(this.state.structures[structure]!, this.day) < 1;
    return until === undefined || isCleared ? 'goes' : 'makes room';
  }

  /** Whether a hall of cloth stands over a house now. */
  private isUnderCloth(row: number): boolean {
    return this.halls.some(({ over, cover }) => over === row && cover > 0.1);
  }

  /** At sea, nothing falls into itself: it appears, and it goes down with its raft. */
  private afloat(
    { structure, from = 0, until = Infinity, replaces }: Placement,
    days: number,
  ): number {
    const { day } = this;
    if (day >= until) return 0;
    if (replaces) return day >= from ? 1 : 0;
    if (structure === null) return risenAt(from, day, days);
    const one = this.state.structures[structure]!;
    const { builtDay, sunkDay, raft } = one;
    const carrier = this.plan.fleet!.rafts.find(({ id }) => id === (raft ?? structure));
    if (sunkDay !== null && day >= sunkDay + SINKING_DAYS) return 0;
    // Waves and salt take the last of a wreck, and nobody has to clear it away.
    const done = Math.max(builtDay, carrier?.from ?? 0, from);
    return risenAt(done, day, days) * leftOfWreck(one, day);
  }

  /**
   * The structure that a thing belongs to. What people added to a house has none of its own: it
   * ages, cracks, burns, falls, and answers as its house does.
   */
  private ownerOf({ structure, on }: Placement): number | null {
    return structure ?? (on === undefined ? null : this.plan.placements[on]!.structure);
  }

  /** Whether a thing goes away on this day, and has not only been begun too early. */
  private isGoing(placement: Placement): boolean {
    const { until = Infinity } = placement;
    const structure = this.ownerOf(placement);
    if (this.day >= until - this.pace.days(2 * BUILDING_SECONDS, 2 * RISE_DAYS)) return true;
    if (structure === null) return false;
    const { ending } = this.marks.endOf(structure, this.day) ?? {};
    return ending !== undefined;
  }

  /** Lets everything that stands come nearer to the day by some seconds, or be there at once. */
  private unfold(seconds: number | null): void {
    const { placements } = this.plan;
    const flight = this.pace.days(BUILDING_SECONDS, SHIP_DAYS);
    const away = shipAwayOn(this.touchdowns, this.day, flight);
    this.away.follow([away], seconds, () => BUILDING_SECONDS);
    this.risen.follow(
      placements.map((p) => this.wantedOf(p)),
      seconds,
      (row) => {
        const { kind, replaces, isReplaced, until = Infinity } = placements[row]!;
        // One thing in the place of another: nobody may see the gap between them.
        const isSwap = this.day >= until ? isReplaced : replaces;
        return isSwap ? AT_ONCE : secondsFor(kind);
      },
      (row) => !this.isGoing(placements[row]!),
    );
    this.stores.follow([this.storesNow(seconds)], seconds, () => STORES_SECONDS);
    this.heaped.follow([this.growth(this.day)], seconds, () => HEAP_SECONDS);
    this.fallen.follow(
      placements.map((p) => this.neglect.at(this.ownerOf(p), this.day).wreck),
      seconds,
      () => FALLING_SECONDS,
    );
  }

  /** How full the shelves are. While years fly, that is a mean over what somebody can follow. */
  private storesNow(seconds: number | null): number {
    if (seconds === null) return this.signs.stores(this.day);
    const mean = this.signs.stores(this.day, this.pace.days(STORES_SPAN, 0));
    return this.shelves.near(mean, WAVERS);
  }

  /** Whether something in the picture is still on its way to the day that is shown. */
  get isUnfolding(): boolean {
    return [
      this.away,
      this.risen,
      this.fallen,
      this.burning,
      this.stores,
      this.heaped,
      this.rooms,
    ].some(({ isSettled }) => !isSettled);
  }

  /** The house that the descent ends at. */
  get house(): number | null {
    return this.target && this.plan.placements[this.target.placement]!.structure;
  }

  /** Whether people have taken something apart, or begun to carry its wreck away. */
  private isTakenApart(structure: number | null): boolean {
    if (this.marks.endOf(structure, this.day)?.ending === 'taken apart') return true;
    // Two futures ask each other, and one of them may never build what stands in the other.
    const own = structure === null ? undefined : this.state.structures[structure];
    return own !== undefined && leftOfWreck(own, this.day) < 1;
  }

  /** Whether people have taken the house apart that the descent ends at. */
  get hasLostTarget(): boolean {
    return this.isTakenApart(this.house);
  }

  /**
   * How the eye gets from the watch of a floating town to a house without going through a deck or an
   * envelope. Null where it cannot, or on the ground.
   */
  bendTo(row: number): Bend | null {
    const { aloft: watch, placements } = this.plan;
    if (!watch) return null;
    const known = this.bends.get(row);
    if (known !== undefined) return known;
    const { x, y, z, heading } = placements[row]!;
    const glass = inFrame(heading, 0, 5);
    const { look } = this.place.world;
    const path = {
      window: new Vector3(x + glass.x, y + 2, z + glass.z),
      heading,
      orbitHeading: heading,
      radius: look.radius,
      airTop: look.airTop,
      floating: true,
      ground: () => -look.floatHeight,
      stand: { eye: new Vector3(...watch.eye), target: new Vector3(...watch.target) },
    };
    const bend = bendAround(path, blockedBy(watch, { x, z }));
    this.bends.set(row, bend);
    return bend;
  }

  /** The place of a house in the plan, or null if it does not stand there now. */
  rowOf(house: number): number | null {
    if (this.isTakenApart(house)) return null;
    const row = this.plan.placements.findIndex(
      (p, i) => p.structure === house && p.kind === 'house' && this.growthOf(i) >= 1,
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

  /** Where people live and work on the shown day. Fields, wells, and power stand outside of it. */
  livedIn(): Vector3[] {
    return this.plan.placements
      .filter((p, row) => LIVED_IN.has(p.kind) && this.growthOf(row) > 0.3)
      .map(({ x, y, z }) => new Vector3(x, y, z));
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

  get isFollowing(): boolean {
    return this.followed !== null;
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

  /** Share of the usual ways outside that people do not put off today. */
  private get outdoors(): number {
    return outdoorsOn(this.state, this.day, this.place.facts.site.outsideShare);
  }

  /**
   * Moves to a moment and lights the lamps. What can be seen follows with `appear`. While years
   * pass, `passed` has to go on with the seconds for which the visitor has been looking.
   */
  moveTo(day: number, clock: number, passed = 0, playing = false): void {
    const { state, plan } = this;
    this.day = day;
    this.clock = clock;
    this.passed = passed;
    const moved = this.pace.moveTo(day, passed, playing);
    // For a tool, no time passes from one picture to the next.
    const seconds = this.isExact || (moved === 0 && !playing && passed === 0) ? null : moved;
    if (seconds === null) this.isNewPicture = true;
    this.unfold(seconds);
    const areUpToIt = feelLikeSitting(this.signs.morale(day), this.outdoors);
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
    plan.placements.forEach((_, row) => {
      if (this.growthOf(row) < 1) lights.fill(0, row * MAX_LAMPS, (row + 1) * MAX_LAMPS);
    });
    this.litHomes = plan.placements.reduce(
      (sum, p, row) => sum + (p.kind === 'house' && lights[row * MAX_LAMPS]! > 0 ? 1 : 0),
      0,
    );
    this.due = lights;
    const wanted = lights.slice();
    plan.placements.forEach((_, row) => {
      if (this.rooms.isWaiting(row)) wanted.fill(0, row * MAX_LAMPS, (row + 1) * MAX_LAMPS);
    });
    this.lights = Float32Array.from(this.burning.follow(wanted, seconds, () => LAMP_SECONDS));
  }

  /** Puts everything into the picture. With `closeUp`, people stand in the rooms near the target. */
  appear(closeUp: boolean, watch: Watch): void {
    const { state, plan, lights, day } = this;
    const inside = this.rooms.fit(
      closeUp ? this.households() : [],
      this.passed,
      (house) => (this.isInSight(house) ? lights[house * MAX_LAMPS]! : null),
      { atOnce: this.isNewPicture || !closeUp, playing: watch.playing },
    );
    const flying = this.shipHeight();
    const wind = this.place.facts.site.windMetersPerSecond;
    this.rotors = [];
    const stores = this.stores.at(0);
    const { shown, halls } = this.sites.on(
      plan.placements.map((_, row) => this.growthOf(row)),
      (row) => this.turnOf(row),
      closeUp && this.target ? this.target.placement : null,
    );
    this.halls = halls;
    const fixtures = this.fixtures();
    const firstFixture = plan.placements.length + halls.length;
    const firstInside = firstFixture + fixtures.length;
    let stones = 0;
    const placements = [
      ...plan.placements.map((p, row) => {
        if (p.kind === 'landing-ship' && flying) return { ...p, y: p.y + flying };
        if (p.kind === 'stores-rack') return { ...p, variant: rackStep(p.variant, stores) };
        if (p.kind === 'stone') {
          const lean = this.leaning.at((stones += 1) - 1, this.day);
          return lean === 0 ? p : { ...p, roll: (p.roll ?? 0) + lean };
        }
        if (p.kind === 'electronics-works' && atWork(this.hour) && lights[row * MAX_LAMPS]! > 0)
          return { ...p, kind: 'staffed-electronics-works' as const };
        const rotor = p.kind === 'wind-turbine' ? rotorOf(p, row, state, this.day, wind) : null;
        if (rotor) this.rotors.push(rotor);
        return p;
      }),
      ...this.halls.map(({ placement }) => placement),
      ...fixtures.map(({ placement }) => placement),
      ...inside.map((p) => p.placement),
    ];
    const allLights = new Float32Array(placements.length * MAX_LAMPS);
    allLights.set(lights);
    const isAtWork =
      day < this.neglect.endedDay &&
      (this.hour === null || (this.hour > SITE_HOURS[0] && this.hour < SITE_HOURS[1]));
    const [from, to] = DAYLIGHT;
    const daylight =
      this.hour === null
        ? 0
        : smoothstep(from - 0.07, from, this.hour) * smoothstep(to + 0.07, to, this.hour);
    const siteLamp = isAtWork ? lerp(SITE_LAMP.dark, SITE_LAMP.day, daylight) : 0;
    halls.forEach(({ over, cover, placement }, i) => {
      // Nobody sees the windows of a house through the cloth. The hall itself shines instead.
      const house = over * MAX_LAMPS;
      for (let lamp = house; lamp < house + MAX_LAMPS; lamp += 1) allLights[lamp]! *= 1 - cover;
      const { lamps } = objectModel(placement.kind, placement.variant);
      const level = (siteLamp * cover ** 2) / lamps.length;
      const first = (plan.placements.length + i) * MAX_LAMPS;
      allLights.fill(level, first, first + lamps.length);
    });
    fixtures.forEach(({ placement, lit }, i) => {
      const first = (firstFixture + i) * MAX_LAMPS;
      objectModel(placement.kind, placement.variant).lamps.forEach((_, lamp) => {
        allLights[first + lamp] = (lit >> lamp) & 1;
      });
    });
    inside.forEach((p, i) => {
      // Things in a room stand in the light of its house.
      const house = lights.subarray(p.house * MAX_LAMPS, (p.house + 1) * MAX_LAMPS);
      allLights.set(house, (firstInside + i) * MAX_LAMPS);
    });

    // Neglect moves in small steps, so that the settlement is not rebuilt for every day.
    const wear = placements.map((p, row) => this.wearOf(p, row));
    const marks = placements.map((p) => this.marks.at(this.ownerOf(p), this.day));
    const beds = this.signs.beds(this.day);
    const hoar = this.warmth?.hoar(this.day);
    const key = [
      placements
        .flatMap(({ kind, variant }) => (kind === 'stores-rack' ? [variant] : []))
        .join('/'),
      ...plan.placements.map((p, row) => {
        if (p.structure === null && p.from === undefined) return '';
        return `${Math.round(this.growthOf(row) * RISING_STEPS)}`;
      }),
      ...halls.map(({ over, cover }) => `${over}/${Math.round(cover * RISING_STEPS)}`),
      ...fixtures.map(({ placement }) => JSON.stringify(placement)),
      flying,
      this.leaning.shaken(this.day).toFixed(1),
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
        (row) => shown[row] ?? halls[row - shown.length]?.cover ?? 1,
        (row) => wear[row]!,
        (row) => marks[row]!,
      );
    }
    if (this.flotilla !== this.town.flotilla) this.town.setFlotilla(this.flotilla);
    this.flotilla?.moveTo(this.day);
    this.town.setWarmth(this.warmth?.rings(this.day) ?? []);
    this.settleGround();
    // A disease changes the color of leaves and throws no other shadow, so nothing is built anew.
    this.town.setWear(
      placements.map((p, row) => {
        // What is built onto a house is as cold as that house.
        const frost = hoar?.get(p.on ?? row);
        return beds.has(row) || frost !== undefined
          ? this.wearOf(p, row, beds.get(row), frost)
          : wear[row]!;
      }),
    );
    this.town.setLights(allLights, this.target);
    this.sendOut(closeUp, watch);
    this.move(watch.walked, true, !watch.playing);
  }

  /** What a visitor looks at, who may be far from the window that the film ends at. */
  private get middleOfInterest(): { x: number; z: number } {
    const { near, target } = this;
    return near ?? (target ? this.plan.placements[target.placement]! : { x: 0, z: 0 });
  }

  /** Whether people are drawn in the rooms of a house. */
  private isInSight(row: number): boolean {
    const { x, z } = this.middleOfInterest;
    const home = this.plan.placements[row]!;
    return Math.hypot(home.x - x, home.z - z) < SIGHT;
  }

  /** The front window that a place is closest to, or null where no home is near. */
  windowNear(place: Vector3): TargetWindow | null {
    let best: TargetWindow | null = null;
    let least = COMES_TO;
    this.plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || p.structure === null) return;
      if (Math.hypot(p.x - place.x, p.y - place.y, p.z - place.z) > COMES_TO * 1.5) return;
      if (this.growthOf(row) < 1 || this.isTakenApart(p.structure)) return;
      if (this.isUnderCloth(row)) return;
      const window = { placement: row, slot: 0 };
      const away = this.town.windowPosition(window).distanceTo(place);
      if (away >= least) return;
      least = away;
      best = window;
    });
    return best;
  }

  /** Fits the people outside to the day. While years pass, that happens a few times a second. */
  private sendOut(closeUp: boolean, { walked, seen, exact, playing, calm }: Watch): void {
    const { state, plan, planned, target, near, day, hour } = this;
    this.watched = { closeUp, playing, calm };
    const key = `${playing} ${day} ${hour?.toFixed(3)} ${closeUp && target?.placement} ${this.followed} ${near?.x} ${near?.z}`;
    // Each plan takes many milliseconds, so it waits until the eye is low enough to see it.
    const mayWait = !seen && !exact;
    this.isOutdated = planned !== null && planned.key !== key && (this.isOutdated || mayWait);
    if (this.isOutdated && mayWait) return;
    const anew =
      !planned ||
      !seen ||
      this.isOutdated ||
      calm ||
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
    this.walkers.live(day, hour);
    const outings = this.errands.on(day, hour, this.outdoors, stayIn);
    // Where nobody walks, people could only appear and vanish while the years pass.
    const isEmpty = calm && playing;
    this.traffic.plan(
      {
        outings: {
          ...outings,
          // Nobody climbs into a ship that is still in the air.
          errands: outings.errands.filter(
            ({ to }) =>
              !isEmpty && (!('place' in to && to.place === 'pad') || this.shipHeight() === 0),
          ),
        },
        seconds: walked,
        near: this.middleOfInterest,
        anew,
        fast: playing && planned !== null && Math.abs(day - planned.day) > FAST_DAYS,
        stands: (row) => {
          const { structure, until } = plan.placements[row]!;
          const isThere =
            structure === null || statusAt(state.structures[structure]!, day) === 'working';
          // Whoever is cut off by a gap stays where they are.
          const isCutOff = plan.crossed?.get(row)?.some((cell) => !this.flotilla!.hasRaft(cell));
          return isThere && !isCutOff && (until === undefined || until > day);
        },
      },
      (person) => (day - state.people[person]!.bornDay) / DAYS_PER_YEAR,
    );
    this.planned = { key, day, seconds: walked };
    this.isOutdated = false;
  }

  /** The things of a tool that stand in the town as if they were built there. */
  private fixtures(): readonly Fixture[] {
    if (this.fixed.from === this.beside) return this.fixed.all;
    const { world, terrain } = this.place;
    const all = this.beside.flatMap(({ fixed, over, lit = 255, ...thing }) => {
      if (!fixed) return [];
      const { x, z } = over ?? thing;
      // The leveled ground is below it already, as below everything that stands here.
      const ground = this.plan.fleet ? this.floor(x, z) : groundAt(world, terrain, x, z);
      return [{ placement: { ...thing, y: ground + (thing.up ?? 0) }, lit }];
    });
    this.fixed = { from: this.beside, all };
    return all;
  }

  /** Lets wind, rain, and feet shape the ground around everything that stands. */
  private settleGround(): void {
    const { plan, state, day, place, neglect } = this;
    if (place.world.look.cloudWorld || place.world.look.landless) return;
    const { footing } = place.world.surface;
    // A drift grows over years, so a few steps in each of them are enough.
    const step = Math.floor(day / SETTLING_DAYS);
    const fixtures = this.fixtures().map(({ placement }) => placement);
    const standing = [...plan.placements, ...fixtures];
    const key = [
      step,
      JSON.stringify(fixtures),
      ...plan.placements.map((_, row) => (this.growthOf(row) >= SETTLES_FROM ? 1 : 0)),
      this.deserted,
      this.traces?.keyOn(day),
    ].join('');
    if (key === this.settledKey) return;
    this.settledKey = key;
    const settling = settlingOf(
      standing,
      (row) => {
        const p = standing[row]!;
        if (row >= plan.placements.length)
          return { risen: 1, years: day / DAYS_PER_YEAR, neglect: 0, slope: this.slopeAt(p) };
        const since =
          p.structure === null ? (p.from ?? 0) : state.structures[p.structure]!.builtDay;
        return {
          risen: this.growthOf(row),
          // Rocks have lain there since long before.
          years:
            p.kind === 'boulder' && p.from === undefined ? Infinity : (day - since) / DAYS_PER_YEAR,
          neglect: p.kind === 'boulder' ? 0 : neglect.at(this.ownerOf(p), day).neglect,
          slope: p.structure === null ? [0, 0] : this.slopeAt(p),
        };
      },
      footing,
      this.traces?.on(day),
      this.openGround,
    );
    const { way } = tracesAfter((day - neglect.endedDay) / DAYS_PER_YEAR, footing);
    const treading = treadOf(footing);
    const { depth, rim } = treading;
    const tread = new Vector4(depth, rim, way, driftAfter(Infinity, footing));
    this.town.setSettling(settling, rainOf(footing), tread, bankOf(footing), treading);
    this.pads = settling.pads;
    this.vague = settling.vague;
    this.guessedAt = settling.isRough || this.vague.length > 0 ? meshesArrived() : null;
    this.isGuessed = settling.isRough;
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
    this.guessedAt = meshesArrived();
    // What is far away never needs a finer mesh, so only an arrival that says more counts.
    if (!this.isGuessed && !this.vague.some(isExact)) return;
    this.settledKey = '';
    this.settleGround();
  }

  /** Gives the live bodies back. Another colony may need them. */
  dispose(): void {
    this.walkers.dispose();
  }

  /**
   * Tells where the eye is, right before a picture. Whoever is near it gets a body of their own. A
   * free eye looks from far away through a narrow lens, so it gives the place that it looks at.
   */
  seenFrom(eye: Vector3, reach?: number): void {
    const jump = Math.max(EYE_JUMP, (reach ?? 0) * JUMP_SHARE);
    const isFar = !this.eye || this.eye.distanceTo(eye) > jump;
    this.eye = (this.eye ?? new Vector3()).copy(eye);
    this.reach = reach;
    if (isFar && !this.traffic.isEmpty) this.move(this.walkedTo, false, !this.watched.playing);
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

  /** Turns only the rotors, for an eye from which people are too small to be seen. */
  spin(walked: number): boolean {
    if (this.rotors.length === 0) return false;
    this.town.act(new Map(turned(this.rotors, walked)), false);
    return true;
  }

  /** Lets people walk on and rotors turn. Returns false if nothing moves. */
  walk(walked: number, shadows: boolean): boolean {
    const { isOutdated } = this;
    this.sendOut(this.watched.closeUp, { ...this.watched, walked, seen: true, exact: false });
    // Those who were outside when the eye last saw them have to leave, even if nobody follows.
    const { lookout, aloft } = this.plan;
    if (!isOutdated && this.traffic.isEmpty && this.rotors.length === 0 && !lookout && !aloft)
      return false;
    this.move(walked, shadows || isOutdated, isOutdated);
    return true;
  }

  private readonly ground = (x: number, z: number): number =>
    groundAt(this.place.world, this.place.terrain, x, z) + padLift(this.pads, x, z);

  /**
   * Where a live body stands before anything has changed the ground. The shader adds all that has,
   * also the leveled ground around a building, which would count twice otherwise.
   */
  private openAt({ x, y, z }: { x: number; y: number; z: number }): number {
    return y - padLift(this.pads, x, z);
  }

  /** What people walk on: the ground, or the decks of a town at sea. */
  private readonly floor = (x: number, z: number): number =>
    this.plan.fleet ? deckAt(x, z, this.plan.front, this.ground) : this.ground(x, z);

  /** Height of whatever one stands on at a place: the ground, a deck, or the heap. */
  floorAt(x: number, z: number): number {
    const { lookout, aloft } = this.plan;
    if (this.place.world.look.cloudWorld)
      return levelAt(aloft ? [aloft.deck, ...aloft.town] : this.decks, x, z);
    return lookout && this.heap > 0.05
      ? heightWithHeap(lookout, this.heap, x, z, this.floor)
      : this.floor(x, z);
  }

  /** Decks of a town in the air that hang there on the shown day. */
  private get decks(): Placement[] {
    return this.plan.placements.filter(
      (p, row) => p.kind === 'platform' && this.growthOf(row) > 0.3,
    );
  }

  /** What the eye may not go through: buildings, and the envelopes above decks in the air. */
  walls(): Wall[] {
    const built = this.answering().flatMap(({ asked, size: [width, height, depth], ...at }) =>
      asked.kind === 'structure' ? [{ ...at, width, height, depth }] : [],
    );
    const envelopes = this.decks.map(({ x, y, z, heading }) => ({
      ...{ x, y: y + BELLY, z, heading, hangs: true },
      ...{ width: DECK.length + 4, height: DECK_TOP - BELLY, depth: DECK.depth },
    }));
    return [...built, ...envelopes];
  }

  /** Where somebody is just now: outside, or behind the window of their room. */
  whereIs(person: number): { x: number; y: number; z: number; window?: TargetWindow } | null {
    const outside = this.outside.find((one) => one.person === person);
    if (outside) return outside;
    const stay = this.stays.find(
      (one) => one.person === person && one.from <= this.day && this.day < one.to,
    );
    const placement = stay ? this.rowOf(stay.house) : null;
    if (!stay || placement === null) return null;
    return { ...this.plan.placements[placement]!, window: { placement, slot: stay.slot } };
  }

  /** Size of the heap of soil on the shown day, against its shape. */
  get heap(): number {
    return this.heaped.at(0);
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
    const { lookout, watch } = this.plan;
    if (watch) return { eye: new Vector3(...watch.eye), target: new Vector3(...watch.target) };
    if (!lookout) return null;
    const { eye, target } =
      (among ? this.amongStones(heap) : null) ?? standOn(lookout, heap, this.ground);
    return { eye: new Vector3(...eye), target: new Vector3(...target) };
  }

  /**
   * The homes as one sees them from the lookout: the direction, the middle, and how far they reach to
   * both sides of it. All in meters and as an angle around y.
   */
  outlook(): { heading: number; x: number; z: number; half: number } | null {
    const stand = this.lookout();
    if (!stand) return null;
    const { eye, target } = stand;
    const heading = Math.atan2(target.x - eye.x, target.z - eye.z);
    const homes = this.plan.placements.filter(
      ({ kind, from = 0, until = Infinity }) =>
        kind === 'house' && from <= this.day && this.day < until,
    );
    const across = homes.map(({ x, z }) => x * Math.cos(heading) - z * Math.sin(heading));
    const ahead = homes.map(({ x, z }) => x * Math.sin(heading) + z * Math.cos(heading));
    const middle = (all: number[]): number => (Math.min(...all) + Math.max(...all)) / 2;
    if (homes.length === 0) return { heading, x: target.x, z: target.z, half: 0 };
    const [a, b] = [middle(across), middle(ahead)];
    return {
      heading,
      x: a * Math.cos(heading) + b * Math.sin(heading),
      z: b * Math.cos(heading) - a * Math.sin(heading),
      half: Math.max(...across) - a,
    };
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

  /** Moves everything outside to a moment. With `anew`, that may be far from the last one. */
  private move(walked: number, shadows: boolean, anew = false): void {
    this.walkedTo = walked;
    const { lookout, aloft } = this.plan;
    this.town.act(
      new Map([...this.traffic.doorsAt(walked), ...turned(this.rotors, walked)]),
      shadows,
    );
    const { heap } = this;
    this.visit.fit(this.watched.playing ? [] : this.sittersNow, walked, this.isNewPicture);
    this.isNewPicture = false;
    const onHeap = (x: number, z: number): number =>
      lookout ? heightWithHeap(lookout, heap, x, z, this.ground) : this.floor(x, z);
    this.outside = [
      ...this.traffic.at(walked),
      ...this.visit.walking(walked, this.seatOf, this.scaleOf, onHeap),
    ];
    const moves =
      this.eye &&
      this.walkers.pose(this.outside, this.eye, walked, onHeap, {
        atOnce: anew && this.isExact,
        ...(this.reach !== undefined && { reach: this.reach }),
      });
    const moving = this.outside.map((one, row): Placement => {
      const motion = moves?.get(row);
      return motion ? { ...one, y: this.openAt(one), motion } : one;
    });
    const ship = this.ship();
    if (ship) moving.push(ship);
    this.walkers.rehearseAnew();
    for (const { walks, over, fixed, ...thing } of this.beside) {
      if (fixed) continue;
      const { up = 0 } = thing;
      const body = walks && this.walkers.rehearse(thing, walks, walked, this.floor);
      const ground = over ?? thing;
      const y = this.floor(ground.x, ground.z) + up;
      moving.push({ ...thing, ...body, y: body ? this.openAt({ ...thing, y }) : y });
    }
    this.seated = [];
    const isByDay = this.hour !== null && this.hour > 0.27 && this.hour < 0.7;
    const isBenchLit = this.visit.seated.length > 0 && !isByDay;
    const neglect = packNeglect(this.neglect.at(null, this.day));
    // The bench goes down with its raft, and nobody sits on it then.
    const raft = this.plan.fleet?.benches.find(
      ({ from, until }) => from <= this.day && this.day < until + SINKING_DAYS,
    );
    if (raft) {
      const sitters = this.day < raft.until ? this.visit.seated.map(({ look }) => look) : [];
      const bench = this.dressed(benchAfloat(raft, { sitters }));
      this.seated = bench.filter(({ kind }) => kind === 'sitter');
      for (const thing of bench)
        moving.push({ ...thing, dark: thing.kind === 'bench' && !isBenchLit, neglect });
    }
    if (lookout && heap > 0.05) {
      const scenery = { structure: null, variant: 0 };
      moving.push({ ...scenery, ...heapAt(lookout, heap, this.ground), kind: 'spoil-heap' });
      for (const stone of stonesOn(lookout, heap, this.ground))
        moving.push({ ...scenery, ...stone, kind: 'boulder' });
    }
    if (aloft || (lookout && heap > 0.05)) {
      const { facts } = this.place;
      const bench = this.dressed(
        this.benchWith(
          this.visit.seated.map(({ look }) => look),
          pennantAt(facts.site, facts.gravity, walked),
        ),
      );
      this.seated = bench.filter(({ kind }) => kind === 'sitter');
      for (const thing of bench)
        moving.push({ ...thing, dark: thing.kind === 'bench' && !isBenchLit, neglect });
    }
    this.town.setTraffic(moving, shadows);
  }

  /** Whoever sits on the bench wears the same suit as on the way there. */
  private dressed(bench: readonly Placement[]): Placement[] {
    const { seated } = this.visit;
    let next = 0;
    return bench.map((thing) => {
      if (thing.kind !== 'sitter') return thing;
      const sitter = seated[next];
      next += 1;
      return sitter ? { ...thing, person: sitter.person } : thing;
    });
  }

  /** The bench where the visitor stands, with those who sit on it. */
  private benchWith(sitters: readonly number[], pennant: Pennant = { variant: 1 }): Placement[] {
    const { lookout, aloft } = this.plan;
    const company = { sitters, pennant, wind: this.windward };
    if (aloft) return benchAloft(aloft, company);
    return lookout ? benchOn(lookout, this.heap, this.ground, company) : [];
  }

  /** Where somebody sits on the bench. Nobody walks to it on the deck of a platform. */
  private readonly seatOf = (look: number): Placement | undefined =>
    this.plan.aloft ? undefined : this.benchWith([look]).find(({ kind }) => kind === 'sitter');

  /** How tall a person is on this day, against somebody who has grown up. */
  private readonly scaleOf = (person: number): number =>
    scaleAt((this.day - this.state.people[person]!.bornDay) / DAYS_PER_YEAR);

  /** What is left of the ship that brought everyone, on a world without land. */
  private ship(): Placement | null {
    const berth = this.flotilla?.berth;
    if (!berth) return null;
    const left = this.state.history.findLast(({ day }) => day <= this.day)?.metalShare ?? 1;
    return shipAt(berth, left, this.ground(berth.x, berth.z));
  }

  /** Whoever sits on the bench at this hour. */
  private get sittersNow(): Sitter[] {
    return isEvening(this.hour) ? this.sitters : [];
  }

  /** Gives everybody outside an errand of the day that is shown, however short ago the last came. */
  settle(): void {
    if (!this.planned) return;
    const { closeUp, calm } = this.watched;
    const last = this.planned.seconds;
    const walked = Math.max(last, this.walkedTo);
    this.planned.seconds = -Infinity;
    this.sendOut(closeUp, { walked, seen: true, exact: true, playing: false, calm });
    if (this.planned.seconds === -Infinity) this.planned.seconds = last;
    this.move(this.walkedTo, false);
  }

  /** Everything that a visitor can ask about just now, where it is drawn. */
  answering(): Answering[] {
    const things: Answering[] = [];
    for (const walker of this.outside) {
      const { person, errand, homeward } = walker;
      if (person < 0) continue;
      const asked = { kind: 'walker', person, errand, homeward } as const;
      things.push({ ...placeOf(walker), asked, size: box(walker) });
    }
    const people = this.visit.seated.map(({ person }) => person);
    this.seated.forEach((sitter, i) => {
      // Whoever is pointed at is named first.
      const all = [people[i]!, ...people.filter((_, k) => k !== i)];
      const asked = { kind: 'sitters', people: all } as const;
      things.push({ ...placeOf(sitter), asked, size: box(sitter) });
    });
    return [...things, ...this.standing];
  }

  /**
   * The part of it that only changes with the day. A mouse that moves over a large town asks many
   * times a second, and looking at thousands of placements each time took longer than a picture.
   */
  private get standing(): readonly Answering[] {
    const { plan, day } = this;
    if (this.stood.day === day) return this.stood.things;
    const things: Answering[] = [];
    let stones = 0;
    for (const [row, placement] of plan.placements.entries()) {
      const isStone = placement.kind === 'stone' || placement.kind === 'name-plate';
      const stone = isStone ? this.stones[(stones += 1) - 1] : undefined;
      const structure = this.ownerOf(placement);
      if ((structure === null && !stone) || this.growthOf(row) < 1) continue;
      if (placement.until !== undefined && placement.until <= day) continue;
      const asked: Asked =
        structure === null
          ? { kind: 'stone', person: stone!.person }
          : { kind: 'structure', structure };
      const size = box(placement, this.isTakenApart(structure) ? FLOOR_HEIGHT : undefined);
      things.push({ ...placeOf(placement), asked, size });
    }
    // Soot and craters answer for the building that was hit. A crack runs too crooked for a box.
    for (const { kind, structure, x, z, heading, halfWidth, halfDepth } of this.traces?.on(day) ??
      []) {
      if (kind === 'crack') continue;
      const ahead = kind === 'soot' ? halfDepth / 2 : 0;
      things.push({
        asked: { kind: 'structure', structure },
        x: x + Math.sin(heading) * ahead,
        y: this.ground(x, z),
        z: z + Math.cos(heading) * ahead,
        heading,
        size: [2 * halfWidth, 0.2, kind === 'soot' ? halfDepth : 2 * halfDepth],
      });
    }
    this.stood = { day, things };
    return things;
  }

  /** How neglected a thing looks, packed into one number. Rocks and people never do. */
  private wearOf(placement: Placement, row: number, beds?: Beds, hoar?: number): number {
    if (placement.kind === 'boulder' || placement.kind === 'person') return 0;
    const { neglect } = this.neglect.at(this.ownerOf(placement), this.day);
    const isInPlan = row < this.plan.placements.length;
    const aged = { neglect, wreck: isInPlan ? this.fallen.at(row) : 0 };
    // What the sea takes goes down whole.
    const isSunk =
      this.plan.fleet && this.marks.endOf(placement.structure, this.day)?.ending === 'sunk';
    const worn = isSunk ? { ...aged, wreck: 0 } : aged;
    if (placement.kind !== 'raft') return packNeglect(worn, beds, hoar);
    const { builtDay, timeline } = this.state.structures[placement.structure!]!;
    // Every joint that broke has left a patch.
    const breaks = timeline.filter(({ day, status }) => status === 'broken' && day <= this.day);
    return packAge(
      worn,
      (this.day - builtDay) / DAYS_PER_YEAR / OLD_RAFT_YEARS,
      breaks.length / MENDED_ALL_OVER,
    );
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

  /** Stands those who are awake in the rooms around what is looked at. */
  private households(): Inside[] {
    const { state, plan, due } = this;
    if (!this.target && !this.near) return [];
    const center = this.middleOfInterest;
    const homes = new Map<number, { row: number; away: number; stays: Stay[] }>();
    plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || p.structure === null) return;
      if (!this.isInSight(row)) return;
      const away = Math.hypot(p.x - center.x, p.z - center.z);
      homes.set(p.structure, { row, away, stays: [] });
    });
    for (const stay of this.stays) {
      const home = homes.get(stay.house);
      if (!home || this.day < stay.from) continue;
      if (this.day < stay.to) home.stays.push(stay);
    }
    const sample = state.history.findLast((line) => line.day <= this.day);
    const found: Inside[] = [];
    // Nobody is in a room and outside at once.
    const outside = new Set(this.traffic.people);
    for (const { person } of this.sittersNow) outside.add(person);
    for (const { row, away, stays } of homes.values()) {
      const lit = (stay: Stay): boolean => due[row * MAX_LAMPS + stay.slot]! > 0;
      const resident = stays.find((stay) => stay.slot === 0);
      const home = plan.placements[row]!;
      const life = lifeAtHome(sample, resident !== undefined);
      const awake = stays
        .filter((stay) => lit(stay) && !outside.has(stay.person))
        .map((stay) => stay.person);
      // Whoever comes home first lights the room at the front, also while its owner sleeps.
      const first = resident && awake.includes(resident.person) ? resident.person : awake[0];
      const owner = first === undefined ? undefined : state.people[first];
      if (!owner) continue;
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
          tradeOn(person, this.day),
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
    const { plan, due: lights } = this;
    const { planet, facts } = this.place;
    const stands = (row: number): boolean => this.growthOf(row) >= 1;
    const star = facts.star
      ? starDirection(planet.parameters, facts, this.clock)
      : new Vector3(0, -1, 0);
    const rated: { row: number; score: number }[] = [];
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
      rated.push({ row, score });
    });
    rated.sort((a, b) => b.score - a.score);
    // Of the best ones, the eye takes the first that it can reach. On the ground, it always can.
    const reached = plan.aloft
      ? rated.slice(0, 12).find(({ row }) => this.bendTo(row) !== null)
      : undefined;
    const best = reached ?? rated[0];
    return best ? { placement: best.row, slot: 0 } : null;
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

/** Width, height, and depth of an object, in meters. `high` is what is left of its height. */
function box({ kind, variant, scale }: Placement, high?: number): Answering['size'] {
  const { width, height, depth } = objectModel(kind, variant);
  return [width * scale, high ?? height * scale, depth * scale];
}
