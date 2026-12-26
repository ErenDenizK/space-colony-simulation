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
const SCAFFOLD: Phases = [0, 0.32, 0.68, 1];
const CLOTH: Phases = [0.19, 0.45, 0.55, 0.81];
/** At this share, the building takes its place. */
const CHANGES = 0.48;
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
  const { xs, zs, gates } = frame;
  const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
  const [dx, dz] = [x - at.x, z - at.z];
  const [right, ahead] = [cos * dx - sin * dz, sin * dx + cos * dz];
  if (right < xs[0]! - half || right > xs.at(-1)! + half) return false;
  if (ahead < zs[0]! - half || ahead > zs.at(-1)! + half) return false;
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

/**
 * The buildings that nobody can use while some sites stand. The door of a new building is behind
 * its scaffold, and so are those right in front of it. At sea, the only way to a door may lead past
 * a corner where people build.
 */
export function shutBy(
  covers: readonly Cover[],
  { placements, paths }: Pick<SettlementPlan, 'placements' | 'paths'>,
): Set<number> {
  const shut = new Set(covers.flatMap(({ row }) => (row === null ? [] : [row])));
  if (covers.length === 0) return shut;
  placements.forEach((p, row) => {
    const near = covers.filter(({ at }) => Math.hypot(at.x - p.x, at.z - p.z) < DOORS_WITHIN);
    const step = near.length > 0 && doorstepOf(p);
    if (step && near.some((cover) => isBehind(cover, step.x, step.z))) shut.add(row);
  });
  for (const { placement, points } of paths)
    if (covers.some((cover) => isCrossing(cover, points))) shut.add(placement);
  return shut;
}

interface Site {
  row: number;
  /** The row whose place it takes, and the one that takes its place. */
  before: Site | null;
  next: Site | null;
  /** Known once somebody works there. */
  at: Omit<Placement, 'kind'> | null;
  over: number;
  isAddition: boolean;
}

/** The building sites of a plan. */
export class Sites {
  private readonly sites: Site[] = [];
  private readonly plan: SettlementPlan;
  private readonly room: SiteRoom;

  /** The plan must not change any more. `height` is that of the ground. */
  constructor(plan: SettlementPlan, height: (x: number, z: number) => number) {
    this.plan = plan;
    this.room = new SiteRoom(plan, height);
    const last = new Map<string, Site>();
    plan.placements.forEach(({ kind, x, z, on }, row) => {
      if (!isCovered(kind)) return;
      const place = `${kind} ${x} ${z}`;
      const before = last.get(place) ?? null;
      const site: Site = {
        ...{ row, before, next: null, at: null },
        ...{ over: on ?? row, isAddition: on !== undefined },
      };
      if (before) before.next = site;
      last.set(place, site);
      this.sites.push(site);
    });
  }

  /** The place of the scaffold around a site. It is worked out when people begin there. */
  private placeOf(site: Site): Omit<Placement, 'kind'> {
    if (site.at) return site.at;
    const { row, before } = site;
    const { x, y, z, heading, on } = this.plan.placements[row]!;
    // What goes and what comes in its place are behind the same cloth.
    const rows = [row, ...(before ? [before.row] : [])];
    const variant = scaffoldAround(this.room.around(rows, on));
    site.at = { variant, structure: null, x, y, z, scale: 1, heading };
    return site.at;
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
      const { row, before, next, over, isAddition } = site;
      const share = shares[row]!;
      // What people add later takes the place of what they had added before, behind the same cloth.
      if (isAddition && next && siteAt(shares[next.row]!).built > 0) {
        shown[row] = 0;
        continue;
      }
      const turn = turnOf(row);
      if (turn === 'goes') continue;
      if (over === close) {
        shown[row] = share < CHANGES ? 0 : 1;
        continue;
      }
      const now = siteAt(share);
      shown[row] = now.built;
      // The cloth behind which the old walls went stays until the new ones stand.
      const waits =
        turn === 'makes room'
          ? share > 0 && share < CLOTH[2]
          : !isAddition &&
            before !== null &&
            turnOf(before.row) === 'makes room' &&
            shares[before.row]! <= 0 &&
            share < CLOTH[2];
      const cover = waits ? 1 : now.cover;
      const scaffold = waits ? 1 : now.scaffold;
      // Work that begins before the last scaffold has gone uses that one.
      const other = covers.get(over);
      if (scaffold + cover <= (other ? other.scaffold + other.cover : 0)) continue;
      const at = this.placeOf(turn === 'makes room' && next ? next : site);
      covers.set(over, {
        ...{ at, frame: frameOf(at.variant) },
        ...{ scaffold, cover, over, row: isAddition ? null : row },
      });
    }
    return { shown, covers: [...covers.values()] };
  }
}
