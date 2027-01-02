/**
 * What a building site shows.
 *
 * A building is designed to stand, and halfway up it looks torn. So people first put a scaffold
 * around the place and hang cloth on it. What stands behind the cloth changes while nobody can see
 * it. Then the cloth comes down, and the scaffold goes last. Only what is too tall or too light for
 * that goes up in the open.
 *
 * What reaches out beyond the walls, such as a stay or a crate beside the door, would go through the
 * cloth. So people take it in before the first pole, and put it out again after the last one.
 */

import { clamp } from '../core/math.ts';
import { doorstepOf } from './doors.ts';
import type { Frame } from './objects/frame.ts';
import { frameOf, scaffoldAround } from './objects/scaffold.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { SiteRoom } from './site-room.ts';
import { isCovered } from './unfolding.ts';

/** Shares of the work at which something begins to go up, stands, begins to go down, and is gone. */
type Phases = readonly [up: number, stands: number, down: number, gone: number];
const SCAFFOLD: Phases = [0.05, 0.38, 0.62, 0.95];
const CLOTH: Phases = [0.25, 0.47, 0.53, 0.75];
/** At this share, the building takes its place. */
const CHANGES = 0.485;

const within = ([up, stands, down, gone]: Phases, share: number): number =>
  clamp(Math.min((share - up) / (stands - up), (gone - share) / (gone - down)), 0, 1);

/** How much of what reaches out beyond the walls is out, from 0 to 1, while a scaffold comes or goes. */
const reachedOut = (share: number): number =>
  clamp(Math.max(1 - share / SCAFFOLD[0], (share - SCAFFOLD[3]) / (1 - SCAFFOLD[3])), 0, 1);

/**
 * How much of the scaffold and of its cloth stands, from 0 to 1, whether the building does, and how
 * far people are with what is around it, see `Shown.apron`.
 */
export function siteAt(share: number): {
  scaffold: number;
  cover: number;
  built: number;
  apron: number;
} {
  const heaped = clamp((share - CHANGES) / (CLOTH[3] - CHANGES), 0, 1);
  const isBuilt = share >= CHANGES;
  return {
    scaffold: within(SCAFFOLD, share),
    cover: within(CLOTH, share),
    built: isBuilt ? 1 : 0,
    apron: isBuilt ? (heaped + reachedOut(share)) / 2 : 0,
  };
}

/**
 * Why only a part of a thing stands: it comes, it makes room for the next one, or it goes in
 * another way, such as a wreck that people carry off.
 */
export type Turn = 'comes' | 'makes room' | 'goes';

/** What the picture shows of each row, from 0 to 1. */
export interface Shown {
  /** How much of it stands. */
  shown: number[];
  /**
   * How much of what is around its walls: in the first half people heap soil against them, and in
   * the second one they put out what reaches beyond them.
   */
  apron: number[];
}

/**
 * A scaffold with its cloth, as they stand now. People keep away from its place from the moment when
 * the work begins, a little before the first pole stands.
 */
export interface Cover {
  /** The frame that both of them have. */
  frame: Frame;
  /** Where they are. Both have the same number. */
  at: Omit<Placement, 'kind'>;
  /** How much of each stands, from 0 to 1. */
  scaffold: number;
  cover: number;
  /** The row of the building behind it. For what is added to a house, that is the house. */
  over: number;
  /** The row whose door is behind the scaffold and stays shut, or null where a gate leads to it. */
  row: number | null;
}

/** Half of the room that somebody needs on the way, and how closely a way is looked at, in meters. */
const SHOULDER = 0.24;
const LOOK = 0.4;
/** No door behind a scaffold belongs to a building whose middle is farther away than this. */
const DOORS_WITHIN = 40;

/** Whether a place is behind the cloth of a site or in it, and not in one of its gates. */
export function isBehind(
  { at, frame }: Pick<Cover, 'at' | 'frame'>,
  x: number,
  z: number,
  half = SHOULDER,
): boolean {
  const { xs, zs, gates, notches } = frame;
  const sin = Math.sin(at.heading);
  const cos = Math.cos(at.heading);
  const dx = x - at.x;
  const dz = z - at.z;
  const right = cos * dx - sin * dz;
  const ahead = sin * dx + cos * dz;
  if (right < xs[0]! - half || right > xs.at(-1)! + half) return false;
  if (ahead < zs[0]! - half || ahead > zs.at(-1)! + half) return false;
  const isInNotch = notches.some(
    ({ isRight, isFront, column, row }) =>
      (isRight ? right - half > xs[column]! : right + half < xs[column]!) &&
      (isFront ? ahead - half > zs[row]! : ahead + half < zs[row]!),
  );
  if (isInNotch) return false;
  return !gates.some(({ side, field }) => {
    const [lines, along] = side % 2 === 0 ? [xs, right] : [zs, ahead];
    return along - half > lines[field]! - 0.05 && along + half < lines[field + 1]! + 0.05;
  });
}

/**
 * Whether a way, as x and z of its corners, leads through a site anywhere but at a gate. Each new
 * site asks for all ways of the town, so this makes no lists: they were 60 MB in a second.
 */
export function isCrossing(cover: Cover, way: ArrayLike<number>): boolean {
  const { x, z } = cover.at;
  const far = Math.hypot(cover.frame.xs.at(-1)!, cover.frame.zs.at(-1)!) + 2;
  for (let i = 2; i < way.length; i += 2) {
    const ax = way[i - 2]!;
    const az = way[i - 1]!;
    const bx = way[i]! - ax;
    const bz = way[i + 1]! - az;
    const long = Math.hypot(bx, bz);
    if (Math.hypot(ax - x, az - z) > long + 2 * far) continue;
    const steps = Math.ceil(long / LOOK) || 1;
    for (let step = 0; step <= steps; step += 1)
      if (isBehind(cover, ax + (bx * step) / steps, az + (bz * step) / steps)) return true;
  }
  return false;
}

/** The rows whose door is behind a scaffold, or whose only way leads through it. */
function blockedBy(
  cover: Cover,
  { placements, paths }: Pick<SettlementPlan, 'placements' | 'paths'>,
): number[] {
  const { at } = cover;
  const rows = placements.flatMap((p, row) => {
    if (Math.hypot(at.x - p.x, at.z - p.z) >= DOORS_WITHIN) return [];
    const step = doorstepOf(p);
    return step && isBehind(cover, step.x, step.z) ? [row] : [];
  });
  for (const { placement, points } of paths) if (isCrossing(cover, points)) rows.push(placement);
  return rows;
}

/**
 * The buildings that nobody can use while some sites stand. The door of a new building is behind
 * its scaffold, and so are those right in front of it. At sea, the only way to a door may lead past
 * a corner where people build.
 *
 * What a scaffold blocks stays the same for as long as its place exists, so `known` keeps it. While
 * years pass, a town may have hundreds of sites at once.
 */
export function shutBy(
  covers: readonly Cover[],
  plan: Pick<SettlementPlan, 'placements' | 'paths'>,
  known = new Map<Cover['at'], number[]>(),
): Set<number> {
  const shut = new Set<number>();
  for (const cover of covers) {
    if (cover.row !== null) shut.add(cover.row);
    let blocked = known.get(cover.at);
    if (!blocked) known.set(cover.at, (blocked = blockedBy(cover, plan)));
    for (const row of blocked) shut.add(row);
  }
  return shut;
}

/** One place on which something is built, and all that ever takes the place of it. */
interface Site {
  /** What the first thing there is called. See `names.ts`. */
  name: string;
  /** The rows of what stands there, one after the other. */
  rows: number[];
  /** Whether it was added to a house, and to which one. */
  on: number | null;
  /** Known once somebody works there. */
  at: Omit<Placement, 'kind'> | null;
  /**
   * Whether the cloth has been closed there since the ground was empty. Null after a jump in time,
   * when nobody has seen it.
   */
  isTaken: boolean | null;
}

/** With so much of the work done, the cloth is closed, and the building does not stand yet. */
export const CLOSED = 0.48;
/** Most sites on which people begin from one picture to the next. Each one is worked out first. */
const MOST_BEGIN = 2;

/** The building sites of a plan. */
export class Sites {
  private readonly sites: readonly Site[];
  private readonly plan: SettlementPlan;
  private readonly room: SiteRoom;
  private readonly names: readonly string[];
  private readonly isInActs: (row: number) => boolean;
  private readonly tentOf: (row: number) => readonly number[];
  /** Rows on which somebody works and has not finished. */
  private readonly begun = new Set<number>();
  /** Sites around which something stands, as last asked for. */
  private standing: ReadonlySet<Site> = new Set();

  /**
   * The plan must not change any more, and neither must the names of its rows. `height` is that of
   * the ground. If a town grows, `before` tells what people were doing in it until now.
   */
  constructor(
    plan: SettlementPlan,
    height: (x: number, z: number) => number,
    {
      names = [],
      before,
      isInActs = () => false,
      tentOf = (row) => [row],
    }: {
      names?: readonly string[];
      before?: Sites | undefined;
      /** Whether people put up what stands around a building act by act. See `works.ts`. */
      isInActs?: (row: number) => boolean;
      /** All rows behind one cloth with a row, which goes up with them. The first one leads. */
      tentOf?: (row: number) => readonly number[];
    } = {},
  ) {
    this.isInActs = isInActs;
    this.tentOf = tentOf;
    this.plan = plan;
    this.names = names;
    this.room = new SiteRoom(plan, height);
    const sites = new Map<string, Site>();
    plan.placements.forEach(({ kind, x, z, on }, row) => {
      if (!isCovered(kind)) return;
      const place = `${kind} ${x} ${z} ${on ?? ''}`;
      const site = sites.get(place);
      if (site) site.rows.push(row);
      else {
        const name = names[row] ?? '';
        sites.set(place, { name, rows: [row], on: on ?? null, at: null, isTaken: null });
      }
    });
    this.sites = [...sites.values()];
    if (before) this.goOnFrom(before);
  }

  /** People go on with what they have begun. Its scaffold stays where it is and keeps its shape. */
  private goOnFrom(before: Sites): void {
    const known = new Map(before.sites.map((site) => [site.name, site]));
    for (const site of this.sites) {
      const old = known.get(site.name);
      // Nobody has built anything on a new place yet.
      site.isTaken = old ? old.isTaken : false;
      if (old && before.standing.has(old)) site.at = old.at;
    }
    const rows = new Map(this.names.map((name, row) => [name, row]));
    for (const row of before.begun) {
      const now = rows.get(before.names[row]!);
      if (now !== undefined) this.begun.add(now);
    }
  }

  /** Notes what is around all sites. Otherwise the first scaffold does it, and that takes a while. */
  *prepare(): Generator<void, void> {
    yield* this.room.prepare();
  }

  /**
   * How much of the work may be done on each row, when so much of it should be, and `stands` tells
   * how much is. Two buildings never stand on one place, and nobody adds to a house whose scaffold
   * is still there. Nor does anybody hang cloth between a house and the eye that is `close` to it:
   * the work there waits, with bare poles at most.
   */
  inTurn(
    wanted: readonly number[],
    stands: (row: number) => number,
    turnOf: (row: number) => Turn,
    close: number | null = null,
  ): number[] {
    const next = [...wanted];
    let begun = 0;
    for (const site of this.sites) {
      const { rows, on } = site;
      // After a jump in time, everything has to be there at once.
      if (site.at === null && rows.some((row) => wanted[row]! > 0 && stands(row) === 0)) {
        begun += 1;
        if (begun > MOST_BEGIN) for (const row of rows) next[row] = stands(row);
      }
      if (on !== null) {
        const isGoing = turnOf(on) !== 'comes';
        const isBusy = !isGoing && Math.min(stands(on), wanted[on]!) < 1;
        rows.forEach((row, i) => {
          if (isBusy) next[row] = 0;
          if (isGoing) return;
          const larger = rows[i + 1];
          // What people added before stays until something larger takes its place.
          if (larger !== undefined && wanted[larger]! > 0 && stands(larger) < CHANGES)
            next[row] = Math.max(next[row]!, stands(row));
          if (on !== close) return;
          next[row] =
            stands(row) < CHANGES ? Math.min(next[row]!, CLOTH[0]) : Math.max(next[row]!, CLOTH[3]);
        });
        continue;
      }
      rows.slice(1).forEach((row, i) => {
        const before = rows[i]!;
        if (turnOf(before) !== 'goes' && stands(before) > CLOSED)
          next[row] = Math.min(next[row]!, CLOSED);
      });
    }
    return next;
  }

  /** The place of the scaffold around a site. It is worked out when people begin there. */
  private placeOf(site: Site): Omit<Placement, 'kind'> {
    if (site.at) return site.at;
    // Whatever comes and goes on one place has the same scaffold, so none ever turns into another.
    const { x, y, z, heading } = this.plan.placements[site.rows[0]!]!;
    const variant = scaffoldAround({
      ...this.room.around(site.rows, this.tentOf(site.rows[0]!).slice(1)),
      ...(this.isInActs(site.rows[0]!) && { isInActs: true }),
    });
    site.at = { variant, structure: null, x, y, z, scale: 1, heading };
    return site.at;
  }

  /** What stands on a place of its own, and the row that the cloth hides. */
  private around(
    site: Site,
    shares: readonly number[],
    turnOf: (row: number) => Turn,
  ): { scaffold: number; cover: number; row: number } | null {
    const turns = new Map(site.rows.map((row) => [row, turnOf(row)]));
    // Once a building stands there, those before it are over, even if their shares still sink.
    const newest = site.rows.findLastIndex((row) => shares[row]! >= CHANGES);
    // People carry a wreck off in the open.
    const live = site.rows.slice(Math.max(0, newest)).filter((row) => turns.get(row) !== 'goes');
    const most = Math.max(0, ...live.map((row) => shares[row]!));
    const isMaking = live.some((row) => turns.get(row) === 'makes room');
    site.isTaken ??= isMaking;
    if (most >= CLOSED) site.isTaken = true;
    const isEmpty = most === 0 && !isMaking;
    if (isEmpty || !live.some((row) => turns.get(row) === 'comes')) site.isTaken = false;
    const row = live.findLast((one) => shares[one]! > 0) ?? live[0];
    if (row === undefined || (isEmpty && !site.isTaken)) return null;
    if (!site.isTaken) return most < 1 ? { ...siteAt(most), row } : null;
    // The cloth behind which the old walls went stays until the new ones stand.
    const all = live.map((one) => siteAt(Math.max(CLOSED, shares[one]!)));
    const scaffold = Math.min(...all.map((one) => one.scaffold));
    // Nobody works on what is whole.
    if (most === 1 && scaffold === 0) return null;
    return {
      scaffold,
      cover: Math.min(...all.map((one) => one.cover)),
      row,
    };
  }

  /** What stands around the additions to a house, which stays open. */
  private aroundAddition(
    { rows }: Site,
    shares: readonly number[],
    turnOf: (row: number) => Turn,
  ): { scaffold: number; cover: number; row: null } | null {
    // Once something larger stands in the place of what people had added before, that is over. The
    // work on it must not run backward in the open.
    const all = rows
      .filter((row, i) => turnOf(row) !== 'goes' && !this.isReplaced(rows, i, shares))
      .flatMap((row) => (shares[row]! > 0 && shares[row]! < 1 ? [siteAt(shares[row]!)] : []));
    if (all.length === 0) return null;
    return {
      scaffold: Math.max(0, ...all.map(({ scaffold }) => scaffold)),
      cover: Math.max(0, ...all.map(({ cover }) => cover)),
      row: null,
    };
  }

  /** Whether something larger already stands in the place of what people had added to a house. */
  private isReplaced(rows: readonly number[], i: number, shares: readonly number[]): boolean {
    const larger = rows[i + 1];
    return larger !== undefined && siteAt(shares[larger]!).built > 0;
  }

  /** After a jump in time, nobody knows what stood on a place before. */
  jump(): void {
    for (const site of this.sites) site.isTaken = null;
    this.begun.clear();
  }

  /**
   * People finish a site that they have begun, or take it down as they put it up, whatever becomes
   * of the building or of the house that they add to. Otherwise a scaffold would vanish in between.
   */
  private finishing(
    shares: readonly number[],
    turnOf: (row: number) => Turn,
  ): (row: number) => Turn {
    const { begun } = this;
    for (const { rows } of this.sites)
      for (const row of rows)
        if (shares[row]! <= 0 || shares[row]! >= 1) begun.delete(row);
        else if (turnOf(row) === 'comes') begun.add(row);
    return (row) => (begun.has(row) ? 'comes' : turnOf(row));
  }

  /**
   * How much of each row the picture shows, and what stands around the sites. `shares` tells how
   * much of the work on each row is done.
   */
  on(shares: readonly number[], turnNow: (row: number) => Turn): Shown & { covers: Cover[] } {
    const turnOf = this.finishing(shares, turnNow);
    const shown = [...shares];
    const apron = shares.map(() => 1);
    const covers = new Map<number, Cover>();
    const standing = new Set<Site>();
    for (const site of this.sites) {
      const { rows, on } = site;
      rows.forEach((row, i) => {
        if (turnOf(row) === 'goes') return;
        const now = siteAt(shares[row]!);
        shown[row] = now.built;
        apron[row] = Math.min(apron[row]!, now.apron);
        if (on === null) return;
        // Something larger takes the place of what people had added before, behind the same cloth.
        if (this.isReplaced(rows, i, shares)) {
          shown[row] = 0;
          return;
        }
        // The house stays, with all that was added before, and only what is around it makes room.
        for (const other of [on, ...rows.slice(0, i)])
          apron[other] = Math.min(apron[other]!, (1 + reachedOut(shares[row]!)) / 2);
      });
      // What stands behind the cloth of something else has none of its own.
      if (this.tentOf(rows[0]!)[0] !== rows[0]) continue;
      const now =
        on === null ? this.around(site, shares, turnOf) : this.aroundAddition(site, shares, turnOf);
      if (!now) continue;
      standing.add(site);
      const { scaffold, cover, row } = now;
      const over = on ?? row!;
      const other = covers.get(over);
      if (other && scaffold + cover <= other.scaffold + other.cover) continue;
      const at = this.placeOf(site);
      covers.set(over, { at, frame: frameOf(at.variant), scaffold, cover, over, row });
    }
    this.standing = standing;
    return { shown, apron, covers: [...covers.values()] };
  }
}
