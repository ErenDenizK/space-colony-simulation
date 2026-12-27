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

import { clamp, lerp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import type { Goal } from './errands.ts';
import { CART, CART_HOLDS, CART_SLOT } from './objects/haulage.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { loadOf, loadVariant, PANELS_IN_STACK, RACK, slotOf, withPieces } from './objects/plots.ts';
import { PORCH } from './objects/porch.ts';
import { afterActs, type RaisedModel, type TimedAct } from './objects/raising.ts';
import { actVariant } from './objects/scaffold.ts';
import type { Place } from './places.ts';
import { besideOf, routeAround, type Block } from './routes.ts';
import type { Placement } from './settlement.ts';
import type { Cover } from './sites.ts';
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
const AT_ARM = 0.66;
/** How far from the foot of a piece somebody stands who takes it, and holds it, in meters. */
const REACH = 0.9;
const HELD = 0.46;
/** The foot of a piece is so high above the ground while somebody carries it, and at most. */
const CARRIED = 0.12;
const LIFTED = 0.16;
/** From somebody who pulls a cart to its middle. */
const PULLED = CART.bar + 0.36;
/** Seconds to lift a piece, to take hold of a cart, and to stand somewhere between two acts. */
const LIFTS = 3.4;
const HOLDS = 1.2;
const STANDS = [9, 24] as const;
/** After an act, somebody looks at it for so many seconds. */
const LOOKS = 2;
/** Most carts of a town, and how far from the end of a way the first one waits. */
const CARTS = 2;
const BAYS = 1.7;
/** From the end of a way to where people turn off it, in meters. */
const TURNS_OFF = 4.4;
/** Most panels that a cart brings in one go. */
const MOST_ON_CART = CART_HOLDS;

/** A piece on its way: where its foot is, how high above the ground, and where its face looks. */
interface Pose {
  x: number;
  z: number;
  up: number;
  face: number;
}
interface Piece {
  readonly variant: number;
  pose: Pose;
}
interface Cart {
  x: number;
  z: number;
  heading: number;
  /** Who has hold of it, or who has taken it and is beside it. */
  puller: number | null;
  user: number | null;
  readonly pieces: (Piece | null)[];
  readonly bay: number;
}

/** What somebody does where they stand. */
interface Task {
  seconds: number;
  /** Shows a share of it, from 0 to 1. */
  show?: (share: number, by: Outsider | null) => void;
  done: () => void;
  hands: Hands;
}
/** What the hands of somebody do: hold a piece beside them, pull a cart, or work on something. */
export type Hands = 'piece' | 'cart' | 'work';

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
}

type ActKind = 'scaffold' | 'cloth' | 'porch';
interface SiteAct extends TimedAct {
  kind: ActKind;
  index: number;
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
  /** How far the present act is, from 0 to 1, or null between two. */
  share: number | null;
  /** Who is at the next act or on the way there. */
  worker: number | null;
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
  private readonly carts: Cart[] = [];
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

  /** Whether people build anything act by act now. */
  get isUnderWay(): boolean {
    return this.yard !== null;
  }

  /** Whether any act has begun there. Then the stakes are gone. */
  hasBegun(plot: number): boolean {
    const site = this.sites.get(plot);
    return !!site && (site.over > 0 || site.share !== null);
  }

  /** Whether the house stands whole there, behind the cloth or in the open. */
  isWhole(plot: number): boolean {
    const site = this.sites.get(plot);
    return !site || (site.done >= WHOLE && site.over >= site.acts.length);
  }

  /** How many acts stand, by kind, without the one that somebody is at. */
  private standing(site: Site): Record<ActKind, number> {
    const all = site.acts.length;
    const isDown = site.over >= all;
    const count = isDown ? 2 * all - site.over - (site.share === null ? 0 : 1) : site.over;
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
      site.share = null;
      Object.assign(site, {
        brought: panels,
        asked: panels,
        picked: panels,
        set: panels,
        taken: 0,
      });
    }
    this.count(atOnce);
    if (atOnce) this.settle();
    if (yard && this.carts.length === 0)
      for (let bay = 0; bay < CARTS; bay += 1) this.carts.push(this.parked(bay));
    if (!yard) this.carts.length = 0;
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
      ...{ kind: 'porch', index: 0, order: 0, seconds: 12 },
      ...{ at: [0, 0, front + PORCH.depth], out },
    });
    const site: Site = {
      ...{ plot, at, frame, acts, counts, over: 0, share: null, worker: null, done: 0 },
      ...{
        brought: 0,
        told: 0,
        asked: 0,
        picked: 0,
        set: 0,
        taken: 0,
        bearer: null,
        racks: [],
        way: [],
      },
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

  /** Everybody has finished what they were at, and every cart waits in the yard. */
  settle(): void {
    this.jobs.clear();
    for (const site of this.sites.values()) site.worker = site.bearer = null;
    this.carts.splice(0, Infinity, ...this.carts.map(({ bay }) => this.parked(bay)));
    this.changes += 1;
  }

  /** Those who may not go home yet, because they have something in their hands. */
  get busy(): ReadonlyMap<number, number> {
    return new Map(
      [...this.jobs.values()]
        .filter(({ step, next, held }) => held !== null || next.length > 0 || step?.task)
        .map(({ person, plot }) => [person, plot]),
    );
  }

  // -------------------------------------------------------------------------
  // Where things are

  /** Where a cart waits at the end of a way, and where somebody stands who has brought it. */
  private bayAt(way: ArrayLike<number>, bay: number): { stand: Spot; heading: number } {
    const [end, ...rest] = pairs(way) as [Spot, ...Spot[]];
    const on = rest.find(([x, z]) => Math.hypot(x - end[0], z - end[1]) > 2.5) ?? rest.at(-1)!;
    const heading = facing(on[0] - end[0], on[1] - end[1]);
    const right = (bay - (CARTS - 1) / 2) * BAYS;
    return { stand: besideOf({ x: end[0], z: end[1], heading }, right, 0.9), heading };
  }

  private parked(bay: number): Cart {
    const { stand, heading } = this.bayAt(this.yard!.way, bay);
    const [x, z] = besideOf({ x: stand[0], z: stand[1], heading }, 0, PULLED);
    return { x, z, heading, puller: null, user: null, pieces: [null, null], bay };
  }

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

  private slotOnCart(cart: Cart, i: number): Pose {
    const face = cart.heading + (i === 0 ? 1 : -1) * (Math.PI / 2);
    const [x, z] = besideOf({ ...cart, heading: face }, 0, CART_SLOT);
    return { x, z, up: CART.bed, face };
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

  /** What nobody walks through around a site or in the yard. */
  private blocks(site: Site, isInPorch: boolean): Block[] {
    const { xs, zs } = site.frame;
    const [left, right, back, front] = [xs[0]!, xs.at(-1)!, zs[0]!, zs.at(-1)!];
    const box = (x0: number, x1: number, z0: number, z1: number): Block => {
      const [x, z] = besideOf(site.at, (x0 + x1) / 2, (z0 + z1) / 2);
      return { x, z, heading: site.at.heading, width: x1 - x0, depth: z1 - z0 };
    };
    const racks = [...site.racks, ...(this.yard?.racks ?? [])].map(({ x, z, heading }): Block => ({
      x,
      z,
      heading,
      width: RACK.width,
      depth: RACK.depth,
    }));
    const half = PORCH.width / 2 + 0.06;
    const porch =
      site.over >= site.acts.length - 1 && !this.isClear(site.plot)
        ? [
            box(
              -half,
              half,
              isInPorch ? front + PORCH.depth - 0.05 : front,
              front + PORCH.depth + 0.15,
            ),
          ]
        : [];
    const carts = this.carts
      .filter(({ puller }) => puller === null)
      .map(({ x, z, heading }): Block => ({
        ...{ x, z, heading, width: CART.width + 0.1, depth: 2 * CART.bar + 0.1 },
      }));
    return [
      box(left - 0.16, right + 0.16, back - 0.16, front + 0.16),
      ...porch,
      ...racks,
      ...carts,
    ];
  }

  // -------------------------------------------------------------------------
  // What people do

  /** A place on the way, with the way there from where somebody stands. */
  private go(
    site: Site,
    here: Spot,
    { spot, heading }: { spot: Spot; heading: number },
    {
      task = null,
      stay = 0,
      by = 'route' as 'route' | ArrayLike<number>,
      isInPorch = false,
    }: {
      task?: Task | null;
      stay?: number;
      by?: 'route' | ArrayLike<number>;
      isInPorch?: boolean;
    } = {},
  ): Planned {
    const blocks = this.blocks(site, isInPorch);
    let way: Spot[];
    if (by === 'route') way = routeAround(blocks, here, spot);
    else {
      // From the yard to a site or back, people keep to the way that all others take.
      const all = pairs(by);
      const far = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const from = all.findIndex((one) => far(one, all[0]!) > TURNS_OFF);
      const to = all.findLastIndex((one) => far(one, all.at(-1)!) > TURNS_OFF);
      const on = all.slice(from, to + 1);
      way =
        from < 0 || to < from
          ? [here, spot]
          : [
              ...routeAround(blocks, here, on[0]!),
              ...on.slice(1),
              ...routeAround(blocks, on.at(-1)!, spot).slice(1),
            ];
    }
    // Whoever stays where they are has a way too, or they would have no direction.
    if (far2(here, spot) < 0.01)
      way = [[here[0] - 0.02 * Math.sin(heading), here[1] - 0.02 * Math.cos(heading)], spot];
    const isYard =
      this.yard && far2(spot, pairs(this.yard.way)[0]!) < far2(spot, pairs(site.way)[0]!);
    const home = isYard ? this.yard!.way : site.way;
    const path = [...routeAround(blocks, spot, pairs(home)[0]!), ...pairs(home).slice(1)].flat();
    const seconds = task ? task.seconds + (task.hands === 'work' ? LOOKS : 0.4) : stay;
    const key = `work ${site.plot} ${(this.made += 1)}`;
    return {
      place: { key, path, passage: null, heading, staySeconds: seconds, isExact: true },
      corners: way.flat(),
      task,
    };
  }

  /**
   * Where somebody goes who has been at a place for long enough, or null if nobody builds act by act
   * where their errand leads.
   */
  next(person: number, to: Goal, at: Place): Step | null {
    const site = 'site' in to ? this.sites.get(to.site) : undefined;
    if (!site || site.way.length < 4) return null;
    let job = this.jobs.get(person);
    if (!job || job.plot !== site.plot) {
      job = { person, plot: site.plot, next: [], step: null, began: null, held: null };
      this.jobs.set(person, job);
    }
    // A picture may come late, and what was due in between is done by then.
    if (job.step?.task) this.finish(job);
    const here: Spot = [at.path[0]!, at.path[1]!];
    if (job.next.length === 0) this.plan(site, job, here);
    job.step = job.next.shift()!();
    job.began = null;
    return job.step;
  }

  private finish(job: Job): void {
    job.step!.task!.done();
    job.step = { ...job.step!, task: null };
  }

  /** Finds something to do: what the state asks for, or a place to stand and look. */
  private plan(site: Site, job: Job, here: Spot): void {
    const cart = this.carts.find(({ user }) => user === null);
    const { yard } = this;
    const owed = site.brought - site.asked;
    if (cart && yard && owed > 0 && this.inYard > 0) this.haul(site, job, cart, here, yard);
    else if (site.worker === null && site.over < this.due(site)) this.raise(site, job, here);
    else if (site.bearer === null && this.wantsPiece(site)) this.carryIn(site, job, here);
    else this.look(site, job, here);
  }

  /** Whether the state has a piece in the walls that still lies on the pile. */
  private wantsPiece(site: Site): boolean {
    const isOpen = site.over === site.acts.length;
    return isOpen && site.set - site.taken > 0 && site.taken < site.brought - site.told;
  }

  private raise(site: Site, job: Job, here: Spot): void {
    const { acts, over } = site;
    const all = acts.length;
    const act = acts[over < all ? over : 2 * all - 1 - over]!;
    const [x, , z] = act.at;
    const spot = besideOf(site.at, x + act.out[0] * AT_ARM, z + act.out[1] * AT_ARM);
    const heading = site.at.heading + facing(-act.out[0], -act.out[1]);
    site.worker = job.person;
    const task: Task = {
      ...{ seconds: act.seconds, hands: 'work' },
      show: (share) => {
        if (site.share === null) {
          site.share = 0;
          this.changes += 1;
        }
        site.share = share;
      },
      done: () => {
        site.over += 1;
        site.share = site.worker = null;
        this.changes += 1;
      },
    };
    job.next.push(() => this.go(site, here, { spot, heading }, { task }));
  }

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
      ...{ seconds: LIFTS, hands: 'piece' },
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
      ...{ seconds: LIFTS, hands: 'piece' },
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

  /** Brings pieces from the yard on a cart, sets them down one by one, and takes the cart back. */
  private haul(site: Site, job: Job, cart: Cart, here: Spot, yard: YardNow): void {
    const { person } = job;
    const load = Math.min(MOST_ON_CART, site.brought - site.asked);
    const first = site.asked;
    // Nobody else takes the same pieces.
    cart.user = person;
    let at = here;
    const to = (
      stand: { spot: Spot; heading: number },
      more: { task?: Task; by?: ArrayLike<number> } = {},
    ): Planned => {
      const step = this.go(site, at, stand, more);
      at = stand.spot;
      return step;
    };
    /** The end of the cart that is farther from a place, where somebody takes it to go away. */
    const handle = (from: Spot): { spot: Spot; heading: number } => {
      const ends = [0, Math.PI].map((turn) => ({
        spot: besideOf({ ...cart, heading: cart.heading + turn }, 0, PULLED),
        heading: cart.heading + turn,
      }));
      return ends.reduce((a, b) => (far2(a.spot, from) > far2(b.spot, from) ? a : b));
    };
    const hold = (puller: number | null): Task => ({
      ...{ seconds: HOLDS, hands: 'cart' },
      done: () => {
        cart.puller = puller;
      },
    });
    const wayTo = (a: ArrayLike<number>, b: ArrayLike<number>): number[] => this.wayBetween(a, b);
    const isAtSite =
      far2(here, pairs(site.way)[0]!) < far2(here, pairs(yard.way)[0]!) ? site.way : null;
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
          const by = i === 0 && isAtSite ? wayTo(isAtSite, yard.way) : undefined;
          return to(this.besidePose(pose), { task, ...(by && { by }) });
        },
        () => {
          const slot = (): Pose => this.slotOnCart(cart, i);
          const task = this.set(job, slot, (piece) => (cart.pieces[i] = piece));
          return to(this.besidePose(slot()), { task });
        },
      );
    }
    const { stand } = this.bayAt(yard.way, cart.bay);
    const there = this.bayAt(site.way, cart.bay);
    job.next.push(
      () => to(handle(stand), { task: hold(person) }),
      () => {
        const by = wayTo(yard.way, site.way);
        return to(
          { spot: there.stand, heading: there.heading + Math.PI },
          { task: hold(null), by },
        );
      },
    );
    for (let i = 0; i < load; i += 1)
      job.next.push(
        () => {
          const slot = this.slotOnCart(cart, i);
          const task = this.lift(
            job,
            () => cart.pieces[i]!,
            () => slot,
            () => (cart.pieces[i] = null),
          );
          return to(this.besidePose(slot), { task });
        },
        () => {
          const { pose } = this.slot(site.racks, site.set - site.taken);
          return to(this.besidePose(pose), {
            task: this.set(
              job,
              () => pose,
              () => (site.set += 1),
            ),
          });
        },
      );
    job.next.push(
      () => to(handle(there.stand), { task: hold(person) }),
      () =>
        to(
          { spot: stand, heading: this.bayAt(yard.way, cart.bay).heading + Math.PI },
          {
            by: wayTo(site.way, yard.way),
            task: {
              ...hold(null),
              done: () => {
                cart.puller = cart.user = null;
              },
            },
          },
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

  /** Stands somewhere around the site and looks at the work. */
  private look(site: Site, job: Job, here: Spot): void {
    const { xs, zs } = site.frame;
    const [left, right, front] = [xs[0]!, xs.at(-1)!, zs.at(-1)!];
    const taken = [...this.jobs.values()].flatMap(({ step }) =>
      step ? [[step.place.path[0]!, step.place.path[1]!] as const] : [],
    );
    const spots = (
      [
        [right * 0.62, front + 2.6],
        [right + 1.6, front * 0.3],
        [right * 0.95, front + 3.4],
        [left - 1.7, front * 0.2],
        [right + 2.2, -front * 0.4],
        [right * 0.4, front + 3.1],
      ] as const
    ).map(([x, z]) => ({ x, z, spot: besideOf(site.at, x, z) }));
    const free = spots.filter(({ spot }) => taken.every((one) => far2(one, spot) > 1));
    const { x, z, spot } = (free.length > 0 ? free : spots)[
      this.luck.integer(0, Math.max(0, (free.length || spots.length) - 1))
    ]!;
    const heading = site.at.heading + facing(clamp(x, left, right) * 0.6 - x, -z);
    const stay = this.luck.between(...STANDS);
    // Whoever still holds a piece never comes here, see `plan`.
    job.next.push(() => this.go(site, here, { spot, heading }, { stay }));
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
  ): { moving: Placement[]; hands: Map<number, Hands> } {
    const hands = new Map<number, Hands>();
    const people = new Map(outside.map((one) => [one.person, one]));
    for (const job of this.jobs.values()) {
      const by = people.get(job.person) ?? null;
      const { step } = job;
      if (by && step?.task && by.there === step.place.key) {
        job.began ??= seconds;
        const share = clamp((seconds - job.began) / step.task.seconds, 0, 1);
        hands.set(job.person, step.task.hands);
        step.task.show?.(share, by);
        if (share >= 1) this.finish(job);
      } else if (by && job.held) job.held.pose = this.inHand(by);
      if (job.held) hands.set(job.person, 'piece');
    }
    for (const cart of this.carts) {
      const by = cart.puller === null ? undefined : people.get(cart.puller);
      if (!by) continue;
      hands.set(cart.puller!, 'cart');
      this.pull(cart, by);
    }
    return { moving: this.moving(), hands };
  }

  /** The cart follows whoever pulls it, and stays where it is when they come closer. */
  private pull(cart: Cart, { x, z }: Pick<Outsider, 'x' | 'z'>): void {
    const [dx, dz] = [x - cart.x, z - cart.z];
    const away = Math.hypot(dx, dz);
    if (away <= PULLED) return;
    cart.x += dx * (1 - PULLED / away);
    cart.z += dz * (1 - PULLED / away);
    const ahead = facing(dx, dz);
    // It has no front, so it never turns around by itself.
    const turn = turnTo(cart.heading, ahead);
    cart.heading += Math.abs(turn) <= Math.PI / 2 ? turn : turnTo(cart.heading, ahead + Math.PI);
  }

  private moving(): Placement[] {
    const thing = (
      kind: ObjectKind,
      variant: number,
      { x, z, heading }: Pick<Block, 'x' | 'z' | 'heading'>,
      up = 0,
    ): Placement => ({
      ...{ kind, variant, structure: null, x, z, heading, scale: 1 },
      ...{ y: this.floor(x, z) + up, ...(up > 0 && { up }) },
    });
    const moving = this.carts.map((cart) => thing('cart', 0, cart));
    const loose = ({ variant, pose }: Piece): Placement =>
      thing('loose-piece', variant, { ...pose, heading: pose.face }, pose.up);
    for (const cart of this.carts)
      cart.pieces.forEach((piece, i) => {
        if (piece) moving.push(loose({ ...piece, pose: this.slotOnCart(cart, i) }));
      });
    for (const { held } of this.jobs.values()) if (held) moving.push(loose(held));
    for (const site of this.sites.values()) {
      const { acts, at, share, over, frame } = site;
      const all = acts.length;
      const built = share === null ? null : over < all ? share : 1 - share;
      const act = share === null ? null : acts[over < all ? over : 2 * all - 1 - over]!;
      const [x, z] = besideOf(at, 0, frame.zs.at(-1)! + 0.16);
      if (this.standing(site).porch > 0 || act?.kind === 'porch')
        moving.push({
          ...thing('porch', 0, { x, z, heading: at.heading }),
          built: act?.kind === 'porch' ? built! : 1,
        });
      if (act && act.kind !== 'porch')
        moving.push({
          ...{ ...at, kind: act.kind === 'scaffold' ? 'scaffold-act' : 'cloth-act' },
          ...{ variant: actVariant(at.variant, act.index), built: built! },
        });
    }
    return moving;
  }

  /** The racks as they look now, by how many pieces lie on all of them. */
  static loaded(racks: readonly Placement[], pieces: number): number[] {
    return stacked(pieces, racks.length, PANELS_IN_STACK).map((count, i) =>
      withPieces(racks[i]!.variant, count),
    );
  }
}

const far2 = (a: readonly [number, number], b: readonly [number, number]): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);
