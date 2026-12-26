/** Where things lie at the edges of a town at sea, and when. */

import { describe, expect, it } from 'vitest';
import { cellAt, placeOf } from '../../src/core/colony/honeycomb.ts';
import { cornerOf, windAtSea, type RaftLife } from '../../src/view/afloat.ts';
import { barriersOf, keptOnDecks } from '../../src/view/deck-life.ts';
import { PITCH, placeOfCell, RAFT_HALF } from '../../src/view/honeycomb.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { nearestCell } from '../../src/view/riding.ts';

const FRONT = 0.3;
/** One raft each year. */
const town = (count: number): RaftLife[] =>
  Array.from({ length: count }, (_, cell) => ({
    id: cell,
    cell,
    ...placeOfCell(placeOf(cell), FRONT),
    from: cell * 365,
    until: Infinity,
  }));
const RAFTS = town(12);
const isThere = ({ from = 0, until = Infinity }: { from?: number; until?: number }, day: number) =>
  from <= day && day < until;

describe('a breakwater', () => {
  const barriers = barriersOf(RAFTS, FRONT);

  it('lies before the raft that the waves reach first, one at a time', () => {
    const wind = windAtSea(FRONT);
    const reach = ({ x, z }: { x: number; z: number }): number =>
      x * Math.sin(wind) + z * Math.cos(wind);
    let seen = 0;
    for (let day = 0; day < 14 * 365; day += 50) {
      const now = barriers.filter((one) => isThere(one, day));
      if (now.length === 0) continue;
      seen += 1;
      expect(now.length).toBeLessThanOrEqual(2);
      const rafts = RAFTS.filter((raft) => isThere(raft, day));
      for (const one of now) expect(reach(one)).toBeLessThan(Math.min(...rafts.map(reach)));
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('rides in a free cell, where no raft lies meanwhile', () => {
    for (const { cell, x, z, from, until } of barriers) {
      expect(cellAt(...nearestCell(x, z, FRONT))).toBe(cell);
      const met = RAFTS.some(
        (raft) => raft.cell === cell && raft.from < until && raft.until > from,
      );
      expect(met).toBe(false);
    }
  });
});

describe('things at the edge of a raft', () => {
  const corner = cornerOf(RAFTS.map(({ cell }) => cell));
  const fleet = { front: FRONT, corner, rafts: RAFTS, benches: [], marks: [] };
  const things = keptOnDecks([], fleet, () => 0).filter(({ kind }) => kind === 'raft-edge');

  it('stand on a raft that is there', () => {
    expect(things.length).toBeGreaterThan(14);
    for (const { x, z, structure, from = 0 } of things) {
      const raft = RAFTS[structure!]!;
      expect(Math.hypot(x - raft.x, z - raft.z)).toBeGreaterThanOrEqual(RAFT_HALF - 0.001);
      expect(from).toBeGreaterThanOrEqual(raft.from);
    }
  });

  it('leave open water before a ladder and before a line to an anchor', () => {
    const open = things.filter(({ variant }) => variant === 1 || variant === 2);
    expect(open.length).toBeGreaterThan(4);
    for (const { heading, structure, from = 0, until = Infinity } of open) {
      const raft = RAFTS[structure!]!;
      const [ahead, aside] = [
        raft.x + PITCH * Math.sin(heading),
        raft.z + PITCH * Math.cos(heading),
      ];
      const other = RAFTS.find((one) => Math.hypot(one.x - ahead, one.z - aside) < 1);
      if (other) expect(other.until > from && other.from < until).toBe(false);
    }
  });

  it('come in every version that there is', () => {
    const versions = new Set(things.map(({ variant }) => variant));
    expect([...versions].toSorted()).toEqual([0, 1, 2, 3]);
    for (const variant of versions) expect(objectModel('raft-edge', variant)).toBeDefined();
  });
});
