/**
 * What a building site shows.
 *
 * A building is designed to stand, and halfway up it looks torn. So people first put a scaffold
 * around the place and hang cloth on it. What stands behind the cloth changes while nobody can see
 * it. Then the cloth comes down, and the scaffold goes last. Only what is too tall or too light for
 * that goes up in the open.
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
const SCAFFOLD: Phases = [0, 0.36, 0.64, 1];
const CLOTH: Phases = [0.24, 0.47, 0.53, 0.76];
/** At this share, the building takes its place. */
const CHANGES = 0.485;
/** With so much of a building, its walls and roof stand, and only the soil around it is missing. */
const WALLS_STAND = 0.72;

const within = ([up, stands, down, gone]: Phases, share: number): number =>
  clamp(Math.min((share - up) / (stands - up), (gone - share) / (gone - down)), 0, 1);

/** How much of the scaffold, of its cloth, and of the building stands, from 0 to 1. */
export function siteAt(share: number): { scaffold: number; cover: number; built: number } {
  const heaped = clamp((share - CHANGES) / (CLOTH[2] - CHANGES), 0, 1);
  return {
    scaffold: within(SCAFFOLD, share),
    cover: within(CLOTH, share),
    built: share < CHANGES ? 0 : WALLS_STAND + (1 - WALLS_STAND) * heaped,
  };
}

/**
 * Why only a part of a thing stands: it comes, it makes room for the next one, or it goes in
 * another way, such as a wreck that people carry off.
 */
export type Turn = 'comes' | 'makes room' | 'goes';

/** A scaffold with its cloth, as they stand now. */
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
export function isBehind({ at, frame }: Cover, x: number, z: number, half = SHOULDER): boolean {
  const { xs, zs, gates, notches } = frame;
  const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
  const [dx, dz] = [x - at.x, z - at.z];
  const [right, ahead] = [cos * dx - sin * dz, sin * dx + cos * dz];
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

/** Whether a way, as x and z of its corners, leads through a site anywhere but at a gate. */
export function isCrossing(cover: Cover, way: ArrayLike<number>): boolean {
  const { x, z } = cover.at;
  const far = Math.hypot(cover.frame.xs.at(-1)!, cover.frame.zs.at(-1)!) + 2;
  for (let i = 2; i < way.length; i += 2) {
    const [ax, az] = [way[i - 2]!, way[i - 1]!];
    const [bx, bz] = [way[i]! - ax, way[i + 1]! - az];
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
const CLOSED = 0.48;

/** The building sites of a plan. */
export class Sites {
  private readonly sites: readonly Site[];
  private readonly plan: SettlementPlan;
  private readonly room: SiteRoom;

  /** The plan must not change any more. `height` is that of the ground. */
  constructor(plan: SettlementPlan, height: (x: number, z: number) => number) {
    this.plan = plan;
    this.room = new SiteRoom(plan, height);
    const sites = new Map<string, Site>();
    plan.placements.forEach(({ kind, x, z, on }, row) => {
      if (!isCovered(kind)) return;
      const place = `${kind} ${x} ${z} ${on ?? ''}`;
      const site = sites.get(place);
      if (site) site.rows.push(row);
      else sites.set(place, { rows: [row], on: on ?? null, at: null, isTaken: null });
    });
    this.sites = [...sites.values()];
  }

  /**
   * How much of the work may be done on each row, when so much of it should be, and `stands` tells
   * how much is. Two buildings never stand on one place, and nobody adds to a house whose scaffold
   * is still there.
   */
  inTurn(
    wanted: readonly number[],
    stands: (row: number) => number,
    turnOf: (row: number) => Turn,
  ): number[] {
    const next = [...wanted];
    for (const { rows, on } of this.sites) {
      if (on !== null) {
        const isBusy = turnOf(on) === 'comes' && Math.min(stands(on), wanted[on]!) < 1;
        if (isBusy) for (const row of rows) next[row] = 0;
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
    const variant = scaffoldAround(this.room.around(site.rows));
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
    // People carry a wreck off in the open.
    const live = site.rows.filter((row) => turns.get(row) !== 'goes');
    const most = Math.max(0, ...live.map((row) => shares[row]!));
    const isMaking = live.some((row) => turns.get(row) === 'makes room');
    site.isTaken ??= isMaking;
    if (most >= CLOSED) site.isTaken = true;
    const isEmpty = most === 0 && !isMaking;
    if (isEmpty || !live.some((row) => turns.get(row) === 'comes')) site.isTaken = false;
    const row = live.findLast((one) => shares[one]! > 0) ?? live[0];
    if (row === undefined) return null;
    if (!site.isTaken) return { ...siteAt(most), row };
    // The cloth behind which the old walls went stays until the new ones stand.
    const all = live.map((one) => siteAt(Math.max(CLOSED, shares[one]!)));
    return {
      scaffold: Math.min(...all.map((one) => one.scaffold)),
      cover: Math.min(...all.map((one) => one.cover)),
      row,
    };
  }

  /** What stands around the additions to a house, which stays open. */
  private aroundAddition(
    { rows }: Site,
    shares: readonly number[],
    turnOf: (row: number) => Turn,
  ): { scaffold: number; cover: number; row: null } {
    const all = rows.filter((row) => turnOf(row) !== 'goes').map((row) => siteAt(shares[row]!));
    return {
      scaffold: Math.max(0, ...all.map(({ scaffold }) => scaffold)),
      cover: Math.max(0, ...all.map(({ cover }) => cover)),
      row: null,
    };
  }

  /** After a jump in time, nobody knows what stood on a place before. */
  jump(): void {
    for (const site of this.sites) site.isTaken = null;
  }

  /**
   * How much of each row the picture shows, and what stands around the sites. `shares` tells how
   * much of the work on each row is done. No cloth comes between the eye and a house that it is
   * `close` to.
   */
  on(
    shares: readonly number[],
    turnOf: (row: number) => Turn,
    close: number | null,
  ): { shown: number[]; covers: Cover[] } {
    const shown = [...shares];
    const covers = new Map<number, Cover>();
    for (const site of this.sites) {
      const { rows, on } = site;
      const isClose = close !== null && (on === close || rows.includes(close));
      rows.forEach((row, i) => {
        if (turnOf(row) === 'goes') return;
        const { built } = siteAt(shares[row]!);
        shown[row] = isClose ? Math.ceil(built) : built;
        const next = rows[i + 1];
        // Something larger takes the place of what people had added before, behind the same cloth.
        if (on !== null && next !== undefined && siteAt(shares[next]!).built > 0) shown[row] = 0;
      });
      const now =
        on === null ? this.around(site, shares, turnOf) : this.aroundAddition(site, shares, turnOf);
      if (isClose || !now || now.scaffold + now.cover === 0) continue;
      const { scaffold, cover, row } = now;
      const over = on ?? row!;
      const other = covers.get(over);
      if (other && scaffold + cover <= other.scaffold + other.cover) continue;
      const at = this.placeOf(site);
      covers.set(over, { at, frame: frameOf(at.variant), scaffold, cover, over, row });
    }
    return { shown, covers: [...covers.values()] };
  }
}
