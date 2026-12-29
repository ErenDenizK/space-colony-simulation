/**
 * Where the ship lies that brought everyone.
 *
 * It is the only iron on a world without land, so people cut it up year by year and keep what is
 * left where the waves are smallest: behind the town, along its edge. When a new raft needs that
 * place, they haul it on.
 */

import { neighbors, placeOf } from '../core/colony/honeycomb.ts';
import { smoothstep } from '../core/math.ts';
import { isAfloat, windAtSea, type RaftLife } from './afloat.ts';
import { placeOfCell, RAFT_HALF } from './honeycomb.ts';
import { HULL, HULL_SLICES } from './objects/rafts.ts';
import type { Placement } from './settlement.ts';

/** Where the ship lies, with its left side toward the town. */
export interface Berth {
  x: number;
  z: number;
  heading: number;
}

/** A berth, and the day from which the ship lies there. */
type Mooring = Berth & { day: number };

/** The ship keeps this much water between itself and the rafts, in meters. */
const BERTH_GAP = 2.6;
/** Days before a new raft arrives in which people haul the ship out of its way. */
const HAUL_DAYS = 90;

/** How far a place is from the edge of a raft, in meters. Below 0, it lies on it. */
function offRaft(raft: RaftLife, front: number, x: number, z: number): number {
  let out = -Infinity;
  for (let side = 0; side < 6; side += 1) {
    const angle = front + (side * Math.PI) / 3;
    const along = (x - raft.x) * Math.sin(angle) + (z - raft.z) * Math.cos(angle);
    out = Math.max(out, along - RAFT_HALF);
  }
  return out;
}

/** The place beside these rafts that lies most in their lee. */
export function berthBeside(rafts: readonly RaftLife[], front: number): Berth | null {
  const wind = windAtSea(front);
  const [s, c] = [Math.sin(wind), Math.cos(wind)];
  const taken = new Set(rafts.map(({ cell }) => cell));
  let best: { cell: number; score: number } | null = null;
  for (const raft of rafts)
    for (const cell of neighbors(raft.cell)) {
      if (taken.has(cell)) continue;
      const { x, z } = placeOfCell(placeOf(cell), front);
      const score = x * s + z * c - 0.75 * Math.abs(x * c - z * s);
      if (!best || score > best.score + 1e-6) best = { cell, score };
    }
  if (!best) return null;
  const beside = neighbors(best.cell);
  const { x, z } = placeOfCell(placeOf(best.cell), front);
  let [inX, inZ] = [0, 0];
  for (const raft of rafts) {
    if (!beside.includes(raft.cell)) continue;
    inX += raft.x - x;
    inZ += raft.z - z;
  }
  const long = Math.hypot(inX, inZ);
  const [toX, toZ] = long > 1 ? [inX / long, inZ / long] : [-s, -c];
  const heading = Math.atan2(toZ, -toX);
  const [bowX, bowZ] = [Math.sin(heading), Math.cos(heading)];
  const isFree = (nearer: number): boolean =>
    [-1, -0.5, 0, 0.5, 1].every((share) =>
      rafts.every(
        (raft) =>
          offRaft(
            raft,
            front,
            x + toX * nearer + (bowX * share * HULL.length) / 2,
            z + toZ * nearer + (bowZ * share * HULL.length) / 2,
          ) >
          HULL.radius + BERTH_GAP,
      ),
    );
  let nearer = 0;
  while (nearer < 23 && isFree(nearer + 0.5)) nearer += 0.5;
  return { x: x + toX * nearer, z: z + toZ * nearer, heading };
}

/** The ship over the years. */
export class Moorings {
  private readonly all: Mooring[] = [];

  constructor(rafts: readonly RaftLife[], front: number) {
    const days = [...new Set(rafts.flatMap(({ from, until }) => [Math.max(0, from), until]))]
      .filter((day) => day < Infinity)
      .sort((a, b) => a - b);
    for (const day of days) {
      const there = rafts.filter((raft) => isAfloat(raft, day));
      const berth = berthBeside(there, front);
      const last = this.all.at(-1);
      if (!berth || (last && Math.hypot(last.x - berth.x, last.z - berth.z) < 1)) continue;
      this.all.push({ day, ...berth });
    }
  }

  /** Where the ship lies on a day, or null if there is no town. */
  on(day: number): Berth | null {
    const next = this.all.findIndex((mooring) => mooring.day > day);
    const now = this.all.at(next < 0 ? -1 : Math.max(next - 1, 0));
    if (!now) return null;
    const after = next > 0 ? this.all[next]! : now;
    const share = after === now ? 0 : smoothstep(after.day - HAUL_DAYS, after.day, day);
    const turn = after.heading - now.heading;
    return {
      x: now.x + (after.x - now.x) * share,
      z: now.z + (after.z - now.z) * share,
      heading: now.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * share,
    };
  }
}

/** What is left of the ship at its berth, where `left` is the share of its metal from 1 to 0. */
export function shipAt(berth: Berth | null, left: number, y: number): Placement | null {
  const slices = Math.min(HULL_SLICES, Math.ceil(left * HULL_SLICES - 1e-6));
  if (!berth || slices < 1) return null;
  return { kind: 'ship-hull', variant: slices, structure: null, ...berth, y, scale: 1 };
}
