/** Where things lie at the edges of a town at sea, and when. */

import { describe, expect, it } from 'vitest';
import { placeOf } from '../../src/core/colony/honeycomb.ts';
import { cornerOf, type RaftLife } from '../../src/view/afloat.ts';
import { keptOnDecks } from '../../src/view/deck-life.ts';
import { PITCH, placeOfCell, RAFT_HALF } from '../../src/view/honeycomb.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';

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

  it('leave open water before a ladder', () => {
    const open = things.filter(({ variant }) => variant === 1);
    expect(open.length).toBeGreaterThan(2);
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
    expect([...versions].toSorted()).toEqual([0, 1, 3]);
    for (const variant of versions) expect(objectModel('raft-edge', variant)).toBeDefined();
  });
});
