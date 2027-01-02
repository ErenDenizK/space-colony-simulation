/**
 * How people put up a building while somebody watches.
 *
 * The state of a colony tells how much of the labor is done and where every panel is. A real hour in
 * front of the quiet window is a week there, so all of that changes slower than anybody can see. What
 * one sees are single acts instead: two poles, a strip of cloth, a panel that somebody lifts off a
 * cart. Each takes some seconds, somebody stands beside it, and between two of them nothing moves
 * but people. An act is due when the state says so, and never begins before. See
 * `docs/decisions/0079-one-act-at-a-time.md`.
 *
 * What differs from one kind of building to the next is in `by-hand.ts`, and nothing here asks for a
 * kind. Who has which act, tool, piece, or cart is in the `Site` and in the `Job` alone.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { doneOn, partAt, type HandWork, type PorchAt } from './by-hand.ts';
import type { Goal } from './errands.ts';
import { Carts, reachOf, type Cart, type Piece, type Pose, type Stand } from './carts.ts';
import {
  alongRod,
  carryingGrips,
  gripsOn,
  drawnOut,
  onShoulder,
  swung,
  swungAround,
  type Bearer,
  type Load,
  type Rod,
} from './carrying.ts';
import type { Handling } from './holding.ts';
import {
  forkTo,
  goesDown,
  lifted,
  outside,
  OUTSIDE,
  pushedIn,
  pushedOn,
  IS_STOOD,
  type Lifted,
} from './lifting.ts';
import {
  CART_HOLDS,
  DOLLY,
  FORK_LONG,
  FORK_PARTS,
  RAKE_LONG,
  RAMMER_LONG,
  ROLL_LONG,
  ROLL_STEPS,
  WAGON,
} from './objects/haulage.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { OUT, wallsOf } from './objects/frame.ts';
import { loadOf, loadVariant, PANELS_IN_STACK, RACK, slotOf } from './objects/plots.ts';
import { PORCH } from './objects/porch.ts';
import {
  ACTS_IN_STAGE,
  afterActs,
  stickPose,
  type RaisedModel,
  type TimedAct,
} from './objects/raising.ts';
import { actVariant, stickVariant } from './objects/scaffold.ts';
import { siteAt, type Place } from './places.ts';
import { besideOf, isIn, isThrough, routeAround, type Block } from './routes.ts';
import type { Placement } from './settlement.ts';
import type { Ground } from './site-ground.ts';
import { isBehind, type Cover } from './sites.ts';
import { stacked } from './survey/panels.ts';
import type { Spot } from './together.ts';
import type { Outsider } from './traffic.ts';
import { turnTo } from './walk.ts';

/** How far before the front of a site its porch begins, in meters. */
const PORCH_FROM = 0.16;
/** From a porch to the racks or the wagon beside it, in meters. */
const BESIDE_PORCH = 1.6;
/** People hang a porch where the cloth behind it is at least so high, if they can, in meters. */
const PORCH_WALL = 2.9;
/** What stands beside a site is in the way of a shoulder, in meters. */
const FROM_WALLS = 0.3;
/** How far from the cloth somebody stands who works on it, in meters. */
const AT_ARM = 0.56;
/** The same below an eave over which somebody pushes bars. */
const UNDER_EAVE = 1.05;
/** Two arms put a bar no higher than this above the ground, in meters. */
const IN_REACH = 1.95;
/** After this share of its time, an outer bar goes in over the eave. */
const GOES_IN = 0.68;
/** After this share of its time, a high bar is in its place, and the fork comes back. */
const IS_LIFTED = 0.8;
/**
 * How somebody rolls a piece on a dolly: how far it is to their left, or with a roll of canvas before
 * its poles, how far its middle is behind them, and how far they pull it off its rack, in meters.
 */
const ROLLS = { aside: 0.38, asideRoll: 0.6, behind: 0.8, out: 0.42 };
/** A piece that heavy turns no faster than this, in radians in a second. */
const TURNS = 0.9;
/** It is so much higher on its way from a rack to a dolly, in meters. */
const LIFTED = 0.03;
/** Seconds to pull a panel off its rack or push it onto one, and the shares for the dolly. */
const LIFTS = 5;
const LAYS = 0.3;
/** Seconds to take hold of a cart, and to put it straight and let go of it. */
const HOLDS = 1.2;
const STRAIGHTENS = 2.4;
/** How fast people walk with what they pull, as a share of their usual speed. */
const PACE = { panel: 0.6, load: 0.8 };
/** Seconds to take a load from the wagon, to put up one bar or one pole, and to set a roll down. */
const TAKES = 2.6;
const STICKS = { bar: 2.8, pole: 5.2, high: 8.8, outer: 12 };
/** The end of a long bar swings far, so it takes more time. */
const secondsOf = ({ isPole, lift, part, load, rod }: Stick): number => {
  const seconds = STICKS[isPole ? 'pole' : !lift ? 'bar' : part === 'outer' ? 'outer' : 'high'];
  // So does a fork that has to go up far.
  return seconds * (lift ? Math.max(1, load.long / 3, (rod.at[1] - lift.floor) / 3.2) : 1);
};
const SETS = 2.2;
/** Where people stand along a wagon who take bars, the rake, and the lamp, in meters. */
const ALONG_WAGON: readonly number[] = [0, 0.75, -0.75];
/** Whoever is this near to a site looks how far to the side they can go, in meters. */
const SEES_SITE = 5;
const MOST_BESIDE = 1.2;
const SEES_THING = 4;
const LOOKS_AHEAD = [0, 0.7, 1.4];
/** Where somebody stands at a pole: how far along the wall from it, and how far out, in meters. */
const AT_POLE = { along: 0.34, out: 0.4 };
const AT_RAKE = [1.2, 0.95];
const AT_LAMP = [-1.2, -0.95];
const AT_DOLLY = [0, 0.35, -0.35];
/** Two who work at the same bar stand at least so far apart, in meters. */
const NEXT_TO = 0.45;
/** Forks hang in hooks at the side of a wagon where people work, so high above its bed, in meters. */
const FORK_SLOTS = [0.02, 0.09, 0.16] as const;
/** Meters of cloth that somebody pulls up in a second go by the seconds of its act, at most these. */
const LONGEST_PULL = 14;
/** Seconds that somebody rakes at one place, ties a knot, and only looks. */
const RAKES = [9, 16] as const;
const RAMS = [7, 11] as const;
const TIES = [4, 7] as const;
const STANDS = [2.5, 5] as const;
/** After an act, somebody looks at it for so many seconds. */
const LOOKS = 0.6;
/** So many people put up a scaffold side by side, or take it down. */
const SIDE_BY_SIDE = { up: 3, down: 4 };
/** Nobody works closer to somebody else than this, in meters. */
const APART = 1.2;
/** Whoever pulls something joins a way that leads on ahead of them within so many meters. */
const JOINS = 14;
/** From the end of a way to where people turn off it, in meters. */
const TURNS_OFF = 4.4;
/** Whoever pulls something walks straight on for so long at both ends of the way, in meters. */
const STRAIGHT = { panel: [1.8, 1.8], cart: [1.8, 4] } as const;
/** How far to the side they turn back, in meters. */
const LOOP = 0.8;
/** After so many pictures, everything asks anew how high the ground is, because it may settle. */
const ASKS_ANEW = 24;
/** In so many seconds people put out what reaches beyond the walls of a building. */
const PUTS_OUT = 30;
/** Whoever has not been seen for so many seconds does not come back. */
const LOST = 40;
/** Then they put away one thing after another, each after so many seconds. */
const PUTS_AWAY = 1;
/** Bars and rolls that lie on a full wagon. */
const FULL = { sticks: 72, rolls: 24 };
/** Where the lamp of a site stands: as a share of the half of its width, and before it in meters. */
const LAMP = { right: 0.44, ahead: 1.5 };
/** How high the ends of a rake are while somebody works with it, and how far it goes, in meters. */
const RAKING = { high: 1.12, low: 0.1, reach: 0.42, every: 2.6 };
/** How high a rammer goes, how often it falls in seconds, and how far from a pole, in meters. */
const RAMMING = { high: 0.3, every: 1.25, beside: 0.17 };
/**
 * Others bring panels to the yard and take some away, and the state only tells how many lie there. So
 * that number changes while one of them stands there, or after so many seconds without anybody.
 */
const ALONE = 45;
/** Somebody who stands there turns to the next one after so many seconds. */
const TURNS_TO_NEXT = 8;

/** What somebody does where they stand. */
interface Task {
  seconds: number;
  /** Shows a share of it, from 0 to 1. */
  show?: (share: number, by: Outsider | null) => void;
  done: () => void;
  /** What their hands and their back do meanwhile, if they do not only hold what they carry. */
  hands?: (by: Bearer, share: number) => Handling;
  /**
   * Whether they can begin now. Others may have changed a pile since somebody set out for it, so that
   * the place where they stand is no longer the right one.
   */
  isReady?: () => boolean;
}

/** Where somebody goes next, and what they do there. */
export interface Step {
  readonly place: Place;
  readonly corners: number[];
}
interface Planned extends Step {
  readonly task: Task | null;
}
interface Job {
  readonly person: number;
  readonly plot: number;
  /** What comes after the step that they are at. */
  next: (() => Planned)[];
  step: Planned | null;
  began: number | null;
  held: Piece | null;
  /** Sticks, a roll, or a tool on their shoulder. */
  loads: Load[];
  /** The one that they are putting somewhere, which is not on the shoulder. */
  inWork: readonly Load[];
  /** The place of their fork on the wagon, from the moment at which they have chosen it. */
  fork: number | null;
  /** The direction of the piece that they roll. */
  rolls: number;
  /** How to set out once more for the place of this step, if it is not ready when they arrive. */
  again: (() => Planned) | null;
  /** When somebody was last seen, in seconds. */
  lost: number;
  /** Leaves to others what they were about to begin, or null once they are at it. */
  undo: (() => void) | null;
  /** Leaves the bars to others that they have not put up yet, if that is possible just now. */
  resign: (() => void) | null;
}

type ActKind = 'scaffold' | 'cloth' | 'porch';
interface SiteAct extends TimedAct {
  kind: ActKind;
  index: number;
}

/** A bar of a scaffold, and where it belongs. */
interface Stick {
  readonly load: Omit<Load, 'rod'>;
  readonly rod: Rod;
  readonly stand: Stand;
  readonly isPole: boolean;
  /** How somebody lifts it who cannot reach its place, and the bar behind which it goes. */
  readonly lift: Lifted | null;
  readonly part: 'outer' | 'inner' | null;
  other: Stick | null;
  isUp: boolean;
  /** Where it is while it is up, as long as its act is not over. */
  now: Rod;
}
/** An act at which somebody is, or that is over before an earlier one. */
interface Doing {
  readonly act: SiteAct;
  /** How much of its cloth hangs, from 0 to 1, or null for bars. */
  share: number | null;
  readonly sticks: Stick[];
  /** The roll from which its cloth comes, on the ground. */
  roll: Load | null;
  hasBegun: boolean;
  isOver: boolean;
  /** Whether somebody had to leave before the last bar, so that another one may go on with it. */
  isLeft: boolean;
}

interface Site {
  readonly plot: number;
  readonly work: HandWork;
  /** The part of the building at which people are, see `HandWork`. */
  part: number;
  /** Nobody has seen the last part, so the next one begins as the state has it. */
  isNew: boolean;
  ground: Ground;
  /** What else stands so close that people have to walk around it. */
  walls: readonly Block[];
  whole: readonly Block[];
  /** The middle of the porch at the cloth, with the direction out of it. */
  entry: { x: number; z: number; heading: number };
  at: Cover['at'];
  frame: Cover['frame'];
  acts: readonly SiteAct[];
  /** How many acts there are of each kind. */
  counts: Record<ActKind, number>;
  /** Acts that are over: all that go up, and then all that come down. */
  over: number;
  /** The acts at which people are, by the same number. */
  doing: Map<number, Doing>;
  /** Bars and rolls that are not on the wagon. */
  used: { sticks: number; rolls: number };
  /** All bars of the scaffold. */
  sticks: number;
  /** Where the wagon with all of that is, or null as long as it is not there. */
  wagon: Cart | null;
  lamp: 'wagon' | 'held' | 'stands';
  /** Who goes around with the rake, and with the rammer. */
  raker: number | null;
  rammer: number | null;
  /** The share of the labor that the state says is done: of this part, and of all of them. */
  done: number;
  all: number;
  /** Pieces that the state has brought there, and that lie there. The first only grows. */
  brought: number;
  told: number;
  /** Pieces that people have lifted in the yard, set down here, and carried in. */
  picked: number;
  /** The same with those that somebody is about to lift. */
  asked: number;
  set: number;
  taken: number;
  /** Who carries a piece in. */
  bearer: number | null;
  /** Who takes a piece from the pile just now or adds one. Nobody else may do that meanwhile. */
  atPile: number | null;
  racks: readonly Placement[];
  way: ArrayLike<number>;
  /** Since when nobody finishes what is left to do at a house that is done, in seconds. */
  alone: number | null;
}

/** What the state says about a site at a moment. */
export interface SiteNow {
  plot: number;
  work: HandWork;
  /** The share of all the labor that is done. */
  done: number;
  panels: number;
  /** What stands around a part of the building, and the number of that part. */
  cover: Cover | null;
  part: number;
  ground: Ground;
  walls: readonly Block[];
  /** All that the building itself will take, with what reaches out beyond its walls. */
  whole: readonly Block[];
  racks: readonly Placement[];
  /** The way from the plot, as x and z of its corners. */
  way: ArrayLike<number>;
}
/** The same about the yard. */
export interface YardNow {
  racks: readonly Placement[];
  panels: number;
  way: ArrayLike<number>;
  /** The middle of its edge before which the carts wait, with the direction into it. */
  gate: Stand;
}
/** The way between the ends of two paths. */
export type WayBetween = (from: ArrayLike<number>, to: ArrayLike<number>) => number[];

/** Whether somebody still has the dolly with which they rolled in a panel. */
const hasDolly = ({ loads }: Job): boolean => loads.some(({ style }) => style === 'dolly');

const between = (a: Pose, b: Pose, share: number): Pose => {
  const t = share * share * (3 - 2 * share);
  return {
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    up: lerp(a.up, b.up, t) + 4 * LIFTED * t * (1 - t),
    face: a.face + turnTo(a.face, b.face) * t,
  };
};
const facing = (x: number, z: number): number => Math.atan2(x, z);
const pairs = (line: ArrayLike<number>): Spot[] =>
  Array.from({ length: line.length / 2 }, (_, i): Spot => [line[2 * i]!, line[2 * i + 1]!]);

export class Works {
  private readonly sites = new Map<number, Site>();
  private readonly jobs = new Map<number, Job>();
  private readonly carts = new Carts();
  private yard: YardNow | null = null;
  private wayBetween: WayBetween = () => [];
  /** The height of the ground. To ask for it is dear, and most things here stand still. */
  private readonly floor: (x: number, z: number) => number;
  private readonly heights = new Map<number, { z: number; y: number }>();
  private pictures = 0;
  private made = 0;
  private readonly luck = new RandomStream('works');
  /** Counts whatever changes about things that stand still. */
  changes = 0;
  /**
   * The sick. They bring to its end what they have begun, because nobody else could take it out of
   * their hands, and begin nothing more.
   */
  inBed: ReadonlySet<number> = new Set();

  constructor(floor: (x: number, z: number) => number) {
    this.floor = (x, z) => {
      const known = this.heights.get(x);
      if (known?.z === z) return known.y;
      const y = floor(x, z);
      this.heights.set(x, { z, y });
      return y;
    };
  }

  /** Whether people build on a plot act by act. */
  has(plot: number | undefined): boolean {
    return plot !== undefined && this.sites.has(plot);
  }

  /** Whether the last scaffold of a plot is gone again. */
  isClear(plot: number): boolean {
    const site = this.sites.get(plot);
    return !site || (this.isLast(site) && this.isBare(site));
  }
  private isLast({ part, work }: Site): boolean {
    return part === work.parts.length - 1;
  }
  /** Whether nothing stands around the part at which people are. */
  private isBare({ over, acts }: Site): boolean {
    return acts.length > 0 && over >= 2 * acts.length;
  }

  /** How many parts of a building stand in the open and are done, or null where nobody builds. */
  finished(plot: number): number | null {
    const site = this.sites.get(plot);
    if (!site) return null;
    return site.part + (this.isBare(site) ? 1 : 0);
  }

  /** Whether nothing is left there of the work, and nobody. */
  isLeft(plot: number): boolean {
    const site = this.sites.get(plot);
    return !site || (this.isClear(plot) && site.wagon === null && this.apron(plot) === 1);
  }

  /** Whether people build anything act by act now. */
  get isUnderWay(): boolean {
    return this.yard !== null;
  }

  /** Whether any act has begun there. Then the stakes are gone. */
  hasBegun(plot: number): boolean {
    const site = this.sites.get(plot);
    if (!site) return false;
    const isAtWork = [...site.doing.values()].some((one) => one.hasBegun);
    return site.part > 0 || site.over > 0 || isAtWork;
  }

  /** Whether the part at which people are stands whole there, behind the cloth or in the open. */
  isWhole(plot: number): boolean {
    const site = this.sites.get(plot);
    if (!site) return true;
    const { done, work, over, acts } = site;
    return acts.length > 0 && done >= work.stages.whole && over >= acts.length;
  }

  /** When the last scaffold of a building was gone, in seconds. */
  private readonly bareAt = new Map<number, number>();
  /**
   * How much lies there of what reaches out beyond the walls of a building, from 0 to 1. It would go
   * through the cloth, and people need the lanes between several things until the last one is done.
   */
  apron(plot: number): number {
    if (!this.sites.has(plot)) return 1;
    const since = this.bareAt.get(plot);
    return since === undefined ? 0 : clamp((this.seenAt - since) / PUTS_OUT, 0, 1);
  }

  /** Whether people put out such things just now. */
  get isPuttingOut(): boolean {
    return [...this.sites.keys()].some((plot) => this.bareAt.has(plot) && this.apron(plot) < 1);
  }

  /** Where the lamp of a site stands, or null while it is on the wagon or in somebody's hands. */
  lampOn(plot: number): Spot | null {
    const site = this.sites.get(plot);
    return site?.lamp === 'stands' ? this.lampSpot(site) : null;
  }
  private lampSpot({ ground }: Site): Spot {
    return besideOf(ground, ground.half * LAMP.right, ground.front + LAMP.ahead);
  }

  /** How many acts stand, by kind, without those at which somebody is. */
  private standing(site: Site): Record<ActKind, number> {
    const all = site.acts.length;
    const last = Math.max(site.over - 1, ...site.doing.keys());
    const count = last >= all ? 2 * all - 1 - last : Math.min(site.over, all);
    const { scaffold, cloth, porch } = site.counts;
    return {
      scaffold: clamp(count, 0, scaffold),
      cloth: clamp(count - scaffold, 0, cloth),
      porch: clamp(count - scaffold - cloth, 0, porch),
    };
  }

  /** How much of the scaffold and of its cloth stands still on a plot. */
  shown(plot: number): { scaffold: number; cover: number } {
    const site = this.sites.get(plot)!;
    const { scaffold, cloth } = this.standing(site);
    return {
      scaffold: scaffold > 0 ? afterActs(scaffold, site.counts.scaffold) : 0,
      cover: cloth > 0 ? afterActs(cloth, site.counts.cloth) : 0,
    };
  }

  /** How many pieces lie on a plot, and in the yard. */
  pile(plot: number): number {
    const site = this.sites.get(plot)!;
    return site.set - site.taken;
  }
  get inYard(): number {
    return this.stored;
  }
  /** Pieces that lie in the yard. */
  private stored = 0;

  /** When somebody has last changed what lies in the yard, in seconds, and who stands there now. */
  private broughtAt = 0;
  /** Who takes a piece from a rack in the yard just now. Nobody else changes the racks meanwhile. */
  private atYardPile: number | null = null;
  private atYard: ReadonlySet<number> = new Set();

  /**
   * Whether every panel of a building is in its walls, so that people have taken the racks along.
   */
  isPileUsed(plot: number): boolean {
    const site = this.sites.get(plot);
    if (!site || !this.isLast(site) || this.pile(plot) > 0) return false;
    return (
      site.acts.length > 0 && site.over >= site.acts.length && site.done >= site.work.stages.whole
    );
  }

  /** What the state says about the yard, with all that people here have not fetched yet. */
  private get wanted(): number {
    const owed = [...this.sites.values()].reduce((sum, one) => sum + one.brought - one.picked, 0);
    return (this.yard?.panels ?? 0) + owed;
  }

  /**
   * Lets others who carry something to the yard or from it change what lies there. The state rounds
   * the panels of each place for itself, so its yard may be off by one.
   */
  private count(seconds: number, outside: readonly Outsider[]): void {
    const there = outside.flatMap(({ person, there: at }) =>
      at?.startsWith('yard') ? [person] : [],
    );
    const hasCome = there.some((person) => !this.atYard.has(person));
    this.atYard = new Set(there);
    const missing = this.wanted - this.stored;
    if (Math.abs(missing) <= 1 || seconds < this.broughtAt) this.broughtAt = seconds;
    if (Math.abs(missing) <= 1 || this.atYardPile !== null) return;
    if (!hasCome && seconds - this.broughtAt < (there.length > 0 ? TURNS_TO_NEXT : ALONE)) return;
    // Whoever has come takes one panel or brings one, and the next one changes when they turn to it.
    this.stored += Math.sign(missing);
    this.broughtAt = seconds;
    this.changes += 1;
  }

  // -------------------------------------------------------------------------
  // What the state says

  /**
   * Tells what the state says now. With `atOnce`, nobody has seen what was before, so everything is
   * where the state has it.
   */
  follow(
    sites: readonly SiteNow[],
    yard: YardNow | null,
    wayBetween: WayBetween,
    atOnce: boolean,
  ): void {
    this.yard = yard;
    this.wayBetween = wayBetween;
    const plots = new Set(sites.map(({ plot }) => plot));
    for (const plot of this.sites.keys()) if (!plots.has(plot)) this.sites.delete(plot);
    for (const now of sites) {
      const { plot, work, done, panels, cover, racks, way } = now;
      let site = this.sites.get(plot);
      if (!site) {
        if (!cover) continue;
        site = this.begin(now, cover);
      }
      site.all = done;
      // Once a building is finished, the plan knows nothing of its site any more.
      if (way.length > 0) Object.assign(site, { racks, way });
      Object.assign(site, { walls: now.walls, whole: now.whole });
      const isSeen = !atOnce && !site.isNew;
      const due = partAt(work, done);
      // Nobody begins with the next part before the scaffold of the last one is gone.
      if (site.part < due && (!isSeen || (this.isBare(site) && site.doing.size === 0)))
        this.goOn(site, isSeen ? site.part + 1 : due, !isSeen);
      if (cover && now.part === site.part) {
        if (site.acts.length === 0) Object.assign(site, this.around(now, cover));
        // Its people would go on with bars that are not there any more.
        else if (cover.at.variant !== site.at.variant) {
          this.letGo(site);
          Object.assign(site, this.around(now, cover), { over: 0 });
          site.over = this.due(site);
        }
      }
      site.done = doneOn(work, site.part, done);
      if (!isSeen || site.brought === 0) site.brought = Math.max(site.brought, panels);
      if (panels > site.brought) site.brought = panels;
      site.told = panels;
      if (isSeen) continue;
      site.isNew = site.acts.length === 0;
      site.over = this.due(site);
      if (this.isClear(plot)) this.bareAt.set(plot, -Infinity);
      Object.assign(site, {
        ...{ brought: panels, asked: panels, picked: panels, set: panels, taken: 0 },
      });
    }
    this.carts.await(yard && yard.gate);
    if (!atOnce) return;
    this.stored = this.wanted;
    this.settle();
  }

  /**
   * Puts away what the last ones have left behind at a house that is done. The state sends nobody
   * there any more, and its people would wait for good.
   */
  private tidy(seconds: number, people: ReadonlyMap<number, Outsider>): void {
    for (const site of this.sites.values()) {
      const isMissed =
        site.all >= 1 &&
        !this.isLeft(site.plot) &&
        ![...this.jobs.values()].some(({ plot }) => plot === site.plot) &&
        ![...people.values()].some(({ errand, homeward }) => {
          const to = !homeward && errand?.to;
          return to && 'site' in to && to.site === site.plot;
        });
      if (!isMissed || site.alone === null || seconds < site.alone)
        site.alone = isMissed ? seconds : null;
      else if (seconds - site.alone > LOST) this.clear(site);
    }
  }

  /** Notes when the last scaffold of each building was gone. */
  private noteBare(seconds: number): void {
    for (const plot of this.sites.keys()) {
      if (!this.isClear(plot)) continue;
      if (!this.bareAt.has(plot)) this.bareAt.set(plot, seconds);
    }
  }

  private clear(site: Site): void {
    site.part = site.work.parts.length - 1;
    site.over = 2 * site.acts.length;
    site.doing.clear();
    this.bareAt.set(site.plot, -Infinity);
    Object.assign(site, { lamp: 'wagon', wagon: null });
    for (const cart of this.carts.all) if (cart.plot === site.plot) this.carts.putBack(cart);
    this.changes += 1;
  }

  private begin(now: SiteNow, cover: Cover): Site {
    const { plot, work, part, ground, walls, whole } = now;
    const site: Site = {
      ...{ plot, work, part, ground, walls, whole, isNew: false },
      ...this.around(now, cover),
      ...{ over: 0, doing: new Map(), done: 0, all: 0 },
      ...{ brought: 0, told: 0, asked: 0, picked: 0, set: 0, taken: 0, bearer: null, atPile: null },
      ...{ racks: [], way: [], used: { sticks: 0, rolls: 0 }, wagon: null, lamp: 'wagon' },
      ...{ alone: null, raker: null, rammer: null },
    };
    this.sites.set(plot, site);
    return site;
  }

  /** The scaffold around a part, with the acts in which people put it up. */
  private around(
    { work, part, racks, ground }: SiteNow,
    { at, frame }: Cover,
  ): Pick<Site, 'at' | 'frame' | 'acts' | 'counts' | 'entry' | 'sticks'> {
    const kinds = { scaffold: 'scaffold', cloth: 'site-cloth' } as const;
    const acts = (['scaffold', 'cloth'] as const).flatMap((kind): SiteAct[] =>
      (objectModel(kinds[kind], at.variant) as RaisedModel).acts.map((act, index) => ({
        ...{ ...act, kind, index },
      })),
    );
    const counts = { scaffold: 0, cloth: 0, porch: 1 };
    for (const { kind } of acts) counts[kind] += 1;
    const porch = porchOn(frame, work.parts[part]!.porch, roomBetween(racks, ground));
    const [ox, oz] = porch.out;
    const deep = PORCH_FROM + PORCH.depth;
    acts.push({
      ...{ kind: 'porch', index: 0, order: 0, seconds: 12, sticks: [], out: porch.out },
      at: [porch.x + ox * deep, 0, porch.z + oz * deep],
    });
    const [x, z] = besideOf(at, porch.x, porch.z);
    return {
      ...{ at, frame, acts, counts },
      entry: { x, z, heading: at.heading + facing(ox, oz) },
      sticks: acts.reduce((sum, { sticks }) => sum + sticks.length, 0),
    };
  }

  /** Begins with another part. Its scaffold is known once the picture shows its first share. */
  private goOn(site: Site, part: number, isNew: boolean): void {
    Object.assign(site, { part, isNew, acts: [], over: 0, done: 0 });
    site.counts = { scaffold: 0, cloth: 0, porch: 0 };
    this.changes += 1;
  }

  /** Lets everybody at a site drop what they are at, because it is not there any more. */
  private letGo(site: Site): void {
    for (const job of [...this.jobs.values()]) if (job.plot === site.plot) this.forget(job);
    for (const cart of this.carts.all)
      if (cart.plot === site.plot && cart !== site.wagon) this.carts.putBack(cart);
    site.doing.clear();
    site.used = { sticks: 0, rolls: 0 };
    Object.assign(site, { bearer: null, atPile: null, raker: null, rammer: null });
    if (site.lamp === 'held') site.lamp = 'wagon';
    this.changes += 1;
  }

  /** Somebody has nothing in their hands any more, and no plan. */
  private forget(job: Job): void {
    for (const cart of this.carts.all)
      if (cart.user === job.person || cart.puller === job.person)
        if (cart.kind === 'cart') this.carts.putBack(cart);
        else Object.assign(cart, { user: null, puller: null, led: null });
    this.hangUp(job);
    if (this.atYardPile === job.person) this.atYardPile = null;
    this.jobs.delete(job.person);
  }

  /** How many acts of a site are due. */
  private due({ acts, done, work }: Site): number {
    const all = acts.length;
    const { up, down } = work.stages;
    const by = ([from, to]: readonly [number, number]): number =>
      Math.floor(clamp((done - from) / (to - from), 0, 1) * all + 1e-6);
    if (done >= 1) return 2 * all;
    return done < down[0] ? by(up) : all + by(down);
  }

  /** Everybody has finished what they were at, and everything is where it waits. */
  settle(): void {
    this.jobs.clear();
    this.atYardPile = null;
    if (this.yard) this.carts.recall();
    for (const site of this.sites.values()) {
      site.doing.clear();
      site.bearer = site.raker = site.rammer = site.wagon = site.atPile = null;
      const { scaffold, cloth, porch } = this.standing(site);
      const sticks = site.acts.slice(0, scaffold).reduce((sum, act) => sum + act.sticks.length, 0);
      site.used = { sticks, rolls: cloth + porch };
      const hasWork = site.brought > 0 || site.over > 0 || site.all > 0;
      site.lamp = 'wagon';
      if (!hasWork || this.isClear(site.plot)) continue;
      if (site.over > 0 || site.part > 0) site.lamp = 'stands';
      const wagon = this.freeWagon();
      if (!wagon) continue;
      const pose = this.carts.poseAt(wagon, this.parking(site));
      Object.assign(wagon, { ...pose, plot: site.plot, hooks: this.hooksFor(site) });
      site.wagon = wagon;
    }
    // Most towns have nobody who builds like this, and nothing there has changed.
    if (this.sites.size > 0 || this.yard) this.changes += 1;
  }

  /** The side of a wagon that looks at the house once it is there. */
  private hooksFor(site: Site): 1 | -1 {
    return turnTo(site.ground.heading, this.parking(site).heading) < 0 ? -1 : 1;
  }

  private freeWagon(): Cart | undefined {
    return this.carts.all.find(
      ({ kind, user, plot }) => kind === 'gear-wagon' && user === null && plot === null,
    );
  }

  /**
   * Where somebody stops who brings the wagon to a site. The survey keeps ground free for panels on
   * both sides of a gate, and they lie on one of them only.
   */
  private parking({ ground, racks }: Site): Stand {
    const all = racks.map((rack) => inSpaceOf(ground, rack));
    const mean = (axis: 0 | 1): number => all.reduce((sum, at) => sum + at[axis] / all.length, 0);
    const isRight = mean(0) <= 0;
    // Its bars stay clear of the porch, so that people get past both of them.
    const least = PORCH.width / 2 + BESIDE_PORCH + WAGON.bar;
    const aside = racks.length > 0 ? Math.max(least, Math.abs(mean(0))) : ground.half * 0.6;
    const long = aside + reachOf({ kind: 'gear-wagon' });
    const front = racks.length > 0 ? mean(1) : ground.front + 2.8;
    return {
      spot: besideOf(ground, isRight ? long : -long, front),
      heading: ground.heading + (isRight ? 1 : -1) * (Math.PI / 2),
    };
  }

  /**
   * Those who may not go home yet, because they have something in their hands, or because the house
   * is done and its scaffold is not. The sick leave that scaffold to the others.
   */
  get busy(): ReadonlyMap<number, number> {
    return new Map(
      [...this.jobs.values()]
        .filter(({ person, step, next, held, loads, plot }) => {
          const site = this.sites.get(plot);
          const isLate = !!site && site.all >= 1 && !this.isLeft(plot) && !this.inBed.has(person);
          return isLate || held !== null || loads.length > 0 || next.length > 0 || step?.task;
        })
        .map(({ person, plot }) => [person, plot]),
    );
  }

  // -------------------------------------------------------------------------
  // Where things are

  /** Where the piece number `i` of some racks leans. */
  private slot(racks: readonly Placement[], i: number): { pose: Pose; variant: number } {
    // It is the one that lies there with `i` others, and not without it.
    const [less, more] = [i, i + 1].map((n) => stacked(n, racks.length, PANELS_IN_STACK));
    const on = Math.max(
      0,
      more!.findIndex((count, k) => count > less![k]!),
    );
    const rack = racks[on]!;
    const row = Math.max(0, more![on]! - 1);
    const load = loadOf(rack.variant);
    const { isAhead, out, up } = slotOf(load, row);
    const face = rack.heading + (isAhead ? 0 : Math.PI);
    const [x, z] = besideOf({ x: rack.x, z: rack.z, heading: face }, 0, out);
    return { pose: { x, z, up, face }, variant: loadVariant(load, row + 1) };
  }

  /** How far a piece is beside somebody who rolls it. */
  private asideOf(variant: number): number {
    return loadOf(variant) === 'frames' ? ROLLS.asideRoll : ROLLS.aside;
  }

  /** A piece on its dolly at the left side of somebody, with its face toward them. */
  private inHand({ x, z }: Pick<Outsider, 'x' | 'z'>, heading: number, variant: number): Pose {
    const [atX, atZ] = besideOf({ x, z, heading }, this.asideOf(variant), -ROLLS.behind);
    return { x: atX, z: atZ, up: DOLLY.up, face: heading - Math.PI / 2 };
  }

  /** Where somebody stands to pull a piece off its place, with that place at their left side. */
  private besidePose({ x, z, face }: Pose, variant: number): Stand {
    const out = ROLLS.out + this.asideOf(variant);
    return {
      spot: besideOf({ x, z, heading: face }, ROLLS.behind, out),
      heading: face + Math.PI / 2,
    };
  }

  /** The dolly below a piece. */
  private below({ x, z, face }: Pose): Rod {
    const [atX, atZ] = besideOf({ x, z, heading: face }, DOLLY.long / 2, 0);
    return { at: [atX, this.floor(atX, atZ), atZ], way: [-Math.cos(face), 0, Math.sin(face)] };
  }

  /** The hands of somebody on the edge of a panel that they pull. */
  private onPanel({ x, z, up, face }: Pose, by: Bearer): Handling {
    // Its face leans back a little, and both hands lie on it.
    const at = (right: number, high: number): Triple => {
      const [px, pz] = besideOf({ x, z, heading: face }, right, 0.12 - 0.085 * high);
      return [px, by.y + up + high, pz];
    };
    return { grips: { L: at(0.68, 0.86), R: at(1.05, 0.98) }, stoop: 0.24 };
  }

  /** The bar of an act where it belongs, and where somebody stands who puts it there. */
  private stickOf(site: Site, act: SiteAct, i: number): Stick {
    const { from, to, act: own } = act.sticks[i]!;
    const { at } = site;
    const [x, z] = besideOf(at, from[0], from[2]);
    const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const long = Math.hypot(dx, dy, dz);
    const [wx, wz] = besideOf({ x: 0, z: 0, heading: at.heading }, dx / long, dz / long);
    const isPole = dy > 0.9 * long && from[1] < 0;
    const [ox, oz] = own.out;
    const [midX, midZ] = isPole
      ? [from[0], from[2]]
      : [(from[0] + to[0]) / 2, (from[2] + to[2]) / 2];
    // Beside a pole, so that it never stands between them and whoever looks at the wall.
    const aside = isPole ? AT_POLE.along : 0;
    const out = isPole ? AT_POLE.out : AT_ARM;
    const along = (midX - own.at[0]) * -oz + (midZ - own.at[2]) * ox + aside;
    const spot = besideOf(at, own.at[0] - oz * along + ox * out, own.at[2] + ox * along + oz * out);
    const rod: Rod = { at: [x, at.y + from[1], z], way: [wx, dy / long, wz] };
    const load: Stick['load'] = {
      ...{ kind: 'scaffold-stick', variant: stickVariant(at.variant, act.index, i) },
      ...{ long, style: 'pole', isTurned: !isPole && goesDown({ to: rod }) },
    };
    const rest = { load, rod, isPole, other: null, isUp: false, now: rod };
    const eave = this.eaveOf(site, act, i);
    const [outX, outZ] = eave ? eave.out : own.out;
    const stands = eave
      ? besideOf(at, eave.at[0] + outX * UNDER_EAVE, eave.at[2] + outZ * UNDER_EAVE)
      : spot;
    const heading = at.heading + facing(aside * outZ - outX * out, -aside * outX - outZ * out);
    const floor = this.floor(...stands);
    const high = eave ? at.y + eave.at[1] : at.y + (from[1] + to[1]) / 2;
    const ahead = (eave ? UNDER_EAVE : AT_ARM) - OUTSIDE;
    const [edgeX, edgeZ] = besideOf({ x: stands[0], z: stands[1], heading }, 0, ahead);
    const isHigh = !isPole && (eave !== null || high - floor > IN_REACH);
    return {
      ...rest,
      stand: { spot: stands, heading },
      part: eave?.part ?? null,
      lift: isHigh
        ? {
            ...{ to: rod, long, floor, edge: [edgeX, high, edgeZ] },
            out: besideOf({ x: 0, z: 0, heading: at.heading }, outX, outZ),
          }
        : null,
    };
  }

  /**
   * The eave over which a bar of a roof goes to its place, or null if it belongs to the edge. Two
   * bars of one act that lie behind each other go in over the same place.
   */
  private eaveOf(
    { frame: { xs, zs } }: Site,
    { sticks }: SiteAct,
    i: number,
  ): { at: Triple; out: readonly [number, number]; part: 'outer' | 'inner' } | null {
    const outOf = ([x, , z]: Triple): readonly [number, number] | null => {
      const sides = [
        [x - xs[0]!, -1, 0],
        [xs.at(-1)! - x, 1, 0],
        [z - zs[0]!, 0, -1],
        [zs.at(-1)! - z, 0, 1],
      ] as const;
      const side = sides.find(([far]) => Math.abs(far) < 0.3);
      return side ? [side[1], side[2]] : null;
    };
    const { from, to } = sticks[i]!;
    const own = outOf(from);
    if (own) {
      // What ends at the edge again belongs to a wall.
      if (outOf(to)) return null;
      return { at: from, out: own, part: 'outer' };
    }
    const outer = sticks.find((one) => outOf(one.from) && isSame(one.to, from));
    return outer ? { at: outer.from, out: outOf(outer.from)!, part: 'inner' } : null;
  }

  /** Where a thing lies on a wagon. */
  private onWagon(
    cart: Cart,
    { long, style, slot, isTurned }: Omit<Load, 'kind' | 'variant' | 'rod'>,
  ): Rod {
    const floor = this.floor(cart.x, cart.z);
    if (style === 'fork') {
      const [x, z] = besideOf(cart, cart.hooks * (WAGON.width / 2 + 0.03), -FORK_LONG / 2);
      return {
        at: [x, floor + WAGON.bed + FORK_SLOTS[slot ?? 0]!, z],
        way: [Math.sin(cart.heading), 0, Math.cos(cart.heading)],
      };
    }
    if (style === 'dolly') {
      const [x, z] = besideOf(cart, 0, -long / 2);
      const way: Triple = [Math.sin(cart.heading), 0, Math.cos(cart.heading)];
      return { at: [x, floor + DOLLY.below, z], way };
    }
    if (style === 'rake' || style === 'rammer') {
      const [x, z] = besideOf(cart, style === 'rake' ? 0 : 0.16, 1.36);
      // It leans a little toward the load.
      const [dx, dz] = [-Math.sin(cart.heading) * 0.1, -Math.cos(cart.heading) * 0.1];
      return { at: [x, floor + WAGON.bed, z], way: [dx, 0.995, dz] };
    }
    if (style === 'lamp') {
      const [x, z] = besideOf(cart, 0, WAGON.lamp);
      return { at: [x, floor + WAGON.bed, z], way: [0, 1, 0] };
    }
    const sign = isTurned ? -1 : 1;
    const way: Triple = [sign * Math.sin(cart.heading), 0, sign * Math.cos(cart.heading)];
    const [x, z] = besideOf(cart, style === 'roll' ? WAGON.rolls : WAGON.sticks, 0);
    const high = floor + WAGON.bed + (style === 'roll' ? 0.4 : 0.3);
    return { at: [x - (way[0] * long) / 2, high, z - (way[2] * long) / 2], way };
  }

  /**
   * What nobody walks through around a site or in the yard. People carry pieces into a porch from
   * both of its sides, so whoever has something to do there may go in.
   */
  private blocks(site: Site, ends: readonly Spot[]): Block[] {
    const { xs, zs } = site.frame;
    const [left, right, back, front] = [xs[0]!, xs.at(-1)!, zs[0]!, zs.at(-1)!];
    type At = Pick<Block, 'x' | 'z' | 'heading'>;
    const box = (at: At, x0: number, x1: number, z0: number, z1: number): Block => {
      const [x, z] = besideOf(at, (x0 + x1) / 2, (z0 + z1) / 2);
      return { x, z, heading: at.heading, width: x1 - x0, depth: z1 - z0 };
    };
    // People cut corners, and whoever comes out at its side turns around one at once.
    const half = PORCH.width / 2 + 0.2;
    const isPorched =
      this.standing(site).porch > 0 ||
      [...site.doing.values()].some(({ act }) => act.kind === 'porch');
    const deep = PORCH_FROM + PORCH.depth;
    const inPorch = box(site.entry, -half, half, 0, deep + 0.15);
    const isOpen = ends.some((end) => isIn(inPorch, end));
    const porch = !isPorched
      ? []
      : isOpen
        ? [box(site.entry, -half, half, deep - 0.05, deep + 0.15)]
        : [inPorch];
    const cloth = box(site.at, left - 0.16, right + 0.16, back - 0.16, front + 0.16);
    const [lampX, lampZ] = this.lampSpot(site);
    const lamp: Block[] =
      site.lamp === 'stands'
        ? [
            {
              ...{ x: lampX, z: lampZ, heading: site.ground.heading, width: 0.4, depth: 0.4 },
              isLoose: true,
            },
          ]
        : [];
    return [
      // When its scaffold is gone, the building itself is there.
      ...(this.isClear(site.plot) ? site.whole : site.acts.length > 0 ? [cloth] : []),
      ...porch,
      ...site.walls,
      ...site.racks.map(rackBlock),
      ...(this.yard?.racks ?? []).map(rackBlock),
      ...lamp,
      ...this.carts.blocks,
    ];
  }

  // -------------------------------------------------------------------------
  // What people do

  /** Where somebody looks who is asked what they do next. */
  private facing = 0;
  /** The path at whose end somebody stands who was not at work yet, or null. */
  private road: ArrayLike<number> | null = null;
  /** The path to which a place belongs where people work: that of the yard, or of the site. */
  private roadAt(site: Site, spot: Spot): ArrayLike<number> {
    const { yard } = this;
    if (!yard) return site.way;
    const [atYard, atSite] = [yard.way, site.way].map((way) => apart(spot, pairs(way)[0]!));
    return atYard! < atSite! ? yard.way : site.way;
  }

  /** A place on the way, with the way there from where somebody stands. */
  private go(
    site: Site,
    here: Spot,
    { spot, heading }: Stand,
    { task = null, stay = 0, pulls }: { task?: Task | null; stay?: number; pulls?: Pulls } = {},
  ): Planned {
    if (this.isUnseen)
      return { place: nowhereAt(spot, heading), corners: [...here, ...spot], task };
    const blocks = this.blocks(site, [here, spot]);
    const isFree = (a: Spot, b: Spot): boolean =>
      !blocks.some((block) => isThrough(block, a, b, 0.25) && !isIn(block, spot, 0.25));
    /** As far straight on from a place, or back from it, as nothing is in the way. */
    const straight = (from: Spot, along: number, meters: number): Spot => {
      const at = { x: from[0], z: from[1], heading: along };
      const far = [1, 0.75, 0.5, 0.25].find((share) =>
        isFree(from, besideOf(at, 0, share * meters)),
      );
      return far === undefined ? from : besideOf(at, 0, far * meters);
    };
    // They leave straight ahead, so what they pull comes along, and arrive so, and it stands straight.
    const [before, after] = pulls ? STRAIGHT[pulls === 'panel' ? 'panel' : 'cart'] : [0, 0];
    const start = pulls ? straight(here, this.facing, before) : here;
    const end = pulls ? straight(spot, heading, -after) : spot;
    const from = this.road ?? this.roadAt(site, here);
    const home = this.roadAt(site, spot);
    let way: Spot[];
    let narrow: readonly [number, number] = [Infinity, 0];
    if (from === home) way = routeAround(blocks, start, end);
    else {
      // From the yard to a site or back, people keep to the way that all others take.
      const all = pairs(this.wayBetween(from, home));
      const isOff = (one: Spot, from: Spot): boolean => apart(one, from) > TURNS_OFF;
      let leaves = all.findIndex((one) => isOff(one, all[0]!));
      let arrives = all.findLastIndex((one) => isOff(one, all.at(-1)!));
      if (pulls) {
        // Nobody turns around with a cart to get to a place on the way that they have passed.
        const [out, into] = [this.facing, heading];
        const isAhead = (a: Spot, b: Spot, along: number): boolean =>
          (b[0] - a[0]) * Math.sin(along) + (b[1] - a[1]) * Math.cos(along) > 1;
        const on = all.findIndex((one, i) => i >= leaves && isAhead(start, one, out));
        const off = all.findLastIndex((one, i) => i <= arrives && isAhead(one, end, into));
        if (on >= 0 && apart(all[on]!, start) < JOINS) leaves = on;
        if (off >= 0 && apart(all[off]!, end) < JOINS) arrives = off;
      }
      // Near its ends, a wagon or a pile may stand on the way that all others take.
      const isBlocked = (i: number): boolean =>
        blocks.some((block) => isThrough(block, all[i]!, all[i + 1]!, 0.3));
      const isNear = (i: number, end: Spot): boolean => apart(all[i]!, end) < JOINS;
      for (let i = leaves; i >= 0 && i < arrives && isNear(i, all[0]!); i += 1)
        if (isBlocked(i)) leaves = i + 1;
      for (let i = arrives - 1; i >= leaves && isNear(i, all.at(-1)!); i -= 1)
        if (isBlocked(i)) arrives = i;
      const on = all.slice(leaves, arrives + 1);
      if (leaves < 0 || arrives < leaves) way = routeAround(blocks, start, end);
      else {
        const [out, into] = [
          routeAround(blocks, start, on[0]!),
          routeAround(blocks, on.at(-1)!, end),
        ];
        way = [...out, ...on.slice(1), ...into.slice(1)];
        narrow = [longOf(out) + before, longOf(into) + after];
      }
    }
    if (start !== here) {
      // Whoever has to turn back takes a loop on the side where there is room for it.
      const at = { x: start[0], z: start[1], heading: this.facing };
      const [onX, onZ] = way[1] ?? start;
      const ahead = (onX - at.x) * Math.sin(at.heading) + (onZ - at.z) * Math.cos(at.heading);
      if (ahead < -0.7 * apart(way[1] ?? start, start)) {
        const loop = [-LOOP, LOOP]
          .map((side) => besideOf(at, side, 0))
          .find((to) => isFree(start, to) && isFree(to, [onX, onZ]));
        if (loop) way.splice(1, 0, loop);
      }
      way.unshift(here);
    }
    if (end !== spot) way.push(spot);
    // Whoever stays where they are has a way too, or they would have no direction.
    if (apart(here, spot) < 0.01)
      way = [[here[0] - 0.02 * Math.sin(heading), here[1] - 0.02 * Math.cos(heading)], spot];
    const leaving = routeAround(blocks, spot, pairs(home)[0]!);
    const path = [...leaving, ...pairs(home).slice(1)].flat();
    /** The way home for whoever is called away before they are there. */
    const pathFrom = (x: number, z: number): number[] =>
      [
        ...routeAround(this.blocks(site, [[x, z]]), [x, z], pairs(home)[0]!),
        ...pairs(home).slice(1),
      ].flat();
    const seconds = task ? task.seconds + LOOKS : stay;
    const key = `work ${site.plot} ${(this.made += 1)}`;
    return {
      place: {
        ...{ key, path, pathFrom, passage: null, heading, staySeconds: seconds, isExact: true },
        ...{ narrow, leaves: longOf(leaving) },
        ...(pulls && { pace: PACE[pulls === 'panel' ? 'panel' : 'load'] }),
      },
      corners: way.flat(),
      task,
    };
  }

  /** Whether nobody sees what is done now, so nobody has to look for a way. */
  private isUnseen = false;

  /** Racks, and carts that nobody pulls, in the last picture. */
  private things: readonly Block[] = [];

  /** Carts, for all others who have to walk around them. */
  get bodies(): Carts['bodies'] {
    return this.carts.bodies;
  }

  roomBeside(by: { x: number; z: number; heading: number }): { left: number; right: number } {
    const near = [...this.sites.values()].filter(
      ({ plot, at, frame: { xs, zs } }) =>
        !this.isLeft(plot) &&
        Math.hypot(at.x - by.x, at.z - by.z) < SEES_SITE + Math.hypot(xs.at(-1)!, zs.at(-1)!),
    );
    const things = this.things.filter(
      ({ x, z, width, depth }) =>
        Math.hypot(x - by.x, z - by.z) < SEES_THING + Math.max(width, depth) / 2,
    );
    if (near.length + things.length === 0) return { left: Infinity, right: Infinity };
    /** Whether something is so far beside them, or beside the next steps that they take. */
    const isTaken = (left: number, isPressed = false): boolean =>
      LOOKS_AHEAD.some((ahead) => {
        const [x, z] = besideOf(by, left, ahead);
        return (
          near.some(({ at, frame }) => isBehind({ at, frame }, x, z, 0.16)) ||
          // Whoever comes straight toward a cart chooses a side by themselves.
          things.some((block) => !(isPressed && block.isLoose) && isIn(block, [x, z], 0.25))
        );
      });
    /** The left side of somebody is at +x. Below 0, they are too far on that side already. */
    const until = (side: number): number => {
      const isPressed = isTaken(0, true);
      const step = isPressed ? -0.1 : 0.1;
      if (!isPressed && isTaken(0)) return Infinity;
      for (let far = step; Math.abs(far) <= MOST_BESIDE; far += step)
        if (isTaken(side * far, isPressed) !== isPressed) return isPressed ? far : far - step;
      return step < 0 ? 0 : Infinity;
    };
    return { left: until(1), right: until(-1) };
  }

  /** Whether people at a goal do what this says, so nobody has to wait there first. */
  leads(to: Goal): boolean {
    return 'site' in to && this.has(to.site);
  }

  /** Where a site is on which people still are. Its stakes are gone once the state has the house. */
  placeOf(to: Goal): Place | null {
    const site = 'site' in to ? this.sites.get(to.site) : undefined;
    return site ? siteAt(site.plot, site.way) : null;
  }

  /**
   * Where somebody goes who has been at a place for long enough, or null if nobody builds act by act
   * where their errand leads, or if nothing is left to do there.
   */
  next(person: number, to: Goal, at: Place): Step | null {
    const site = 'site' in to ? this.sites.get(to.site) : undefined;
    let job = this.jobs.get(person);
    if (!site || site.way.length < 4) return null;
    // Somebody else has become this person on the way here, so nobody goes on from where they were.
    if (job && !at.isExact && job.step) {
      this.abandon(job);
      job = undefined;
    }
    if (!job || job.plot !== site.plot) {
      job = {
        ...{ person, plot: site.plot, next: [], step: null, began: null, held: null },
        ...{ loads: [], inWork: [], lost: 0, fork: null, rolls: 0, undo: null, again: null },
        resign: null,
      };
      this.jobs.set(person, job);
    }
    // A picture may come late, and what was due in between is done by then.
    if (job.step?.task) this.finish(job);
    const here: Spot = [at.path[0]!, at.path[1]!];
    this.road = at.isExact ? null : at.path;
    this.facing = at.heading;
    if (job.next.length === 0) {
      job.fork = null;
      job.resign = null;
      job.undo = () => undefined;
      if (!this.inBed.has(person)) this.plan(site, job, here);
      else if (hasDolly(job)) this.returnDolly(site, job, here);
    }
    if (this.inBed.has(person)) job.resign?.();
    // Whoever is sick brings a tool back without the rest of what they wanted to do with it.
    if (this.inBed.has(person) && (site.raker === person || site.rammer === person))
      job.next.splice(0, job.next.length - 1);
    const next = job.next.shift();
    job.step = next?.() ?? null;
    job.again = next ?? null;
    job.began = null;
    if (!job.step) this.jobs.delete(person);
    return job.step;
  }

  private finish(job: Job): void {
    const { task } = job.step!;
    job.step = { ...job.step!, task: null };
    job.inWork = [];
    job.undo = null;
    task!.done();
  }

  /** Somebody does not come back, so what they were at is done, and nobody has seen how. */
  private abandon(job: Job): void {
    while (this.putAway(job));
  }

  /** Lets one more thing be done of what somebody had in mind, and returns whether there is more. */
  private putAway(job: Job): boolean {
    if (job.step?.task) this.finish(job);
    const next = job.next.shift();
    if (next) {
      this.isUnseen = true;
      next().task?.done();
      this.isUnseen = false;
      return true;
    }
    this.hangUp(job);
    this.jobs.delete(job.person);
    return false;
  }

  /** A dolly that somebody leaves behind hangs below some cart again. */
  private hangUp(job: Job): void {
    if (!hasDolly(job)) return;
    const wagon = this.sites.get(job.plot)?.wagon ?? null;
    const empty = wagon?.hasDolly === false ? wagon : this.carts.all.find((one) => !one.hasDolly);
    if (empty) empty.hasDolly = true;
  }

  /** Finds something to do: what the state asks for, or something small. */
  private plan(site: Site, job: Job, here: Spot): void {
    const { yard } = this;
    // Whoever has rolled in one panel keeps the dolly for the next one, or hangs it up again.
    if (hasDolly(job)) {
      if (site.bearer === null && this.wantsPiece(site)) this.carryIn(site, job, here);
      else this.returnDolly(site, job, here);
      return;
    }
    const cart = this.carts.all.find(({ kind, user }) => kind === 'cart' && user === null);
    const owed = site.brought - site.asked;
    const isDone = site.all >= 1 && this.isClear(site.plot);
    const act = this.nextAct(site);
    const wagon = site.wagon ? undefined : this.freeWagon();
    const isFetched = this.carts.all.some(({ plot }) => plot === site.plot);
    if (
      wagon &&
      !isFetched &&
      !this.isClear(site.plot) &&
      site.brought + this.due(site) + site.part > 0
    )
      this.bringWagon(site, job, wagon, here);
    else if (cart && yard && owed > 0 && this.inYard > 0) this.haul(site, job, cart, here, yard);
    else if (act !== null && (site.wagon || !isFetched)) this.work(site, job, here, act);
    else if (site.wagon?.hasDolly && site.bearer === null && this.wantsPiece(site))
      this.carryIn(site, job, here);
    else if (isDone && !this.isInUse(site)) this.leave(site, job, here);
    else this.tend(site, job, here);
  }

  /** Whether somebody still has something in their hands that belongs on the wagon of a site. */
  private isInUse({ plot, raker, rammer }: Site): boolean {
    const isBusy = [...this.jobs.values()].some((one) => one.plot === plot && one.loads.length > 0);
    return isBusy || raker !== null || rammer !== null;
  }

  /** The number of the next act that is due and can begin beside those that are under way. */
  private nextAct(site: Site): number | null {
    const { doing, acts } = site;
    const left = [...doing].find(([, one]) => one.isLeft);
    let next = left ? left[0] : site.over;
    while (!left && doing.has(next)) next += 1;
    if (
      next >= this.due(site) ||
      doing.size - (left ? 1 : 0) >= (next < acts.length ? SIDE_BY_SIDE.up : SIDE_BY_SIDE.down)
    )
      return null;
    // Nothing comes down before the last piece is in the house.
    if (next >= acts.length && (site.bearer !== null || this.wantsPiece(site))) return null;
    // There are as many forks as hang on the wagon.
    const act = this.actAt(acts, next);
    const isHigh = act.sticks.some((_, i) => this.stickOf(site, act, i).lift !== null);
    if (isHigh && this.freeFork(site) === null) return null;
    const stage = (number: number): string => {
      const { kind, order } = this.actAt(acts, number);
      return `${kind} ${Math.floor(order / ACTS_IN_STAGE)} ${number < acts.length}`;
    };
    return [...doing.keys()].every((other) => stage(other) === stage(next)) ? next : null;
  }
  private actAt(acts: readonly SiteAct[], number: number): SiteAct {
    return acts[number < acts.length ? number : 2 * acts.length - 1 - number]!;
  }

  /** Whether the state has a piece in the walls that still lies on the pile. */
  private wantsPiece(site: Site): boolean {
    const isOpen = site.acts.length > 0 && site.over === site.acts.length && site.doing.size === 0;
    return isOpen && site.set - site.taken > 0 && site.taken < site.brought - site.told;
  }

  // -------------------------------------------------------------------------
  // Poles and cloth

  /** Where somebody stands at the wagon of a site, on the side of a place, and near nobody else. */
  private atWagon(site: Site, job: Job, to: Spot, places = ALONG_WAGON): Stand {
    const others = this.others(job);
    const wagon = site.wagon!;
    const room = ({ spot }: Stand): number => Math.min(...others.map((one) => apart(one, spot)));
    const stands = places.map((along) => this.carts.beside(wagon, to, along));
    const free = stands.find((stand) => room(stand) > 0.7);
    if (free) return free;
    // Where others are at that place, they go to the far side.
    const [toX, toZ] = [2 * wagon.x - to[0], 2 * wagon.z - to[1]];
    for (const along of places)
      stands.push(this.carts.beside(wagon, to, along), this.carts.beside(wagon, [toX, toZ], along));
    return stands.reduce((best, stand) => (room(stand) > room(best) + 0.01 ? stand : best));
  }
  /** Where all others are or go. */
  private others(job: Job): Spot[] {
    return [...this.jobs.values()].flatMap((other): Spot[] =>
      other !== job && other.step ? [[other.step.place.path[0]!, other.step.place.path[1]!]] : [],
    );
  }

  /** A place, or one a step beside it if somebody else is there or on the way to it. */
  private nextTo(job: Job, { spot, heading }: Stand): Stand {
    const others = this.others(job);
    const room = (at: Spot): number => Math.min(Infinity, ...others.map((one) => apart(one, at)));
    if (room(spot) > NEXT_TO) return { spot, heading };
    const at = { x: spot[0], z: spot[1], heading };
    const sides = [-1, 1].map((side) => besideOf(at, side * NEXT_TO, 0));
    return { spot: sides.reduce((a, b) => (room(b) > room(a) ? b : a)), heading };
  }

  /** Lets somebody take things from the wagon onto their shoulder, or lay them down there. */
  private load(site: Site, job: Job, loads: () => Load[], change: () => void): Task {
    let own: Load[] | null = null;
    const take = (): void => {
      if (own) return;
      job.loads = own = loads();
      change();
      this.changes += 1;
    };
    return {
      seconds: TAKES,
      show: (share, by) => {
        take();
        if (!by || !site.wagon) return;
        own!.forEach((load, i) => {
          load.rod = swingOf(load)(this.onWagon(site.wagon!, load), onShoulder(by, load, i), share);
        });
      },
      done: take,
      hands: (by) => this.onLoad(job.loads[0], by),
    };
  }
  private unload(site: Site, job: Job, change: () => void): Task {
    return {
      seconds: TAKES,
      show: (share, by) => {
        if (!by || !site.wagon) return;
        job.loads.forEach((load, i) => {
          load.rod = swingOf(load)(onShoulder(by, load, i), this.onWagon(site.wagon!, load), share);
        });
      },
      done: () => {
        job.loads = [];
        change();
        this.changes += 1;
      },
      hands: (by) => this.onLoad(job.loads[0], by),
    };
  }
  private onLoad(load: Load | undefined, by: Bearer): Handling {
    if (!load) return { grips: { L: null, R: null }, stoop: 0 };
    return {
      grips: gripsOn(load.rod, load.long, by, load.style === 'lamp' ? 0.14 : 0.24),
      stoop: 0,
    };
  }

  /** Begins with an act: with its bars, or with a length of cloth. */
  private work(site: Site, job: Job, here: Spot, number: number): void {
    const act = this.actAt(site.acts, number);
    const isDown = number >= site.acts.length;
    const left = site.doing.get(number);
    const doing: Doing = left ?? {
      ...{ act, share: act.kind === 'scaffold' ? null : isDown ? 1 : 0, roll: null },
      ...{ sticks: act.sticks.map((_, i) => this.stickOf(site, act, i)) },
      ...{ hasBegun: isDown, isOver: false, isLeft: false },
    };
    if (!left) for (const stick of doing.sticks) stick.isUp = isDown;
    doing.isLeft = false;
    const { lamp: lampBefore } = site;
    job.undo = () => {
      if (left) doing.isLeft = true;
      else site.doing.delete(number);
      site.lamp = lampBefore;
      this.changes += 1;
    };
    site.doing.set(number, doing);
    this.changes += 1;
    const end = (): void => {
      doing.isOver = true;
      while (site.doing.get(site.over)?.isOver) {
        site.doing.delete(site.over);
        site.over += 1;
      }
      this.changes += 1;
    };
    let at = here;
    const go = (wanted: Stand, task: Task): Planned => {
      const stand = this.nextTo(job, wanted);
      const step = this.go(site, at, stand, { task });
      at = stand.spot;
      return step;
    };
    if (act.kind === 'scaffold') this.sticks(site, job, doing, { isDown, go, end });
    else this.cloth(site, job, doing, { isDown, go, end });
    // The lamp stands before anything else does, and it is the last thing that goes.
    if (site.lamp === 'wagon' && !isDown && site.wagon) {
      const lamp = this.lampTask(site, job, true);
      job.next.unshift(
        () => go(this.atWagon(site, job, this.lampSpot(site), AT_LAMP), lamp.take),
        () => go(this.atLamp(site), lamp.set),
      );
      site.lamp = 'held';
    }
  }

  private sticks(
    site: Site,
    job: Job,
    doing: Doing,
    { isDown, go, end }: { isDown: boolean; go: Go; end: () => void },
  ): void {
    // Somebody may have put up or taken down some of them before.
    const sticks = inOrder(doing.sticks).filter(({ isUp }) => isUp === isDown);
    const loadOf = ({ load, rod }: Stick): Load => ({ ...load, rod });
    const own = new Map(sticks.map((stick) => [stick, loadOf(stick)]));
    job.fork = sticks.some(({ lift }) => lift) ? this.freeFork(site) : null;
    const fork = job.fork === null ? [] : forkIn(job.fork);
    // The forks hang on the side of the wagon that looks at the house.
    const isAtForks = fork.length > 0 && site.wagon !== null;
    const near: Spot = isAtForks ? [site.at.x, site.at.z] : sticks[0]!.stand.spot;
    /** Between the shoulder and its place. A pole stands on the ground before it goes in. */
    const show = (stick: Stick, share: number, by: Bearer): void => {
      const load = own.get(stick)!;
      const from = onShoulder(by, load, 0);
      job.inWork = [load];
      if (stick.lift) {
        const inPlace = Math.min(1, share / IS_LIFTED);
        const takes = takesFork(stick);
        const [x, z] = besideOf(by, 0, 0.36);
        // The fork goes to where the bar will stand, and takes it there.
        const met = lifting(stick, stick.lift, from, Math.max(inPlace, takes));
        const held = forkTo(
          alongRod(met.rod, met.at),
          [x, by.y + 0.55, z],
          by.y,
          stick.stand.heading,
        );
        load.rod = lifting(stick, stick.lift, from, inPlace).rod;
        job.inWork = [load, ...fork];
        // It comes from the shoulder with the bar, and goes back there at the end.
        const inHands = Math.min(inPlace / takes, (1 - share) / (1 - IS_LIFTED));
        fork.forEach((part, i) => {
          part.rod = swung(onShoulder(by, part), held[i]!, inHands);
        });
        return;
      }
      if (!stick.isPole) {
        load.rod = swung(from, stick.rod, share);
        return;
      }
      const [x, y, z] = stick.rod.at;
      const stood: Rod = { at: [x, Math.max(y, this.floor(x, z) + 0.03), z], way: stick.rod.way };
      load.rod =
        share < 0.75 ? swung(from, stood, share / 0.75) : swung(stood, stick.rod, 4 * share - 3);
    };
    const hands =
      (stick: Stick) =>
      (by: Bearer, share: number): Handling => {
        const isForked = stick.lift && (isDown ? 1 - share : share) > takesFork(stick) * IS_LIFTED;
        const { rod, long } = isForked ? fork[0]! : own.get(stick)!;
        return { grips: gripsOn(rod, long, by), stoop: isForked ? 0 : 0.12 };
      };
    const place = (stick: Stick): Task => ({
      seconds: secondsOf(stick),
      show: (share, by) => {
        doing.hasBegun = true;
        if (by) show(stick, share, by);
      },
      done: () => {
        doing.hasBegun = stick.isUp = true;
        settle(stick, true);
        if (stick.part === 'inner' && stick.lift && stick.other?.lift)
          stick.now = pushedOn(stick.lift, stick.other.lift, 0);
        job.loads = job.loads.filter((load) => load !== own.get(stick));
        if (stick === sticks.at(-1)) end();
      },
      hands: hands(stick),
    });
    const lower = (stick: Stick): Task => {
      const take = (): void => {
        if (!stick.isUp) return;
        stick.isUp = false;
        job.loads.unshift(own.get(stick)!);
      };
      return {
        seconds: 0.8 * secondsOf(stick),
        show: (share, by) => {
          take();
          if (by) show(stick, 1 - share, by);
        },
        done: () => {
          take();
          settle(stick, false);
          if (stick === sticks[0]) end();
        },
        hands: hands(stick),
      };
    };
    /** How many of them belong into the hands of whoever goes back to the wagon, by what is up now. */
    job.resign = () => {
      const rest = sticks.filter(({ isUp }) => isUp === isDown);
      // Nobody leaves the inner one of two bars behind that hold each other.
      const isPaired = rest.some(({ other }) => other && !rest.includes(other));
      if (rest.length === 0 || rest.length === sticks.length || isPaired) return;
      const back = isDown ? sticks.length - rest.length : rest.length;
      const task = this.unload(site, job, () => void (site.used.sticks -= back));
      job.next = [() => go(this.standFor(site, job, near), task)];
      job.resign = null;
      doing.isLeft = true;
    };
    const change = (by: number) => (): void => void (site.used.sticks += by * sticks.length);
    /** Takes a fork from the wagon, or brings it back. */
    const withFork = (task: Task): Planned => go(this.standFor(site, job, near), task);
    if (!isDown) {
      const task = this.load(site, job, () => [...own.values(), ...fork], change(1));
      job.next.push(() => go(this.standFor(site, job, near), task));
      for (const stick of sticks) job.next.push(() => go(stick.stand, place(stick)));
      if (fork.length > 0) job.next.push(() => withFork(this.unload(site, job, () => undefined)));
      return;
    }
    if (fork.length > 0) {
      const taking = this.load(
        site,
        job,
        () => [...fork],
        () => undefined,
      );
      job.next.push(() => withFork(taking));
    }
    for (const stick of sticks.toReversed()) job.next.push(() => go(stick.stand, lower(stick)));
    const task = this.unload(site, job, change(-1));
    job.next.push(() => go(this.standFor(site, job, near), task));
  }

  /** The place on the wagon of a site at which a fork hangs that nobody has chosen, or null. */
  private freeFork({ plot }: Site): number | null {
    const taken = new Set(
      [...this.jobs.values()].flatMap((job) => (job.plot === plot ? [job.fork] : [])),
    );
    const slot = FORK_SLOTS.findIndex((_, i) => !taken.has(i));
    return slot < 0 ? null : slot;
  }

  /** At the wagon, or where the work is if no wagon was left for this site. */
  private standFor(site: Site, job: Job, near: Spot): Stand {
    if (site.wagon) return this.atWagon(site, job, near);
    return { spot: near, heading: site.at.heading + Math.PI };
  }

  private cloth(
    site: Site,
    job: Job,
    doing: Doing,
    { isDown, go, end }: { isDown: boolean; go: Go; end: () => void },
  ): void {
    const { act } = doing;
    const [ox, oz] = act.out;
    const [x, , z] = act.at;
    const stand: Stand = {
      spot: besideOf(site.at, x + ox * (AT_ARM + 0.06), z + oz * (AT_ARM + 0.06)),
      heading: site.at.heading + facing(-ox, -oz),
    };
    const lies = (): Rod => {
      const [ax, az] = besideOf(
        site.at,
        x + ox * 0.27 + (oz * ROLL_LONG) / 2,
        z + oz * 0.27 - (ox * ROLL_LONG) / 2,
      );
      const [wx, wz] = besideOf({ x: 0, z: 0, heading: site.at.heading }, -oz, ox);
      return { at: [ax, this.floor(ax, az) + 0.1, az], way: [wx, 0, wz] };
    };
    const roll = (step: number): Load => ({
      ...{ kind: 'cloth-roll', variant: step, long: ROLL_LONG, style: 'roll', rod: lies() },
    });
    const stepAt = (left: number): number => Math.round((1 - left) * (ROLL_STEPS - 1));
    const change = (by: number) => (): void => void (site.used.rolls += by);
    /** Down to the ground, or up from there. */
    const bend = (isUp: boolean): Task => {
      const take = (): void => {
        if (!isUp || !doing.roll) return;
        job.loads = [doing.roll];
        doing.roll = null;
      };
      return {
        seconds: SETS,
        show: (share, by) => {
          take();
          const [load] = job.loads;
          if (!by || !load) return;
          job.inWork = [load];
          load.rod = swung(onShoulder(by, load), lies(), isUp ? 1 - share : share);
        },
        done: () => {
          take();
          if (isUp) return;
          job.loads = [];
          doing.roll = roll(0);
        },
        hands: (by, share) => ({
          grips: gripsOn((job.loads[0] ?? roll(0)).rod, ROLL_LONG, by, 0.27),
          stoop: isUp ? 1 - share : share,
        }),
      };
    };
    const seconds = Math.min(LONGEST_PULL, act.seconds);
    const pull: Task = {
      seconds,
      show: (share) => {
        doing.hasBegun = true;
        doing.share = isDown ? 1 - share : share;
        doing.roll = doing.share < 0.995 ? roll(stepAt(1 - doing.share)) : null;
      },
      done: () => {
        doing.hasBegun = true;
        doing.share = isDown ? 0 : 1;
        doing.roll = isDown ? roll(0) : null;
        end();
      },
      // One hand after the other on a rope that runs over the bar above them.
      hands: (by, share) => {
        const [px, pz] = besideOf(by, 0.02, 0.27);
        const beat = 0.24 * Math.sin(share * seconds * 2.6);
        const at = (up: number, aside: number): Triple => {
          const [dx, dz] = besideOf({ x: 0, z: 0, heading: by.heading }, aside, 0);
          return [px + dx, by.y + up, pz + dz];
        };
        return { grips: { L: at(1.3 + beat, 0.04), R: at(1.3 - beat, -0.03) }, stoop: 0.06 };
      },
    };
    const near = stand.spot;
    if (!isDown) {
      const task = this.load(site, job, () => [roll(0)], change(1));
      job.next.push(
        () => go(this.standFor(site, job, near), task),
        () => go(stand, bend(false)),
        () => go(stand, pull),
      );
      return;
    }
    // The next act may begin while the roll is on its way to the wagon.
    job.next.push(
      () => go(stand, pull),
      () => go(stand, bend(true)),
      () => go(this.standFor(site, job, near), this.unload(site, job, change(-1))),
    );
  }

  private atLamp(site: Site): Stand {
    const [x, z] = this.lampSpot(site);
    return {
      spot: besideOf({ x, z, heading: site.ground.heading }, 0, 0.4),
      heading: site.ground.heading + Math.PI,
    };
  }

  /** Takes the lamp of a site from the wagon to its place, or back. */
  private lampTask(site: Site, job: Job, isOut: boolean): { take: Task; set: Task } {
    const lamp = (): Load => ({
      ...{ kind: 'deck-lamp', variant: 0, long: 2.2, style: 'lamp' },
      rod: { at: [0, -100, 0], way: [0, 1, 0] },
    });
    const stands = (): Rod => {
      const [x, z] = this.lampSpot(site);
      return { at: [x, this.floor(x, z), z], way: [0, 1, 0] };
    };
    const held = (): void => void (site.lamp = 'held');
    const loading = this.load(site, job, () => [lamp()], held);
    const down = this.unload(site, job, () => void (site.lamp = 'wagon'));
    const hands = (by: Bearer): Handling => this.onLoad(job.loads[0], by);
    const set: Task = {
      seconds: SETS,
      show: (share, by) => {
        const [load] = job.loads;
        if (!by || !load) return;
        job.inWork = [load];
        load.rod = swung(onShoulder(by, load), stands(), share);
      },
      done: () => {
        job.loads = [];
        site.lamp = 'stands';
        this.changes += 1;
      },
      hands,
    };
    const take: Task = {
      seconds: SETS,
      show: (share, by) => {
        if (job.loads.length === 0) {
          job.loads = [lamp()];
          held();
          this.changes += 1;
        }
        if (!by) return;
        const [load] = job.loads as [Load];
        job.inWork = [load];
        load.rod = swung(stands(), onShoulder(by, load), share);
      },
      done: () => {
        if (job.loads.length === 0) job.loads = [lamp()];
        held();
        this.changes += 1;
      },
      hands,
    };
    return isOut ? { take: loading, set } : { take, set: down };
  }

  // -------------------------------------------------------------------------
  // Panels

  /**
   * Pulls a piece off its place onto the dolly that somebody has with them, which they lay down before
   * it first. Then it stands beside them.
   */
  private lift(
    job: Job,
    piece: () => Piece,
    from: () => Pose,
    begin: () => void,
    { end, isReady }: { end?: () => void; isReady?: () => boolean } = {},
  ): Task {
    let start: Pose | null = null;
    const take = (): void => {
      if (start) return;
      start = from();
      job.held = piece();
      job.rolls = start.face + Math.PI / 2;
      begin();
      this.changes += 1;
    };
    return {
      seconds: LIFTS,
      show: (share, by) => {
        take();
        if (!by) return;
        const { variant } = job.held!;
        const stands = this.inHand(by, by.heading, variant);
        job.held!.pose = between(start!, stands, clamp((share - LAYS) / (1 - LAYS), 0, 1));
        this.lay(job, by, stands, share / LAYS);
      },
      done: () => {
        take();
        end?.();
      },
      ...(isReady && { isReady }),
    };
  }
  /** Pushes a piece from its dolly to a place, and takes up the dolly. */
  private set(
    job: Job,
    to: () => Pose,
    end: (piece: Piece) => void,
    { begin, isReady }: { begin?: () => void; isReady?: () => boolean } = {},
  ): Task {
    let start: Pose | null = null;
    return {
      seconds: LIFTS,
      ...(isReady && { isReady }),
      show: (share, by) => {
        if (!start) begin?.();
        start ??= job.held!.pose;
        job.held!.pose = between(start, to(), clamp(share / (1 - LAYS), 0, 1));
        if (by) this.lay(job, by, start, (1 - share) / LAYS);
      },
      done: () => {
        const piece = job.held!;
        piece.pose = to();
        job.held = null;
        end(piece);
        this.changes += 1;
      },
    };
  }
  /** The dolly of somebody between their hand and the ground below a piece, after a share of the way. */
  private lay(job: Job, by: Bearer, piece: Pose, share: number): void {
    const dolly = job.loads.find(({ style }) => style === 'dolly');
    if (!dolly) return;
    job.inWork = [dolly];
    dolly.rod = swung(onShoulder(by, dolly), this.below(piece), clamp(share, 0, 1));
  }

  /** Takes the dolly from below a cart, or hangs it up there again. */
  private takeDolly(cart: Cart, job: Job): Task {
    const dolly: Load = {
      ...{ kind: 'dolly', variant: 0, long: DOLLY.long, style: 'dolly' },
      rod: this.onWagon(cart, { long: DOLLY.long, style: 'dolly' }),
    };
    const hung = dolly.rod;
    const take = (): void => {
      if (!cart.hasDolly) return;
      cart.hasDolly = false;
      job.loads = [dolly];
      this.changes += 1;
    };
    return {
      seconds: TAKES,
      show: (share, by) => {
        take();
        if (by) dolly.rod = drawnOut(hung, onShoulder(by, dolly), share);
        job.inWork = [dolly];
      },
      done: take,
      hands: (by, share) => ({
        grips: gripsOn(dolly.rod, DOLLY.long, by, 0.3),
        stoop: Math.min(1, 2 * (1 - share)),
      }),
    };
  }
  private hangDolly(cart: Cart, job: Job): Task {
    return {
      seconds: TAKES,
      show: (share, by) => {
        const [dolly] = job.loads;
        if (!by || !dolly) return;
        job.inWork = [dolly];
        dolly.rod = drawnOut(this.onWagon(cart, dolly), onShoulder(by, dolly), 1 - share);
      },
      done: () => {
        job.loads = [];
        cart.hasDolly = true;
        this.changes += 1;
      },
      hands: (by, share) => ({
        grips: gripsOn(job.loads[0]!.rod, DOLLY.long, by, 0.3),
        stoop: Math.min(1, 2 * share),
      }),
    };
  }
  private returnDolly(site: Site, job: Job, here: Spot): void {
    const cart = site.wagon ?? this.carts.all.find(({ hasDolly }) => !hasDolly);
    if (!cart || cart.hasDolly) {
      job.loads = [];
      return;
    }
    const stand =
      cart === site.wagon ? this.atWagon(site, job, here, AT_DOLLY) : this.carts.beside(cart, here);
    job.next.push(() => this.go(site, here, stand, { task: this.hangDolly(cart, job) }));
  }

  /** Takes hold of a cart. */
  private hold(cart: Cart, puller: number): Task {
    return {
      seconds: HOLDS,
      done: () => void Object.assign(cart, { puller, led: null }),
      hands: (by) => this.carts.grips(cart, by),
    };
  }
  /** Lets go of a cart that has arrived, once it stands straight. */
  private park(cart: Cart, to: Stand, end: () => void = () => undefined): Task {
    let was: Pick<Cart, 'x' | 'z' | 'heading'> | null = null;
    const stop = (): Pick<Cart, 'x' | 'z' | 'heading'> => {
      if (!was) Object.assign(cart, { puller: null, led: null });
      return (was ??= { x: cart.x, z: cart.z, heading: cart.heading });
    };
    return {
      seconds: STRAIGHTENS,
      show: (share) => this.carts.straighten(cart, stop(), to, share),
      done: () => {
        this.carts.straighten(cart, stop(), to, 1);
        end();
      },
      hands: (by) => this.carts.grips(cart, by),
    };
  }

  /** Brings the wagon with all poles and all cloth to a site. */
  private bringWagon(site: Site, job: Job, wagon: Cart, here: Spot): void {
    Object.assign(wagon, {
      ...{ user: job.person, plot: site.plot, hooks: this.hooksFor(site) },
    });
    job.undo = () => void Object.assign(wagon, { user: null, plot: null });
    const to = this.parking(site);
    const handle = this.carts.handle(wagon, this.carts.bayOf(wagon.bay).spot);
    job.next.push(
      () => this.go(site, here, handle, { task: this.hold(wagon, job.person) }),
      () =>
        this.go(site, handle.spot, to, {
          pulls: 'load',
          task: this.park(wagon, to, () => {
            wagon.user = null;
            site.wagon = wagon;
            this.changes += 1;
          }),
        }),
    );
  }

  /** Puts the lamp back on the wagon, and pulls it to the yard. After that, nothing is left. */
  private leave(site: Site, job: Job, here: Spot): void {
    const { wagon } = site;
    const { yard } = this;
    if (!wagon || !yard || wagon.user !== null) return;
    wagon.user = job.person;
    job.undo = () => void (wagon.user = null);
    let at = here;
    if (site.lamp === 'stands') {
      const { take, set } = this.lampTask(site, job, false);
      const lamp = this.atLamp(site);
      job.next.push(
        () => this.go(site, here, lamp, { task: take }),
        () => {
          const stand = this.atWagon(site, job, lamp.spot, AT_LAMP);
          at = stand.spot;
          return this.go(site, lamp.spot, stand, { task: set });
        },
      );
    }
    const to = this.carts.bayOf(wagon.bay);
    const end = this.carts.handle(wagon, this.parking(site).spot);
    job.next.push(
      () => this.go(site, at, end, { task: this.hold(wagon, job.person) }),
      () =>
        this.go(site, end.spot, to, {
          pulls: 'cart',
          task: this.park(wagon, to, () => {
            Object.assign(wagon, { user: null, plot: null });
            site.wagon = null;
            this.changes += 1;
          }),
        }),
    );
  }

  /**
   * Brings pieces from the yard on a cart, sets them down one by one, and takes the cart back. From a
   * rack to the cart and from there to the next rack, each of them rolls on a dolly.
   */
  private haul(site: Site, job: Job, cart: Cart, here: Spot, yard: YardNow): void {
    const { person } = job;
    const load = Math.min(CART_HOLDS, site.brought - site.asked);
    const first = site.asked;
    // Nobody else takes the same pieces.
    cart.user = person;
    let at = here;
    const to = (stand: Stand, task: Task, pulls?: Pulls): Planned => {
      const step = this.go(site, at, stand, { task, ...(pulls && { pulls }) });
      at = stand.spot;
      return step;
    };
    const takes = (): Planned => to(this.carts.beside(cart, at), this.takeDolly(cart, job));
    const hangs = (): Planned => to(this.carts.beside(cart, at), this.hangDolly(cart, job));
    site.asked += load;
    job.undo = () => {
      cart.user = null;
      site.asked -= load;
    };
    job.next.push(takes);
    for (let i = 0; i < load; i += 1) {
      const { variant } = this.slot(site.racks, first + i);
      job.next.push(
        () => {
          const top = this.inYard;
          const { pose } = this.slot(yard.racks, Math.max(0, top - 1));
          const task = this.lift(
            job,
            () => ({ variant, pose }),
            () => pose,
            () => {
              site.picked += 1;
              this.stored -= 1;
              this.atYardPile = person;
            },
            {
              end: () => void (this.atYardPile = null),
              // Somebody else may have taken the one that they wanted, or the yard has got more.
              isReady: () => this.atYardPile === null && this.inYard === top,
            },
          );
          return to(this.besidePose(pose, variant), task);
        },
        () => {
          const slot = (): Pose => this.carts.slot(cart, i);
          const task = this.set(job, slot, (piece) => (cart.pieces[i] = piece));
          return to(this.besidePose(slot(), variant), task, 'panel');
        },
      );
    }
    const bay = this.carts.bayOf(cart.bay);
    // The last steps of the way that everybody takes, from its end on.
    const comes = pairs(this.wayBetween(yard.way, site.way)).toReversed();
    const there = this.carts.standAt(comes, cart, this.blocks(site, []));
    job.next.push(
      hangs,
      () => to(this.carts.handle(cart, bay.spot), this.hold(cart, person)),
      () => to(there, this.park(cart, there), 'load'),
      takes,
    );
    for (let i = 0; i < load; i += 1)
      job.next.push(
        () => {
          const slot = this.carts.slot(cart, i);
          const piece = cart.pieces[i]!;
          const task = this.lift(
            job,
            () => piece,
            () => slot,
            () => (cart.pieces[i] = null),
          );
          return to(this.besidePose(slot, piece.variant), task);
        },
        () => {
          const top = this.pile(site.plot);
          const { pose, variant } = this.slot(site.racks, top);
          const task = this.set(
            job,
            () => pose,
            () => {
              site.set += 1;
              site.atPile = null;
            },
            {
              begin: () => void (site.atPile = person),
              isReady: () => site.atPile === null && this.pile(site.plot) === top,
            },
          );
          return to(this.besidePose(pose, variant), task, 'panel');
        },
      );
    job.next.push(
      hangs,
      () => to(this.carts.handle(cart, there.spot), this.hold(cart, person)),
      () =>
        to(
          bay,
          this.park(cart, bay, () => void (cart.user = null)),
          'cart',
        ),
    );
  }

  /** Rolls a piece from the pile through the porch into the house. */
  private carryIn(site: Site, job: Job, here: Spot): void {
    site.bearer = job.person;
    job.undo = () => void (site.bearer = null);
    let at = here;
    const go = (stand: Stand, task: Task, pulls?: Pulls): Planned => {
      const step = this.go(site, at, stand, { task, ...(pulls && { pulls }) });
      at = stand.spot;
      return step;
    };
    const { wagon } = site;
    if (job.loads.length === 0 && wagon)
      job.next.push(() => go(this.atWagon(site, job, at, AT_DOLLY), this.takeDolly(wagon, job)));
    const [x, z] = besideOf(site.entry, 0, 0.1);
    const inWall: Pose = { x, z, up: DOLLY.up, face: site.entry.heading };
    let variant = 0;
    job.next.push(
      () => {
        // What lies on top is known once they set out, and looked at again when they are there.
        const top = this.pile(site.plot);
        const { pose, variant: own } = this.slot(site.racks, top - 1);
        variant = own;
        const take = this.lift(
          job,
          () => ({ variant, pose }),
          () => pose,
          () => {
            site.taken += 1;
            site.atPile = job.person;
          },
          {
            end: () => void (site.atPile = null),
            isReady: () => site.atPile === null && this.pile(site.plot) === top,
          },
        );
        return go(this.besidePose(pose, variant), take);
      },
      () => {
        const give = this.set(
          job,
          () => inWall,
          () => (site.bearer = null),
        );
        return go(this.besidePose(inWall, variant), give, 'panel');
      },
    );
  }

  // -------------------------------------------------------------------------
  // Small works between two acts

  /** Rakes the ground, ties a knot again, or looks at the work for a moment. */
  private tend(site: Site, job: Job, here: Spot): void {
    const others = this.others(job);
    const things = this.blocks(site, []);
    const isFree = ({ spot }: Stand): boolean =>
      others.every((one) => apart(one, spot) > APART) &&
      !things.some((thing) => isIn(thing, spot, FROM_WALLS));
    const { scaffold } = this.standing(site);
    const hasTools = site.wagon?.user === null && !(site.all >= 1 && this.isClear(site.plot));
    if (hasTools && site.raker === null && this.luck.chance(0.4)) {
      this.rake(site, job, here, isFree);
      return;
    }
    const poles = site.acts
      .slice(0, scaffold)
      .flatMap((act) => act.sticks.map((_, i) => this.stickOf(site, act, i)))
      .filter(
        (stick) => stick.isPole && isFree(stick.stand) && apart(stick.stand.spot, here) > 0.5,
      );
    if (hasTools && site.rammer === null && poles.length > 1 && this.luck.chance(0.6)) {
      this.ram(site, job, here, poles);
      return;
    }
    if (poles.length > 0 && this.luck.chance(0.75)) {
      const { stand, rod } = poles[this.luck.integer(0, poles.length - 1)]!;
      const seconds = this.luck.between(...TIES);
      const hands = (by: Bearer, share: number): Handling => {
        const high = by.y + 1.22 - rod.at[1];
        const pull = (side: number): Triple => {
          const beat = 0.5 + 0.5 * Math.sin(share * seconds * 3 + side);
          const [dx, dz] = besideOf(
            { x: 0, z: 0, heading: by.heading },
            side * (0.05 + 0.07 * beat),
            0,
          );
          return [rod.at[0] + dx, rod.at[1] + high + 0.06 * beat * side, rod.at[2] + dz];
        };
        return { grips: { L: pull(1), R: pull(-1) }, stoop: 0.1 };
      };
      const task: Task = { seconds, done: () => undefined, hands };
      job.next.push(() => this.go(site, here, stand, { task }));
      return;
    }
    const { xs, zs } = site.frame;
    const [left, right, front] = [xs[0]!, xs.at(-1)!, zs.at(-1)!];
    const stands = (
      [
        [right + 1.7, front * 0.3],
        [left - 1.7, front * 0.2],
        [right * 0.3, front + 2.4],
        [right + 2.3, -front * 0.4],
        [left - 2.2, -front * 0.5],
      ] as const
    ).map(([x, z]): Stand => ({
      spot: besideOf(site.at, x, z),
      heading: site.at.heading + facing(clamp(x, left, right) * 0.6 - x, -z),
    }));
    const free = stands.filter(isFree);
    // Where nothing is free, they stay where they are.
    const stand = free[this.luck.integer(0, Math.max(0, free.length - 1))] ?? {
      spot: here,
      heading: this.facing,
    };
    const stay = this.luck.between(...STANDS);
    job.next.push(() => this.go(site, here, stand, { stay }));
  }

  /** Fetches the rake from the wagon, levels the ground beside two walls, and brings it back. */
  private rake(site: Site, job: Job, here: Spot, isFree: (stand: Stand) => boolean): void {
    const { xs, zs } = site.frame;
    const [left, right, back, front] = [xs[0]!, xs.at(-1)!, zs[0]!, zs.at(-1)!];
    const out = 1.25;
    // They look along a wall, so the rake goes where nobody has put anything.
    const lanes: Stand[] = (
      [
        [right + out, 0.3 * front, Math.PI],
        [right + out, 0.8 * back, 0],
        [0.3 * right, back - out, -Math.PI / 2],
        [0.4 * left, back - out, Math.PI / 2],
        [left - out, 0.5 * back, 0],
        [left - out, 0.2 * front, Math.PI],
      ] as const
    ).map(([x, z, turn]) => ({
      spot: besideOf(site.at, x, z),
      heading: site.at.heading + turn,
    }));
    const free = lanes.filter(isFree);
    if (free.length < 2) {
      const stand = free[0] ?? { spot: here, heading: this.facing };
      job.next.push(() => this.go(site, here, stand, { stay: this.luck.between(...STANDS) }));
      return;
    }
    const first = this.luck.integer(0, free.length - 1);
    const two = [free[first]!, free[(first + 1) % free.length]!];
    const rake: Load = {
      ...{ kind: 'rake', variant: 0, long: RAKE_LONG, style: 'rake' },
      rod: { at: [0, -100, 0], way: [0, 1, 0] },
    };
    this.workWith(site, job, here, {
      ...{ tool: rake, who: 'raker', stands: two },
      seconds: () => this.luck.between(...RAKES),
      hand: 0.24,
      stoop: () => 0.22,
      rodOf: (by, passed) => {
        const pull = 0.5 - 0.5 * Math.cos((2 * Math.PI * passed) / RAKING.every);
        const ahead = 0.34 - RAKING.reach * pull;
        // It is lifted a little on its way out again.
        const lift = 0.07 * Math.max(0, -Math.sin((2 * Math.PI * passed) / RAKING.every));
        const [x, z] = besideOf(by, -0.06, ahead);
        const down = (RAKING.high - RAKING.low - lift) / RAKE_LONG;
        const flat = Math.sqrt(1 - down * down);
        const [sin, cos] = [Math.sin(by.heading), Math.cos(by.heading)];
        return { at: [x, by.y + RAKING.high, z], way: [flat * sin, -down, flat * cos] };
      },
    });
  }

  /** Fetches the rammer from the wagon, and makes the soil firm around two or three poles. */
  private ram(site: Site, job: Job, here: Spot, poles: readonly Stick[]): void {
    const first = this.luck.integer(0, poles.length - 1);
    const some = Array.from(
      { length: Math.min(poles.length, this.luck.integer(2, 3)) },
      (_, i) => poles[(first + i) % poles.length]!,
    );
    const rammer: Load = {
      ...{ kind: 'rammer', variant: 0, long: RAMMER_LONG, style: 'rammer' },
      rod: { at: [0, -100, 0], way: [0, 1, 0] },
    };
    const fall = (passed: number): number => {
      const t = (passed / RAMMING.every) % 1;
      // It goes up slowly, and falls.
      return t < 0.68 ? smoothstep(0, 0.6, t) : 1 - ((t - 0.68) / 0.32) ** 2;
    };
    this.workWith(site, job, here, {
      ...{ tool: rammer, who: 'rammer', stands: some.map(({ stand }) => stand) },
      seconds: () => this.luck.between(...RAMS),
      hand: 0.17,
      stoop: (passed) => 0.12 + 0.22 * (1 - fall(passed)),
      rodOf: (by, passed, nth) => {
        const { rod } = some[nth]!;
        // Between them and the pole, a little to each side of it in turn.
        const [dx, dz] = [by.x - rod.at[0], by.z - rod.at[2]];
        const long = Math.max(0.01, Math.hypot(dx, dz));
        const turn = Math.sin(passed * 0.45) * 0.5;
        const [ax, az] = [
          (dx * Math.cos(turn) - dz * Math.sin(turn)) / long,
          (dz * Math.cos(turn) + dx * Math.sin(turn)) / long,
        ];
        const [x, z] = [rod.at[0] + ax * RAMMING.beside, rod.at[2] + az * RAMMING.beside];
        const lean = 0.09;
        const up = this.floor(x, z) + 0.005 + RAMMING.high * fall(passed);
        return { at: [x, up, z], way: [ax * lean, Math.sqrt(1 - lean * lean), az * lean] };
      },
    });
  }

  /** Fetches a tool from the wagon, works with it at some places, and brings it back. */
  private workWith(
    site: Site,
    job: Job,
    here: Spot,
    { tool, who, stands, ...work }: ToolWork,
  ): void {
    site[who] = job.person;
    job.undo = () => void (site[who] = null);
    const working = (nth: number): Task => {
      const seconds = work.seconds();
      return {
        seconds,
        show: (share, by) => {
          if (!by) return;
          job.inWork = [tool];
          const passed = share * seconds;
          // It comes from the shoulder first, and goes back there at the end.
          const near = clamp(Math.min(passed / 1.7, (seconds - passed) / 1.7), 0, 1);
          tool.rod = swingOf(tool)(onShoulder(by, tool), work.rodOf(by, passed, nth), near);
        },
        done: () => undefined,
        hands: (by, share) => ({
          grips: gripsOn(tool.rod, tool.long, by, work.hand),
          stoop: work.stoop(share * seconds),
        }),
      };
    };
    let at = here;
    const go = (wanted: Stand, task: Task): Planned => {
      const stand = this.nextTo(job, wanted);
      const step = this.go(site, at, stand, { task });
      at = stand.spot;
      return step;
    };
    const take = (): Task =>
      this.load(
        site,
        job,
        () => [tool],
        () => undefined,
      );
    job.next.push(
      () => go(this.atWagon(site, job, here, AT_RAKE), take()),
      ...stands.map((stand, i) => () => go(stand, working(i))),
      () =>
        go(
          this.atWagon(site, job, stands.at(-1)!.spot, AT_RAKE),
          this.unload(site, job, () => void (site[who] = null)),
        ),
    );
  }

  // -------------------------------------------------------------------------
  // Moments

  /** The last moment, in seconds. */
  private seenAt = 0;

  /**
   * Lets everybody do what they are at, for a moment after some seconds. Returns what moves, and what
   * the hands of each of them do.
   */
  at(
    seconds: number,
    outside: readonly Outsider[],
  ): { moving: Placement[]; hands: Map<number, Handling> } {
    const hands = new Map<number, Handling>();
    this.count(seconds, outside);
    const people = new Map<number, Outsider>();
    // While figures change hands, two of them may stand for one person. The one at work counts.
    for (const one of outside)
      if (!people.has(one.person) || isAtSite(one)) people.set(one.person, one);
    for (const job of [...this.jobs.values()]) {
      if (job.undo && this.inBed.has(job.person) && !job.held && job.loads.length === 0) {
        job.undo();
        this.jobs.delete(job.person);
        continue;
      }
      const by = people.get(job.person) ?? null;
      if (by) job.lost = seconds;
      else if (job.lost > 0 && seconds - job.lost > LOST) {
        if (this.putAway(job)) job.lost = seconds - LOST + PUTS_AWAY;
        continue;
      }
      if (!by) continue;
      job.loads.forEach((load, i) => {
        if (!job.inWork.includes(load)) load.rod = onShoulder(by, load, i);
      });
      if (job.held) {
        const most = TURNS * Math.max(0, seconds - this.seenAt);
        job.rolls += clamp(turnTo(job.rolls, by.heading), -most, most);
        job.held.pose = this.inHand(by, job.rolls, job.held.variant);
        for (const load of job.loads) load.rod = this.below(job.held.pose);
      }
      const [load] = job.loads;
      if (job.held) hands.set(job.person, this.onPanel(job.held.pose, by));
      else if (load) hands.set(job.person, { grips: carryingGrips(load, by), stoop: 0 });
      const { step } = job;
      if (!step?.task || by.there !== step.place.key) continue;
      if (job.began === null && step.task.isReady?.() === false) {
        // They look at it for a moment, and set out once more.
        job.step = { ...step, task: null };
        job.next.unshift(job.again!);
        continue;
      }
      job.began ??= seconds;
      job.undo = null;
      const share = clamp((seconds - job.began) / step.task.seconds, 0, 1);
      step.task.show?.(share, by);
      const own = job.held ? this.onPanel(job.held.pose, by) : step.task.hands?.(by, share);
      if (own) hands.set(job.person, own);
      if (share >= 1) this.finish(job);
    }
    for (const cart of this.carts.all) {
      const by = cart.puller === null ? undefined : people.get(cart.puller);
      if (!by) continue;
      this.carts.pull(cart, by);
      hands.set(cart.puller!, this.carts.grips(cart, by));
    }
    this.tidy(seconds, people);
    this.noteBare(seconds);
    this.seenAt = seconds;
    this.things = [
      ...[
        ...(this.yard?.racks ?? []),
        ...[...this.sites.values()].flatMap(({ racks }) => racks),
      ].map(rackBlock),
      ...[...this.sites.values()].flatMap(({ walls }) => walls),
      ...this.carts.blocks,
    ];
    return { moving: this.moving(), hands };
  }

  private moving(): Placement[] {
    this.pictures = (this.pictures + 1) % ASKS_ANEW;
    if (this.pictures === 0) this.heights.clear();
    const thing = (
      kind: ObjectKind,
      variant: number,
      { x, z, heading }: Pick<Block, 'x' | 'z' | 'heading'>,
      up = 0,
    ): Placement => ({
      ...{ kind, variant, structure: null, scale: 1, x, z, heading },
      ...{ y: this.floor(x, z) + up, ...(up > 0 && { up }) },
    });
    /** A stick lies along x, see `stickPose`. A lamp stands. */
    const rod = ({ kind, variant, style, rod: { at, way } }: Load): Placement => ({
      ...{ kind, variant, structure: null, scale: 1, x: at[0], y: at[1], z: at[2] },
      ...(style === 'lamp' ? { heading: 0 } : stickPose([0, 0, 0], way)),
    });
    const loose = ({ variant, pose }: Piece): Placement =>
      thing('loose-piece', variant, { ...pose, heading: pose.face }, pose.up);
    const moving: Placement[] = [];
    for (const cart of this.carts.all) {
      moving.push(thing(cart.kind, 0, cart));
      cart.pieces.forEach((piece, i) => {
        if (piece) moving.push(loose({ ...piece, pose: this.carts.slot(cart, i) }));
      });
      if (cart.hasDolly) {
        const own = { kind: 'dolly', variant: 0, long: DOLLY.long, style: 'dolly' } as const;
        moving.push(rod({ ...own, rod: this.onWagon(cart, own) }));
      }
      if (cart.kind === 'gear-wagon') moving.push(...this.onBed(cart, thing, rod));
    }
    for (const { held, loads } of this.jobs.values()) {
      if (held) moving.push(loose(held));
      moving.push(...loads.filter(({ kind }) => !isTool(kind)).map(rod));
    }
    for (const site of this.sites.values()) {
      const { at, entry, doing } = site;
      const [x, z] = besideOf(entry, 0, PORCH_FROM);
      const porch = [...doing.values()].find(({ act }) => act.kind === 'porch');
      const built = porch ? porch.share! : this.standing(site).porch;
      if (built > 0) moving.push({ ...thing('porch', 0, { x, z, heading: entry.heading }), built });
      for (const { act, share, sticks, roll } of doing.values()) {
        if (roll) moving.push(rod(roll));
        for (const stick of sticks)
          if (stick.isUp) moving.push(rod({ ...stick.load, rod: stick.now }));
        if (act.kind === 'cloth' && share! > 0)
          moving.push({
            ...{ ...at, kind: 'cloth-act', variant: actVariant(at.variant, act.index) },
            built: share!,
          });
      }
    }
    return moving;
  }

  /** What lies on a wagon: all that nobody has taken from it. */
  private onBed(
    cart: Cart,
    thing: (kind: ObjectKind, variant: number, at: Block, up: number) => Placement,
    rod: (load: Load) => Placement,
  ): Placement[] {
    const site = cart.plot === null ? undefined : this.sites.get(cart.plot);
    const { bed, sticks, rolls } = WAGON;
    const size = { width: 0, depth: 0, heading: cart.heading };
    const at = (right: number): Block => {
      const [x, z] = besideOf(cart, right, 0);
      return { x, z, ...size };
    };
    const left = (used: number, all: number, full: number): number =>
      Math.round(full * clamp(1 - used / Math.max(1, all), 0, 1));
    const { used, counts } = site ?? {
      used: { sticks: 0, rolls: 0 },
      counts: { cloth: 1, porch: 0 },
    };
    const things = [
      thing('gear-sticks', left(used.sticks, site?.sticks ?? 1, FULL.sticks), at(sticks), bed),
      thing(
        'gear-rolls',
        left(used.rolls, counts.cloth + counts.porch, FULL.rolls),
        at(rolls),
        bed,
      ),
    ];
    // A tool has the same place in this list whether it is on the wagon or in somebody's hands.
    const inHands = [...this.jobs.values()]
      .filter(({ plot }) => cart.plot !== null && plot === cart.plot)
      .flatMap(({ loads }) => loads);
    const tool = (load: Load): Placement => {
      const held = inHands.find(
        ({ kind, variant, slot }) =>
          kind === load.kind && variant === load.variant && slot === load.slot,
      );
      return rod(held ?? { ...load, rod: this.onWagon(cart, load) });
    };
    const nowhere: Rod = { at: [0, 0, 0], way: [0, 1, 0] };
    for (const slot of FORK_SLOTS.keys()) things.push(...forkIn(slot).map(tool));
    things.push(tool({ kind: 'rake', variant: 0, long: RAKE_LONG, style: 'rake', rod: nowhere }));
    things.push(
      tool({ kind: 'rammer', variant: 0, long: RAMMER_LONG, style: 'rammer', rod: nowhere }),
    );
    if (!site || site.lamp !== 'stands')
      things.push(tool({ kind: 'deck-lamp', variant: 0, long: 2.2, style: 'lamp', rod: nowhere }));
    return things;
  }
}

const longOf = (way: readonly Spot[]): number =>
  way.reduce((sum, spot, i) => sum + (i > 0 ? apart(way[i - 1]!, spot) : 0), 0);

const swingOf = ({ style }: Load): typeof swung => (style === 'rake' ? swungAround : swung);

/** Some work with a tool from the wagon. */
interface ToolWork {
  tool: Load;
  /** Which entry of a site tells who has it. */
  who: 'raker' | 'rammer';
  stands: readonly Stand[];
  seconds: () => number;
  /** Where the lower hand is on it, in meters. */
  hand: number;
  stoop: (passed: number) => number;
  /** Where it is after some seconds at one of the places. */
  rodOf: (by: Bearer, passed: number, nth: number) => Rod;
}

/** A place to which nobody walks. */
const nowhereAt = (spot: Spot, heading: number): Place => ({
  ...{ key: 'unseen', path: [...spot, ...spot], passage: null, heading, staySeconds: 0 },
});

/** How far a place is to the right of a ground and ahead of its middle, in meters. */
const inSpaceOf = (
  ground: Pick<Ground, 'x' | 'z' | 'heading'>,
  { x, z }: { x: number; z: number },
): Spot => {
  const [sin, cos] = [Math.sin(ground.heading), Math.cos(ground.heading)];
  const [dx, dz] = [x - ground.x, z - ground.z];
  return [cos * dx - sin * dz, sin * dx + cos * dz];
};

/** How far to each side of a gate a porch leaves room for whoever walks past the racks there. */
const roomBetween = (racks: readonly Placement[], ground: Ground): number =>
  racks.length === 0
    ? 0
    : Math.min(...racks.map((rack) => Math.abs(inSpaceOf(ground, rack)[0]) - RACK.width / 2)) -
      PORCH.width / 2 -
      BESIDE_PORCH;

/**
 * Where the porch of a part hangs, in the space of its scaffold. Nobody hangs it where the cloth
 * behind it is lower than the porch, if there is a better place within `room` beside the middle.
 */
function porchOn(
  frame: Cover['frame'],
  { side, toward }: PorchAt,
  room: number,
): { x: number; z: number; out: readonly [number, number] } {
  const wall = wallsOf(frame)[side]!;
  const [from, to] = [wall.lines[0]!, wall.lines.at(-1)!];
  const half = PORCH.width / 2;
  const highAt = (along: number): number =>
    Math.min(
      ...wall.lines.flatMap((line, i) =>
        line > along - half - 1.1 && line < along + half + 1.1 ? [wall.high(i)] : [],
      ),
    );
  let along = toward === undefined ? 0 : (from + to) / 2 + (toward * (to - from)) / 2;
  if (toward === undefined) {
    const places = Array.from({ length: 1 + 2 * Math.floor(Math.max(0, room) / 0.5) }, (_, i) => i);
    const costOf = (at: number): number =>
      Math.max(0, PORCH_WALL - highAt(at)) + 0.05 * Math.abs(at);
    along = places
      .map((i) => (i % 2 === 0 ? -1 : 1) * 0.5 * Math.ceil(i / 2))
      .reduce((best, one) => (costOf(one) < costOf(best) - 1e-6 ? one : best), 0);
  }
  const [x, , z] = wall.at(along, 0, 0);
  return { x, z, out: OUT[side]! };
}

/** What somebody pulls: a panel on its dolly, a cart with something on it, or an empty one. */
type Pulls = 'panel' | 'load' | 'cart';

const rackBlock = ({ x, z, heading }: Placement): Block => ({
  ...{ x, z, heading, width: RACK.width, depth: RACK.depth },
});

/** Whether somebody outside is there to work at a site. */
export const isAtSite = ({ errand }: Outsider): boolean => !!errand && 'site' in errand.to;

/** What belongs to a wagon and comes back to it. */
const isTool = (kind: ObjectKind): boolean =>
  kind === 'rake' || kind === 'rammer' || kind === 'fork-part' || kind === 'deck-lamp';

/** The parts of a fork that belongs to one place on a wagon. */
const forkIn = (slot: number): Load[] =>
  Array.from({ length: FORK_PARTS }, (_, variant) => ({
    ...{ kind: 'fork-part', variant, long: FORK_LONG, style: 'fork', slot },
    rod: { at: [0, -100, 0], way: [0, 1, 0] },
  }));

/** Bars in the order in which they go up: an inner one before the one that pushes it in. */
function inOrder(sticks: readonly Stick[]): Stick[] {
  const inner = new Map(
    sticks
      .filter(({ part }) => part === 'inner')
      .map((stick) => [`${stick.stand.spot}`, stick] as const),
  );
  return sticks.flatMap((stick) => {
    if (stick.part === 'inner') return [];
    const pushed = stick.part === 'outer' ? inner.get(`${stick.stand.spot}`) : undefined;
    if (!pushed) return [stick];
    stick.other = pushed;
    pushed.other = stick;
    return [pushed, stick];
  });
}

/** The share of its way after which a high bar stands on the ground, and a fork takes it. */
const takesFork = ({ part }: Stick): number => (part === 'outer' ? IS_STOOD * GOES_IN : IS_STOOD);

/** Where a high bar is on its way from a shoulder, and where a fork holds it. */
function lifting(
  { part, other }: Stick,
  lift: Lifted,
  from: Rod,
  share: number,
): ReturnType<typeof lifted> {
  if (part === 'inner' && other?.lift)
    return lifted({ ...lift, to: pushedOn(lift, other.lift, 0) }, from, share);
  if (part !== 'outer') return lifted(lift, from, share);
  const isIn = share > GOES_IN;
  if (other?.lift)
    other.now =
      share >= 1
        ? other.rod
        : pushedOn(other.lift, lift, isIn ? (share - GOES_IN) / (1 - GOES_IN) : 0);
  if (isIn) return pushedIn(lift, (share - GOES_IN) / (1 - GOES_IN));
  return lifted({ ...lift, to: outside(lift), isWaiting: true }, from, share / GOES_IN);
}

/** Where a bar rests that somebody has let go of, and the one that it moved. */
function settle({ part, other, ...stick }: Stick, isUp: boolean): void {
  if (part === 'outer' && other?.lift && stick.lift)
    other.now = isUp ? other.rod : pushedOn(other.lift, stick.lift, 0);
}

type Go = (stand: Stand, task: Task) => Planned;

/** Whether two places of a scaffold are one, where bars overlap a little. */
const isSame = (a: Triple, b: Triple): boolean =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.35;

const apart = (a: readonly [number, number], b: readonly [number, number]): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);
