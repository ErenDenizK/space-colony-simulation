/**
 * What a building site shows.
 *
 * A building is designed to stand, and halfway up it looks torn. So people first put a scaffold
 * around the place and hang cloth on it. What stands behind the cloth changes while nobody can see
 * it. Then the cloth comes down, and the scaffold goes last. Only what is too tall or too light for
 * that goes up in the open.
 */

import { clamp } from '../core/math.ts';
import { bulkOf } from './objects/bulk.ts';
import { objectModel } from './objects/catalog.ts';
import { scaffoldAround } from './objects/scaffold.ts';
import type { Placement } from './settlement.ts';
import { isCovered } from './unfolding.ts';

/** Shares of the work at which something begins to go up, stands, begins to go down, and is gone. */
type Phases = readonly [up: number, stands: number, down: number, gone: number];
const SCAFFOLD: Phases = [0, 0.36, 0.64, 1];
const CLOTH: Phases = [0.08, 0.44, 0.56, 0.92];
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
  /** Where they are. Both have the same number. */
  at: Omit<Placement, 'kind'>;
  /** How much of each stands, from 0 to 1. */
  scaffold: number;
  cover: number;
  /** The row of the building behind it. For what is added to a house, that is the house. */
  over: number;
}

interface Site {
  row: number;
  /** The row whose place it takes, and the one that takes its place. */
  before: Site | null;
  next: Site | null;
  at: Omit<Placement, 'kind'>;
  over: number;
  isAddition: boolean;
}

/** The building sites of a plan. */
export class Sites {
  private readonly sites: Site[] = [];

  constructor(placements: readonly Placement[]) {
    const last = new Map<string, Site>();
    const bulkAt = (row: number): ReturnType<typeof bulkOf> => {
      const { kind, variant } = placements[row]!;
      return bulkOf(objectModel(kind, variant));
    };
    placements.forEach(({ kind, x, y, z, scale, heading, on }, row) => {
      if (!isCovered(kind)) return;
      const place = `${kind} ${x} ${z}`;
      const before = last.get(place) ?? null;
      // What goes and what comes in its place are behind the same cloth.
      const variant = scaffoldAround(
        [row, ...(before ? [before.row] : [])].map(bulkAt),
        on === undefined ? [] : [bulkAt(on)],
      );
      const site: Site = {
        ...{ row, before, next: null, over: on ?? row, isAddition: on !== undefined },
        at: { variant, structure: null, x, y, z, scale, heading },
      };
      if (before) before.next = site;
      last.set(place, site);
      this.sites.push(site);
    });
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
    for (const { row, before, next, at, over, isAddition } of this.sites) {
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
      if (scaffold + cover > (other ? other.scaffold + other.cover : 0))
        covers.set(over, {
          ...{ at: turn === 'makes room' && next ? next.at : at },
          ...{ scaffold, cover, over },
        });
    }
    return { shown, covers: [...covers.values()] };
  }
}
