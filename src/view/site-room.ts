/**
 * How much room there is around a building site.
 *
 * A scaffold may only take ground on which nothing ever stands and nobody ever walks. On a raft or a
 * platform it ends before the edge.
 */

import { DECK } from './aloft.ts';
import { outOf } from './deck-layout.ts';
import { passageOf } from './doors.ts';
import { RAFT_HALF } from './honeycomb.ts';
import { bulkOf } from './objects/bulk.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { FARTHEST, GATE_HALF, type Block, type Lot } from './objects/frame.ts';
import type { Placement, SettlementPlan } from './settlement.ts';
import { waysOf } from './ways.ts';

/** Half of the ground that people on foot need, and that rovers need on both lanes, in meters. */
const FEET = GATE_HALF - 0.02;
const ROVERS = 2.75;
/** Half the width of a way that is a track. */
const TRACK = 1;
/** Free ground to keep in front of other things, and before the edge of a deck, in meters. */
const APART = 0.12;
const BEFORE_EDGE = 0.4;
const STEP = 0.2;
const CELL = 0.2;
/** What carries a town, what does not stay where it is, and ropes, which nobody has measured. */
const NOT_BESIDE = new Set<ObjectKind>([
  ...(['raft', 'platform', 'lifting-envelope', 'landing-ship', 'walker', 'rover'] as const),
  ...(['mooring', 'plumb-line', 'hanging'] as const),
]);

interface Lane {
  from: readonly [number, number];
  to: readonly [number, number];
  half: number;
}

/** A lane of the town, with its middle and half of its length. */
interface NearLane extends Lane {
  x: number;
  z: number;
  reach: number;
}

const farFrom = ({ from, to }: Lane, x: number, z: number): number => {
  const [bx, bz] = [to[0] - from[0], to[1] - from[1]];
  const [dx, dz] = [x - from[0], z - from[1]];
  const t = Math.min(1, Math.max(0, (dx * bx + dz * bz) / Math.max(1e-9, bx * bx + bz * bz)));
  return Math.hypot(bx * t - dx, bz * t - dz);
};

/** A map of the ground around a site: which of it is taken. Places are in the space of the site. */
class Taken {
  /** From the middle of the site to the edge of the map, in meters. */
  private readonly reach: number;
  private readonly size: number;
  private readonly cells: Uint8Array;

  constructor(reach: number) {
    this.reach = reach;
    this.size = Math.ceil((2 * reach) / CELL);
    this.cells = new Uint8Array(this.size ** 2);
  }

  has(x: number, z: number): boolean {
    const [i, k] = [Math.floor((x + this.reach) / CELL), Math.floor((z + this.reach) / CELL)];
    if (i < 0 || k < 0 || i >= this.size || k >= this.size) return false;
    return this.cells[k * this.size + i]! > 0;
  }

  /** Takes every place in a square around `x`, `z` for which a test holds. */
  take(x: number, z: number, half: number, isTaken: (x: number, z: number) => boolean): void {
    const from = (value: number): number =>
      Math.max(0, Math.floor((value - half + this.reach) / CELL));
    const to = (value: number): number =>
      Math.min(this.size - 1, Math.floor((value + half + this.reach) / CELL));
    for (let k = from(z); k <= to(z); k += 1)
      for (let i = from(x); i <= to(x); i += 1) {
        const at = k * this.size + i;
        if (this.cells[at]) continue;
        const [midX, midZ] = [(i + 0.5) * CELL - this.reach, (k + 0.5) * CELL - this.reach];
        if (isTaken(midX, midZ)) this.cells[at] = 1;
      }
  }
}

export class SiteRoom {
  private readonly plan: SettlementPlan;
  private readonly height: (x: number, z: number) => number;
  private lanes: readonly NearLane[] | null = null;

  constructor(plan: SettlementPlan, height: (x: number, z: number) => number) {
    this.plan = plan;
    this.height = height;
  }

  /** The ways of a town, and the last steps from there to each door. */
  private allLanes(): readonly NearLane[] {
    const { placements, paths } = this.plan;
    const ways = paths.length > 0 ? waysOf(placements, paths) : [];
    const lanes = [
      ...ways.flatMap(({ points, half }) =>
        points.slice(1).map((to, i): Lane => ({
          ...{ from: points[i]!, to },
          half: half >= TRACK ? ROVERS : FEET,
        })),
      ),
      ...placements.flatMap((p, row): Lane[] => {
        const passage = NOT_BESIDE.has(p.kind) ? null : passageOf(p, row, () => 0);
        if (!passage) return [];
        const [out, sill] = passage.points.map(([x, , z]) => [x, z] as const);
        return [{ from: out!, to: sill!, half: FEET }];
      }),
    ];
    return lanes.map((lane) => {
      const { from, to } = lane;
      return {
        ...lane,
        x: (from[0] + to[0]) / 2,
        z: (from[1] + to[1]) / 2,
        reach: Math.hypot(to[0] - from[0], to[1] - from[1]) / 2 + lane.half,
      };
    });
  }

  /**
   * Everything that a scaffold around some rows has to know. All of them stand on the same spot, and
   * people go on living in the house that something is added to.
   */
  around(rows: readonly number[]): Lot {
    const { placements, fleet } = this.plan;
    const at = placements[rows[0]!]!;
    const [sin, cos] = [Math.sin(at.heading), Math.cos(at.heading)];
    const homes = [...new Set(rows.flatMap((row) => placements[row]!.on ?? []))];
    const own = new Set([...rows, ...homes]);
    const reachOf = ({ kind, variant, scale }: Placement): number => {
      const { width, depth } = objectModel(kind, variant);
      return (Math.hypot(width, depth) / 2) * scale;
    };
    /** Nothing farther away than this from the middle of the site matters for it. */
    const reach = Math.max(...[...own].map((row) => reachOf(placements[row]!))) + FARTHEST + 1;
    const isClose = (x: number, z: number, away: number): boolean =>
      Math.hypot(x - at.x, z - at.z) < away;
    /** A place in the space of the site. */
    const inSite = (x: number, z: number): [number, number] => {
      const [dx, dz] = [x - at.x, z - at.z];
      return [cos * dx - sin * dz, sin * dx + cos * dz];
    };
    const inWorld = (right: number, ahead: number): [number, number] => [
      at.x + cos * right + sin * ahead,
      at.z - sin * right + cos * ahead,
    ];
    const taken = new Taken(reach);
    /** The same without ways, which lead around the ground of every building anyway. */
    const things = new Taken(reach);
    placements.forEach((p, row) => {
      if (own.has(row) || NOT_BESIDE.has(p.kind) || isClose(p.x, p.z, 0.5)) return;
      if (!isClose(p.x, p.z, reach + reachOf(p))) return;
      const bulk = bulkOf(objectModel(p.kind, p.variant));
      const turn = p.heading - at.heading;
      const [s, c] = [Math.sin(turn), Math.cos(turn)];
      const [atRight, atAhead] = inSite(p.x, p.z);
      const half = p.scale / 2 + APART;
      bulk.heights.forEach((height, i) => {
        if (height < 0.1) return;
        const right = (bulk.x + (i % bulk.columns) + 0.5) * p.scale;
        const ahead = (bulk.z + Math.floor(i / bulk.columns) + 0.5) * p.scale;
        const [x, z] = [atRight + c * right + s * ahead, atAhead - s * right + c * ahead];
        const isIn = (toX: number, toZ: number): boolean => {
          const [dx, dz] = [toX - x, toZ - z];
          return Math.abs(c * dx - s * dz) < half && Math.abs(s * dx + c * dz) < half;
        };
        for (const map of [taken, things]) map.take(x, z, half * Math.SQRT2, isIn);
      });
    });
    this.lanes ??= this.allLanes();
    for (const lane of this.lanes) {
      if (!isClose(lane.x, lane.z, reach + lane.reach)) continue;
      const near = { ...lane, from: inSite(...lane.from), to: inSite(...lane.to) };
      const [[ax, az], [bx, bz]] = [near.from, near.to];
      const half = Math.max(Math.abs(ax - bx), Math.abs(az - bz)) / 2 + lane.half;
      taken.take((ax + bx) / 2, (az + bz) / 2, half, (x, z) => farFrom(near, x, z) < lane.half);
    }
    const isOnDeck = this.deckUnder(at);
    const blocks = [...own].map((row): Block => {
      const { kind, variant, scale } = placements[row]!;
      const model = objectModel(kind, variant);
      return {
        ...{ bulk: bulkOf(model), scale },
        half: [model.width / 2, model.depth / 2],
      };
    });
    const isAfloat = Boolean(fleet) || this.isAloft;
    const passages = homes.flatMap((row) => passageOf(placements[row]!, row, () => 0) ?? []);
    /** The ground is even enough that one height tells for a square meter. */
    const levels = new Map<string, number>();
    const levelAt = (right: number, ahead: number): number => {
      const key = `${Math.round(right)} ${Math.round(ahead)}`;
      let level = levels.get(key);
      if (level === undefined)
        levels.set(key, (level = this.height(...inWorld(right, ahead)) - at.y));
      return level;
    };
    return {
      blocks,
      doors: passages.map(({ points, heading }) => {
        const [x, , z] = points.at(-1)!;
        const [right, ahead] = inSite(x, z);
        return { x: right, z: ahead, heading: heading - at.heading };
      }),
      freeFrom: (right, ahead, [outRight, outAhead]) => {
        let free = 0;
        for (let step = STEP; step <= FARTHEST + 1e-6; step += STEP) {
          const [x, z] = [right + step * outRight, ahead + step * outAhead];
          if (taken.has(x, z) || !isOnDeck(...inWorld(x, z))) break;
          free = step;
        }
        return free;
      },
      isTaken: (right, ahead) => things.has(right, ahead),
      levelTo: isAfloat ? () => 0 : levelAt,
      isOnDeck: isAfloat,
    };
  }

  private get isAloft(): boolean {
    return this.plan.placements.some(({ kind }) => kind === 'platform');
  }

  /** Whether a place lies on the same raft or platform as a building. On land, it always does. */
  private deckUnder({ x, z }: Placement): (x: number, z: number) => boolean {
    const { placements, fleet, front } = this.plan;
    const decks = placements.filter(({ kind }) => kind === (fleet ? 'raft' : 'platform'));
    if (decks.length === 0) return () => true;
    const away = (p: Placement): number => Math.hypot(p.x - x, p.z - z);
    const deck = decks.reduce((best, p) => (away(p) < away(best) ? p : best));
    const heading = fleet ? front : deck.heading;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    return (atX, atZ) => {
      const [dx, dz] = [atX - deck.x, atZ - deck.z];
      const [right, ahead] = [cos * dx - sin * dz, sin * dx + cos * dz];
      return fleet
        ? outOf(right, ahead) < RAFT_HALF - BEFORE_EDGE
        : Math.abs(right) < DECK.length / 2 - BEFORE_EDGE &&
            Math.abs(ahead) < DECK.depth / 2 - BEFORE_EDGE;
    };
  }
}
