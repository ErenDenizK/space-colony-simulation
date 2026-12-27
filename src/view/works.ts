/**
 * How people build a house while somebody watches.
 *
 * The state of a colony tells how much of the labor is done and where every panel is. A real hour in
 * front of the quiet window is a week there, so all of that changes slower than anybody can see. What
 * one sees are single acts instead: two poles, a strip of cloth, a panel that somebody lifts off a
 * cart. Each takes some seconds, somebody stands beside it, and between two of them nothing moves
 * but people. An act is due when the state says so, and never begins before. See
 * `docs/decisions/0079-one-act-at-a-time.md`.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { clamp, lerp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { Goal } from './errands.ts';
import { Carts, reachOf, type Cart, type Piece, type Pose, type Stand } from './carts.ts';
import {
  alongRod,
  carryingGrips,
  gripsOn,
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
  FORK_LONG,
  FORK_PARTS,
  RAKE_LONG,
  ROLL_LONG,
  ROLL_STEPS,
  WAGON,
} from './objects/haulage.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { loadOf, loadVariant, PANELS_IN_STACK, RACK, slotOf } from './objects/plots.ts';
import { PORCH } from './objects/porch.ts';
import { afterActs, stickPose, type RaisedModel, type TimedAct } from './objects/raising.ts';
import { actVariant, stickVariant } from './objects/scaffold.ts';
import type { Place } from './places.ts';
import { besideOf, routeAround, type Block } from './routes.ts';
import type { Placement } from './settlement.ts';
import { isBehind, type Cover } from './sites.ts';
import { stacked } from './survey/panels.ts';
import type { Spot } from './together.ts';
import type { Outsider } from './traffic.ts';
import { turnTo } from './walk.ts';

/**
 * Shares of the labor in which the scaffold goes up with its cloth, and comes down again. The first
 * panel goes from the pile into the house at the end of the first one, see `survey/panels.ts`, and
 * the last act is due a little before all is done, so nobody has to hurry.
 */
const UP = [0.06, 0.34] as const;
const DOWN = [0.95, 0.99] as const;
/** With so much of the labor done, the building stands whole behind its closed cloth. */
const WHOLE = 0.94;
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
/** How far from the foot of a piece somebody stands who takes it, and holds it, in meters. */
const REACH = 0.9;
const HELD = 0.44;
/** The foot of a piece is so high above the ground while somebody carries it, and at most. */
const CARRIED = 0.06;
const LIFTED = 0.16;
/** Seconds to lift a panel, and to take hold of a cart. */
const LIFTS = 3.4;
const HOLDS = 1.2;
/** Seconds to take a load from the wagon, to put up one bar or one pole, and to set a roll down. */
const TAKES = 2.6;
const STICKS = { bar: 2.8, pole: 5.2, high: 8.8, outer: 12 };
/** The end of a long bar swings far, so it takes more time. */
const secondsOf = ({ isPole, lift, part, load }: Stick): number => {
  const seconds = STICKS[isPole ? 'pole' : !lift ? 'bar' : part === 'outer' ? 'outer' : 'high'];
  return seconds * (lift ? Math.max(1, load.long / 3) : 1);
};
const SETS = 2.2;
/** Where people stand along a wagon who take bars, the rake, and the lamp, in meters. */
const ALONG_WAGON: readonly number[] = [0, 0.75, -0.75];
/** Whoever is this near to a site looks how far to the side they can go, in meters. */
const SEES_SITE = 14;
const MOST_BESIDE = 1.2;
const AT_RAKE = [1.2, 0.95];
const AT_LAMP = [-1.2, -0.95];
/** Forks hang in hooks at the side of a wagon where people work, so high above its bed, in meters. */
const FORK_SLOTS = [0.02, 0.09, 0.16] as const;
/** Meters of cloth that somebody pulls up in a second go by the seconds of its act, at most these. */
const LONGEST_PULL = 14;
/** Seconds that somebody rakes at one place, ties a knot, and only looks. */
const RAKES = [9, 16] as const;
const TIES = [6, 11] as const;
const STANDS = [4, 8] as const;
/** After an act, somebody looks at it for so many seconds. */
const LOOKS = 0.6;
/** So many people put up a scaffold side by side, or take it down. */
const SIDE_BY_SIDE = 3;
/** Nobody works closer to somebody else than this, in meters. */
const APART = 1.2;
/** From the end of a way to where people turn off it, in meters. */
const TURNS_OFF = 4.4;
/** Whoever pulls something walks straight on for so long at both ends of the way, in meters. */
const STRAIGHT = 1.8;
/** Whoever has not been seen for so many seconds does not come back. */
const LOST = 40;
/** Bars and rolls that lie on a full wagon. */
const FULL = { sticks: 72, rolls: 24 };
/** Where the lamp of a site stands: as a share of the half of its width, and before it in meters. */
const LAMP = { right: 0.44, ahead: 1.5 };
/** How high the ends of a rake are while somebody works with it, and how far it goes, in meters. */
const RAKING = { high: 1.12, low: 0.1, reach: 0.42, every: 2.6 };

/** What somebody does where they stand. */
interface Task {
  seconds: number;
  /** Shows a share of it, from 0 to 1. */
  show?: (share: number, by: Outsider | null) => void;
  done: () => void;
  /** What their hands and their back do meanwhile, if they do not only hold what they carry. */
  hands?: (by: Bearer, share: number) => Handling;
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
  /** When somebody was last seen, in seconds. */
  lost: number;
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
}

interface Site {
  readonly plot: number;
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
  /** Who goes around with the rake. */
  raker: number | null;
  /** The part of the labor that the state says is done. */
  done: number;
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
  racks: readonly Placement[];
  way: ArrayLike<number>;
}

/** What the state says about a site at a moment. */
export interface SiteNow {
  plot: number;
  done: number;
  panels: number;
  cover: Cover | null;
  racks: readonly Placement[];
  /** The way from the plot, as x and z of its corners. */
  way: ArrayLike<number>;
}
/** The same about the yard. */
export interface YardNow {
  racks: readonly Placement[];
  panels: number;
  way: ArrayLike<number>;
}
/** The way between the ends of two paths. */
export type WayBetween = (from: ArrayLike<number>, to: ArrayLike<number>) => number[];

const between = (a: Pose, b: Pose, share: number): Pose => {
  const t = share * share * (3 - 2 * share);
  return {
    x: lerp(a.x, b.x, t),
    z: lerp(a.z, b.z, t),
    up: lerp(a.up, b.up, t) + LIFTED * 4 * t * (1 - t),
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
  private readonly floor: (x: number, z: number) => number;
  private made = 0;
  private readonly luck = new RandomStream('works');
  /** Counts whatever changes about things that stand still. */
  changes = 0;

  constructor(floor: (x: number, z: number) => number) {
    this.floor = floor;
  }

  /** Whether people build on a plot act by act. */
  has(plot: number | undefined): boolean {
    return plot !== undefined && this.sites.has(plot);
  }

  /** Whether the scaffold of a plot is gone again. */
  isClear(plot: number): boolean {
    const site = this.sites.get(plot);
    return !site || site.over >= 2 * site.acts.length;
  }

  /** Whether nothing is left there of the work, and nobody. */
  isLeft(plot: number): boolean {
    const site = this.sites.get(plot);
    return !site || (this.isClear(plot) && site.wagon === null);
  }

  /** Whether people build anything act by act now. */
  get isUnderWay(): boolean {
    return this.yard !== null;
  }

  /** Whether any act has begun there. Then the stakes are gone. */
  hasBegun(plot: number): boolean {
    const site = this.sites.get(plot);
    return !!site && (site.over > 0 || [...site.doing.values()].some((one) => one.hasBegun));
  }

  /** Whether the house stands whole there, behind the cloth or in the open. */
  isWhole(plot: number): boolean {
    const site = this.sites.get(plot);
    return !site || (site.done >= WHOLE && site.over >= site.acts.length);
  }

  /** Where the lamp of a site stands, or null while it is on the wagon or in somebody's hands. */
  lampOn(plot: number): Spot | null {
    const site = this.sites.get(plot);
    return site?.lamp === 'stands' ? this.lampSpot(site) : null;
  }
  private lampSpot({ at, frame }: Site): Spot {
    return besideOf(at, frame.xs.at(-1)! * LAMP.right, frame.zs.at(-1)! + LAMP.ahead);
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

  /**
   * The state rounds the panels of each place for itself, so its yard may be off by one. Where it is
   * farther away, others have brought some or taken them, see `carry` in `errands.ts`.
   */
  private count(atOnce: boolean): void {
    const owed = [...this.sites.values()].reduce((sum, one) => sum + one.brought - one.picked, 0);
    const wanted = (this.yard?.panels ?? 0) + owed;
    if (atOnce) this.stored = wanted;
    else if (Math.abs(wanted - this.stored) > 1) this.stored += Math.sign(wanted - this.stored);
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
    for (const { plot, done, panels, cover, racks, way } of sites) {
      let site = this.sites.get(plot);
      if (!site) {
        if (!cover) continue;
        site = this.begin(plot, cover);
      }
      if (cover && cover.at.variant !== site.at.variant)
        Object.assign(site, this.begin(plot, cover));
      site.done = done;
      // Once a house is finished, the plan knows nothing of its site any more.
      if (way.length > 0) Object.assign(site, { racks, way });
      if (atOnce || site.brought === 0) site.brought = Math.max(site.brought, panels);
      if (panels > site.brought) site.brought = panels;
      site.told = panels;
      if (!atOnce) continue;
      site.over = this.due(site);
      Object.assign(site, {
        ...{ brought: panels, asked: panels, picked: panels, set: panels, taken: 0 },
      });
    }
    this.count(atOnce);
    this.carts.await(yard ? yard.way : null);
    if (atOnce) this.settle();
  }

  private begin(plot: number, cover: Cover): Site {
    const { at, frame } = cover;
    const kinds = { scaffold: 'scaffold', cloth: 'site-cloth' } as const;
    const acts = (['scaffold', 'cloth'] as const).flatMap((kind): SiteAct[] =>
      (objectModel(kinds[kind], at.variant) as RaisedModel).acts.map((act, index) => ({
        ...{ ...act, kind, index },
      })),
    );
    const counts = { scaffold: 0, cloth: 0, porch: 1 };
    for (const { kind } of acts) counts[kind] += 1;
    const front = frame.zs.at(-1)!;
    const out = [0, 1] as const;
    acts.push({
      ...{ kind: 'porch', index: 0, order: 0, seconds: 12, sticks: [] },
      ...{ at: [0, 0, front + PORCH.depth], out },
    });
    const site: Site = {
      ...{ plot, at, frame, acts, counts, over: 0, doing: new Map(), done: 0 },
      ...{ brought: 0, told: 0, asked: 0, picked: 0, set: 0, taken: 0, bearer: null },
      ...{ racks: [], way: [], used: { sticks: 0, rolls: 0 }, wagon: null, lamp: 'wagon' },
      ...{ raker: null, sticks: acts.reduce((sum, { sticks }) => sum + sticks.length, 0) },
    };
    this.sites.set(plot, site);
    return site;
  }

  /** How many acts of a site are due. */
  private due({ acts, done }: Site): number {
    const all = acts.length;
    const by = ([from, to]: readonly [number, number]): number =>
      Math.floor(clamp((done - from) / (to - from), 0, 1) * all + 1e-6);
    if (done >= 1) return 2 * all;
    return done < DOWN[0] ? by(UP) : all + by(DOWN);
  }

  /** Everybody has finished what they were at, and everything is where it waits. */
  settle(): void {
    this.jobs.clear();
    if (this.yard) this.carts.recall(this.yard.way);
    for (const site of this.sites.values()) {
      site.doing.clear();
      site.bearer = site.raker = site.wagon = null;
      const { scaffold, cloth, porch } = this.standing(site);
      const sticks = site.acts.slice(0, scaffold).reduce((sum, act) => sum + act.sticks.length, 0);
      site.used = { sticks, rolls: cloth + porch };
      const hasWork = site.brought > 0 || site.over > 0 || site.done > 0;
      site.lamp = 'wagon';
      if (!hasWork || this.isClear(site.plot)) continue;
      if (site.over > 0) site.lamp = 'stands';
      const wagon = this.freeWagon();
      if (!wagon) continue;
      const { spot, heading } = this.parking(site);
      const [x, z] = besideOf({ x: spot[0], z: spot[1], heading }, 0, -reachOf(wagon));
      Object.assign(wagon, { x, z, heading, plot: site.plot, hooks: this.hooksFor(site) });
      site.wagon = wagon;
    }
    this.changes += 1;
  }

  /** The side of a wagon that looks at the house once it is there. */
  private hooksFor(site: Site): 1 | -1 {
    return turnTo(site.at.heading, this.parking(site).heading) < 0 ? -1 : 1;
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
  private parking({ at, frame, racks }: Site): Stand {
    const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
    const right = racks.reduce(
      (sum, { x, z }) => sum + (cos * (x - at.x) - sin * (z - at.z)) / racks.length,
      0,
    );
    const ahead = racks.reduce(
      (sum, { x, z }) => sum + (sin * (x - at.x) + cos * (z - at.z)) / racks.length,
      0,
    );
    const isRight = right <= 0;
    const aside = racks.length > 0 ? Math.abs(right) : frame.xs.at(-1)! * 0.6;
    const long = aside + reachOf({ kind: 'gear-wagon' });
    const front = racks.length > 0 ? ahead : frame.zs.at(-1)! + 2.8;
    return {
      spot: besideOf(at, isRight ? long : -long, front),
      heading: at.heading + (isRight ? 1 : -1) * (Math.PI / 2),
    };
  }

  /**
   * Those who may not go home yet, because they have something in their hands, or because the house
   * is done and its scaffold is not.
   */
  get busy(): ReadonlyMap<number, number> {
    return new Map(
      [...this.jobs.values()]
        .filter(({ step, next, held, loads, plot }) => {
          const site = this.sites.get(plot);
          const isLate = !!site && site.done >= 1 && !this.isLeft(plot);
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

  /** A piece that somebody holds at their left side, with its face toward them. */
  private inHand({ x, z, heading }: Pick<Outsider, 'x' | 'z' | 'heading'>): Pose {
    const [atX, atZ] = besideOf({ x, z, heading }, HELD, 0.05);
    return { x: atX, z: atZ, up: CARRIED, face: heading - Math.PI / 2 };
  }

  /** Where somebody stands to take a piece from its place, with that place at their left side. */
  private besidePose({ x, z, face }: Pose): { spot: Spot; heading: number } {
    return { spot: besideOf({ x, z, heading: face }, 0, REACH), heading: face + Math.PI / 2 };
  }

  /** The hands of somebody on a panel that they hold or lift. */
  private onPanel({ x, z, up, face }: Pose, by: Bearer): Handling['grips'] {
    // Its face leans back a little, and both hands lie on it.
    const at = (right: number, high: number): Triple => {
      const [px, pz] = besideOf({ x, z, heading: face }, right, 0.12 - 0.085 * high);
      return [px, by.y + up + high, pz];
    };
    const [sin, cos] = [Math.sin(face), Math.cos(face)];
    const middle = clamp(cos * (by.x - x) - sin * (by.z - z), -0.6, 0.6);
    const isLeft = Math.cos(by.heading - face) > 0 ? 1 : -1;
    const ahead = Math.sin(by.heading - face) > 0.5 ? 1 : 0;
    // Whoever walks beside it holds it with the near arm behind the other one.
    if (ahead) return { L: at(middle - 0.1, 1.02), R: at(middle + 0.34, 1.3) };
    return { L: at(middle + 0.24 * isLeft, 1.2), R: at(middle - 0.24 * isLeft, 1.2) };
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
    const along = (midX - own.at[0]) * -oz + (midZ - own.at[2]) * ox;
    const spot = besideOf(
      at,
      own.at[0] - oz * along + ox * AT_ARM,
      own.at[2] + ox * along + oz * AT_ARM,
    );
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
    const heading = at.heading + facing(-outX, -outZ);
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
    if (style === 'rake') {
      const [x, z] = besideOf(cart, 0, 1.36);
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

  /** What nobody walks through around a site or in the yard. */
  private blocks(site: Site, isInPorch: boolean): Block[] {
    const { xs, zs } = site.frame;
    const [left, right, back, front] = [xs[0]!, xs.at(-1)!, zs[0]!, zs.at(-1)!];
    const box = (x0: number, x1: number, z0: number, z1: number): Block => {
      const [x, z] = besideOf(site.at, (x0 + x1) / 2, (z0 + z1) / 2);
      return { x, z, heading: site.at.heading, width: x1 - x0, depth: z1 - z0 };
    };
    const racks = [...site.racks, ...(this.yard?.racks ?? [])].map(({ x, z, heading }): Block => ({
      ...{ x, z, heading, width: RACK.width, depth: RACK.depth },
    }));
    const half = PORCH.width / 2 + 0.06;
    const isPorched = site.over >= site.acts.length - 1 && !this.isClear(site.plot);
    const deep = front + PORCH.depth;
    const porch = isPorched ? [box(-half, half, isInPorch ? deep - 0.05 : front, deep + 0.15)] : [];
    const [lampX, lampZ] = this.lampSpot(site);
    const lamp: Block[] =
      site.lamp === 'stands'
        ? [{ x: lampX, z: lampZ, heading: site.at.heading, width: 0.4, depth: 0.4 }]
        : [];
    return [
      box(left - 0.16, right + 0.16, back - 0.16, front + 0.16),
      ...porch,
      ...racks,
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
    { spot, heading }: { spot: Spot; heading: number },
    {
      task = null,
      stay = 0,
      isInPorch = false,
      isPulling = false,
    }: {
      task?: Task | null;
      stay?: number;
      isInPorch?: boolean;
      isPulling?: boolean;
    } = {},
  ): Planned {
    const blocks = this.blocks(site, isInPorch);
    const from = this.road ?? this.roadAt(site, here);
    const home = this.roadAt(site, spot);
    let way: Spot[];
    if (from === home) way = routeAround(blocks, here, spot);
    else {
      // From the yard to a site or back, people keep to the way that all others take.
      const all = pairs(this.wayBetween(from, home));
      const leaves = all.findIndex((one) => apart(one, all[0]!) > TURNS_OFF);
      const arrives = all.findLastIndex((one) => apart(one, all.at(-1)!) > TURNS_OFF);
      const on = all.slice(leaves, arrives + 1);
      way =
        leaves < 0 || arrives < leaves
          ? routeAround(blocks, here, spot)
          : [
              ...routeAround(blocks, here, on[0]!),
              ...on.slice(1),
              ...routeAround(blocks, on.at(-1)!, spot).slice(1),
            ];
    }
    if (isPulling) {
      // They leave straight ahead, so the cart comes along, and arrive so, and it stands straight.
      const [before, after] = [way.slice(1, -1), STRAIGHT];
      const lead = besideOf({ x: here[0], z: here[1], heading: this.facing }, 0, after);
      const last = besideOf({ x: spot[0], z: spot[1], heading }, 0, -after);
      way = [here, lead, ...before, last, spot];
    }
    // Whoever stays where they are has a way too, or they would have no direction.
    if (apart(here, spot) < 0.01)
      way = [[here[0] - 0.02 * Math.sin(heading), here[1] - 0.02 * Math.cos(heading)], spot];
    const path = [...routeAround(blocks, spot, pairs(home)[0]!), ...pairs(home).slice(1)].flat();
    const seconds = task ? task.seconds + LOOKS : stay;
    const key = `work ${site.plot} ${(this.made += 1)}`;
    return {
      place: { key, path, passage: null, heading, staySeconds: seconds, isExact: true },
      corners: way.flat(),
      task,
    };
  }

  roomBeside(by: { x: number; z: number; heading: number }): { left: number; right: number } {
    const near = [...this.sites.values()].filter(
      ({ plot, at }) => !this.isLeft(plot) && Math.hypot(at.x - by.x, at.z - by.z) < SEES_SITE,
    );
    /** The left side of somebody is at +x. */
    const until = (side: number): number => {
      for (let far = 0; near.length > 0 && far <= MOST_BESIDE; far += 0.1) {
        const [x, z] = besideOf(by, side * far, 0);
        if (near.some(({ at, frame }) => isBehind({ at, frame }, x, z, 0.16)))
          return Math.max(0, far - 0.1);
      }
      return Infinity;
    };
    return { left: until(1), right: until(-1) };
  }

  /** Whether people at a goal do what this says, so nobody has to wait there first. */
  leads(to: Goal): boolean {
    return 'site' in to && this.has(to.site);
  }

  /**
   * Where somebody goes who has been at a place for long enough, or null if nobody builds act by act
   * where their errand leads, or if nothing is left to do there.
   */
  next(person: number, to: Goal, at: Place): Step | null {
    const site = 'site' in to ? this.sites.get(to.site) : undefined;
    let job = this.jobs.get(person);
    if (!site || site.way.length < 4) return null;
    if (!job || job.plot !== site.plot) {
      job = {
        ...{ person, plot: site.plot, next: [], step: null, began: null, held: null },
        ...{ loads: [], inWork: [], lost: 0 },
      };
      this.jobs.set(person, job);
    }
    // A picture may come late, and what was due in between is done by then.
    if (job.step?.task) this.finish(job);
    const here: Spot = [at.path[0]!, at.path[1]!];
    this.road = at.isExact ? null : at.path;
    this.facing = at.heading;
    if (job.next.length === 0) this.plan(site, job, here);
    const next = job.next.shift();
    job.step = next?.() ?? null;
    job.began = null;
    if (!job.step) this.jobs.delete(person);
    return job.step;
  }

  private finish(job: Job): void {
    const { task } = job.step!;
    job.step = { ...job.step!, task: null };
    job.inWork = [];
    task!.done();
  }

  /** Somebody does not come back, so what they were at is done, and nobody has seen how. */
  private abandon(job: Job): void {
    if (job.step?.task) this.finish(job);
    while (job.next.length > 0) job.next.shift()!().task?.done();
    this.jobs.delete(job.person);
  }

  /** Finds something to do: what the state asks for, or something small. */
  private plan(site: Site, job: Job, here: Spot): void {
    const { yard } = this;
    const cart = this.carts.all.find(({ kind, user }) => kind === 'cart' && user === null);
    const owed = site.brought - site.asked;
    const isDone = site.done >= 1 && this.isClear(site.plot);
    const act = this.nextAct(site);
    const wagon = site.wagon ? undefined : this.freeWagon();
    const isFetched = this.carts.all.some(({ plot }) => plot === site.plot);
    if (wagon && !isFetched && !isDone && site.brought + this.due(site) > 0)
      this.bringWagon(site, job, wagon, here);
    else if (cart && yard && owed > 0 && this.inYard > 0) this.haul(site, job, cart, here, yard);
    else if (act !== null && (site.wagon || !isFetched)) this.work(site, job, here, act);
    else if (site.bearer === null && this.wantsPiece(site)) this.carryIn(site, job, here);
    else if (isDone) this.leave(site, job, here);
    else this.tend(site, job, here);
  }

  /** The number of the next act that is due and can begin beside those that are under way. */
  private nextAct(site: Site): number | null {
    const { doing, acts } = site;
    let next = site.over;
    while (doing.has(next)) next += 1;
    if (next >= this.due(site) || doing.size >= SIDE_BY_SIDE) return null;
    const stage = (number: number): string => {
      const { kind, order } = this.actAt(acts, number);
      return `${kind} ${Math.floor(order / 1000)} ${number < acts.length}`;
    };
    return [...doing.keys()].every((other) => stage(other) === stage(next)) ? next : null;
  }
  private actAt(acts: readonly SiteAct[], number: number): SiteAct {
    return acts[number < acts.length ? number : 2 * acts.length - 1 - number]!;
  }

  /** Whether the state has a piece in the walls that still lies on the pile. */
  private wantsPiece(site: Site): boolean {
    const isOpen = site.over === site.acts.length && site.doing.size === 0;
    return isOpen && site.set - site.taken > 0 && site.taken < site.brought - site.told;
  }

  // -------------------------------------------------------------------------
  // Poles and cloth

  /** Where somebody stands at the wagon of a site, on the side of a place, and near nobody else. */
  private atWagon(site: Site, job: Job, to: Spot, places = ALONG_WAGON): Stand {
    const others = this.others(job);
    const stands = places.map((along) => this.carts.beside(site.wagon!, to, along));
    return stands.find(({ spot }) => others.every((one) => apart(one, spot) > 0.7)) ?? stands[0]!;
  }
  /** Where all others are or go. */
  private others(job: Job): Spot[] {
    return [...this.jobs.values()].flatMap((other): Spot[] =>
      other !== job && other.step ? [[other.step.place.path[0]!, other.step.place.path[1]!]] : [],
    );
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
    const doing: Doing = {
      ...{ act, share: act.kind === 'scaffold' ? null : isDown ? 1 : 0, roll: null },
      ...{ sticks: act.sticks.map((_, i) => this.stickOf(site, act, i)) },
      ...{ hasBegun: isDown, isOver: false },
    };
    for (const stick of doing.sticks) stick.isUp = isDown;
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
    const go = (stand: Stand, task: Task): Planned => {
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
    const sticks = inOrder(doing.sticks);
    const loadOf = ({ load, rod }: Stick): Load => ({ ...load, rod });
    const own = new Map(sticks.map((stick) => [stick, loadOf(stick)]));
    const fork = sticks.some(({ lift }) => lift) ? this.newFork(site) : [];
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

  /** The parts of the fork that somebody takes from the wagon of a site. */
  private newFork(site: Site): Load[] {
    const taken = this.forksTaken(site.plot);
    const slot = Math.max(
      0,
      FORK_SLOTS.findIndex((_, i) => !taken.has(i)),
    );
    return forkIn(slot);
  }

  private forksTaken(at: number | null): Set<number | undefined> {
    const people = [...this.jobs.values()].filter(({ plot }) => plot === at);
    return new Set(people.flatMap(({ loads }) => loads.map(({ slot }) => slot)));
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
      spot: besideOf({ x, z, heading: site.at.heading }, 0, 0.4),
      heading: site.at.heading + Math.PI,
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

  /** Lifts a piece from its place into the hands of somebody, or sets it down from there. */
  private lift(job: Job, piece: () => Piece, from: () => Pose, begin: () => void): Task {
    let start: Pose | null = null;
    const take = (): void => {
      if (start) return;
      start = from();
      job.held = piece();
      begin();
      this.changes += 1;
    };
    return {
      seconds: LIFTS,
      show: (share, by) => {
        take();
        if (by) job.held!.pose = between(start!, this.inHand(by), share);
      },
      done: take,
    };
  }
  private set(job: Job, to: () => Pose, end: (piece: Piece) => void): Task {
    let start: Pose | null = null;
    return {
      seconds: LIFTS,
      show: (share) => {
        start ??= job.held!.pose;
        job.held!.pose = between(start, to(), share);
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

  /** Takes hold of a cart, or lets go of it. */
  private hold(cart: Cart, puller: number | null, end: () => void = () => undefined): Task {
    return {
      seconds: HOLDS,
      done: () => {
        Object.assign(cart, { puller, led: null });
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
    const to = this.parking(site);
    const handle = this.carts.handle(wagon, this.carts.standAt(this.yard!.way, wagon.bay).spot);
    job.next.push(
      () => this.go(site, here, handle, { task: this.hold(wagon, job.person) }),
      () =>
        this.go(site, handle.spot, to, {
          isPulling: true,
          task: this.hold(wagon, null, () => {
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
    const to = this.carts.standAt(yard.way, wagon.bay);
    const end = this.carts.handle(wagon, this.parking(site).spot);
    job.next.push(
      () => this.go(site, at, end, { task: this.hold(wagon, job.person) }),
      () =>
        this.go(site, end.spot, to, {
          isPulling: true,
          task: this.hold(wagon, null, () => {
            Object.assign(wagon, { user: null, plot: null });
            site.wagon = null;
            this.changes += 1;
          }),
        }),
    );
  }

  /** Brings pieces from the yard on a cart, sets them down one by one, and takes the cart back. */
  private haul(site: Site, job: Job, cart: Cart, here: Spot, yard: YardNow): void {
    const { person } = job;
    const load = Math.min(CART_HOLDS, site.brought - site.asked);
    const first = site.asked;
    // Nobody else takes the same pieces.
    cart.user = person;
    let at = here;
    const to = (stand: Stand, task: Task, isPulling = false): Planned => {
      const step = this.go(site, at, stand, { task, isPulling });
      at = stand.spot;
      return step;
    };
    site.asked += load;
    for (let i = 0; i < load; i += 1) {
      const target = this.slot(site.racks, first + i);
      job.next.push(
        () => {
          const { pose } = this.slot(yard.racks, Math.max(0, this.inYard - 1));
          const task = this.lift(
            job,
            () => ({ variant: target.variant, pose }),
            () => pose,
            () => {
              site.picked += 1;
              this.stored -= 1;
            },
          );
          return to(this.besidePose(pose), task);
        },
        () => {
          const slot = (): Pose => this.carts.slot(cart, i);
          const task = this.set(job, slot, (piece) => (cart.pieces[i] = piece));
          return to(this.besidePose(slot()), task);
        },
      );
    }
    const stand = this.carts.standAt(yard.way, cart.bay);
    const there = this.carts.standAt(site.way, cart.bay);
    job.next.push(
      () => to(this.carts.handle(cart, stand.spot), this.hold(cart, person)),
      () => to(there, this.hold(cart, null), true),
    );
    for (let i = 0; i < load; i += 1)
      job.next.push(
        () => {
          const slot = this.carts.slot(cart, i);
          const task = this.lift(
            job,
            () => cart.pieces[i]!,
            () => slot,
            () => (cart.pieces[i] = null),
          );
          return to(this.besidePose(slot), task);
        },
        () => {
          const { pose } = this.slot(site.racks, site.set - site.taken);
          const task = this.set(
            job,
            () => pose,
            () => (site.set += 1),
          );
          return to(this.besidePose(pose), task);
        },
      );
    job.next.push(
      () => to(this.carts.handle(cart, there.spot), this.hold(cart, person)),
      () =>
        to(
          stand,
          this.hold(cart, null, () => void (cart.user = null)),
          true,
        ),
    );
  }

  /** Takes a piece from the pile through the porch into the house. */
  private carryIn(site: Site, job: Job, here: Spot): void {
    site.bearer = job.person;
    const front = site.frame.zs.at(-1)!;
    const { pose, variant } = this.slot(site.racks, site.set - site.taken - 1);
    const beside = this.besidePose(pose);
    // Along the cloth, with the piece at the side of the house.
    const inPorch = {
      spot: besideOf(site.at, 0, front + 0.95),
      heading: site.at.heading + Math.PI / 2,
    };
    const inWall = (): Pose => {
      const [x, z] = besideOf(site.at, 0, front + 0.3);
      return { x, z, up: CARRIED, face: site.at.heading };
    };
    job.next.push(
      () =>
        this.go(site, here, beside, {
          task: this.lift(
            job,
            () => ({ variant, pose }),
            () => pose,
            () => (site.taken += 1),
          ),
        }),
      () =>
        this.go(site, beside.spot, inPorch, {
          isInPorch: true,
          task: this.set(job, inWall, () => (site.bearer = null)),
        }),
    );
  }

  // -------------------------------------------------------------------------
  // Small works between two acts

  /** Rakes the ground, ties a knot again, or looks at the work for a moment. */
  private tend(site: Site, job: Job, here: Spot): void {
    const others = this.others(job);
    const isFree = ({ spot }: Stand): boolean => others.every((one) => apart(one, spot) > APART);
    const { scaffold } = this.standing(site);
    if (site.wagon && site.raker === null && this.luck.chance(0.5)) {
      this.rake(site, job, here, isFree);
      return;
    }
    const poles = site.acts
      .slice(0, scaffold)
      .flatMap((act) => act.sticks.map((_, i) => this.stickOf(site, act, i)))
      .filter((stick) => stick.isPole && isFree(stick.stand));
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
    const stand = (free.length > 0 ? free : stands)[
      this.luck.integer(0, (free.length || stands.length) - 1)
    ]!;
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
      job.next.push(() => this.go(site, here, lanes[0]!, { stay: this.luck.between(...STANDS) }));
      return;
    }
    const first = this.luck.integer(0, free.length - 1);
    const two = [free[first]!, free[(first + 1) % free.length]!];
    site.raker = job.person;
    const tool: Load = {
      ...{ kind: 'rake', variant: 0, long: RAKE_LONG, style: 'rake' },
      rod: { at: [0, -100, 0], way: [0, 1, 0] },
    };
    const raking = (): Task => {
      const seconds = this.luck.between(...RAKES);
      return {
        seconds,
        show: (share, by) => {
          if (!by) return;
          job.inWork = [tool];
          const passed = share * seconds;
          const pull = 0.5 - 0.5 * Math.cos((2 * Math.PI * passed) / RAKING.every);
          const ahead = 0.34 - RAKING.reach * pull;
          // It is lifted a little on its way out again.
          const lift = 0.07 * Math.max(0, -Math.sin((2 * Math.PI * passed) / RAKING.every));
          const [x, z] = besideOf(by, -0.06, ahead);
          const down = (RAKING.high - RAKING.low - lift) / RAKE_LONG;
          const flat = Math.sqrt(1 - down * down);
          const [sin, cos] = [Math.sin(by.heading), Math.cos(by.heading)];
          const works: Rod = {
            at: [x, by.y + RAKING.high, z],
            way: [flat * sin, -down, flat * cos],
          };
          // It comes from the shoulder first, and goes back there at the end.
          const near = Math.min(1, passed / 1.7, (seconds - passed) / 1.7);
          tool.rod = swungAround(onShoulder(by, tool), works, near);
        },
        done: () => undefined,
        hands: (by) => ({ grips: gripsOn(tool.rod, RAKE_LONG, by, 0.24), stoop: 0.22 }),
      };
    };
    let at = here;
    const go = (stand: Stand, task: Task): Planned => {
      const step = this.go(site, at, stand, { task });
      at = stand.spot;
      return step;
    };
    job.next.push(
      () =>
        go(
          this.atWagon(site, job, here, AT_RAKE),
          this.load(
            site,
            job,
            () => [tool],
            () => undefined,
          ),
        ),
      ...two.map((stand) => () => go(stand, raking())),
      () =>
        go(
          this.atWagon(site, job, two[1]!.spot, AT_RAKE),
          this.unload(site, job, () => void (site.raker = null)),
        ),
    );
  }

  // -------------------------------------------------------------------------
  // Moments

  /**
   * Lets everybody do what they are at, for a moment after some seconds. Returns what moves, and what
   * the hands of each of them do.
   */
  at(
    seconds: number,
    outside: readonly Outsider[],
  ): { moving: Placement[]; hands: Map<number, Handling> } {
    const hands = new Map<number, Handling>();
    const people = new Map(outside.map((one) => [one.person, one]));
    for (const job of [...this.jobs.values()]) {
      const by = people.get(job.person) ?? null;
      if (by) job.lost = seconds;
      else if (job.lost > 0 && seconds - job.lost > LOST) {
        this.abandon(job);
        continue;
      }
      if (!by) continue;
      job.loads.forEach((load, i) => {
        if (!job.inWork.includes(load)) load.rod = onShoulder(by, load, i);
      });
      if (job.held) job.held.pose = this.inHand(by);
      const [load] = job.loads;
      if (job.held) hands.set(job.person, { grips: this.onPanel(job.held.pose, by), stoop: 0 });
      else if (load) hands.set(job.person, { grips: carryingGrips(load, by), stoop: 0 });
      const { step } = job;
      if (!step?.task || by.there !== step.place.key) continue;
      job.began ??= seconds;
      const share = clamp((seconds - job.began) / step.task.seconds, 0, 1);
      step.task.show?.(share, by);
      const own = job.held
        ? { grips: this.onPanel(job.held.pose, by), stoop: 0 }
        : step.task.hands?.(by, share);
      if (own) hands.set(job.person, own);
      if (share >= 1) this.finish(job);
    }
    for (const cart of this.carts.all) {
      const by = cart.puller === null ? undefined : people.get(cart.puller);
      if (!by) continue;
      this.carts.pull(cart, by);
      hands.set(cart.puller!, this.carts.grips(cart, by));
    }
    return { moving: this.moving(), hands };
  }

  private moving(): Placement[] {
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
      if (cart.kind === 'gear-wagon') moving.push(...this.onBed(cart, thing, rod));
    }
    for (const { held, loads } of this.jobs.values()) {
      if (held) moving.push(loose(held));
      moving.push(...loads.filter(({ kind }) => !isTool(kind)).map(rod));
    }
    for (const site of this.sites.values()) {
      const { at, frame, doing } = site;
      const [x, z] = besideOf(at, 0, frame.zs.at(-1)! + 0.16);
      const porch = [...doing.values()].find(({ act }) => act.kind === 'porch');
      const built = porch ? porch.share! : this.standing(site).porch;
      if (built > 0) moving.push({ ...thing('porch', 0, { x, z, heading: at.heading }), built });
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
    if (!site || site.lamp !== 'stands')
      things.push(tool({ kind: 'deck-lamp', variant: 0, long: 2.2, style: 'lamp', rod: nowhere }));
    return things;
  }
}

const swingOf = ({ style }: Load): typeof swung => (style === 'rake' ? swungAround : swung);

/** What belongs to a wagon and comes back to it. */
const isTool = (kind: ObjectKind): boolean =>
  kind === 'rake' || kind === 'fork-part' || kind === 'deck-lamp';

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
    other.now = pushedOn(other.lift, lift, isIn ? (share - GOES_IN) / (1 - GOES_IN) : 0);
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
