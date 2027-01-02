/** Looks at every picture of a founding, and notes whatever may never be seen in it. */

import { tentsIn } from '../../src/view/by-hand.ts';
import { passageOf } from '../../src/view/doors.ts';
import { objectModel, type ObjectKind } from '../../src/view/objects/catalog.ts';
import { wallsAround, type Frame } from '../../src/view/objects/frame.ts';
import { piecesOn, RACK } from '../../src/view/objects/plots.ts';
import { PORCH } from '../../src/view/objects/porch.ts';
import { MOST_ACTS, type RaisedModel } from '../../src/view/objects/raising.ts';
import { besideOf, isIn, type Block } from '../../src/view/routes.ts';
import type { Placement, SettlementPlan } from '../../src/view/settlement.ts';
import { isBehind, type Cover } from '../../src/view/sites.ts';
import { isCovered } from '../../src/view/unfolding.ts';
import type { Works } from '../../src/view/works.ts';
import type { Living } from '../../test/view/living.ts';
import type { Fault, Ledger } from './ledger.ts';
import { solidOf, within } from './solids.ts';
import {
  hasMoved,
  isAtHand,
  isOfHands,
  isTouching,
  lowestOf,
  matched,
  placeOf,
  stepOf,
  unheld,
} from './things.ts';

/** Nothing goes farther from one picture to the next than this, in meters. */
const MOST_STEP = 0.4;
/** Somebody may brush against a thing, but not be in it. In meters. */
const BRUSHES = 0.13;
/** Whoever works on a site, a building, or a rack is no farther from its edge than this, in meters. */
const BESIDE = 2;
/** The share of a scaffold or a building that is one act. What takes longer creeps. */
const ONE_ACT = 1 / 31;
/** From the middle of a pallet to the crates on it, and from that of the ship to those in its hold. */
const ON_PALLET = 0.6;
const IN_HOLD = 9;
/** So much of a change is only rounding. */
const NOTHING = 1e-6;
/** A lower end that is higher above the ground than this floats, in meters. */
const FLOATS = 0.3;
/** People come out of a door and go in no farther from its way than this, in meters. */
const AT_DOOR = 2.5;
const IN_DOORWAY = 0.95;
/** How closely a wall of cloth is looked at, in meters. */
const LOOK = 0.25;
/** A thing belongs to a plot that is no farther from it than this, in meters. */
const ON_PLOT = 16;
/** In so many pictures, one counts who works where. */
const COUNTS_EVERY = 12;

/** What has no plot of its own. */
const PARTS_OF_TOWN: Partial<Record<ObjectKind, string>> = {
  panels: 'yard',
  'home-ship': 'ship',
  'stores-rack': 'shelves',
};
const CARTS: ReadonlySet<ObjectKind> = new Set<ObjectKind>(['cart', 'gear-wagon']);
/** What becomes part of a site, or comes off it, when an act is over. */
const PARTS: ReadonlySet<ObjectKind> = new Set<ObjectKind>([
  ...(['scaffold-stick', 'cloth-act', 'porch', 'cloth-roll'] as const),
]);
/** Ground, stones, and flat things, in which nobody can be. */
const NO_WALLS: ReadonlySet<ObjectKind> = new Set<ObjectKind>([
  ...(['boulder', 'stakes', 'panels', 'scaffold', 'site-cloth', 'spoil-heap', 'stone'] as const),
  ...(['landing-pad', 'landing-ship', 'raft', 'platform', 'gangway', 'raft-edge'] as const),
  ...(['raft-link', 'lifting-envelope', 'mooring', 'hanging', 'plumb-line'] as const),
]);

/** One thing that stands, as the picture was told. */
interface Standing {
  one: Placement;
  grown: number;
  /** What it is called in the table. */
  name: string;
  /** What must be one act: the whole scaffold has this many. 0 where it is no scaffold. */
  acts: number;
  /** Whether a closed cloth hides it. */
  isHidden: boolean;
  /** The box beside which somebody has to be who works on it. */
  box: Block;
}

/** What is asked for each site, by its plot. */
export interface SiteSeen {
  kind: string;
  /** Whether people put it up act by act. */
  isByHand: boolean;
  /** Whoever was there to work, by name, and in how many pictures of those that were counted. */
  people: Map<string, number>;
  counted: number;
}

const boxOf = (one: Placement): Block => {
  const { width, depth } = objectModel(one.kind, one.variant);
  return { ...one, width: width * one.scale, depth: depth * one.scale };
};
const boxOfFrame = ({ at, frame: { xs, zs } }: Pick<Cover, 'at' | 'frame'>): Block => {
  const [x, z] = besideOf(at, (xs[0]! + xs.at(-1)!) / 2, (zs[0]! + zs.at(-1)!) / 2);
  const [width, depth] = [xs.at(-1)! - xs[0]!, zs.at(-1)! - zs[0]!];
  return { x, z, heading: at.heading, width, depth };
};

/** Whether a corner of the frame is left out at a place on its lines. */
const isLeftOut = ({ xs, zs, notches }: Frame, x: number, z: number): boolean =>
  notches.some(
    ({ isRight, isFront, column, row }) =>
      (isRight ? x > xs[column]! + 0.01 : x < xs[column]! - 0.01) &&
      (isFront ? z > zs[row]! + 0.01 : z < zs[row]! - 0.01),
  );

/** Places along the four walls of a frame, in its own space. */
export function wallsOf(frame: Frame, every = LOOK): [x: number, z: number][] {
  const { xs, zs, gates } = frame;
  const along = (lines: readonly number[]): { at: number; field: number }[] =>
    lines.slice(1).flatMap((to, field) => {
      const from = lines[field]!;
      const count = Math.max(1, Math.ceil((to - from) / every));
      return Array.from({ length: count }, (_, i) => ({
        at: from + ((i + 0.5) / count) * (to - from),
        field,
      }));
    });
  const isGate = (side: number, field: number): boolean =>
    gates.some((gate) => gate.side === side && gate.field === field);
  const places: [number, number][] = [];
  for (const { at, field } of along(xs)) {
    if (!isGate(0, field)) places.push([at, zs.at(-1)!]);
    if (!isGate(2, field)) places.push([at, zs[0]!]);
  }
  for (const { at, field } of along(zs)) {
    if (!isGate(1, field)) places.push([xs.at(-1)!, at]);
    if (!isGate(3, field)) places.push([xs[0]!, at]);
  }
  return places.filter(([x, z]) => !isLeftOut(frame, x, z));
}

/** How high the cloth may be in a frame. Nothing above that touches it. */
const topOf = ({ heights }: Frame): number => Math.min(...heights);

export class Eye {
  readonly sites = new Map<string, SiteSeen>();
  pictures = 0;
  /** How many people were outside, over all pictures. */
  outside = 0;
  private readonly living: Living;
  private readonly ledger: Ledger;
  /** The day on which it has begun to look. */
  private readonly from: number;
  /** Seconds for which the stretches before this one have lasted. */
  private readonly passed: number;
  private things: readonly Placement[] | null = null;
  private walkers = new Map<number, Placement>();
  private told: { placements: readonly Placement[]; growth: readonly number[] } | null = null;
  private standing = new Map<string, Standing>();
  private plan: SettlementPlan | null = null;
  private doors: (readonly (readonly [number, number])[])[] = [];
  /** What people could walk into. */
  private walls: { one: Placement; name: string; row: number }[] = [];
  private racks: Block[] = [];
  /** Faults that stay for as long as nothing else stands there. */
  private lasting: { key: string; faults: Fault[] } = { key: '', faults: [] };

  constructor(living: Living, ledger: Ledger, from: number, passed: number) {
    this.from = from;
    this.living = living;
    this.ledger = ledger;
    this.passed = passed;
  }

  private get works(): Works {
    return (this.living.colony as unknown as { works: Works }).works;
  }

  private note(
    sort: Fault['sort'],
    what: string,
    at: { x: number; z: number },
    size: number,
  ): void {
    const where = this.whereIs(at);
    const { day, passed } = this.living;
    this.ledger.note({ sort, what, where, size }, day, this.from, this.passed + passed);
  }

  /** The plot of a place, with what is built there, or the thing of the town that is nearest. */
  private whereIs({ x, z }: { x: number; z: number }): string {
    let [nearest, least] = ['elsewhere', ON_PLOT];
    const { plan, state } = this.living.colony;
    for (const p of plan.placements) {
      const part = PARTS_OF_TOWN[p.kind];
      // Without a survey, no thing has a plot, but every building remembers its own.
      const plot =
        p.plot ?? (p.structure === null ? undefined : state.structures[p.structure]?.plot);
      if (plot === undefined && !part) continue;
      const far = Math.hypot(p.x - x, p.z - z);
      if (far >= least) continue;
      least = far;
      nearest = plot === undefined ? part! : this.plotName(plot);
    }
    return nearest;
  }

  private plotName(plot: number): string {
    const { structures, projects } = this.living.colony.state;
    const site = [...projects, ...structures].find((one) => one.plot === plot);
    return `plot ${plot} ${site?.kind ?? ''}`.trim();
  }

  look(): void {
    const { living } = this;
    this.pictures += 1;
    const { told, people } = living;
    this.outside += people.length;
    const before = this.standing;
    const hasChanged =
      this.told?.placements !== told.placements || this.told.growth !== told.growth;
    if (hasChanged) this.standing = this.readStanding();
    this.told = { placements: told.placements, growth: told.growth };
    /** Places at which a pile, a scaffold, or its cloth has changed in this picture. */
    const changed = hasChanged && this.things ? this.compareStanding(before, people) : [];
    this.lookAtThings(people, changed);
    this.lookAtPeople(people);
    this.lookAtSites();
    if (this.pictures % COUNTS_EVERY === 1) this.countSites(people);
  }

  // What stands

  private readStanding(): Map<string, Standing> {
    const { colony, told } = this.living;
    const { plan, covers } = colony;
    if (plan !== this.plan) {
      this.plan = plan;
      this.doors = plan.placements.map(
        (p, row) => passageOf(p, row, () => p.y)?.points.map(([x, , z]) => [x, z] as const) ?? [],
      );
    }
    const all = new Map<string, Standing>();
    const coverOf = new Map(covers.map((cover) => [cover.over, cover]));
    const nths = new Map<string, number>();
    this.walls = [];
    this.racks = [];
    const count = plan.placements.length;
    told.placements.forEach((one, row) => {
      const kind = one.kind.replace('staffed-', '');
      const place = `${kind} ${one.x.toFixed(2)} ${one.z.toFixed(2)}`;
      const nth = nths.get(place) ?? 0;
      nths.set(place, nth + 1);
      const grown = told.growth[row]!;
      const cover = row < count ? coverOf.get(row) : covers[(row - count) % covers.length];
      const isAround = one.kind === 'scaffold' || one.kind === 'site-cloth';
      let [name, acts, box] = [kind, 0, boxOf(one)];
      if (isAround && cover) {
        const over = plan.placements[cover.over]!;
        name = `${kind} of ${over.kind}`;
        box = boxOfFrame(cover);
        if (this.works.has(over.plot))
          acts = (objectModel(one.kind, one.variant) as RaisedModel).acts.length;
      }
      const isHidden = !isAround && isCovered(one.kind) && (cover?.cover ?? 0) >= 1;
      all.set(`${place} ${nth}`, { one, grown, name, acts, isHidden, box });
      if (row >= count || grown <= 0) return;
      if (one.kind === 'panels' && piecesOn(one.variant) > 0)
        this.racks.push({ ...one, width: RACK.width, depth: RACK.depth });
      if (grown > 0.5 && !NO_WALLS.has(one.kind) && one.kind !== 'deck-lamp')
        this.walls.push({ one, name: kind, row });
    });
    return all;
  }

  /** Nothing stands there at once, and nothing that stands changes unless somebody is at it. */
  private compareStanding(
    before: ReadonlyMap<string, Standing>,
    people: readonly Placement[],
  ): Placement[] {
    const changed: Placement[] = [];
    for (const key of new Set([...before.keys(), ...this.standing.keys()])) {
      const [old, now] = [before.get(key), this.standing.get(key)];
      const { one, name, acts, box } = (now ?? old)!;
      if (one.kind === 'landing-ship' || one.kind === 'deck-lamp') {
        if (!old || !now) changed.push(one);
        continue;
      }
      const [was, is] = [old?.grown ?? 0, now?.grown ?? 0];
      const pieces =
        old && now && is > 0 && old.one.variant !== now.one.variant
          ? one.kind === 'panels'
            ? Math.abs(piecesOn(old.one.variant) - piecesOn(now.one.variant))
            : 1
          : 0;
      const grew = Math.abs(is - was);
      if (grew < NOTHING && pieces === 0) continue;
      changed.push(one);
      // Nobody sees what goes on behind a closed cloth.
      if (old?.isHidden && now?.isHidden) continue;
      // An act begins or is over, and its bars are the same ones for the eye, in or out of hands.
      const isHandedOver =
        acts > 0 &&
        [...(this.things ?? []), ...this.living.told.moving].some((part) => {
          const { x, z } = placeOf(part);
          return PARTS.has(part.kind) && isIn(box, [x, z], BESIDE);
        });
      const isNear = isHandedOver || people.some((by) => isIn(box, [by.x, by.z], BESIDE));
      const steps = acts > 0 ? Math.abs(actsIn(is, acts) - actsIn(was, acts)) : grew / ONE_ACT;
      if (pieces > 1) this.note('leaps', `${name} by many at once, in pieces`, one, pieces);
      if (grew >= NOTHING && steps > 1.01)
        this.note('leaps', `${name} grows fast, in acts a picture`, one, steps);
      else if (!isNear)
        this.note('alone', `${name} ${pieces ? 'fills or empties' : 'rises or sinks'}`, one, 0);
    }
    return changed;
  }

  // What people have in their hands

  private lookAtThings(people: readonly Placement[], changed: readonly Placement[]): void {
    const { living } = this;
    const now = living.told.moving.filter(isOfHands);
    const before = this.things;
    this.things = now;
    if (!before) return;
    const { pairs, come, gone } = matched(before, now);
    const moved = pairs.filter(({ old, now: one }) => hasMoved(old, one));
    for (const { old, now: one } of moved) {
      const step = stepOf(old, one);
      if (step > MOST_STEP) this.note('pops', `${one.kind} jumps, in meters`, one, step);
    }
    for (const one of unheld(
      moved.map(({ now: one }) => one),
      people,
    ))
      this.note('alone', `${one.kind} moves`, placeOf(one), 0);
    for (const [list, what] of [
      [come, 'appears'],
      [gone, 'vanishes'],
    ] as const)
      for (const one of list) {
        if (one.built === 0 || this.isExplained(one, people, changed)) continue;
        this.note('pops', `${one.kind} ${what}`, placeOf(one), 0);
      }
    this.lookForFloating(now, people);
  }

  /** Whether one sees where a thing comes from or goes: a pile, a scaffold, a door, or a pocket. */
  private isExplained(
    one: Placement,
    people: readonly Placement[],
    changed: readonly Placement[],
  ): boolean {
    const { x, z } = placeOf(one);
    const isBesideChange = changed.some((other) => {
      const box = this.boxAround(other);
      return isIn(box, [x, z], PARTS.has(one.kind) || other.kind === 'panels' ? 1.5 : 0.6);
    });
    if (isBesideChange) return true;
    if (this.living.colony.covers.some((cover) => cover.cover > 0 && isBehind(cover, x, z, 0)))
      return true;
    // Somebody bends over a wagon and takes it from the other side.
    const isOnCart = (this.things ?? []).some(
      (cart) => CARTS.has(cart.kind) && isAtHand(cart, people) && isTouching(one, cart),
    );
    if (isOnCart && !CARTS.has(one.kind)) return true;
    const isSmall = one.kind !== 'loose-piece' && !CARTS.has(one.kind);
    return isSmall && isAtHand(one, people);
  }

  private boxAround(one: Placement): Block {
    const cover =
      one.kind === 'scaffold' || one.kind === 'site-cloth'
        ? this.living.colony.covers.find(({ at }) => at.x === one.x && at.z === one.z)
        : undefined;
    return cover ? boxOfFrame(cover) : boxOf(one);
  }

  /** What nobody holds lies on something, leans on it, or stands on the ground. */
  private lookForFloating(now: readonly Placement[], people: readonly Placement[]): void {
    const { colony } = this.living;
    // Most of it rests where it was a moment ago, so a second is soon enough.
    if (this.pictures % COUNTS_EVERY !== 2) return;
    for (const one of now) {
      if (one.kind === 'cloth-act' || one.kind === 'porch') continue;
      const up = lowestOf(one) - colony.floorAt(one.x, one.z);
      if (up <= FLOATS || isAtHand(one, people)) continue;
      const isOnSomething =
        now.some((other) => other !== one && !isLight(other) && isTouching(one, other)) ||
        now.some((other) => other !== one && isAtHand(other, people) && isTouching(one, other)) ||
        // Crates stand on a pallet, and on each other.
        (one.kind === 'small-crate' &&
          now.some(
            ({ kind, x, z }) => kind === 'pallet' && Math.hypot(one.x - x, one.z - z) < ON_PALLET,
          )) ||
        colony.covers.some((cover) => isIn(boxOfFrame(cover), [one.x, one.z], 0.5));
      if (!isOnSomething) this.note('floats', `${one.kind} in the air, in meters`, one, up);
    }
  }

  // People

  private lookAtPeople(people: readonly Living['people'][number][]): void {
    const { colony } = this.living;
    const before = this.walkers;
    const isFirst = before.size === 0;
    this.walkers = new Map(people.map((one) => [one.figure, one]));
    const ship = this.walls.find(({ one }) => one.kind === 'home-ship')?.one;
    /** Nobody sees from outside where the crates stand in the hold, and people fetch them there. */
    const isInHold = ({ x, z }: Placement): boolean =>
      !!ship && Math.hypot(ship.x - x, ship.z - z) < IN_HOLD;
    const isAtDoor = (one: Placement): boolean => isInHold(one) || isAtAnyDoor(one);
    const isAtAnyDoor = ({ x, z }: Placement): boolean =>
      this.doors.some((way) => way.some(([dx, dz]) => Math.hypot(dx - x, dz - z) < AT_DOOR));
    if (!isFirst) {
      for (const [figure, one] of this.walkers) {
        const old = before.get(figure);
        if (old) {
          const step = stepOf(old, one);
          if (step > MOST_STEP) this.note('pops', 'somebody jumps, in meters', one, step);
        } else if (figure >= 0 && !isAtDoor(one)) this.note('pops', 'somebody appears', one, 0);
      }
      for (const [figure, old] of before)
        if (figure >= 0 && !this.walkers.has(figure) && !isAtDoor(old))
          this.note('pops', 'somebody vanishes', old, 0);
    }
    const things = this.things ?? [];
    for (const one of people) {
      const { x, z } = one;
      for (const cover of colony.covers)
        if (cover.scaffold + cover.cover > 0 && isBehind(cover, x, z, 0.1))
          this.note('inside', 'somebody in a scaffold or its cloth', one, 0);
      for (const rack of this.racks)
        if (isIn(rack, [x, z], -BRUSHES)) this.note('inside', 'somebody in a rack', one, 0);
      for (const thing of things)
        if (CARTS.has(thing.kind) && isIn(CART_BOX(thing), [x, z], -BRUSHES))
          this.note('inside', `somebody in a ${thing.kind}`, one, 0);
      const isFetching = one.leg?.from.startsWith('hold') || one.leg?.to.startsWith('hold');
      if (!isFetching || !isInHold(one)) this.lookIntoWalls(one);
    }
  }

  /** What lies low around a building is not there before its last scaffold is gone. */
  private isPutAway({ kind, variant, plot }: Placement, right: number, ahead: number): boolean {
    if (plot === undefined || !this.works.has(plot) || this.works.apron(plot) >= 1) return false;
    const [left, back, toRight, front] = wallsAround(objectModel(kind, variant));
    return right < left || right > toRight || ahead < back || ahead > front;
  }

  private lookIntoWalls(one: Placement): void {
    const { x, y, z } = one;
    for (const { one: wall, name, row } of this.walls) {
      const far = Math.hypot(wall.x - x, wall.z - z);
      if (far > 30) continue;
      const solid = solidOf(wall.kind, wall.variant);
      if (!solid || far > solid.reach * wall.scale) continue;
      const [right, ahead] = within(wall, x, z);
      if (!solid.stops(right, ahead, (y - wall.y) / wall.scale)) continue;
      if (this.isPutAway(wall, right, ahead)) continue;
      // Whoever goes in at a door is in its wall for a moment.
      const isPassing = this.doors.some(
        (way, door) =>
          (door === row || name.startsWith('home-ship')) && awayFromLine(way, x, z) < IN_DOORWAY,
      );
      if (!isPassing) this.note('inside', `somebody in the walls of a ${name}`, one, 0);
    }
  }

  // Scaffolds

  /** What is wrong with a scaffold stays so until something else stands there. */
  private lookAtSites(): void {
    const { colony, told } = this.living;
    const covers = colony.covers.filter(({ scaffold, cover }) => scaffold + cover > 0);
    const porches = told.moving.filter(({ kind, built = 1 }) => kind === 'porch' && built > 0);
    const key = [
      ...covers.map(({ at, cover }) => `${at.variant} ${at.x} ${at.z} ${cover > 0}`),
      ...porches.map(({ x, z }) => `${x} ${z}`),
      this.walls.map(({ row }) => row).join(),
      this.racks.length,
      // A mesh may arrive later than what it belongs to.
      this.walls.filter(({ one }) => !solidOf(one.kind, one.variant)).length,
    ].join('|');
    if (key !== this.lasting.key) {
      this.lasting = { key, faults: [] };
      for (const cover of covers) this.lasting.faults.push(...this.faultsOf(cover, covers));
      for (const porch of porches) this.lasting.faults.push(...this.faultsOfPorch(porch, covers));
    }
    const { day, passed } = this.living;
    for (const fault of this.lasting.faults)
      this.ledger.note(fault, day, this.from, this.passed + passed);
  }

  /** How much of a line goes through other scaffolds, racks, and buildings, in meters. */
  private crossings(
    places: readonly (readonly [number, number])[],
    floor: number,
    top: number,
    others: readonly Cover[],
    isOwn: (row: number, one: Placement) => boolean,
  ): Map<string, number> {
    const found = new Map<string, number>();
    const add = (name: string): void => void found.set(name, (found.get(name) ?? 0) + LOOK);
    const { placements } = this.living.colony.plan;
    const near = this.walls.filter(
      ({ one, row }) =>
        !isOwn(row, one) && places.some(([x, z]) => Math.hypot(one.x - x, one.z - z) < 40),
    );
    for (const [x, z] of places) {
      for (const other of others)
        if (isBehind(other, x, z, 0)) add(`the scaffold of a ${placements[other.over]!.kind}`);
      for (const rack of this.racks) if (isIn(rack, [x, z])) add('a rack');
      for (const { one, name } of near) {
        const solid = solidOf(one.kind, one.variant);
        if (!solid) continue;
        const [right, ahead] = within(one, x, z);
        const [low, high] = [floor + 0.3, floor + top].map((y) => (y - one.y) / one.scale);
        if (this.isPutAway(one, right, ahead)) continue;
        if (solid.isBetween(right, ahead, low!, high!)) add(`a ${name}`);
      }
    }
    return found;
  }

  private faultsOf(cover: Cover, covers: readonly Cover[]): Fault[] {
    const { at, frame, over } = cover;
    const { placements } = this.living.colony.plan;
    const building = placements[over]!;
    const name = `scaffold of a ${building.kind}`;
    const where = building.plot === undefined ? this.whereIs(at) : this.plotName(building.plot);
    const places = wallsOf(frame).map(([x, z]) => besideOf(at, x, z));
    // Two tunnels of a greenhouse may stand behind one cloth.
    const tent = tentsIn(placements, this.living.colony.state).get(over)?.rows ?? [];
    const isOwn = (row: number, one: Placement): boolean =>
      row === over ||
      one.on === over ||
      tent.includes(row) ||
      (one.x === building.x && one.z === building.z);
    const others = covers.filter((other) => other !== cover);
    const faults = [...this.crossings(places, at.y, topOf(frame), others, isOwn)].map(
      ([what, meters]): Fault => ({
        ...{ sort: 'through', what: `${name} through ${what}, in meters`, where, size: meters },
      }),
    );
    // Poles stand where the lines of the frame meet its walls.
    const { xs, zs } = frame;
    const poles = xs.flatMap((x, i) =>
      zs.flatMap((z, k): [number, number][] => {
        const isOnWall = i === 0 || k === 0 || i === xs.length - 1 || k === zs.length - 1;
        return isOnWall && !isLeftOut(frame, x, z) ? [[x, z]] : [];
      }),
    );
    const highest = Math.max(
      ...poles.map(([x, z]) => {
        const [atX, atZ] = besideOf(at, x, z);
        return at.y - frame.buried - this.living.colony.floorAt(atX, atZ);
      }),
    );
    if (highest > FLOATS)
      faults.push({
        ...{ sort: 'floats', what: `${name} above the ground, in meters`, where, size: highest },
      });
    return faults;
  }

  private faultsOfPorch(porch: Placement, covers: readonly Cover[]): Fault[] {
    const own = covers.find(({ at }) => at.heading === porch.heading && isNear(at, porch));
    const places = [-0.5, 0.5].flatMap((side) =>
      Array.from({ length: Math.ceil(PORCH.depth / LOOK) }, (_, i) =>
        besideOf(porch, side * PORCH.width, (i + 0.5) * LOOK),
      ),
    );
    const others = covers.filter((other) => other !== own);
    const { plan, state } = this.living.colony;
    const tent = own ? (tentsIn(plan.placements, state).get(own.over)?.rows ?? []) : [];
    const isOwn = (row: number, one: Placement): boolean =>
      !!own && (row === own.over || one.on === own.over || tent.includes(row));
    return [...this.crossings(places, porch.y, PORCH.front, others, isOwn)].map(
      ([what, meters]): Fault => ({
        ...{ sort: 'through', what: `porch through ${what}, in meters`, size: meters },
        where: this.whereIs(porch),
      }),
    );
  }

  // Who builds what

  private countSites(people: readonly Living['people'][number][]): void {
    const { state } = this.living.colony;
    const seen = (plot: number, kind: string): SiteSeen => {
      const key = `plot ${plot} ${kind}`;
      let site = this.sites.get(key);
      if (!site)
        this.sites.set(key, (site = { kind, isByHand: false, people: new Map(), counted: 0 }));
      site.counted += 1;
      site.isByHand ||= this.works.has(plot);
      return site;
    };
    for (const { plot, kind } of state.projects) {
      const { people: known } = seen(plot, kind);
      for (const { errand, person } of people) {
        if (!errand || !('site' in errand.to) || errand.to.site !== plot) continue;
        const { name } = state.people[person]!;
        known.set(name, (known.get(name) ?? 0) + 1);
      }
    }
  }
}

/** How many acts of a scaffold stand, when so much of it does. See `afterActs` in `raising.ts`. */
export const actsIn = (share: number, all: number): number =>
  share >= 1 ? all : Math.round(share * (MOST_ACTS + 1));

const isNear = (a: { x: number; z: number }, b: { x: number; z: number }): boolean =>
  Math.hypot(a.x - b.x, a.z - b.z) < 12;

/** What lies on a wagon does not hold it up. */
const isLight = ({ kind }: Placement): boolean => !CARTS.has(kind) && kind !== 'dolly';

/** The box of a cart without its bars, between which whoever pulls it walks. */
const CART_BOX = (one: Placement): Block => {
  const depth = one.kind === 'cart' ? 2.3 : 2.9;
  return { ...one, width: 1.06, depth };
};

/** How far a place is from a line through some places, in meters. */
export function awayFromLine(
  line: readonly (readonly [number, number])[],
  x: number,
  z: number,
): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    const [[ax, az], [bx, bz]] = [line[i - 1]!, line[i]!];
    const [dx, dz] = [bx - ax, bz - az];
    const along = ((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz);
    const share = Math.min(1, Math.max(0, along));
    least = Math.min(least, Math.hypot(ax + dx * share - x, az + dz * share - z));
  }
  return least;
}
