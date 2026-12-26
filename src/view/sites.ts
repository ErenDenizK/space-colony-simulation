/**
 * What a building site shows.
 *
 * A building is designed to stand, and halfway up it looks torn. So people first put a hall of
 * cloth over the site. What stands below changes while nobody can see it, and then the hall goes
 * away again. Only what is too tall or too light for that goes up in the open.
 */

import { clamp } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { objectModel } from './objects/catalog.ts';
import { tentOver } from './objects/site-tent.ts';
import type { Placement } from './settlement.ts';
import { isCovered } from './unfolding.ts';

/** The hall is closed from the first of these shares of the work until the second one. */
const CLOSED = [0.44, 0.56] as const;
/** At this share, the building takes its place inside. */
const CHANGES = 0.48;
/** With so much of a building, its walls and roof stand, and only the soil around it is missing. */
const WALLS_STAND = 0.72;

/** How far the hall is closed over a site, and how much of the building stands, from 0 to 1. */
export function siteAt(share: number): { cover: number; built: number } {
  const [from, to] = CLOSED;
  const heaped = clamp((share - CHANGES) / (to - CHANGES), 0, 1);
  return {
    cover: clamp(Math.min(share / from, (1 - share) / (1 - to)), 0, 1),
    built: share < CHANGES ? 0 : WALLS_STAND + (1 - WALLS_STAND) * heaped,
  };
}

/**
 * Why only a part of a thing stands: it comes, it makes room for the next one, or it goes in
 * another way, such as a wreck that people carry off.
 */
export type Turn = 'comes' | 'makes room' | 'goes';

/** A hall as it stands now. */
export interface Hall {
  placement: Placement;
  /** How far it is closed, from 0 to 1. */
  cover: number;
  /** The row of the building below it. For what is added to a house, that is the house. */
  over: number;
}

interface Site {
  row: number;
  /** The row whose place it takes, and the one that takes its place. */
  before: Site | null;
  next: Site | null;
  hall: Placement;
  over: number;
  isAddition: boolean;
}

/** The building sites of a plan. */
export class Sites {
  private readonly sites: Site[] = [];

  constructor(placements: readonly Placement[]) {
    const last = new Map<string, Site>();
    placements.forEach((p, row) => {
      const { kind, x, y, z, scale, heading, on } = p;
      if (!isCovered(kind)) return;
      const place = `${kind} ${x} ${z}`;
      const before = last.get(place) ?? null;
      const { variant, isTurned } = tentOver(
        [p, ...(on === undefined ? [] : [placements[on]!])].map((one) =>
          objectModel(one.kind, one.variant),
        ),
      );
      // People go in at one end or at the other.
      const isFlipped = new RandomStream('tent', on ?? row).chance(0.5);
      const turn = (isTurned ? Math.PI / 2 : 0) + (isFlipped ? Math.PI : 0);
      const site: Site = {
        ...{ row, before, next: null, over: on ?? row, isAddition: on !== undefined },
        hall: {
          ...{ kind: 'site-tent', variant, structure: null },
          ...{ x, y, z, scale, heading: heading + turn },
        },
      };
      if (before) before.next = site;
      last.set(place, site);
      this.sites.push(site);
    });
  }

  /**
   * How much of each row the picture shows, and the halls that stand. `shares` tells how much of
   * the work on each row is done. No hall comes between the eye and a house that it is `close` to.
   */
  on(
    shares: readonly number[],
    turnOf: (row: number) => Turn,
    close: number | null,
  ): { shown: number[]; halls: Hall[] } {
    const shown = [...shares];
    const halls = new Map<number, Hall>();
    for (const { row, before, next, hall, over, isAddition } of this.sites) {
      const share = shares[row]!;
      // What people add later takes the place of what they had added before, under the same hall.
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
      const { cover, built } = siteAt(share);
      shown[row] = built;
      // The hall that the old walls went under stays until the new ones stand.
      const waits =
        turn === 'makes room'
          ? share > 0 && share < CLOSED[1]
          : !isAddition &&
            before !== null &&
            turnOf(before.row) === 'makes room' &&
            shares[before.row]! <= 0 &&
            share < CLOSED[1];
      // Work that begins before the last hall has gone uses that one.
      const closed = waits ? 1 : cover;
      if (closed > (halls.get(over)?.cover ?? 0))
        halls.set(over, { placement: hall, cover: closed, over });
    }
    return { shown, halls: [...halls.values()] };
  }
}
