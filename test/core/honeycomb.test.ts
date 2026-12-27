import { describe, expect, it } from 'vitest';
import { STRUCTURE_KINDS } from '../../src/core/colony/content.ts';
import {
  SLOTS,
  cellAt,
  freeCell,
  neighbors,
  placeOf,
  rowsOf,
  slotsOf,
} from '../../src/core/colony/honeycomb.ts';

const cells = (count: number): number[] => Array.from({ length: count }, (_, cell) => cell);

/** Rafts with open water on at least one side. */
const rim = (rows: Map<number, number>): number => [...rows.values()].filter((r) => r === 0).length;

describe('the honeycomb of a town at sea', () => {
  it('gives every cell a place of its own, and six neighbors that know it', () => {
    const places = new Set(cells(400).map((cell) => placeOf(cell).join()));
    expect(places.size).toBe(400);
    for (const cell of cells(400)) {
      expect(cellAt(...placeOf(cell))).toBe(cell);
      expect(new Set(neighbors(cell)).size).toBe(6);
      for (const next of neighbors(cell)) expect(neighbors(next)).toContain(cell);
    }
  });

  it('has a smaller share of its rafts in the waves, the more there are', () => {
    expect([1, 7, 19, 37].map((count) => rim(rowsOf(cells(count))))).toEqual([1, 6, 12, 18]);
    expect(rowsOf(cells(37)).get(0)).toBe(3);
  });

  it('lets the open water in where a raft is lost', () => {
    const before = rowsOf(cells(37));
    const after = rowsOf(cells(37).filter((cell) => cell !== 20));
    const behind = neighbors(20).filter((cell) => before.get(cell) === 1);
    expect(behind.length).toBeGreaterThan(0);
    for (const cell of behind) expect(after.get(cell)).toBe(0);
  });

  it('puts the next raft as near to the middle as it can', () => {
    expect(freeCell([])).toBe(0);
    expect(freeCell([0, 1, 2, 4])).toBe(3);
    expect(freeCell(cells(19))).toBe(19);
  });

  it('has room for everything on one raft', () => {
    for (const kind of STRUCTURE_KINDS) {
      expect(slotsOf(kind)).toBeLessThanOrEqual(SLOTS);
      expect(slotsOf(kind) === 0, kind).toBe(kind === 'raft');
    }
  });
});
