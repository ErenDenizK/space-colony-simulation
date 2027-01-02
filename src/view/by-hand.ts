/**
 * How people build each kind of building by hand, in one table: when its scaffold goes up and comes
 * down, when its panels go in, and in which parts it is built.
 *
 * `works.ts` lets people do all of that, and knows no kind of building itself. What is not in the
 * table follows the labor as a whole, see `shown.ts`. See
 * `docs/decisions/0095-one-table-for-all-that-is-built-by-hand.md`.
 */

import type { ColonyState, Site, StructureKind } from '../core/colony/types.ts';
import { clamp } from '../core/math.ts';
import type { Placement } from './settlement.ts';

type Shares = readonly [from: number, to: number];

/** Shares of the labor on a part between which something happens there. */
export interface Stages {
  /** Poles and cloth go up. */
  up: Shares;
  /** Panels go from the pile through the porch into the walls. */
  builtIn: Shares;
  /** From here on, the building stands whole behind its closed cloth. */
  whole: number;
  /**
   * Cloth and poles come down. The last act is due a while before all is done, because somebody has
   * to walk to each of them.
   */
  down: Shares;
}

/** A wall of a part with the porch through which people go in, and where panels are carried. */
export interface PorchAt {
  /** The front, the right, the back, or the left side, from 0 to 3. */
  side: number;
  /** How far to the end of that wall, from -1 to 1. Without it, people look for a good place. */
  toward?: number;
}

/** What stands behind one cloth. People build the parts one after the other. */
export interface Part {
  /** Numbers of the things of a building, in the order in which `unitsOf` lists them. */
  units: readonly number[];
  porch: PorchAt;
}

/** How people build one kind of building. */
export interface HandWork {
  stages: Stages;
  parts: readonly Part[];
  /** Whether the front of its things looks along the street and not at it. */
  isEndways: boolean;
}

/** A house has a scaffold of some forty acts, and seven weeks of labor for them. */
const HOUSE: Stages = { up: [0.06, 0.34], builtIn: [0.35, 0.9], whole: 0.9, down: [0.91, 0.975] };
/** What is larger has more poles, and what takes less labor has less time for them. */
const LARGE: Stages = { up: [0.06, 0.36], builtIn: [0.37, 0.83], whole: 0.83, down: [0.84, 0.965] };
/** Of a tunnel, the scaffold is most of the work that anybody sees. */
const TUNNELS: Stages = {
  up: [0.05, 0.42],
  builtIn: [0.43, 0.66],
  whole: 0.66,
  down: [0.67, 0.95],
};

const inOnePart = (stages: Stages): HandWork => ({
  stages,
  parts: [{ units: [0], porch: { side: 0 } }],
  isEndways: false,
});

/**
 * Two tunnels of a greenhouse stand end to end, so closely that nobody gets between them, and one
 * cloth hangs over both. People begin with the two outer rows. Their panels go in from the free
 * ground between them, and those of the last row at its end.
 */
const GREENHOUSE: HandWork = {
  stages: TUNNELS,
  parts: [
    { units: [0, 1], porch: { side: 2, toward: 0.5 } },
    { units: [4, 5], porch: { side: 0, toward: 0.5 } },
    { units: [2, 3], porch: { side: 1, toward: 0 } },
  ],
  isEndways: true,
};

const BY_HAND: Partial<Record<StructureKind, HandWork>> = {
  house: inOnePart(HOUSE),
  'oxygen-plant': inOnePart(LARGE),
  greenhouse: GREENHOUSE,
  'water-plant': inOnePart(LARGE),
  foundry: inOnePart(LARGE),
  workshop: inOnePart(LARGE),
  'electronics-works': inOnePart(LARGE),
  clinic: inOnePart(LARGE),
  school: inOnePart(LARGE),
  reactor: inOnePart(LARGE),
};

/** How people build a kind by hand, or null where nobody can show that yet. */
export const handWorkOf = (kind: StructureKind): HandWork | null => BY_HAND[kind] ?? null;

/**
 * Whether a building goes up act by act, see `works.ts`: one that the council decided on while
 * people lived in the ship. That stays so until it is done, also after the ship is empty.
 */
export function isByHand({ log, ship }: ColonyState, { kind, decision }: Site): boolean {
  if (!handWorkOf(kind) || !ship || decision === null) return false;
  const day = log[decision]?.day ?? Infinity;
  return ship.aboard > 0 || (ship.days.findLast((one) => one.day <= day)?.aboard ?? 0) > 0;
}

/** The part at which people are, when so much of all the labor is done. */
export const partAt = ({ parts }: HandWork, done: number): number =>
  Math.min(parts.length - 1, Math.floor(done * parts.length + 1e-9));
/** How much of the labor on one part is done by then. */
export const doneOn = ({ parts }: HandWork, part: number, done: number): number =>
  clamp(done * parts.length - part, 0, 1);

/** All that goes up behind one cloth, where people build by hand. */
export interface Tent {
  plot: number;
  work: HandWork;
  /** The number of the part. */
  part: number;
  /** The rows of its things. The cloth hangs around the place of the first one. */
  rows: readonly number[];
}

/** For each row of a plan that people put up by hand, the tent behind which it goes up. */
export function tentsIn(
  placements: readonly Placement[],
  state: ColonyState,
): ReadonlyMap<number, Tent> {
  const sites = new Map<number, Site>();
  for (const site of [...state.structures, ...state.projects])
    if (isByHand(state, site)) sites.set(site.plot, site);
  const things = new Map<number, number[]>();
  if (sites.size > 0)
    placements.forEach(({ kind, plot, on }, row) => {
      if (plot === undefined || on !== undefined || sites.get(plot)?.kind !== kind) return;
      things.set(plot, [...(things.get(plot) ?? []), row]);
    });
  const tents = new Map<number, Tent>();
  for (const [plot, all] of things) {
    const work = handWorkOf(sites.get(plot)!.kind)!;
    work.parts.forEach(({ units }, part) => {
      const rows = units.flatMap((unit) => all[unit] ?? []);
      for (const row of rows) tents.set(row, { plot, work, part, rows });
    });
  }
  return tents;
}

/** How much of its panels is in the walls of a building by then, from 0 to 1. */
export function inWalls(kind: StructureKind, done: number): number {
  const work = handWorkOf(kind) ?? BY_HAND.house!;
  const [from, to] = work.stages.builtIn;
  const all = work.parts.map((_, part) =>
    clamp((doneOn(work, part, done) - from) / (to - from), 0, 1),
  );
  return all.reduce((sum, one) => sum + one, 0) / all.length;
}
