/** One colony in the picture: what has risen, who is at home, and how it has aged. */

import { Vector3, Vector4 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { LIFE_BELOW } from '../core/planet/neighbors.ts';
import { inBedOn, tradeOn } from '../core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { shareDone } from '../core/colony/sites.ts';
import { quarrelOf } from '../core/colony/ties.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyState,
  type Project,
  type Site,
} from '../core/colony/types.ts';
import { lightShip, loadOn, unloadedBy } from './aboard.ts';
import { doneOn, inWalls, isByHand, partAt, tentsIn, type Tent } from './by-hand.ts';
import {
  companyOf,
  lifeAtHome,
  MOST_BESIDE,
  placeFor,
  poseInCompany,
  poseOf,
  skinOf,
  withGuests,
} from './household.ts';
import { BELLY, DECK, DECK_TOP, blockedBy, inFrame, levelAt } from './aloft.ts';
import type { Passage } from './doors.ts';
import { bendAround, type Bend } from './descent.ts';
import { remainKind } from './objects/remains.ts';
import { standAmong } from './graves.ts';
import { castUnderCover, risenAt, SINKING_DAYS } from './afloat.ts';
import type { Appearance } from './appearance.ts';
import type { Answering, Asked } from './asking.ts';
import { shipAt } from './berth.ts';
import { deckAt } from './deck-ways.ts';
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
import { heapAt, heightWithHeap, standOn, stonesOn, type Stand } from './lookout.ts';
import { leftOfWreck, packAge, packNeglect, type Beds } from './neglect.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { outlineOf } from './objects/outline.ts';
import { meshesArrived, meshesOnTheWay } from './objects/library.ts';
import { isEarthen } from './objects/homes.ts';
import { MAX_LAMPS } from './objects/model.ts';
import { colored, isNewLook } from './figures.ts';
import type { Feet } from './foot-shade.ts';
import { PLAIN_SHADE } from './suits.ts';
import { figureOf, RESIDENTS, unlike } from './objects/people.ts';
import { PANELS_IN_STACK, withPieces } from './objects/plots.ts';
import { Reading, slopeBelow, type Grounds, type Place } from './reading.ts';
import { atOnce } from './work.ts';
import { AtHome, keepersOf, type Resident } from './at-home.ts';
import { rotorOf, Spinning, turned, type Rotor } from './rotors.ts';
import {
  footprint,
  isSite,
  RACKS,
  rackStep,
  type Placement,
  type SettlementPlan,
} from './settlement.ts';
import { isIn } from './routes.ts';
import { groundOf, wallsBeside, wholeOf } from './site-ground.ts';
import { CLOSED, shutBy, siteAt, type Cover, type Turn } from './sites.ts';
import { starDirection } from './sky.ts';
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
} from './settling.ts';
import { SHIP_DAYS, shipAwayOn, shipHeightAt } from './pad.ts';
import { outdoorsOn } from './signs.ts';
import { panelsAt, panelsInYard, racksInYard, stacked } from './survey/panels.ts';
import type { TargetWindow, Town } from './town.ts';
import { shadesOn, type Shades } from './shades.ts';
import { bondsOn, GROWN } from './stance.ts';
import { Traffic, type Gone, type Outsider } from './traffic.ts';
import { bedOf, bundlesOf, MovingOut } from './moving-out.ts';
import { Unloading } from './unloading.ts';
import { ABOARD, type Errand, type Outings } from './errands.ts';
import { isAtSite, Works, type SiteNow } from './works.ts';
import { Walkers, WALKERS_REACH, type Rehearsal } from './walkers.ts';
import type { HeightProbe } from './places.ts';
import { isExact } from './contact.ts';
import { Rooms, type Inside } from './rooms.ts';
import type { LifeRoom } from '../../objects/src/body/life/room.ts';
import { celsiusAtHome } from '../../objects/src/body/life/temper.ts';
import { Indoors, type Guest, type Home } from './indoors.ts';
import {
  AT_ONCE,
  BUILDING_SECONDS,
  coveredBy,
  FALLING_SECONDS,
  HEAP_SECONDS,
  LITTLE_SOIL,
  Following,
  isCovered,
  LAMP_SECONDS,
  leftBefore,
  ONLY,
  Pace,
  paceOf,
  QUIET_HEAP_SECONDS,
  risenBy,
  secondsFor,
  STEEPEST,
  Steady,
  STORES_SECONDS,
  STORES_SPAN,
} from './unfolding.ts';
import {
  assignWindows,
  atWork,
  awakeAtHome,
  statusAt,
  windowLights,
  type Stay,
} from './windows.ts';
import { groundAt } from './world.ts';

/** Days that a new structure takes to rise in the picture. */
const RISE_DAYS = 40;
/** What a household adds to its house is the work of two weeks. */
const ADDING_DAYS = 14;
const isAdded = ({ kind }: Placement): boolean => kind === 'grown' || kind === 'beside';
/** Hours in which lamps burn at a building site, and those of full daylight, as shares of the day. */
const SITE_HOURS = [0.2, 0.93] as const;
const DAYLIGHT = [0.3, 0.7] as const;
/** How bright they are, against a lamp in a home: in the dark, and in daylight, which needs few. */
const SITE_LAMP = { dark: 0.36, day: 0.08 };
/** Steps in which a thing rises. In the largest one, a house next to the eye grows by a few pixels. */
const RISING_STEPS = 60;
/** The shelves waver by so much without anybody taking notice, as a share of what they hold. */
const WAVERS = 0.08;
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
/** Things that look fuller or emptier from day to day. */
const STOCKED: ReadonlySet<ObjectKind> = new Set(['stores-rack', 'panels', 'home-ship-load']);
/** People pull the stakes out when so much of the work is done, as a share, and set the first poles. */
const STAKES_UNTIL = 0.06;
/**
 * So many days from one picture to the next, and nobody has followed them, as when a computer has
 * slept. In front of the quiet window, this is a bit more than a minute.
 */
const LEAP = 0.15;
/**
 * How long people work on one tunnel of a greenhouse, against the time until they begin the next one.
 */
const PART_LASTS = 1.8;
/** Whoever is as close as this to the ground of a plot puts up its stakes and racks, in meters. */
const AT_STAKES = 2;
/** In so many seconds they stand, or people have pulled them out. */
const SETS_UP = 8;
/** Homes and works: what makes a town, for whoever wants to see it. */
const LIVED_IN: ReadonlySet<string> = new Set([
  'house',
  'home-ship',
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
/** Where somebody on the street stands who looks into a house, in the space of the house. */
const STREET: LifeRoom['eye'] = [0, 1.6, 6];
/** Whoever stands beside their seat shows less of what they do, so most of them keep sitting. */
const RESTLESS = 0.25;
/** Seconds after the eye has come to a window within which somebody comes home there. */
const COMES_WITHIN = [22, 55] as const;
/** Whoever is outside and farther from home than this is not waited for, in seconds. */
const LONG_WAY = 60;
/** Nobody begins to be there closer to the eye than this, in meters. */
const BEHIND_EYE = 5;
/** Even a wide picture shows less than this to each side, as an angle in radians. */
const HALF_SIGHT = Math.PI / 3;
/** Below this age, nobody is drawn in a room, in years. */
const DRAWN_FROM = 2;
/** Score for ending at the home of the last people alive, once nobody is left. */
const STORY = 10;
/** Days before the end after which a last resident counts only about a third as much. */
const STORY_DAYS = 500;
/** Days after which the ground around things is shaped anew. */
const SETTLING_DAYS = 90;

/** Height of a roof over the ground of its house, in meters. */
const ROOF = 4;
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
/** Heights of the bare ground that are kept. A large town asks for some 3000 in its first century. */
const MOST_BARE = 20_000;

/** After so many broken joints, mended places are all over it. */
const MENDED_ALL_OVER = 10;

/** A house hides what is behind it only from an eye that is as close to it as this, in meters. */
const HIDES_FROM = 15;
/** Share of the shorter side of a house that surely hides whoever is behind it. */
const HIDES = 0.9;

/** How somebody could come home, and in how many seconds. */
interface Way {
  readonly errand: Errand;
  readonly seconds: number;
}

/** The ground rises as it did within so many meters of where it was asked for. */
const SLOPE_KEPT = 0.2;

export class ShownColony {
  private readonly place: Place;
  readonly town: Town;
  /**
   * Everything that follows from the state of the colony. `grow` puts another one here, and all that
   * stands below goes on. So a field that somebody adds to this class is remembered from one state
   * to the next, and what follows from the state belongs to `Reading`.
   */
  private reading: Reading;
  /** The window that the descent ends at. */
  target: TargetWindow | null = null;
  /** The window that the eye turns away from. Everything around it stays until nobody sees that. */
  private leaving: TargetWindow | null = null;
  /** Whether the eye is nearer to the next window than to the one that it leaves. */
  private isBehind = false;
  /** Whether the eye is still on its way from there. Then the rooms that it leaves wait for nothing. */
  private isOnTheWay = false;
  /** How the lamps burn in the picture. */
  private burnsNow = new Float32Array(0);
  /** Who has the front window of every home of theirs: whoever is followed, or was until now. */
  private atFront: number | null = null;
  /** The place that a free eye looks at. People are drawn around it, and not around the target. */
  near: { x: number; z: number } | null = null;
  /** Homes with a lit front window at this moment that no cloth hides. */
  litHomes = 0;
  private stays: Stay[];
  /** Someone whose window the eye stays at for as long as they live, wherever they move. */
  private followed: number | null = null;
  /**
   * To whose window the way down leads, also while the eye rests far away and nobody is followed.
   * They only go out while somebody else is up at home. Nobody is taken off the street once they are
   * followed, so their room would be empty until they had walked home.
   */
  host: number | null = null;
  /** Whether the eye has come to rest at the window of `target`. */
  isWatched = false;
  private readonly atHome = new AtHome();
  /** By house, who stays there or comes back so that the room does not become empty. */
  private keepers: ReadonlyMap<number, readonly number[]> = new Map();
  /** Whether so many days pass between two plans that each evening is another one. */
  private isFlight = false;
  /** Those who had left home in the last picture, or null if that has nothing to do with this one. */
  private gone: ReadonlyMap<number, Gone> | null = null;
  /** By house, who has the lamp at the front while its owner is not there. */
  private standIns: ReadonlyMap<number, Stay> = new Map();
  /** Who was away from the watched house, and who was a guest there, when its lamps were lit. */
  private litFor = '';
  private readonly pace = new Pace();
  /** For each placement, how much of it stands and how far it has fallen in, and how each lamp burns. */
  private readonly risen = new Following();
  private readonly fallen = new Following();
  private readonly burning = new Following();
  private readonly stores = new Following();
  private readonly shelves = new Steady();
  private readonly heaped = new Following();
  private isHeapQuiet = false;
  /** How far the ship is away from its pad. */
  private readonly away = new Following();
  private readonly spinning = new Spinning();
  private readonly traffic: Traffic;
  /** The bodies of whoever is near the eye. */
  private readonly walkers: Walkers;
  /** How the ground rises below those who are outside, by row, and where that was. */
  private readonly slopes = new Map<
    number,
    { x: number; z: number; slope: readonly [number, number] }
  >();
  /** Those who build a house act by act, and those who move from the ship into one. */
  private readonly works: Works;
  private readonly movingOut = new MovingOut();
  private readonly unloading: Unloading;
  /** Whether nobody has seen how the picture got to this moment. */
  private isJump = true;
  /** Up to which of its changes the town shows what people have built. */
  private restated = 0;
  /** Where the eye was in the last picture, or null as long as there was none. */
  private eye: Vector3 | null = null;
  private reach: number | undefined;
  /** Everybody outside as last drawn, and what they are out for. */
  outside: readonly Outsider[] = [];
  /** What the figures outside were last fitted to. */
  private watched = { closeUp: false, playing: false, calm: false };
  private walkedTo = 0;
  /** The racks for panels in the yard, in the order in which people fill them. */
  private racks: readonly Placement[] | null = null;
  /** What `partsOf` has found in this plan. */
  private readonly parts = new Map<string, readonly Placement[]>();
  /** What goes up by hand in the present reading, by its things. */
  private tents: { of: Reading; by: ReadonlyMap<Placement, Tent> } | null = null;
  private planned: { key: string; day: number; seconds: number } | null = null;
  /** Whether the day has changed since then while nobody saw it. */
  private isOutdated = false;
  /** Whether the rooms were filled while nobody knew who is outside. */
  private isGuessed = false;
  /** Whether the last plan sent somebody out who is still drawn in a room, or took a guest there. */
  private isTwice = false;
  /** Things that a tool looks at. They stand on the ground. */
  beside: readonly Staged[] = [];
  /** Those of them that stand in the town, and the list that they come from. */
  private fixed: { from: readonly Staged[]; all: readonly Fixture[] } = { from: [], all: [] };
  /** Whether a tool draws single pictures. Then nobody waits for a body of their own. */
  isExact = false;
  private rotors: Rotor[] = [];
  /** What stands around building sites, as last drawn. */
  covers: readonly Cover[] = [];
  private shut: { key: string; rows: ReadonlySet<number> } = { key: '', rows: new Set() };
  /** What each scaffold blocks, by its place, once that has been worked out. */
  private readonly blocked = new Map<Cover['at'], number[]>();
  /** Who comes to the bench on the heap in these evenings. */
  private sitters: Sitter[] = [];
  private readonly visit = new BenchVisit();
  private shades: { state: ColonyState; day: number; of: Shades } | null = null;
  /** Whether the next picture has nothing to do with the last one. */
  private isNewPicture = true;
  /** Those who sit there just now, as last drawn. */
  private seated: Placement[] = [];
  /** Where the wind comes from, as an angle around y. */
  private readonly windward: number;
  /** How bright each lamp is, and how bright it should be on this day. */
  private lights: Float32Array = new Float32Array(0);
  private due: Float32Array = new Float32Array(0);
  private readonly rooms = new Rooms();
  /** Lets those in the rooms near the target move. */
  private readonly indoors = new Indoors();
  /** Seconds for which somebody has been looking. */
  private passed = 0;
  private isPlaying = false;
  private day = 0;
  private clock = 0.8;

  /**
   * With `growing`, later states of this colony will follow, and nothing may move until then.
   * Whoever has a picture to keep moving hands over a `reading`. See `begin`.
   */
  constructor(place: Place, town: Town, state: ColonyState, growing = false, reading?: Reading) {
    this.place = place;
    this.town = town;
    this.reading = reading ?? atOnce(Reading.of(place, state, growing, this.grounds));
    this.stays = assignWindows(state.people, this.reading.lastDay);
    this.windward = place.world.surface.wind + Math.PI;
    this.walkers = new Walkers(state, place.facts, place.world.surface.wind);
    this.traffic = new Traffic(this.plan, this.reading.layout.places, this.wayFloor, (person) =>
      this.walkers.speedOf(person),
    );
    this.works = new Works(this.floor);
    this.traffic.foreman = this.works;
    this.unloading = new Unloading(this.floor);
  }

  /** Reads a colony step by step that nobody has seen yet. What comes out puts it into a town. */
  static *begin(
    place: Place,
    state: ColonyState,
    growing: boolean,
  ): Generator<void, (town: Town) => ShownColony> {
    // Nobody asks for the ground of a town before it is there.
    let colony: ShownColony | null = null;
    const grounds: Grounds = {
      lift: (x, z) => colony!.grounds.lift(x, z),
      floor: (x, z) => colony!.grounds.floor(x, z),
    };
    const reading = yield* Reading.of(place, state, growing, grounds);
    return (town) => (colony = new ShownColony(place, town, state, growing, reading));
  }

  /** The colony as far as it is known. */
  get state(): ColonyState {
    return this.reading.state;
  }

  /** Where everything stands. */
  get plan(): SettlementPlan {
    return this.reading.plan;
  }

  /** Reads a later state of this colony step by step, while the picture goes on. See `grow`. */
  read(state: ColonyState): Generator<void, Reading> {
    const isThere = (row: number): boolean => this.growthOf(row) > 0;
    return Reading.of(this.place, state, true, this.grounds, { reading: this.reading, isThere });
  }

  /**
   * Goes on with a later state of this colony. Everybody goes on walking, and everything goes on
   * from where it was. What is new begins at nothing.
   */
  grow(reading: Reading): void {
    const { target, leaving, house, reading: before } = this;
    const left = leaving && before.plan.placements[leaving.placement]!.structure;
    this.reading = reading;
    const { state, plan, layout } = reading;
    this.stays = assignWindows(state.people, reading.lastDay, this.atFront);
    const windowOf = (window: TargetWindow | null, home: number | null): TargetWindow | null => {
      const row = plan.placements.findIndex((p) => p.kind === 'house' && p.structure === home);
      return window && row >= 0 ? { placement: row, slot: window.slot } : null;
    };
    this.target = windowOf(target, house);
    this.leaving = windowOf(leaving, left);
    this.walkers.take(state);
    if (!this.watched.playing) this.movingOut.follow(before.state, state);
    if (layout !== before.layout) {
      this.racks = null;
      this.parts.clear();
      // These speak of rows, and there are others now. The next picture tells which.
      this.covers = [];
      this.shut = { key: '', rows: new Set() };
      this.blocked.clear();
      layout.places.keepUnloading(before.layout.places);
      this.traffic.resettle(plan, layout.places);
      // The last plan knows only the old rows, so the next one must not wait.
      if (this.planned) Object.assign(this.planned, { key: '', seconds: -Infinity });
    }
    if (this.isOtherLife(before.state, state)) {
      // Whoever walks or sits here may never have been born there. Nobody of them goes on.
      this.planned = null;
      this.isJump = true;
      this.rooms.empty();
      this.visit.fit([], 0, true);
      this.gone = null;
    }
    // Until the next moment, everything is what it was, under its new row.
    this.moveTo(this.day, this.clock, this.passed);
    // A page that slept knows the day before it knows what has happened. Nobody does all of that again.
    if (this.day <= before.state.clock.day + STEP_DAYS + LEAP) return;
    this.isJump = true;
    this.attend([], true);
    // Somebody may stand where a building has gone up since, so all of them are somewhere else now.
    this.planned = null;
  }

  /** Whether somebody who is here on the shown day is somebody else, or nobody, in another record. */
  private isOtherLife(before: ColonyState, after: ColonyState): boolean {
    return before.people.some(({ arrivedDay, bornDay, name }, id) => {
      const other = after.people[id];
      return arrivedDay <= this.day && (other?.name !== name || other.bornDay !== bornDay);
    });
  }

  /** Everything about this moment that gives something to hear. */
  heard(walked: number): TownNow {
    const { state, plan, day, hour, lights, rotors } = this;
    const { signs, neglect } = this.reading;
    return {
      state,
      placements: plan.placements,
      day,
      hour,
      // Nobody is heard in a house who has not moved in yet.
      stays: this.staysNow,
      signs,
      lights,
      rotors,
      populated: day < neglect.endedDay,
      walked,
      doors: this.traffic.doorsAt(walked),
      outside: this.outside,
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
    const least = isAdded(placement) ? ADDING_DAYS : RISE_DAYS;
    const seconds = secondsFor(placement.kind, heightOf(placement));
    const rising = this.pace.days(seconds, least);
    const by = isCovered(placement.kind) ? coveredBy : risenBy;
    if (this.plan.fleet) return this.afloat(placement, rising);
    if (placement.structure === null) {
      const { from = 0, until = Infinity, on, plot, kind, replaces, isReplaced } = placement;
      // A wall against the wind stays until the store that people build over it is done.
      const stays = kind === 'beside' && until > 0 && !isReplaced ? rising : 0;
      if (this.day >= until + stays) return 0;
      if (plot !== undefined) return this.wantedOnSite(placement, plot);
      if (placement.kind === 'panels') return this.isOut(placement) ? 1 : 0;
      let risen = from <= 0 ? 1 : by(from - RISE_DAYS, this.day, rising);
      if (kind === 'beside') {
        // Nobody puts anything there before the day, and all that follows on one spot rises as one.
        const { since = from } = placement;
        risen = this.day < from ? 0 : since <= 0 ? 1 : risenBy(since + rising, this.day, rising);
      } else if (replaces) risen = Number(this.day >= from);
      // What people added to a house stands and falls with it.
      return on === undefined ? risen : risen * this.wantedOf(this.plan.placements[on]!);
    }
    const structure = this.state.structures[placement.structure]!;
    let risen = structure.builtDay <= 0 ? 1 : by(structure.builtDay, this.day, rising);
    if (this.isInActs(placement)) risen = this.byHand(placement, 1);
    else if (placement.plot !== undefined && this.day < structure.builtDay)
      risen = Math.max(risen, Math.min(CLOSED, this.partDone(placement, structure)));
    // What a platform cuts loose falls into the clouds below it, and nothing of it stays.
    const end = this.reading.marks.endOf(structure.id, this.day);
    if (end?.ending === 'cut loose') risen *= smoothstep(RISE_DAYS, 0, this.day - end.day);
    risen *= leftOfWreck(structure, this.day);
    if (placement.until === undefined) return risen;
    // The wreck is gone before the new walls rise.
    const gone = placement.until - rising;
    if (isCovered(placement.kind)) return risen * (1 - coveredBy(gone, this.day, rising));
    return risen * leftBefore(gone, this.day, rising);
  }

  /**
   * How much of the work on a building shows that people have not finished: up to its closed cloth.
   * Its stakes are pulled out for the first poles, and its panels lie there until the end.
   */
  private wantedOnSite(placement: Placement, plot: number): number {
    const { kind } = placement;
    const project = this.projectOn(plot);
    if (!project) return 0;
    const done = this.laborOn(project);
    // Nobody puts up stakes or racks where nobody is, and nobody leaves racks behind.
    if (this.isSurveyedByHand(project) && !this.attended.has(plot)) return 0;
    if (kind === 'panels') return this.isPileUsed(project) ? 0 : 1;
    if (kind === 'stakes' && this.works.has(plot)) return this.works.hasBegun(plot) ? 0 : 1;
    if (kind === 'stakes') return done < STAKES_UNTIL || !isCovered(project.kind) ? 1 : 0;
    if (this.isInActs(placement)) {
      return this.byHand(placement, this.doneOf(project));
    }
    return Math.min(CLOSED, this.partDone(placement, project));
  }

  /**
   * Whether people build something act by act, see `by-hand.ts`. While the years pass, nobody could
   * follow a single act, and it goes up as all others do.
   */
  private isInActs(placement: Placement): boolean {
    if (this.isPlaying || !this.goesOut) return false;
    const tent = this.tentOf(placement);
    return !!tent && (this.works.has(tent.plot) || !!this.projectOn(tent.plot));
  }

  /** Whether people work outside on this world. Where machines do it, nobody sees an act. */
  private get goesOut(): boolean {
    return this.place.facts.site.outsideShare >= LIFE_BELOW;
  }

  /** The tent behind which something goes up by hand, or has gone up. */
  private tentOf(placement: Placement): Tent | undefined {
    if (placement.plot === undefined) return undefined;
    const { reading } = this;
    if (this.tents?.of !== reading) {
      const { placements } = reading.plan;
      const by = [...tentsIn(placements, reading.state)].map(
        ([row, tent]) => [placements[row]!, tent] as const,
      );
      this.tents = { of: reading, by: new Map(by) };
    }
    return this.tents.by.get(placement);
  }

  /**
   * How much shows of a thing that people put up by hand: what they have really done, and never more
   * than the labor allows.
   */
  private byHand(placement: Placement, done: number): number {
    const { plot, work, part } = this.tentOf(placement)!;
    if (doneOn(work, part, done) <= 0) return 0;
    const finished = this.works.finished(plot) ?? (done < 1 ? partAt(work, done) : Infinity);
    return part < finished ? 1 : part === finished ? CLOSED : 0;
  }

  /** How many racks stand in the yard, or null as long as nobody has looked. */
  private racksOut: number | null = null;
  /** Whether a rack stands in the yard on this day. */
  private isOut(rack: Placement): boolean {
    const racks = (this.racks ??= this.plan.placements.filter(
      ({ kind, plot }) => kind === 'panels' && plot === undefined,
    ));
    const out = racksInYard(panelsInYard(this.state, this.day), racks.length);
    // Where people build by hand, somebody has to be there who brings a rack or takes one along.
    const mayWait = !this.isPlaying && !this.isJump && this.works.isUnderWay;
    if (this.racksOut === null || !mayWait || this.works.isYardAttended) this.racksOut = out;
    return racks.indexOf(rack) < this.racksOut;
  }

  /** Whether people stake out a building while somebody watches. */
  private isSurveyedByHand(project: Project): boolean {
    return !this.isPlaying && this.goesOut && isByHand(this.state, project);
  }

  /** Whether the last panel of a building is in its walls, so that people have taken the racks along. */
  private isPileUsed(project: Project): boolean {
    if (!this.isSurveyedByHand(project)) return false;
    if (this.works.has(project.plot)) return this.works.isPileUsed(project.plot);
    return inWalls(project.kind, this.doneOf(project)) >= 1;
  }

  /** Plots on which somebody has been since people staked them out, or that were there already. */
  private readonly attended = new Set<number>();
  private attend(walked: readonly Outsider[], isNew: boolean): void {
    const waiting = this.plan.placements.filter(
      ({ kind, plot }) => kind === 'stakes' && !this.attended.has(plot!),
    );
    for (const stakes of waiting) {
      const { plot } = stakes;
      const whole = wholeOf(stakes);
      const isThere = walked.some(
        ({ errand, x, z }) =>
          errand &&
          'site' in errand.to &&
          errand.to.site === plot &&
          isIn(whole, [x, z], AT_STAKES),
      );
      if (isNew || isThere) this.attended.add(plot!);
    }
  }

  /** How far the work on a site shows, up to its closed cloth. */
  private laborOn(site: Site): number {
    return Math.min(CLOSED, this.doneOf(site));
  }

  private doneOf(site: Site): number {
    return shareDone(site, this.day, STRUCTURE_TYPES[site.kind].labor);
  }

  /**
   * How far people are with one part of a building. They put up the tunnels of a greenhouse one
   * after the other, and begin the next one before the last one is done.
   */
  private partDone(placement: Placement, site: Site): number {
    const done = this.doneOf(site);
    const tent = this.tentOf(placement);
    const all = this.partsOf(placement);
    const [count, part] = tent
      ? [tent.work.parts.length, tent.part]
      : [all.length, all.indexOf(placement)];
    if (count < 2) return done;
    return clamp((done * (count - 1 + PART_LASTS) - part) / PART_LASTS, 0, 1);
  }

  /**
   * Whether people work behind the cloth of a row. Of several tunnels, some are closed and dark,
   * because everybody is at the next one.
   */
  private isManned(row: number): boolean {
    const placement = this.plan.placements[row]!;
    const { plot, structure } = placement;
    if (plot === undefined || this.partsOf(placement).length < 2) return true;
    const site = structure === null ? this.projectOn(plot) : this.state.structures[structure];
    if (!site || ('builtDay' in site && this.day >= site.builtDay)) return true;
    const done = this.partDone(placement, site);
    return done > 0 && done < 1;
  }

  /** The things of the same kind on the same plot, in the order in which people put them up. */
  private partsOf({ kind, plot, from, structure }: Placement): readonly Placement[] {
    const key = `${kind} ${plot} ${from ?? ''} ${structure ?? ''}`;
    let parts = this.parts.get(key);
    if (!parts) {
      parts = this.plan.placements.filter(
        (one) =>
          one.plot === plot &&
          one.kind === kind &&
          one.from === from &&
          one.structure === structure,
      );
      this.parts.set(key, parts);
    }
    return parts;
  }

  private projectOn(plot: number): Project | undefined {
    return this.state.projects.find((project) => project.plot === plot);
  }

  /** How many panels lie on each stack, by row: in the yard, and beside what people build. */
  private panels(): ReadonlyMap<number, number> {
    const stacks = new Map<number, number>();
    const rows = new Map<number | undefined, number[]>();
    this.plan.placements.forEach(({ kind, plot }, row) => {
      if (kind === 'panels') rows.set(plot, [...(rows.get(plot) ?? []), row]);
    });
    for (const [plot, own] of rows) {
      const project = plot === undefined ? undefined : this.projectOn(plot);
      const all =
        plot === undefined
          ? panelsInYard(this.state, this.day)
          : project
            ? panelsAt(project, this.state, this.day)
            : 0;
      const piled = stacked(all, own.length, PANELS_IN_STACK);
      own.forEach((row, i) => stacks.set(row, piled[i]!));
    }
    this.workedPanels(stacks);
    return stacks;
  }

  /** In which direction the work on a row goes. See `sites.ts`. */
  private turnOf(row: number): Turn {
    const placement = this.plan.placements[row]!;
    const { on } = placement;
    // What is added to a house goes only with it. Something larger takes its place behind the cloth.
    if (!this.isGoing(on === undefined ? placement : this.plan.placements[on]!)) return 'comes';
    const { structure, until } = placement;
    const isCleared =
      structure === null || leftOfWreck(this.state.structures[structure]!, this.day) < 1;
    return until === undefined || isCleared ? 'goes' : 'makes room';
  }

  /** Whether cloth hangs around a house now. */
  private isUnderCloth(row: number): boolean {
    return this.covers.some(({ over, cover }) => over === row && cover > 0.1);
  }

  /** At sea, nothing falls into itself: it appears, and it goes down with its raft. */
  private afloat(
    { kind, structure, from = 0, until = Infinity, replaces }: Placement,
    days: number,
  ): number {
    const { day } = this;
    if (day >= until) return 0;
    if (replaces) return day >= from ? 1 : 0;
    const by = isCovered(kind) ? castUnderCover : risenAt;
    if (structure === null) return by(from, day, days);
    const one = this.state.structures[structure]!;
    const { builtDay, sunkDay, raft } = one;
    const carrier = this.plan.fleet!.rafts.find(({ id }) => id === (raft ?? structure));
    if (sunkDay !== null && day >= sunkDay + SINKING_DAYS) return 0;
    // Waves and salt take the last of a wreck, and nobody has to clear it away.
    const done = Math.max(builtDay, carrier?.from ?? 0, from);
    return by(done, day, days) * leftOfWreck(one, day);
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
    const { ending } = this.reading.marks.endOf(structure, this.day) ?? {};
    return ending !== undefined;
  }

  /**
   * How much of a thing beside a house should stand while somebody watches. When the years go by
   * faster, everything takes more days to rise. That neither brings back what has gone, nor lets
   * what stands in the place of another thing be lower than that was.
   */
  private heldBeside(row: number, wanted: number): number {
    const { placements } = this.plan;
    const { on, spot, until = Infinity, from = 0 } = placements[row]!;
    if (this.day >= until) return Math.min(wanted, this.growthOf(row));
    let held = wanted;
    if (this.day >= from)
      for (let before = row; placements[before]?.replaces; before -= 1) {
        const last = placements[before - 1];
        if (!last || last.on !== on || last.spot !== spot) break;
        held = Math.max(held, this.growthOf(before - 1));
      }
    return held;
  }

  /** Lets everything that stands come nearer to the day by some seconds, or be there at once. */
  private unfold(seconds: number | null): void {
    const { placements } = this.plan;
    const { names, touchdowns, heapOn, neglect } = this.reading;
    const flight = this.pace.days(BUILDING_SECONDS, SHIP_DAYS);
    const away = shipAwayOn(touchdowns, this.day, flight);
    this.away.follow(ONLY, [away], seconds, () => BUILDING_SECONDS);
    this.attend(this.outside, seconds === null || this.isPlaying);
    const wanted = placements.map((p) => this.wantedOf(p));
    if (seconds !== null)
      placements.forEach((p, row) => {
        if (p.kind === 'beside') wanted[row] = this.heldBeside(row, wanted[row]!);
      });
    const { sites } = this.reading.layout;
    if (seconds === null) sites.jump();
    this.risen.follow(
      names,
      sites.inTurn(
        wanted,
        (row) => (seconds === null ? wanted[row]! : this.growthOf(row)),
        (row) => this.turnOf(row),
        this.watched.closeUp && this.target ? this.target.placement : null,
      ),
      seconds,
      (row) => {
        const { kind, replaces, isReplaced, until = Infinity } = placements[row]!;
        // One thing in the place of another: nobody may see the gap between them.
        const isSwap = this.day >= until ? isReplaced : replaces;
        if (isSwap || this.isInActs(placements[row]!)) return AT_ONCE;
        if (!this.watched.playing && (kind === 'stakes' || kind === 'panels'))
          return this.isJump ? AT_ONCE : SETS_UP;
        const height = heightOf(placements[row]!);
        // While the years stand still, a thing is due at once, and rises evenly in its time.
        return this.watched.playing ? paceOf(kind, height) : secondsFor(kind, height) * STEEPEST;
      },
      (row) => !this.isGoing(placements[row]!),
    );
    this.stores.follow(ONLY, [this.storesNow(seconds)], seconds, () => STORES_SECONDS);
    const soil = heapOn(this.day);
    const isLittle = !this.watched.playing && Math.abs(soil - this.heap) < LITTLE_SOIL;
    this.isHeapQuiet = isLittle;
    const heaping = isLittle ? QUIET_HEAP_SECONDS : HEAP_SECONDS;
    this.heaped.follow(ONLY, [soil], seconds, () => heaping);
    this.fallen.follow(
      names,
      placements.map((p) => neglect.at(this.ownerOf(p), this.day).wreck),
      seconds,
      () => FALLING_SECONDS,
    );
  }

  /** How full the shelves are. While years fly, that is a mean over what somebody can follow. */
  private storesNow(seconds: number | null): number {
    if (seconds === null) return this.reading.signs.stores(this.day);
    const mean = this.reading.signs.stores(this.day, this.pace.days(STORES_SPAN, 0));
    return this.shelves.near(mean, WAVERS);
  }

  /** Whether something in the picture is still on its way to the day that is shown. */
  get isUnfolding(): boolean {
    return !this.isStill || !this.heaped.isSettled || this.works.isPuttingOut;
  }

  /** Whether nothing is on its way that anybody would see, but perhaps a little soil. */
  get isQuiet(): boolean {
    return this.isStill && (this.isHeapQuiet || this.heaped.isSettled);
  }

  /** Whether everything but the heap is where it should be. */
  private get isStill(): boolean {
    const { away, risen, fallen, burning, stores, rooms } = this;
    // Whoever has gone out since, or was kept for the eye that left, would be there twice.
    if ((this.isGuessed && !this.isOutdated) || (rooms.hasKept && !this.isOnTheWay)) return false;
    // A page that stands still lights no lamps by itself when somebody comes home or leaves, here or
    // next door. While the eye flies to the next window, that waits, because the town would be laid
    // out anew.
    const isFlying = this.isOnTheWay;
    const isLitRight =
      this.isPlaying || isFlying || (!this.isTwice && this.litFor === this.awayFromHouse);
    return (
      isLitRight &&
      [away, risen, fallen, burning, stores, rooms].every(({ isSettled }) => isSettled)
    );
  }

  /** The house that the descent ends at. */
  get house(): number | null {
    return this.target && this.plan.placements[this.target.placement]!.structure;
  }

  /** Whether people have taken something apart, or begun to carry its wreck away. */
  private isTakenApart(structure: number | null): boolean {
    if (this.reading.marks.endOf(structure, this.day)?.ending === 'taken apart') return true;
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
    const known = this.reading.layout.bends.get(row);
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
    this.reading.layout.bends.set(row, bend);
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

  /**
   * Middle of all homes that this colony ever builds. As long as it lives on, nobody knows them all,
   * and the middle moves over to a new one as that one rises.
   */
  get middle(): Vector3 {
    const { isGrowing } = this.reading;
    const middle = new Vector3();
    let all = 0;
    this.plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || isSite(p)) return;
      const share = isGrowing ? this.growthOf(row) : 1;
      middle.addScaledVector(new Vector3(p.x, p.y, p.z), share);
      all += share;
    });
    // Until the first house stands, everybody lives in the ship.
    const ship =
      all < 1 ? this.plan.placements.find(({ kind }) => kind === 'home-ship') : undefined;
    if (ship) return middle.addScaledVector(new Vector3(ship.x, ship.y, ship.z), 1 - all);
    return middle.divideScalar(Math.max(1, all));
  }

  /** Where people live and work on the shown day. Fields, wells, and power stand outside of it. */
  livedIn(): Vector3[] {
    return this.plan.placements
      .filter((p, row) => LIVED_IN.has(p.kind) && !isSite(p) && this.growthOf(row) > 0.3)
      .map(({ x, y, z }) => new Vector3(x, y, z));
  }

  /**
   * Gives someone the front window of every home that they ever live in. Whoever is let go before the
   * eye of the visitor, with `isSeen`, keeps it until the eye has left.
   */
  follow(person: number | null, isSeen = false): void {
    this.followed = person;
    if (person === null && isSeen) return;
    this.giveFront(person);
  }

  /**
   * The eye is nearer to the next window now, so the lamp there throws the shadows. The rooms that it
   * comes from stay as they are, because their lamps would go out for whoever is let go, and all of
   * the town would be laid out anew while the eye flies.
   */
  passMiddle(): void {
    this.isBehind = true;
    this.town.setLights(this.burnsNow, this.target);
  }

  /** The eye turns away from a window, or has left it with null. */
  leave(window: TargetWindow | null): void {
    this.leaving = window;
    this.isBehind = false;
    this.isOnTheWay = window !== null;
    if (!window && this.atFront !== this.followed) this.giveFront(this.followed);
  }

  /** The eye has come to its window. What it has left stays drawn, but changes like all others. */
  arrive(): void {
    this.isOnTheWay = false;
  }

  get isLeaving(): boolean {
    return this.leaving !== null && !this.isBehind;
  }

  private giveFront(person: number | null): void {
    this.atFront = person;
    this.stays = assignWindows(this.state.people, this.reading.lastDay, person);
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

  /** Whether cloth hangs before the window of somebody, because people work on their home. */
  isHidden(person: number): boolean {
    const home = this.stays.find(
      (stay) => stay.person === person && stay.from <= this.day && this.day < stay.to,
    );
    const row = home ? this.rowOf(home.house) : null;
    return row !== null && this.isUnderCloth(row);
  }

  /** Middle of the target window in the world, once `appear` has built the town. */
  get window(): Vector3 | null {
    return this.target && this.town.windowPosition(this.target);
  }

  /** How far people have switched on their lamps because a day is dark, see `lid.ts`. `moveTo` lights them. */
  gloom = 0;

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
    const { state } = this;
    this.isJump ||= Math.abs(day - this.day) > LEAP;
    this.day = day;
    this.clock = clock;
    this.passed = passed;
    const moved = this.pace.moveTo(day, passed, playing);
    // For a tool, no time passes from one picture to the next.
    const seconds = this.isExact || (moved === 0 && !playing && passed === 0) ? null : moved;
    if (seconds === null) this.isNewPicture = true;
    // Everything in the picture changes now, so what the eye has left may change as well.
    if (this.isBehind && (seconds === null || playing)) this.leave(null);
    this.isPlaying = playing;
    this.isJump ||= seconds === null || playing;
    if (this.isJump) this.movingOut.jump();
    this.unfold(seconds);
    const areUpToIt = feelLikeSitting(this.reading.signs.morale(day), this.outdoors);
    this.sitters = areUpToIt
      ? sittersOn(state, day, this.reading.errands.canSpare(day, this.hour))
      : [];
    this.light(seconds);
  }

  /** Lights the lamps of this moment within some seconds, or at once with null. */
  private light(seconds: number | null): void {
    const { state, plan } = this;
    const { away, guests } = this.traffic.whereabouts(this.walkedTo);
    this.litFor = this.awayFromHouse;
    this.standIns = this.findStandIns(away);
    const lights = windowLights({
      placements: plan.placements,
      structures: state.structures,
      // Whoever is outside has left no lamp burning at home.
      stays: this.staysNow
        .filter(({ person }) => !away.has(person))
        .map((stay) => this.lampOf(stay)),
      guests,
      signs: this.reading.signs,
      populated: this.day < this.reading.neglect.endedDay,
      day: this.day,
      clock: this.hour,
      gloom: this.gloom,
    });
    lightShip(lights, plan.placements, state, this.day, this.hour, this.movingOut.aboard);
    plan.placements.forEach((_, row) => {
      if (this.growthOf(row) < 1) lights.fill(0, row * MAX_LAMPS, (row + 1) * MAX_LAMPS);
    });
    this.litHomes = plan.placements.reduce(
      (sum, p, row) =>
        p.kind === 'house' && lights[row * MAX_LAMPS]! > 0 && !this.isUnderCloth(row)
          ? sum + 1
          : sum,
      0,
    );
    this.due = lights;
    const wanted = lights.slice();
    plan.placements.forEach(({ kind, structure }, row) => {
      if (kind === 'house' && this.rooms.isWaiting(structure))
        wanted.fill(0, row * MAX_LAMPS, (row + 1) * MAX_LAMPS);
    });
    this.lights = Float32Array.from(
      this.burning.follow(this.reading.names, wanted, seconds, () => LAMP_SECONDS),
    );
  }

  /**
   * Puts everything into the picture. With `closeUp`, people stand in the rooms near the target.
   * `isSure` is set once it is known who is at home.
   */
  appear(closeUp: boolean, watch: Watch, isSure = false): void {
    const { state, plan, lights, day } = this;
    const homes = this.homeRows();
    this.isGuessed = closeUp && this.isOutdated;
    const atHome = closeUp ? this.households() : [];
    const inside = this.rooms
      .fit(
        atHome,
        this.passed,
        (house) => {
          const row = homes.get(house);
          return row !== undefined && this.isInSight(row) ? lights[row * MAX_LAMPS]! : null;
        },
        {
          atOnce: this.isNewPicture || !closeUp,
          playing: watch.playing,
          isLeft: (house) => this.isLeftBehind(homes.get(house)!),
        },
      )
      .map((one) => ({ ...one, row: homes.get(one.house)! }));
    const flying = this.shipHeight();
    const wind = this.place.facts.site.windMetersPerSecond;
    this.rotors = [];
    // What nobody has carried out of the hold is on no shelf.
    const { ship } = state;
    const stores = this.stores.at(0) * (ship ? unloadedBy(ship, day) : 1);
    const { shown, apron, covers } = this.reading.layout.sites.on(
      plan.placements.map((_, row) => this.growthOf(row)),
      (row) => this.turnOf(row),
    );
    this.covers = covers;
    this.directWorks(covers, watch.seen && !watch.calm);
    plan.placements.forEach((p, row) => {
      if (this.isInActs(p) && this.works.has(p.plot)) apron[row] = this.works.apron(p.plot!);
    });
    const stocks = this.stocksNow(stores, watch.walked, watch.seen && !watch.calm);
    const lanterns: Fixture[] = [];
    for (const cover of covers) {
      const { over, at } = cover;
      const { plot } = plan.placements[over]!;
      if (!this.isInActs(plan.placements[over]!) || !this.works.has(plot)) continue;
      Object.assign(cover, this.works.shown(plot!));
      const { rows } = this.tentOf(plan.placements[over]!)!;
      for (const row of rows) shown[row] = this.works.isWhole(plot!) ? 1 : 0;
      const lamp = this.works.lampOn(plot!);
      if (!lamp) continue;
      const [x, z] = lamp;
      const lantern = { ...at, kind: 'deck-lamp' as const, variant: 0, x, z, y: this.floor(x, z) };
      const isDark =
        this.hour === null ||
        this.hour < DAYLIGHT[0] ||
        this.hour > DAYLIGHT[1] ||
        this.gloom > 0.5;
      lanterns.push({ placement: lantern, lit: isDark ? 255 : 0 });
    }
    const panels = this.panels();
    const built = this.works.changes;
    const fixtures = [...this.fixtures(), ...lanterns];
    const [firstCloth, firstFixture] = [1, 2].map(
      (n) => plan.placements.length + n * covers.length,
    ) as [number, number];
    const firstInside = firstFixture + fixtures.length;
    const around = [...covers.map((one) => one.scaffold), ...covers.map(({ cover }) => cover)];
    let stones = 0;
    const placements = [
      ...plan.placements.map((p, row) => {
        if (p.kind === 'landing-ship' && flying) return { ...p, y: p.y + flying };
        if (p.kind === 'stores-rack') return { ...p, variant: stocks.racks[p.variant]! };
        if (p.kind === 'panels') return { ...p, variant: withPieces(p.variant, panels.get(row)!) };
        if (p.kind === 'home-ship-load' && ship) return { ...p, variant: stocks.load };
        if (p.kind === 'stone') {
          const lean = this.reading.leaning.at((stones += 1) - 1, this.day);
          return lean === 0 ? p : { ...p, roll: (p.roll ?? 0) + lean };
        }
        if (p.kind === 'electronics-works' && atWork(this.hour) && lights[row * MAX_LAMPS]! > 0)
          return { ...p, kind: 'staffed-electronics-works' as const };
        const rotor = p.kind === 'wind-turbine' ? rotorOf(p, row, state, this.day, wind) : null;
        if (rotor) this.rotors.push(rotor);
        return p;
      }),
      ...covers.map(({ at }) => ({ ...at, kind: 'scaffold' as const })),
      ...covers.map(({ at }) => ({ ...at, kind: 'site-cloth' as const })),
      ...fixtures.map(({ placement }) => placement),
      ...inside.map(({ placement, row }) => ({ ...placement, host: row })),
    ];
    const allLights = new Float32Array(placements.length * MAX_LAMPS);
    allLights.set(lights);
    const isAtWork =
      day < this.reading.neglect.endedDay &&
      (this.hour === null || (this.hour > SITE_HOURS[0] && this.hour < SITE_HOURS[1]));
    const [from, to] = DAYLIGHT;
    const daylight =
      this.hour === null
        ? 0
        : smoothstep(from - 0.07, from, this.hour) * smoothstep(to + 0.07, to, this.hour);
    const siteLamp = isAtWork
      ? lerp(SITE_LAMP.dark, SITE_LAMP.day, daylight * (1 - this.gloom))
      : 0;
    covers.forEach(({ over, cover, at }, i) => {
      // Nobody sees the windows of a house through the cloth. The cloth itself shines instead.
      const house = over * MAX_LAMPS;
      for (let lamp = house; lamp < house + MAX_LAMPS; lamp += 1) allLights[lamp]! *= 1 - cover;
      const { lamps } = objectModel('site-cloth', at.variant);
      const level = this.isManned(over) ? (siteLamp * cover ** 2) / lamps.length : 0;
      const first = (firstCloth + i) * MAX_LAMPS;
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
      const house = lights.subarray(p.row * MAX_LAMPS, (p.row + 1) * MAX_LAMPS);
      allLights.set(house, (firstInside + i) * MAX_LAMPS);
    });

    // Neglect moves in small steps, so that the settlement is not rebuilt for every day.
    const wear = placements.map((p, row) => this.wearOf(p, row));
    const marks = placements.map((p) => this.reading.marks.at(this.ownerOf(p), this.day));
    const beds = this.reading.signs.beds(this.day);
    const hoar = this.reading.warmth?.hoar(this.day);
    // What people do act by act is told to the town as it happens, see `restate`. Of that, only what
    // changes more than the thing itself is a reason to lay out the town anew.
    const isWorked = [...covers, ...covers].map(({ over }) =>
      this.isInHands(plan.placements[over]!),
    );
    const key = [
      placements
        .flatMap((p) => (STOCKED.has(p.kind) ? [this.isInHands(p) ? 'worked' : p.variant] : []))
        .join('/'),
      ...plan.placements.map((p, row) => {
        const share = this.growthOf(row);
        // Most of all things have been here since long before, and always will be.
        if (p.structure === null && p.from === undefined && share >= 1) return '';
        return `${Math.round(share * RISING_STEPS)}`;
      }),
      ...around.map((share, i) => (isWorked[i] ? 'worked' : Math.round(share * RISING_STEPS))),
      ...apron.map((share) => Math.round(share * RISING_STEPS)),
      ...covers.map(({ over }, i) => (isWorked[i] ? `${over} ${shown[over]}` : over)),
      ...fixtures.map(({ placement }) => JSON.stringify(placement)),
      flying,
      this.reading.leaning.shaken(this.day).toFixed(1),
      placements.filter(({ kind }) => kind === 'staffed-electronics-works').length,
      ...wear,
      ...marks,
      ...inside.map(
        ({ key, placement }) => `${key}/${placement.variant}/${placement.scale.toFixed(2)}`,
      ),
    ].join();
    if (key !== this.reading.layout.shownKey) {
      this.reading.layout.shownKey = key;
      this.town.setSettlement(
        placements,
        plan.paths,
        (row) => shown[row] ?? around[row - shown.length] ?? 1,
        (row) => wear[row]!,
        (row) => marks[row]!,
        (row) => apron[row] ?? 1,
      );
      this.restated = built;
    }
    this.town.tread(this.isNewPicture || watch.playing ? null : watch.walked);
    if (this.reading.layout.flotilla !== this.town.flotilla)
      this.town.setFlotilla(this.reading.layout.flotilla);
    this.reading.layout.flotilla?.moveTo(this.day);
    this.town.setWarmth(this.reading.warmth?.rings(this.day) ?? []);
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
    this.town.setTones(
      placements.map(({ kind, structure, variant }) =>
        kind === 'house' && isEarthen(variant) ? this.reading.ages.toneAt(structure, this.day) : 1,
      ),
    );
    this.burnsNow = allLights;
    this.liveIndoors(inside, firstInside, watch.walked);
    this.town.gloom = this.gloom;
    this.town.setLights(allLights, this.isBehind ? this.target : (this.leaving ?? this.target));
    this.sendOut(closeUp, watch);
    // Only now it is known who is out and who has guests. In a new picture, nobody has seen the
    // rooms yet, so they are right from the first moment.
    const roomsOf = (all: readonly Inside[]): string =>
      all.map(({ house, key }) => `${house} ${key}`).join();
    const isRight = !closeUp || roomsOf(this.households()) === roomsOf(atHome);
    if (this.isNewPicture && !isSure && !isRight) {
      this.appear(closeUp, watch, true);
      return;
    }
    this.isTwice = !isRight && !this.isOutdated;
    this.move(watch.walked, true, !watch.playing);
  }

  /** Lets those who are drawn in the rooms live there, in the rows that begin with `first`. */
  private liveIndoors(
    inside: readonly (Inside & { row: number })[],
    first: number,
    walked: number,
  ): void {
    const { state, plan, day } = this;
    const sample = state.history.findLast((line) => line.day <= day);
    const power = sample ? sample.powerGeneration / Math.max(1, sample.powerDemand) : 1;
    this.walkers.live(day, this.hour);
    const homes = new Map<number, Home & { guests: Guest[] }>();
    inside.forEach(({ person, house, placement, row }, i) => {
      const building = plan.placements[row]!;
      const world = this.walkers.worldIndoors(building.heading);
      const room = {
        seed: house,
        world,
        celsius: celsiusAtHome(power),
        eye: STREET,
        restless: RESTLESS,
      };
      const guests: Guest[] = [];
      const home = homes.get(house) ?? {
        ...{ house, building, room, guests },
        away: this.awayFrom(row),
      };
      homes.set(house, home);
      const self = { ...this.walkers.selfOf(person), suitKilograms: 0 };
      home.guests.push({ row: first + i, person, placement, self });
    });
    this.indoors.settle([...homes.values()], walked, this.isNewPicture);
  }

  /** Who lives behind which window, without those who have not gone in at their new door yet. */
  private get staysNow(): readonly Stay[] {
    return this.stays.filter(({ person }) => !this.movingOut.isUnderWay(person));
  }

  /** Where somebody sleeps, as the picture shows it: a house, `ABOARD`, or null without a bed. */
  homeOf(person: number): number | null {
    return this.movingOut.isUnderWay(person) ? ABOARD : bedOf(this.state, person, this.day);
  }

  /** Whether somebody is up at home by their habits, or because they have just come in. */
  private isUp(stay: Stay): boolean {
    return awakeAtHome(this.lampOf(stay), this.hour);
  }

  /** The stay of somebody with the lamp that they light today. */
  private lampOf(stay: Stay): Stay {
    const isStandIn = this.standIns.get(stay.house)?.person === stay.person;
    const isHome = !stay.followed && this.atHome.has(stay.person);
    if (!isStandIn && !isHome) return stay;
    return { ...stay, slot: isStandIn ? 0 : stay.slot, followed: stay.followed || isHome };
  }

  /** Whether somebody is old enough to be drawn in a room. */
  private readonly isDrawn = ({ person }: Stay): boolean =>
    this.day - this.state.people[person]!.bornDay >= DRAWN_FROM * DAYS_PER_YEAR;

  /** Those who live in a house on the shown day. */
  private residentsOf(house: number | null): Stay[] {
    const { day } = this;
    return this.staysNow.filter((one) => one.house === house && one.from <= day && day < one.to);
  }

  /**
   * Whoever is up in the watched house takes the lamp at the front while its owner is not there, or
   * the room would be dark with somebody in it. They keep it until then. The same goes for the house
   * that the eye is leaving.
   */
  private findStandIns(away: ReadonlySet<number>): ReadonlyMap<number, Stay> {
    const found = new Map<number, Stay>();
    if (this.isPlaying && this.isFlight) return found;
    const { leaving, plan, house, standIns } = this;
    const left = leaving && plan.placements[leaving.placement]!.structure;
    for (const one of new Set([house, left])) {
      if (one === null) continue;
      const up = this.residentsOf(one)
        // The room would look empty in the light of a small child.
        .filter((stay) => !away.has(stay.person) && this.isUp(stay) && this.isDrawn(stay))
        .sort((a, b) => a.slot - b.slot);
      if (up.length === 0 || up[0]!.slot === 0) continue;
      const before = standIns.get(one)?.person;
      found.set(one, up.find(({ person }) => person === before) ?? up[0]!);
    }
    return found;
  }

  /** Who is away from the watched house, and who is a guest there, in one word. */
  private get awayFromHouse(): string {
    const { house, traffic, walkedTo } = this;
    if (!this.watched.closeUp || house === null || traffic.isEmpty) return '';
    const { away, guests } = traffic.whereabouts(walkedTo);
    const out = this.residentsOf(house).flatMap(({ person }) => (away.has(person) ? [person] : []));
    return `${house} ${out.join()} ${guests.get(house)?.join() ?? ''}`;
  }

  /**
   * Whether somebody has left home, for an errand or for the bench, and if they are on the way back.
   * Null while they are at home or years fly by.
   */
  goneOut(person: number): Pick<Gone, 'homeward'> | null {
    if (this.isFlight) return null;
    const gone = this.traffic.gone(this.walkedTo).get(person);
    if (gone) return gone;
    if (!this.atBench.some((one) => one.person === person)) return null;
    // The visit to the bench knows the last steps to it and away from it.
    return { homeward: this.outside.some((one) => one.person === person && one.homeward) };
  }

  /** Notes who of the watched house has just gone in at the door. */
  private noteArrivals(): void {
    const { gone: before, traffic, walkedTo } = this;
    this.gone = traffic.gone(walkedTo);
    if (!before || !this.watched.closeUp || this.isFlight) return;
    for (const { person } of this.residentsOf(this.house)) {
      const was = before.get(person);
      if (was?.homeward && !this.gone.has(person)) this.atHome.comes(person, was.errand.kind);
    }
  }

  /** The way into the hold, to where nobody sees from outside who is there. */
  get hold(): Passage | null {
    return this.reading.layout.places.of({ place: 'hold' }, 0)?.passage ?? null;
  }

  /** What the hold and the shelves show. They change beside whoever unloads, or by themselves. */
  private stocksNow(
    stores: number,
    seconds: number,
    isSeen: boolean,
  ): { load: number; racks: readonly number[] } {
    const { ship } = this.state;
    const { places } = this.reading.layout;
    const racks = Array.from({ length: RACKS }, (_, rack) => rackStep(rack, stores));
    if (!ship) return { load: 0, racks };
    const atOnce = this.isJump || !isSeen || this.planned === null;
    const wanted = loadOn(ship, this.day);
    const next = this.unloading.nextLoad(wanted);
    // What hides people in the hold goes while none of them is on the ramp.
    const isHeld = places.hidesElsewhere(next) && this.traffic.isSeenInHold(this.walkedTo);
    const load = this.unloading.loadAt(isHeld && !atOnce ? null : wanted, seconds, atOnce);
    const isOther = places.hidesElsewhere(load);
    places.showLoad(load);
    if (isOther) this.traffic.moveHold();
    const isLoaded = unloadedBy(ship, this.day) < 1;
    this.unloading.lay(isLoaded ? places.unloading : null, atOnce);
    return { load, racks: this.unloading.shelvesAt(racks, seconds, atOnce) };
  }

  /** Tells those who build act by act what the state says now. */
  private directWorks(covers: readonly Cover[], isSeen: boolean): void {
    const { placements, paths } = this.plan;
    const wayOf = (row: number): ArrayLike<number> =>
      paths.find(({ placement }) => placement === row)?.points ?? [];
    const rows = (kind: ObjectKind, plot?: number): number[] =>
      placements.flatMap((p, row) => (p.kind === kind && p.plot === plot ? [row] : []));
    const sites = placements.flatMap((p, row): SiteNow[] => {
      const tent = this.isInActs(p) ? this.tentOf(p) : undefined;
      // One thing speaks for all of a building.
      if (!tent || tent.part > 0 || tent.rows[0] !== row) return [];
      const { plot, work } = tent;
      const project = this.projectOn(plot);
      if (!project && this.works.isLeft(plot)) return [];
      const own = covers.find((one) => this.tentOf(placements[one.over]!)?.plot === plot);
      const part = own ? this.tentOf(placements[own.over]!)!.part : 0;
      const [stakes] = rows('stakes', plot);
      const isOurs = (one: Placement): boolean => this.tentOf(one)?.plot === plot;
      const ground = groundOf(placements.filter(isOurs), work.isEndways);
      const now = this.works.finished(plot) ?? part;
      const standing = placements.filter(
        (one, i) => this.growthOf(i) > 0 && !(isOurs(one) && this.tentOf(one)!.part >= now),
      );
      return [
        {
          ...{ plot, work, ground, part, cover: own ?? null },
          ...{ done: project ? this.doneOf(project) : 1 },
          whole: placements.filter(isOurs).map(wholeOf),
          walls: wallsBeside(
            ground,
            standing,
            covers.filter(({ over }) => !isOurs(placements[over]!)),
          ),
          panels: project ? panelsAt(project, this.state, this.day) : 0,
          racks: rows('panels', plot).map((one) => placements[one]!),
          way: stakes === undefined ? [] : wayOf(stakes),
        },
      ];
    });
    const racks = rows('panels').map((row) => placements[row]!);
    const first = placements.findIndex(({ kind, plot }) => kind === 'panels' && plot === undefined);
    const way = first < 0 ? [] : [...rows('panels').map(wayOf), []].find((one) => one.length > 0);
    const { gate } = this.plan;
    const yard =
      !this.isPlaying && gate && way && way.length > 0
        ? { racks, panels: panelsInYard(this.state, this.day), way, gate }
        : null;
    this.works.follow(
      sites,
      yard,
      (from, to) => this.reading.layout.places.between(from, to, () => true),
      this.isJump || !isSeen || this.planned === null,
    );
  }

  /** Whether people change a thing act by act: a site, its racks, or those of the yard. */
  private isInHands(placement: Placement): boolean {
    const { kind, plot } = placement;
    if (kind !== 'panels') return this.isInActs(placement) && this.works.has(plot);
    if (this.isPlaying || !this.works.isUnderWay) return false;
    return plot === undefined || (this.works.has(plot) && !!this.projectOn(plot));
  }

  /** The number of pieces on each rack of a site that people build act by act, and of the yard. */
  private workedPanels(stacks: Map<number, number>): void {
    const { placements } = this.plan;
    const rows = (plot?: number): number[] =>
      placements.flatMap((p, row) => (p.kind === 'panels' && p.plot === plot ? [row] : []));
    const pile = (own: readonly number[], all: number): void =>
      stacked(all, own.length, PANELS_IN_STACK).forEach((count, i) => stacks.set(own[i]!, count));
    if (this.isPlaying || !this.works.isUnderWay) return;
    pile(rows(), this.works.inYard);
    for (const plot of new Set(placements.map((p) => p.plot)))
      if (plot !== undefined && this.works.has(plot) && this.projectOn(plot))
        pile(rows(plot), this.works.pile(plot));
  }

  /** Shows at once what somebody has just done, without laying out the town anew. */
  private restate(): void {
    if (this.restated === this.works.changes) return;
    this.restated = this.works.changes;
    const { placements } = this.plan;
    const panels = this.panels();
    const rows = new Map<number, { variant: number; grown: number }>();
    this.covers.forEach((cover, i) => {
      const { plot } = placements[cover.over]!;
      if (!this.isInActs(placements[cover.over]!) || !this.works.has(plot)) return;
      Object.assign(cover, this.works.shown(plot!));
      const { variant } = cover.at;
      rows.set(placements.length + i, { variant, grown: cover.scaffold });
      rows.set(placements.length + this.covers.length + i, { variant, grown: cover.cover });
    });
    placements.forEach((p, row) => {
      if (p.kind !== 'panels') return;
      rows.set(row, {
        variant: withPieces(p.variant, panels.get(row)!),
        grown: this.growthOf(row),
      });
    });
    this.town.restate(rows);
  }

  /** What a visitor looks at, who may be far from the window that the film ends at. */
  private get middleOfInterest(): { x: number; z: number } {
    const { near, target } = this;
    return near ?? (target ? this.plan.placements[target.placement]! : { x: 0, z: 0 });
  }

  /** The row of every house, by the number of its structure. */
  private homeRows(): Map<number, number> {
    return new Map(
      this.plan.placements.flatMap(({ kind, structure }, row): [number, number][] =>
        kind === 'house' && structure !== null ? [[structure, row]] : [],
      ),
    );
  }

  /** Whether people are drawn in the rooms of a house. */
  private isInSight(row: number): boolean {
    return this.awayFrom(row) < SIGHT;
  }

  /** Whether a house stands around the window that the eye leaves, and not around the next one. */
  private isLeftBehind(row: number): boolean {
    const { leaving, isOnTheWay, middleOfInterest: next } = this;
    if (!leaving || !isOnTheWay) return false;
    const { placements } = this.plan;
    const [{ x, z }, old] = [placements[row]!, placements[leaving.placement]!];
    return Math.hypot(x - old.x, z - old.z) < Math.hypot(x - next.x, z - next.z);
  }

  /** How far a house is from what is looked at, or from what the eye has just looked at. */
  private awayFrom(row: number): number {
    const { leaving, middleOfInterest } = this;
    const { placements } = this.plan;
    const { x, z } = placements[row]!;
    const places = [middleOfInterest, ...(leaving ? [placements[leaving.placement]!] : [])];
    return Math.min(...places.map((place) => Math.hypot(x - place.x, z - place.z)));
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

  /** The buildings that nobody can use because of what people build now. */
  private shutNow(): ReadonlySet<number> {
    const key = this.covers.map(({ over, at }) => `${over} ${at.variant}`).join();
    if (this.shut.key !== key)
      this.shut = { key, rows: shutBy(this.covers, this.plan, this.blocked) };
    return this.shut.rows;
  }

  /** Fits the people outside to the day. While years pass, that happens a few times a second. */
  private sendOut(closeUp: boolean, { walked, seen, exact, playing, calm }: Watch): void {
    const { state, plan, planned, target, leaving, near, day, hour } = this;
    const shut = this.shutNow();
    this.watched = { closeUp, playing, calm };
    const key = `${playing} ${day} ${hour?.toFixed(3)} ${closeUp && target?.placement} ${leaving?.placement} ${this.followed} ${this.host} ${this.isWatched} ${this.atHome.version} ${near?.x} ${near?.z} ${[...shut].join()}`;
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
    this.walkers.live(day, hour);
    if (anew) {
      this.works.settle();
      this.movingOut.jump();
    }
    const fast = playing && planned !== null && Math.abs(day - planned.day) > FAST_DAYS;
    this.isFlight = fast;
    const { dayHours } = this.place.facts.site;
    const left = leaving && plan.placements[leaving.placement]!.structure;
    const looksInto = (house: number | null): boolean =>
      closeUp && house !== null && (house === this.house || house === left);
    this.atHome.begin(fast ? null : { day, clock: hour, dayHours }, {
      person: (person) => looksInto(this.homeOf(person)),
      house: looksInto,
    });
    const gone: ReadonlyMap<number, Gone> = anew ? new Map() : this.traffic.gone(walked);
    if (anew || fast) this.gone = null;
    const stayIn = new Set<number>();
    for (const { person } of this.atBench) stayIn.add(person);
    if (fast) {
      // Each evening is another one, so whoever is in the room stays there.
      for (const person of [this.followed, this.host]) if (person !== null) stayIn.add(person);
      if (closeUp && target)
        for (const { person } of this.residentsOf(this.house)) stayIn.add(person);
    }
    // Neither that room nor the next one changes until the eye is there, so nobody may leave them.
    if (closeUp && left !== null)
      for (const { person } of [...this.residentsOf(left), ...this.residentsOf(this.house)])
        if (fast || !gone.has(person)) stayIn.add(person);
    for (const person of this.atHome.called) stayIn.add(person);
    // Whoever is on the way home from work does not turn around.
    for (const [person, { errand }] of gone) if (errand.isReturn) stayIn.add(person);
    const bondOf = bondsOn(state, day);
    const stands = (row: number): boolean => {
      const { structure, until } = plan.placements[row]!;
      const isThere =
        structure === null || statusAt(state.structures[structure]!, day) === 'working';
      // Whoever is cut off by a gap stays where they are.
      const isCutOff = plan.crossed
        ?.get(row)
        ?.some((cell) => !this.reading.layout.flotilla!.hasRaft(cell));
      // Those who live in a house that others build on have a gate in the scaffold.
      return isThere && !isCutOff && !shut.has(row) && (until === undefined || until > day);
    };
    const middle = this.middleOfInterest;
    /** Days that pass in a second. In a still picture, an evening has no end. */
    const pace = planned && !anew ? (day - planned.day) / (walked - planned.seconds) : 0;
    const secondsUntil = (at: number): number =>
      hour !== null && pace > 0 ? ((at - hour) * dayHours) / 24 / pace : Infinity;
    const ask = (): Outings => {
      const found = this.reading.errands.on(
        ...([
          day,
          hour,
          this.outdoors,
          new Set([...stayIn, ...[...this.keepers.values()].flat()]),
        ] as const),
        (coming, circles, homes) =>
          // Nobody could see a circle come together while the years fly by.
          fast
            ? new Set()
            : this.traffic.choose(coming, {
                ...{ circles, homes, near: middle, stands, bondOf, anew },
                secondsLeft: ({ hours: { to } }) => secondsUntil(to),
              }),
        {
          elsewhere: new Set(this.atBench.map(({ person }) => person)),
          hasGround: (playing) => this.reading.layout.places.hasGround(playing),
        },
      );
      const errands = found.errands.filter(({ people, kind }) => !this.atHome.isDone(people, kind));
      return this.withWorks({ ...found, errands });
    };
    if (fast) this.keepers = new Map();
    let outings = ask();
    if (!fast) {
      const before = new Set([...this.keepers.values()].flat());
      this.keepers = this.findKeepers(outings, gone);
      if ([...this.keepers.values()].flat().some((person) => !before.has(person))) outings = ask();
    }
    this.isJump = false;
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
        near: middle,
        ...{ bondOf, anew, fast, stands, secondsUntil },
      },
      this.looksOf,
    );
    this.planned = { key, day, seconds: walked };
    this.isOutdated = false;
    if (!fast && !calm && !playing) this.bringSomebodyHome(outings, walked, anew);
    // Only now it is known who is outside, and nobody has seen their lamps burn.
    if (anew && this.isNewPicture) {
      this.walkedTo = walked;
      this.light(null);
      this.burnsNow.set(this.lights);
      this.town.setLights(this.burnsNow, this.isBehind ? this.target : (leaving ?? target));
    }
  }

  /**
   * Who stays at home or comes back so that the watched room is not empty, by house, and the same where
   * whoever the page tells of lives, because the eye may go there at any moment.
   */
  private findKeepers(
    { errands, homes }: Outings,
    gone: ReadonlyMap<number, Gone>,
  ): ReadonlyMap<number, readonly number[]> {
    const { day, state, keepers, followed, host } = this;
    const told = [followed, host].filter((person) => person !== null);
    const houses = new Set(told.map((person) => this.homeOf(person)));
    if (this.watched.closeUp) houses.add(this.house);
    const goes = new Set(errands.flatMap(({ people }) => people));
    const away = new Set([...gone.keys(), ...this.atBench.map(({ person }) => person)]);
    const found = new Map<number, readonly number[]>();
    const isGrown = (person: number): boolean =>
      day - state.people[person]!.bornDay >= GROWN * DAYS_PER_YEAR;
    for (const house of houses) {
      if (house === null || house === ABOARD) continue;
      const residents = this.residentsOf(house)
        .filter(this.isDrawn)
        .sort(
          (a, b) =>
            Number(told.includes(b.person)) - Number(told.includes(a.person)) || a.slot - b.slot,
        )
        .map((stay): Resident => {
          const { person } = stay;
          // Whoever the page tells of is up as soon as the eye goes to their window.
          const isUp = told.includes(person)
            ? awakeAtHome({ person, followed: true }, this.hour)
            : this.isUp(stay);
          const isIn = isUp && !away.has(person);
          const out = gone.get(person);
          return {
            ...{ person, isIn, isGrown: isGrown(person), goes: goes.has(person) },
            way: out ? (out.homeward ? 'home' : 'out') : null,
            seconds: out ? this.traffic.secondsBack(out.errand, homes) : 0,
          };
        });
      const those = keepersOf(residents, keepers.get(house) ?? []);
      if (those.length > 0) found.set(house, those);
      // Those who go to and fro may be on the way back just now, and would set out again.
      for (const { person, way, goes: isBusy } of residents)
        if (way !== null && (isBusy || way === 'out') && those.includes(person))
          this.atHome.call(person);
    }
    return found;
  }

  /**
   * Once the eye has come to rest at a window in the evening, somebody who lives there comes home
   * from work, if the record has such a person. It is their usual way back, and they are in the room
   * from then on. That happens once in an evening, and not if somebody is nearly home anyway.
   */
  private bringSomebodyHome({ errands, homes }: Outings, walked: number, anew: boolean): void {
    const { house, atHome, traffic, day, hour } = this;
    if (!this.isWatched || !this.watched.closeUp || house === null || atHome.hadSomebody(house))
      return;
    if (!isEvening(hour)) return;
    const gone = traffic.gone(walked);
    const residents = this.residentsOf(house);
    const isNear = (errand: Errand): boolean => traffic.secondsBack(errand, homes) <= LONG_WAY;
    if (
      residents
        .map(({ person }) => gone.get(person))
        .some((one) => one?.homeward && isNear(one.errand))
    ) {
      atHome.noteHouse(house);
      return;
    }
    // Guests, their host, and whoever the page tells of can fill the room. Then nobody would see
    // who has come in.
    const { guests, hosts } = traffic.whereabouts(walked);
    const seen = new Set([hosts.get(house) ?? null, ...(guests.get(house) ?? [])]);
    for (const { person } of residents)
      if (person === this.followed || person === this.host) seen.add(person);
    if (seen.size > MOST_BESIDE) return;
    const busy = new Set([
      ...errands.flatMap(({ people, about }) =>
        about === undefined ? people : [...people, about],
      ),
      ...traffic.people,
      ...this.atBench.map(({ person }) => person),
      ...residents.filter((stay) => this.isUp(stay)).map(({ person }) => person),
      // The lamp goes out before people leave the room, so they may still be there.
      ...residents.map(({ person }) => person).filter((person) => this.rooms.has(house, person)),
    ]);
    const { state } = this;
    const front =
      this.standIns.get(house)?.person ?? residents.find(({ slot }) => slot === 0)?.person;
    const ways: Way[] = this.reading.errands
      .backFromWork(day, hour, this.outdoors, house, busy)
      .map((errand) => ({ errand, seconds: traffic.secondsBack(errand, homes) }))
      .filter(({ seconds }) => seconds < Infinity);
    // Somebody whom the record sees at work outside just now can go home as well.
    for (const { person } of residents) {
      const out = gone.get(person);
      if (out?.errand.kind === 'work')
        ways.push({ errand: out.errand, seconds: traffic.secondsBack(out.errand, homes) });
    }
    const close = new Set(
      front === undefined
        ? []
        : companyOf(
            state,
            state.people[front]!,
            ways.map(({ errand }) => errand.people[0]!),
            day,
          ),
    );
    const isLate = ({ errand, seconds }: Way): number =>
      Number(!errand.isReturn && seconds > LONG_WAY);
    const isStranger = ({ errand }: Way): number => Number(!close.has(errand.people[0]!));
    const [best] = ways.sort(
      (a, b) => isLate(a) - isLate(b) || isStranger(a) - isStranger(b) || a.seconds - b.seconds,
    );
    if (!best) return;
    const { errand } = best;
    const looks = errand.people.map(this.looksOf);
    const isUnderWay =
      !errand.isReturn ||
      traffic.bringHome(errand, looks, walked, COMES_WITHIN, (x, z) => anew || this.isUnseen(x, z));
    if (!isUnderWay) return;
    atHome.noteHouse(house);
    for (const person of errand.people) atHome.comes(person, errand.kind);
  }

  /**
   * Whether a place is out of sight while the eye looks at the window: behind it, far to its side, or
   * behind the house. A free eye tells only where it looks and not where it is, so then nothing is
   * known to be out of its sight.
   */
  private isUnseen(x: number, z: number): boolean {
    const { eye, target, reach } = this;
    if (!eye || !target || reach !== undefined) return false;
    const home = this.plan.placements[target.placement]!;
    const [aheadX, aheadZ] = [home.x - eye.x, home.z - eye.z];
    const [dx, dz] = [x - eye.x, z - eye.z];
    const aside = Math.abs(Math.atan2(dx * aheadZ - dz * aheadX, dx * aheadX + dz * aheadZ));
    if (aside > HALF_SIGHT) return Math.hypot(dx, dz) > BEHIND_EYE;
    const away = Math.hypot(aheadX, aheadZ);
    if (away > HIDES_FROM) return false;
    const { width, depth } = footprint(home.kind, home.variant);
    // The largest circle within the walls. Whoever is hidden is beyond it and in its shadow.
    const radius = (HIDES * Math.min(width, depth)) / 2;
    const far = Math.hypot(dx, dz) - away;
    return far > Math.max(width, depth) && aside < Math.asin(Math.min(1, radius / away));
  }

  /**
   * Nobody goes home with a panel in their hands, and those who move into a new house have nothing
   * else to do until they are there.
   */
  private withWorks({ errands, idle, homes, living, circles, playing }: Outings): Outings {
    const { works, movingOut, plan, state, day } = this;
    const inBed = inBedOn(state, day);
    works.inBed = inBed;
    const speak = (one: number, other: number): boolean => !quarrelOf(state, one, other, day);
    const under = new Map<number, Outsider['errand']>();
    // While figures change hands, two of them may stand for one person. The one at work counts.
    for (const one of this.outside)
      if (!under.has(one.person) || isAtSite(one)) under.set(one.person, one.errand);
    const kept = [...works.busy.keys(), ...this.unloading.busy].flatMap(
      (person) => under.get(person) ?? [],
    );
    const isReady = (house: number): boolean => {
      const row = plan.placements.findIndex((p) => p.kind === 'house' && p.structure === house);
      return row >= 0 && this.growthOf(row) >= 1 && !this.shutNow().has(row);
    };
    const others = this.traffic.people;
    const moving = movingOut
      .errands(this.hour, isReady, speak, inBed)
      .filter(({ people }) =>
        people.every(
          (one) => !others.has(one) || under.get(one)?.kind === 'move in' || !under.has(one),
        ),
      );
    const isTaken = new Set([...kept, ...moving].flatMap(({ people }) => people));
    const isFree = (person: number): boolean =>
      !isTaken.has(person) && !movingOut.isUnderWay(person);
    return {
      errands: [
        ...kept,
        ...moving,
        ...errands.filter(
          ({ kind, people, about }) =>
            people.every((person) => isFree(person)) && (kind !== 'visit' || isFree(about!)),
        ),
      ],
      idle: new Map(
        [...idle].map(([house, all]) => [house, all.filter(({ person }) => isFree(person))]),
      ),
      // Until they have gone in at their new door, the ship is their home.
      homes: new Map(
        [...homes].map(([person, house]) => [
          person,
          movingOut.isUnderWay(person) ? ABOARD : house,
        ]),
      ),
      ...{ living, circles, playing },
    };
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
    const { plan, state, day, place } = this;
    const { names, neglect, traces, openGround, layout } = this.reading;
    if (place.world.look.cloudWorld || place.world.look.landless) return;
    const { footing } = place.world.surface;
    // A drift grows over years, so a few steps in each of them are enough.
    const step = Math.floor(day / SETTLING_DAYS);
    const fixtures = this.fixtures().map(({ placement }) => placement);
    const standing = [...plan.placements, ...fixtures];
    const key = [
      step,
      JSON.stringify(fixtures),
      ...plan.placements.map((_, row) => (this.pressing(row) >= SETTLES_FROM ? 1 : 0)),
      this.deserted,
      traces?.keyOn(day),
    ].join('');
    if (key === layout.settled.key) return;
    const settling = settlingOf(
      standing,
      (row) => {
        const p = standing[row]!;
        if (row >= plan.placements.length)
          return {
            risen: 1,
            years: day / DAYS_PER_YEAR,
            neglect: 0,
            slope: this.slopeAt(p, JSON.stringify(p)),
          };
        const since =
          p.structure === null ? (p.from ?? 0) : state.structures[p.structure]!.builtDay;
        return {
          risen: this.pressing(row),
          // Rocks have lain there since long before.
          years:
            p.kind === 'boulder' && p.from === undefined ? Infinity : (day - since) / DAYS_PER_YEAR,
          neglect: p.kind === 'boulder' ? 0 : neglect.at(this.ownerOf(p), day).neglect,
          slope: p.structure === null ? [0, 0] : this.slopeAt(p, names[row]!),
        };
      },
      footing,
      traces?.on(day),
      openGround,
    );
    settling.pads.push(...(plan.leveled ?? []));
    const { way } = tracesAfter((day - neglect.endedDay) / DAYS_PER_YEAR, footing);
    const treading = treadOf(footing);
    const { depth, rim } = treading;
    const tread = new Vector4(depth, rim, way, driftAfter(Infinity, footing));
    this.town.setSettling(settling, rainOf(footing), tread, bankOf(footing), treading);
    const { pads, vague, isRough: isGuessed } = settling;
    const guessedAt = isGuessed || vague.length > 0 ? meshesArrived() : null;
    layout.settled = { key, pads, vague, isGuessed, guessedAt };
  }

  /** How far a thing has risen for the ground around it, which waits for what a cloth still hides. */
  private pressing(row: number): number {
    const share = this.growthOf(row);
    const placement = this.plan.placements[row]!;
    if (this.isInActs(placement) && this.works.has(placement.plot)) {
      if (share <= 0 || share >= 1) return share;
      return this.works.isWhole(placement.plot!) ? 1 : 0;
    }
    return isCovered(placement.kind) ? siteAt(share).built : share;
  }

  /** See `slopeBelow`. What the plan holds was measured with it. */
  private slopeAt(p: Placement, name: string): readonly [number, number] {
    const { slopes } = this.reading.layout;
    let slope = slopes.get(name);
    if (!slope) {
      slope = slopeBelow(this.place, p);
      slopes.set(name, slope);
    }
    return slope;
  }

  /** Looks again at what stands here once more of its meshes have arrived. */
  refine(): void {
    const { settled } = this.reading.layout;
    // One that did not load is asked for again, and `asking` sees to it that this is not too often.
    for (const model of settled.vague) if (!isExact(model)) outlineOf(model)?.request();
    if (settled.guessedAt === null || settled.guessedAt === meshesArrived()) return;
    settled.guessedAt = meshesArrived();
    // The ground moves once, when the last outline is there. One that is lost holds up no other.
    const { isGuessed, vague } = settled;
    const isKnown = meshesOnTheWay() > 0 ? vague.every(isExact) : vague.some(isExact);
    if (!isGuessed && !isKnown) return;
    settled.key = '';
    this.settleGround();
  }

  /** Gives the live bodies back. Another colony may need them. */
  dispose(): void {
    this.walkers.dispose();
    this.indoors.dispose();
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
    const near = this.reading.layout.nearStones?.around(
      ...([x, z, y - this.ground(x, z), this.day] as const),
      (row) => this.growthOf(row),
    );
    if (!near) return;
    const { footing } = this.place.world.surface;
    this.town.setStones(
      near,
      near.stones
        .filter(({ scale }) => scale > GATHERS)
        .map((stone) => {
          const lies = stoneInWind(stone, objectModel(stone.kind, stone.variant), footing);
          return { ...lies, height: lies.height * (stone.flat ?? 1) };
        }),
    );
  }

  /** Turns only the rotors, for an eye from which people are too small to be seen. */
  spin(walked: number): boolean {
    if (this.rotors.length === 0) return false;
    this.town.act(new Map(turned(this.spinning.at(this.rotors, walked), walked)), false);
    return true;
  }

  /** Lets people walk on and rotors turn. Returns false if nothing moves. */
  walk(walked: number, shadows: boolean): boolean {
    const { isOutdated } = this;
    const isTrodden = this.town.tread(walked);
    this.sendOut(this.watched.closeUp, { ...this.watched, walked, seen: true, exact: false });
    // Those who were outside when the eye last saw them have to leave, even if nobody follows.
    const { lookout, aloft } = this.plan;
    if (
      !isOutdated &&
      this.traffic.isEmpty &&
      this.rotors.length === 0 &&
      !lookout &&
      !aloft &&
      this.indoors.isEmpty
    )
      return isTrodden;
    this.move(walked, shadows || isOutdated, isOutdated);
    return true;
  }

  private readonly ground = (x: number, z: number): number =>
    groundAt(this.place.world, this.place.terrain, x, z) +
    padLift(this.reading.layout.settled.pads, x, z);

  /** The bare ground at the corners of ways. The planet keeps it, and working it out takes long. */
  private readonly bare = new Map<string, number>();

  /** The same as `floor`, for ways that people take again and again. */
  private readonly wayFloor = (x: number, z: number): number => {
    if (this.plan.fleet) return this.floor(x, z);
    const key = `${x} ${z}`;
    let height = this.bare.get(key);
    if (height === undefined) {
      // Rovers ask for places on their way too, and never twice for the same one.
      if (this.bare.size >= MOST_BARE) this.bare.clear();
      height = groundAt(this.place.world, this.place.terrain, x, z);
      this.bare.set(key, height);
    }
    return height + padLift(this.reading.layout.settled.pads, x, z);
  };

  /**
   * Where a live body stands before anything has changed the ground. The shader adds all that has,
   * also the leveled ground around a building, which would count twice otherwise.
   */
  private openAt({ x, y, z }: { x: number; y: number; z: number }): number {
    return y - padLift(this.reading.layout.settled.pads, x, z);
  }

  /** What people walk on: the ground, or the decks of a town at sea. */
  private readonly floor = (x: number, z: number): number =>
    this.plan.fleet ? deckAt(x, z, this.plan.front, this.ground) : this.ground(x, z);

  private readonly grounds: Grounds = {
    lift: (x, z) => padLift(this.reading.layout.settled.pads, x, z),
    floor: this.floor,
  };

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

  /** What the eye may not go through: buildings, the ship, and envelopes above decks in the air. */
  walls(): Wall[] {
    const built = this.answering().flatMap(({ asked, size: [width, height, depth], ...at }) =>
      asked.kind === 'structure' ? [{ ...at, width, height, depth }] : [],
    );
    const envelopes = this.decks.map(({ x, y, z, heading }) => ({
      ...{ x, y: y + BELLY, z, heading, hangs: true },
      ...{ width: DECK.length + 4, height: DECK_TOP - BELLY, depth: DECK.depth },
    }));
    const ship = this.plan.placements.flatMap((piece) => {
      if (piece.kind !== 'home-ship' && piece.kind !== 'home-ship-cabins') return [];
      const [width, height, depth] = box(piece);
      return [{ ...placeOf(piece), width, height, depth }];
    });
    return [...built, ...ship, ...envelopes];
  }

  /** Where somebody is just now: outside, or behind the window of their room. */
  whereIs(person: number): { x: number; y: number; z: number; window?: TargetWindow } | null {
    const outside = this.outside.find((one) => one.person === person);
    if (outside) return outside;
    const stay = this.staysNow.find(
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
   * both sides of it, with the places of the homes, the oldest first. All in meters and as an angle
   * around y.
   */
  outlook(): {
    heading: number;
    x: number;
    z: number;
    half: number;
    homes: { x: number; z: number }[];
  } | null {
    const stand = this.lookout();
    if (!stand) return null;
    const { eye, target } = stand;
    const heading = Math.atan2(target.x - eye.x, target.z - eye.z);
    const homes = this.plan.placements.filter(
      (p) =>
        p.kind === 'house' &&
        !isSite(p) &&
        (p.from ?? 0) <= this.day &&
        this.day < (p.until ?? Infinity),
    );
    const across = homes.map(({ x, z }) => x * Math.cos(heading) - z * Math.sin(heading));
    const ahead = homes.map(({ x, z }) => x * Math.sin(heading) + z * Math.cos(heading));
    const middle = (all: number[]): number => (Math.min(...all) + Math.max(...all)) / 2;
    if (homes.length === 0) return { heading, x: target.x, z: target.z, half: 0, homes: [] };
    const [a, b] = [middle(across), middle(ahead)];
    return {
      heading,
      x: a * Math.cos(heading) + b * Math.sin(heading),
      z: b * Math.cos(heading) - a * Math.sin(heading),
      half: Math.max(...across) - a,
      homes: homes.map(({ x, z }) => ({ x, z })),
    };
  }

  /** Nobody sets another stone once all are gone, so the place is looked for only once. */
  private amongStones(heap: number): Stand | null {
    if (this.reading.lastStand === undefined) {
      const { lookout, placements } = this.plan;
      const stands = placements.filter(({ from = 0 }) => from <= this.day);
      const homes = stands
        .filter(({ kind }) => kind === 'house')
        .map(({ x, y, z }) => ({ x, y: y + ROOF, z }));
      const stones = stands.filter(({ kind }) => kind === 'stone');
      this.reading.lastStand = standAmong(stones, homes, lookout!, heap, this.ground);
    }
    return this.reading.lastStand;
  }

  /** Moves everything outside to a moment. With `anew`, that may be far from the last one. */
  private move(walked: number, shadows: boolean, anew = false): void {
    this.walkedTo = walked;
    const { lookout, aloft } = this.plan;
    this.town.act(
      new Map([
        ...this.traffic.doorsAt(walked),
        ...turned(this.spinning.at(this.rotors, walked), walked),
        ...this.indoors.at(walked),
      ]),
      shadows,
    );
    const { heap } = this;
    // Whoever is still out on an errand comes in first. A couple waits for each other.
    const out = this.traffic.people;
    const isIn = this.sittersNow.every(({ person }) => !out.has(person));
    const guests = (isIn ? this.sittersNow : []).map((one) => ({
      ...one,
      shade: this.shadesNow(one.person),
    }));
    this.visit.fit(this.watched.playing ? [] : guests, walked, this.isNewPicture);
    this.isNewPicture = false;
    const onHeap = (x: number, z: number): number =>
      lookout ? heightWithHeap(lookout, heap, x, z, this.ground) : this.floor(x, z);
    this.outside = [
      ...this.traffic.at(walked),
      ...this.visit.walking(walked, this.seatOf, this.looksOf, onHeap),
    ];
    this.noteArrivals();
    const { carried, hands } = bundlesOf(this.outside);
    if (!this.isPlaying) {
      const works = this.works.at(walked, this.outside);
      carried.push(...works.moving);
      for (const [person, handling] of works.hands) hands.set(person, handling);
      const crates = this.unloading.at(walked, this.outside);
      carried.push(...crates.carried);
      for (const [person, handling] of crates.hands)
        if (!hands.has(person)) hands.set(person, handling);
    }
    this.movingOut.note(
      new Set(
        this.outside.flatMap(({ person, errand }) => (errand?.kind === 'move in' ? [person] : [])),
      ),
    );
    this.restate();
    const moves =
      this.eye &&
      this.walkers.pose(this.outside, this.eye, walked, onHeap, {
        ...{ atOnce: anew && this.isExact, hands },
        ...(this.reach !== undefined && { reach: this.reach }),
      });
    const moving = this.outside.map((one, row): Placement => {
      const motion = moves?.get(row);
      const seen = isNewLook() ? { ...one, shade: this.coloredShade(one) } : one;
      return motion ? { ...seen, y: this.openAt(one), motion } : seen;
    });
    moving.push(...carried);
    const ship = this.ship();
    if (ship) moving.push(ship);
    this.walkers.rehearseAnew();
    for (const { walks, over, fixed, ...thing } of this.beside) {
      if (fixed) continue;
      const { up = 0 } = thing;
      const body = walks && this.walkers.rehearse(thing, walks, walked, this.floor);
      const ground = over ?? thing;
      const y = this.floor(ground.x, ground.z) + up;
      const version = walks ? { variant: this.walkers.versionFor(walks) } : {};
      const shade = body && isNewLook() ? { shade: dressedFor(walks!, thing.shade) } : {};
      moving.push({
        ...thing,
        ...version,
        ...body,
        ...shade,
        y: body ? this.openAt({ ...thing, y }) : y,
      });
    }
    this.seated = [];
    const isByDay = this.hour !== null && this.hour > 0.27 && this.hour < 0.7;
    const isBenchLit = this.visit.seated.length > 0 && !isByDay;
    const neglect = packNeglect(this.reading.neglect.at(null, this.day));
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
    this.town.setTraffic(moving, shadows, isNewLook() ? this.feetOf(moving, onHeap) : null);
  }

  /** The shade of a suit, with the colors of whoever wears it in a new look of `figures.ts`. */
  private coloredShade({ person, shade = PLAIN_SHADE }: Outsider): number {
    return person < 0 ? shade : colored(shade, this.colorsOf(person));
  }

  /** Skin, hair, and clothes of somebody, the same as at home. */
  private colorsOf(id: number): number {
    const { people } = this.state;
    const { female, bornDay } = people[id]!;
    const ageYears = (this.day - bornDay) / DAYS_PER_YEAR;
    return figureOf({ key: id, skin: skinOf(people, id), female, ageYears }, 'talking').dyes;
  }

  /** Where those who are outside take light from the ground. `floor` is what they walk on. */
  private feetOf(moving: readonly Placement[], floor: HeightProbe): Feet {
    const { eye, slopes } = this;
    const people = moving.flatMap((one, row) => {
      const { kind, x, z, heading, scale, motion } = one;
      if (kind !== 'walker') return [];
      if (eye && Math.hypot(x - eye.x, one.y - eye.y, z - eye.z) > WALKERS_REACH) return [];
      // Who plays the common walk stands on the pad itself. See `openAt`.
      const y = motion && 'live' in motion ? one.y : this.openAt(one);
      // The ground is asked for anew only after a step, because that takes its time.
      const known = slopes.get(row);
      if (known && Math.hypot(known.x - x, known.z - z) < SLOPE_KEPT)
        return [{ x, y, z, heading, scale, slope: known.slope }];
      const here = floor(x, z);
      // Somebody on a step or on the stair of a ship is above the ground that all others stand on.
      const isRaised = Math.abs(y - this.openAt({ x, y: here, z })) > 0.1;
      const slope = isRaised
        ? ([0, 0] as const)
        : ([(floor(x + 0.4, z) - here) / 0.4, (floor(x, z + 0.4) - here) / 0.4] as const);
      slopes.set(row, { x, z, slope });
      return [{ x, y, z, heading, scale, slope }];
    });
    // On a pad, the map of what has settled lifts all of this once more. See `openAt`.
    const soles = this.walkers.soles.map((sole) => ({
      ...sole,
      ground: this.openAt({ x: sole.x, y: sole.ground, z: sole.z }),
    }));
    return { people, soles };
  }

  /** Whoever sits on the bench wears the same suit as on the way there. */
  private dressed(bench: readonly Placement[]): Placement[] {
    const { seated } = this.visit;
    let next = 0;
    return bench.map((thing) => {
      if (thing.kind !== 'sitter') return thing;
      const sitter = seated[next];
      next += 1;
      return sitter ? { ...thing, shade: sitter.shade } : thing;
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

  /** What somebody looks like on this day. */
  private readonly looksOf = (person: number): Appearance => ({
    ageYears: (this.day - this.state.people[person]!.bornDay) / DAYS_PER_YEAR,
    height: this.walkers.heightOf(person),
    shade: this.shadesNow(person),
  });

  /** The shades of the suits on this day. */
  private get shadesNow(): Shades {
    const { state, day, shades } = this;
    if (shades?.state !== state || shades.day !== day)
      this.shades = { state, day, of: shadesOn(state, day) };
    return this.shades!.of;
  }

  /** What is left of the ship that brought everyone, on a world without land. */
  private ship(): Placement | null {
    const berth = this.reading.layout.flotilla?.berth;
    if (!berth) return null;
    const left = this.state.history.findLast(({ day }) => day <= this.day)?.metalShare ?? 1;
    return shipAt(berth, left, this.ground(berth.x, berth.z));
  }

  /** Those who belong on the bench at this hour, and those who are there or on their way. */
  private get atBench(): readonly Sitter[] {
    return [...this.sittersNow, ...this.visit.people];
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
    if (this.reading.stood.day === day) return this.reading.stood.things;
    const things: Answering[] = [];
    let stones = 0;
    for (const [row, placement] of plan.placements.entries()) {
      const isStone = placement.kind === 'stone' || placement.kind === 'name-plate';
      const stone = isStone ? this.reading.stones[(stones += 1) - 1] : undefined;
      const structure = this.ownerOf(placement);
      const { tells } = placement;
      const isNothing = structure === null && !stone && tells === undefined;
      if (isNothing || this.growthOf(row) < 1) continue;
      if (placement.until !== undefined && placement.until <= day) continue;
      const asked: Asked =
        tells !== undefined
          ? { kind: 'remain', event: tells, of: remainKind(placement.variant) }
          : structure === null
            ? { kind: 'stone', person: stone!.person }
            : { kind: 'structure', structure };
      const size = box(placement, this.isTakenApart(structure) ? FLOOR_HEIGHT : undefined);
      things.push({ ...placeOf(placement), asked, size });
    }
    // Soot and craters answer for the building that was hit. A crack runs too crooked for a box.
    for (const { kind, structure, x, z, heading, halfWidth, halfDepth } of this.reading.traces?.on(
      day,
    ) ?? []) {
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
    this.reading.stood = { day, things };
    return things;
  }

  /** How neglected a thing looks, packed into one number. Rocks and people never do. */
  private wearOf(placement: Placement, row: number, beds?: Beds, hoar?: number): number {
    if (placement.kind === 'boulder' || placement.kind === 'person') return 0;
    const { neglect } = this.reading.neglect.at(this.ownerOf(placement), this.day);
    const isInPlan = row < this.plan.placements.length;
    const aged = { neglect, wreck: isInPlan ? this.fallen.at(row) : 0 };
    // What the sea takes goes down whole.
    const isSunk =
      this.plan.fleet && this.reading.marks.endOf(placement.structure, this.day)?.ending === 'sunk';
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
    const { day } = this;
    const { neglect } = this.reading;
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
    const homes = new Map<number, { row: number; away: number; stays: Stay[] }>();
    plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || p.structure === null) return;
      const away = this.awayFrom(row);
      if (away >= SIGHT) return;
      homes.set(p.structure, { row, away, stays: [] });
    });
    for (const stay of this.staysNow) {
      const home = homes.get(stay.house);
      if (!home || this.day < stay.from) continue;
      if (this.day < stay.to) home.stays.push(stay);
    }
    const sample = state.history.findLast((line) => line.day <= this.day);
    const found: Inside[] = [];
    // Nobody is in a room and outside at once. A plan that is out of date tells nothing about that.
    const outside = new Set(this.isOutdated ? [] : this.traffic.people);
    for (const { person } of this.atBench) outside.add(person);
    const visits = this.isOutdated ? null : this.traffic.whereabouts(this.walkedTo);
    for (const [house, { row, away, stays }] of homes) {
      // Guests may have lit the lamp of somebody who is not there.
      const lit = (stay: Stay): boolean =>
        this.isUp(stay) && due[row * MAX_LAMPS + this.lampOf(stay).slot]! > 0;
      const resident =
        stays.find(({ person }) => person === this.standIns.get(house)?.person) ??
        stays.find((stay) => stay.slot === 0);
      const building = plan.placements[row]!;
      const life = lifeAtHome(sample, resident !== undefined);
      const awake = stays
        .filter((stay) => lit(stay) && !outside.has(stay.person) && this.isDrawn(stay))
        .map((stay) => stay.person);
      // Whoever comes home first lights the room at the front, also while its owner sleeps.
      const usual = resident && awake.includes(resident.person) ? resident.person : awake[0];
      // Guests are seen with whom they visit, and not alone in a room.
      const visited = visits?.hosts.get(house);
      const host = visited !== undefined && awake.includes(visited) ? visited : null;
      const told = [this.followed, this.host].find((one) => one !== null && awake.includes(one));
      const first = host === null ? usual : (told ?? host);
      const owner = first === undefined ? undefined : state.people[first];
      if (!owner) continue;
      // Whoever has just come in is seen there, also if they are no family. The first ones keep their
      // place, or they would be gone from a full room as soon as others come home.
      const home = this.atHome.among(awake).filter((person) => person !== owner.id);
      const family = [...new Set([...home, ...companyOf(state, owner, awake, this.day)])].slice(
        0,
        MOST_BESIDE,
      );
      const all =
        host === null
          ? [owner.id, ...family]
          : withGuests({ host, guests: visits!.guests.get(house)! }, told ?? null, family);
      const inCompany = new Set(host === null ? [] : [host, ...visits!.guests.get(house)!]);
      const { stands } = objectModel(building.kind, building.variant);
      // Whoever finds no place is not seen, and nobody talks to somebody who is not seen.
      const company = away < COMPANY_SIGHT ? all.slice(1, stands.length) : [];
      const sin = Math.sin(building.heading);
      const cos = Math.cos(building.heading);
      const taken: number[] = [];
      const worn: number[] = [];
      for (const [i, id] of [owner.id, ...company].entries()) {
        const person = state.people[id]!;
        const ageYears = (this.day - person.bornDay) / DAYS_PER_YEAR;
        const usually = poseOf(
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
        const pose = inCompany.has(id) ? poseInCompany(id, life) : usually;
        const skin = skinOf(state.people, id);
        const looks = { key: id, skin, female: person.female, ageYears };
        const place = placeFor(RESIDENTS[figureOf(looks, pose).variant]!, stands, taken);
        const stand = stands[place];
        if (!stand) continue;
        taken.push(place);
        const figure = figureOf(looks, pose, stand.seated);
        const dyes = unlike(figure.dyes, worn);
        worn.push(dyes);
        const [dx, dy, dz] = stand.at;
        found.push({
          key: `person ${id}`,
          person: id,
          house: building.structure!,
          placement: {
            kind: 'person',
            variant: figure.variant,
            structure: null,
            x: building.x + cos * dx + sin * dz,
            y: building.y + dy,
            z: building.z - sin * dx + cos * dz,
            heading: building.heading + stand.heading,
            scale: figure.scale,
            dyes,
          },
        });
      }
    }
    return found;
  }

  /** Whether the eye could go to a house: one that stands, and that suits whoever asks. */
  private isHome(row: number, suits: (structure: number) => boolean): boolean {
    const { kind, structure } = this.plan.placements[row]!;
    const stands = kind === 'house' && this.growthOf(row) >= 1 && suits(structure!);
    return stands && !this.isTakenApart(structure);
  }

  private isLit(row: number): boolean {
    return (this.due[row * MAX_LAMPS] ?? 0) > 0;
  }

  /** Whether there is a lit window that somebody who knows the `visited` houses has not seen. */
  hasNew(visited: ReadonlySet<number>, suits: (structure: number) => boolean): boolean {
    return this.plan.placements.some(
      ({ structure }, row) =>
        this.isHome(row, suits) &&
        this.isLit(row) &&
        !visited.has(structure!) &&
        !this.isUnderCloth(row),
    );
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
    const { plan } = this;
    const { planet, facts } = this.place;
    const stands = (row: number): boolean => this.growthOf(row) >= 1;
    const star = facts.star
      ? starDirection(planet.parameters, facts, this.clock)
      : new Vector3(0, -1, 0);
    // Every home asks everything else, so what they all have to know is found out once. Whoever has
    // pressed a key waits for the answer.
    const others = plan.placements.flatMap((other, row) => {
      const { kind, variant, scale, x, z } = other;
      if (!stands(row) || kind === 'lifting-envelope' || kind === 'mast' || kind === 'stone')
        return [];
      const { width, depth } = objectModel(kind, variant);
      return [{ other, kind, x, z, scale, reach: Math.max(width, depth) * 0.5 * scale }];
    });
    const rated: { row: number; score: number; isNew: boolean }[] = [];
    plan.placements.forEach((p, row) => {
      if (!this.isHome(row, suits)) return;
      const lit = this.isLit(row);
      const sin = Math.sin(p.heading);
      const cos = Math.cos(p.heading);
      let blocked = 0;
      for (const { other, kind, x, z, scale, reach } of others) {
        const dx = x - p.x;
        const dz = z - p.z;
        const ahead = dx * sin + dz * cos;
        // Nothing behind the house is in the way, and nothing beyond the widest gap between decks.
        if (ahead <= 4 || ahead >= 420 || other === p) continue;
        const aside = Math.abs(dx * cos - dz * sin);
        if (kind === 'platform') {
          // Between decks, the eye needs a wide way in below their envelopes.
          if (ahead > 40 && ahead < 420 && aside < 42 + ahead * 0.22) blocked += 0.8;
        } else if (kind === 'boulder') {
          if (ahead < 45 && aside < reach + 2.5) blocked += scale * 0.5;
        } else if (ahead < 130 && aside < reach + 5 + ahead * 0.1) blocked += 1;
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
      rated.push({ row, score, isNew: visited.size > 0 && lit && !visited.has(p.structure!) });
    });
    // Before a house at work, the eye would end at bare cloth.
    const open = rated.filter(({ row }) => !this.isUnderCloth(row));
    if (open.length > 0) rated.splice(0, rated.length, ...open);
    // Where every home stands behind another, a poor view of a new one is still worth more than the
    // best view of one that the visitor has seen.
    rated.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.score - a.score);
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

const heightOf = ({ kind, variant, scale }: Placement): number =>
  objectModel(kind, variant).height * scale;

/** Width, height, and depth of an object, in meters. `high` is what is left of its height. */
function box({ kind, variant, scale }: Placement, high?: number): Answering['size'] {
  const { width, height, depth } = objectModel(kind, variant);
  return [width * scale, high ?? height * scale, depth * scale];
}

/** The shade of a suit and the colors of somebody whom only a tool has put there. */
function dressedFor({ self, skin = 3 }: Rehearsal, shade = PLAIN_SHADE): number {
  const { key = 7, female = true, ageYears = 34 } = self;
  return colored(shade, figureOf({ key, skin, female, ageYears }, 'talking').dyes);
}
