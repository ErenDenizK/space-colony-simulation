/**
 * Where the crates of the stores lie. That they lie in the ground, and where, is a choice of display:
 * the simulation has one store for the whole town.
 *
 * They lie as people stack things: in small yards of paired rows with an aisle between them, turned
 * like the houses beside them, in the open ground of the town. The yards of one kind lie together,
 * and the last ones to be filled, which are the first to be emptied, lie farthest from the heap.
 */

import { RandomStream } from '../../core/random.ts';
import { RAFT_HALF } from '../honeycomb.ts';
import { objectModel } from '../objects/catalog.ts';
import type { Placement, SettlementPlan } from '../settlement.ts';
import { cratesFor, STORES, type Kilograms, type Store } from './stores.ts';

/** A crate, or the place that is left where one has stood. */
export interface CratePlace {
  x: number;
  /** Height of its middle. */
  y: number;
  z: number;
  heading: number;
  /** Meters from the open ground, or the deck, down to its lid. */
  depth: number;
  /** A number from 0 to 1 that is its own. */
  tone: number;
}
export type Yards = Record<Store, CratePlace[]>;

/**
 * Size of a crate in meters: across, up, and along. Dried food and spare parts are bulky: packed for
 * a long time, a tonne of either takes about 2.5 cubic meters (from memory, as ships reckon with 2
 * to 3). A tonne of water takes one, and its tank stands in a cage with a foot.
 */
export const CRATE: Record<Store, readonly [number, number, number]> = {
  food: [1.8, 1.1, 1.25],
  parts: [1.8, 1.1, 1.25],
  water: [1.36, 1.14, 1.16],
};
const STEP = { across: 2.15, along: 1.62, up: 1.14, aisle: 1.5 };
/** Radius of the ground that a yard takes, in meters. */
const YARD = 6.2;
/** Height of one load of crates below a deck, in meters. */
const LOAD = 2.7;
/** Ground between two yards beyond that, in meters. */
const APART = 3;
/** From the ground to the lids of the upper crates, in meters. */
const COVER = 1.1;

interface Spot {
  x: number;
  z: number;
  heading: number;
  /** Height of the surface that people walk on. */
  top: number;
  /** From there to the lids of the upper crates, in meters. */
  cover: number;
  /** Rows of crates in it. */
  rows: number;
}

/** Adds one yard, the crates that go last first. Nobody stacks things in perfect rows. */
function stack(spot: Spot, random: RandomStream, into: CratePlace[], room: number): void {
  const pairs = 2;
  const { rows } = spot;
  const across = Array.from({ length: pairs * 2 }, (_, i) => {
    const wide = pairs * 2 * STEP.across + (pairs - 1) * STEP.aisle;
    return (i + 0.5) * STEP.across + Math.floor(i / 2) * STEP.aisle - wide / 2;
  });
  const slips = across.map(() => random.between(-0.35, 0.35));
  const upper = across.map(() => Math.floor(random.between(0, rows - 1)));
  const [s, c] = [Math.sin(spot.heading), Math.cos(spot.heading)];
  const put = (column: number, row: number, layer: number): void => {
    if (into.length >= room) return;
    const right = across[column]! + random.between(-0.07, 0.07);
    const ahead =
      (row - (rows - 1) / 2) * STEP.along + slips[column]! + random.between(-0.06, 0.06);
    const depth = spot.cover + (1 - layer) * STEP.up;
    into.push({
      x: spot.x + right * c + ahead * s,
      y: spot.top - depth - CRATE.food[1] / 2,
      z: spot.z + ahead * c - right * s,
      heading: spot.heading + random.between(-0.05, 0.05),
      depth,
      tone: random.between(0, 1),
    });
  };
  const below = across.map(() => new Set<number>());
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column < across.length; column += 1) {
      if (row < rows && !random.chance(0.05)) {
        below[column]!.add(row);
        put(column, row, 0);
      }
      // One goes on top once those around it stand.
      if (row > 0 && row - 1 < upper[column]! && below[column]!.has(row - 1) && random.chance(0.8))
        put(column, row - 1, 1);
    }
}

/** What a yard keeps clear of, as circles. */
function obstacles(placements: readonly Placement[]): { x: number; z: number; r: number }[] {
  return placements.flatMap(({ kind, variant, x, z, heading, scale }) => {
    if (kind === 'boulder' || kind === 'rover') return [];
    if (kind === 'spoil-heap')
      return [-50, -20, 10, 40].map((along) => ({
        x: x + Math.sin(heading) * along * scale,
        z: z + Math.cos(heading) * along * scale,
        r: 34 * scale,
      }));
    if (kind === 'stone') return [{ x, z, r: 1 }];
    const { width, depth } = objectModel(kind, variant);
    return [{ x, z, r: Math.hypot(width, depth) * 0.36 * scale }];
  });
}

/** Meters to the right of the line from the heap to the town where the yards of a kind begin. */
const SIDE: Record<Store, number> = { food: -40, parts: 0, water: 40 };
/**
 * Where they begin on the way from the heap to the middle of the town. Closer to the heap, its own
 * edge hides the ground from whoever stands on it, below this angle in radians.
 */
const FIRST = 0.62;
const EDGE = 0.2;
const REACH = { side: 330, back: 60, far: 520, step: 3 };

function onGround(
  { placements, lookout, front }: SettlementPlan,
  most: Kilograms,
  heightAt: (x: number, z: number) => number,
  key: string,
): Yards {
  const random = new RandomStream(key, 'yards');
  const yards: Yards = { food: [], parts: [], water: [] };
  const heading = lookout?.heading ?? front;
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const from = lookout ?? { x: -s * 90, z: -c * 90 };
  const [middle, eye] = lookout
    ? [Math.hypot(lookout.middle.x - from.x, lookout.middle.z - from.z), 20]
    : [90, 0];
  const first = Math.max(FIRST * middle, eye / Math.tan(EDGE) + 15);
  const houses = placements.filter(({ kind }) => kind === 'house');
  const taken = obstacles(placements);
  const spots: { x: number; z: number; far: number; store: Store }[] = [];
  for (let ahead = first - REACH.back; ahead < first + REACH.far; ahead += REACH.step)
    for (let right = -REACH.side; right <= REACH.side; right += REACH.step) {
      const [atRight, atAhead] = [right + random.between(-1, 1), ahead + random.between(-1, 1)];
      const [store, far] = STORES.map(
        (one) =>
          [
            one,
            Math.hypot(atRight - SIDE[one], (atAhead - first) * (atAhead > first ? 1 : 1.8)),
          ] as const,
      ).reduce((best, one) => (one[1] < best[1] ? one : best));
      const [x, z] = [from.x + atRight * c + atAhead * s, from.z + atAhead * c - atRight * s];
      spots.push({ x, z, far, store });
    }
  spots.sort((a, b) => a.far - b.far);
  const wanted = (store: Store): boolean => yards[store].length < cratesFor(most[store]);
  for (const { x, z, store } of spots) {
    if (!STORES.some(wanted)) break;
    if (!wanted(store)) continue;
    if (taken.some((one) => (one.x - x) ** 2 + (one.z - z) ** 2 < (one.r + YARD) ** 2)) continue;
    let turn = heading;
    let near = 42;
    for (const house of houses) {
      const away = Math.hypot(house.x - x, house.z - z);
      if (away >= near) continue;
      near = away;
      turn = house.heading;
    }
    // Of the four ways to turn it like that house, its near end faces the heap.
    turn += Math.round((heading - turn) / (Math.PI / 2)) * (Math.PI / 2);
    stack(
      {
        x,
        z,
        heading: turn + random.between(-0.06, 0.06),
        top: heightAt(x, z),
        cover: COVER + random.between(0, 1.5),
        rows: random.chance(0.4) ? 5 : 6,
      },
      random,
      yards[store],
      cratesFor(most[store]),
    );
    taken.push({ x, z, r: YARD + APART });
  }
  return yards;
}

interface Deck {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** First day on which it is there. */
  from: number;
}

/**
 * Below the decks, each kind has its own side, so all three lie under every deck. The decks of the
 * first day carry two loads, one below the other, because much of what a ship brings lies there
 * before the town has grown.
 */
function underDecks(
  decks: readonly Deck[],
  offsets: Record<Store, readonly [right: number, ahead: number]>,
  cover: number,
  most: Kilograms,
  key: string,
): Yards {
  const random = new RandomStream(key, 'yards');
  const yards: Yards = { food: [], parts: [], water: [] };
  const landed = decks[0]?.from ?? 0;
  const first = decks.filter(({ from }) => from <= landed + 1);
  const loads = [
    ...first.map((deck) => ({ ...deck, below: 0 })),
    ...first.map((deck) => ({ ...deck, below: LOAD })),
    ...decks.slice(first.length).map((deck) => ({ ...deck, below: 0 })),
    ...decks.slice(first.length).map((deck) => ({ ...deck, below: LOAD })),
    ...decks.flatMap((deck) => [2, 3, 4, 5].map((n) => ({ ...deck, below: n * LOAD }))),
  ];
  for (const { x, y, z, heading, below } of loads)
    for (const store of STORES) {
      const [right, ahead] = offsets[store];
      const [s, c] = [Math.sin(heading), Math.cos(heading)];
      const spot: Spot = {
        x: x + right * c + ahead * s,
        z: z + ahead * c - right * s,
        heading: heading + random.between(-0.05, 0.05),
        top: y,
        cover: cover + below + random.between(0, 0.4),
        rows: 4,
      };
      stack(spot, random, yards[store], cratesFor(most[store]));
    }
  return yards;
}

/** Lays out a place for every crate that a town ever has. `most` is that much of each. */
export function layYards(
  plan: SettlementPlan,
  most: Kilograms,
  heightAt: (x: number, z: number) => number,
  key: string,
): Yards {
  if (plan.fleet) {
    const rafts = plan.fleet.rafts
      .filter(({ until }) => until === Infinity)
      .sort((a, b) => a.from - b.from || a.id - b.id)
      .map(({ x, z, from }) => ({ x, y: heightAt(x, z), z, heading: plan.front, from }));
    const out = RAFT_HALF * 0.48;
    return underDecks(
      rafts,
      { food: [-out, out * 0.4], parts: [out, out * 0.4], water: [0, -out * 0.95] },
      2.3,
      most,
      key,
    );
  }
  if (plan.aloft || plan.placements.some(({ kind }) => kind === 'platform')) {
    const decks = plan.placements
      .filter(({ kind, until }) => kind === 'platform' && until === undefined)
      .slice(0, plan.aloft ? -1 : undefined)
      .map(({ x, y, z, heading, from = 0 }) => ({ x, y, z, heading, from: Math.max(from, 0) }))
      .sort((a, b) => a.from - b.from);
    const yards = underDecks(
      decks,
      { food: [-11, 0], parts: [0, 0], water: [11, 0] },
      2.4,
      most,
      key,
    );
    // In the open air, nothing sinks into the dark.
    for (const store of STORES) for (const place of yards[store]) place.depth = 1;
    return yards;
  }
  return onGround(plan, most, heightAt, key);
}
