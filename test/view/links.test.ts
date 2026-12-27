/** Bridges between rafts: which of them breaks, when, and what stands there afterwards. */

import { describe, expect, it } from 'vitest';
import { neighbors, placeOf } from '../../src/core/colony/honeycomb.ts';
import { linksOf, type RaftLife } from '../../src/view/afloat.ts';
import { placeOfCell, wayHome } from '../../src/view/honeycomb.ts';

const FRONT = 0.3;
const TORN = 3;
const SPAN = { from: 5000, until: 5020 };
const CELLS = Array.from({ length: 12 }, (_, cell) => cell);

/** Twelve rafts from the first day. The joint of one of them breaks for twenty days. */
const linksWith = (hurt: number | null): ReturnType<typeof linksOf> =>
  linksOf(
    CELLS.map((cell): RaftLife => ({
      id: cell,
      cell,
      ...placeOfCell(placeOf(cell), FRONT),
      from: 0,
      until: Infinity,
      broken: cell === hurt ? [SPAN] : [],
    })),
    FRONT,
    () => 0,
  );
const placeOfLink = ({ x, z }: { x: number; z: number }): string =>
  `${x.toFixed(2)} ${z.toFixed(2)}`;

describe('a bridge with a broken joint', () => {
  it('never lies between rafts whose joints are whole', () => {
    expect(linksWith(null).some(({ variant }) => variant === TORN)).toBe(false);
  });

  it('lies there as long as the joint is broken, and one that was mended follows it', () => {
    const links = linksWith(5);
    const torn = links.filter(({ variant }) => variant === TORN);
    expect(torn).toHaveLength(1);
    expect(torn[0]).toMatchObject(SPAN);
    const here = links.filter((link) => placeOfLink(link) === placeOfLink(torn[0]!));
    expect(here.map(({ from, until }) => [from, until])).toEqual([
      [0, SPAN.from],
      [SPAN.from, SPAN.until],
      [SPAN.until, Infinity],
    ]);
    expect(here[2]!.variant).toBe(2);
  });

  it('stays torn on a raft that goes down before anybody has mended it', () => {
    const rafts = CELLS.map((cell): RaftLife => ({
      id: cell,
      cell,
      ...placeOfCell(placeOf(cell), FRONT),
      from: 0,
      until: cell === 5 ? SPAN.until : Infinity,
      broken: cell === 5 ? [SPAN] : [],
    }));
    const links = linksOf(rafts, FRONT, () => 0);
    const torn = links.filter(({ variant }) => variant === TORN);
    expect(torn).toHaveLength(1);
    expect(torn[0]!.until).toBeGreaterThan(SPAN.until);
    const here = links.filter((link) => placeOfLink(link) === placeOfLink(torn[0]!));
    expect(Math.max(...here.map(({ until }) => until!))).toBe(torn[0]!.until);
  });

  it('is one between two rafts that lie there on that day', () => {
    const rafts = CELLS.map((cell): RaftLife => ({
      id: cell,
      cell,
      ...placeOfCell(placeOf(cell), FRONT),
      from: 0,
      until: Infinity,
      broken: cell === 5 ? [SPAN] : [],
    }));
    const usual = linksOf(rafts, FRONT, () => 0).find(({ variant }) => variant === TORN)!;
    // Each neighbor comes late once, and the bridge to it can then not be the one that breaks.
    for (const cell of neighbors(5).filter((one) => CELLS.includes(one) && one !== 0)) {
      const late = rafts.map((raft) => (raft.cell === cell ? { ...raft, from: 9000 } : raft));
      const torn = linksOf(late, FRONT, () => 0).filter(({ variant }) => variant === TORN);
      const there = placeOfCell(placeOf(cell), FRONT);
      const here = placeOfCell(placeOf(5), FRONT);
      const between = placeOfLink({ x: (there.x + here.x) / 2, z: (there.z + here.z) / 2 });
      expect(torn.map(placeOfLink)).not.toContain(between);
    }
    expect(usual).toBeDefined();
  });

  it('is never one that people need on their way home', () => {
    const home = wayHome(CELLS);
    const needed = new Set(
      [...home]
        .filter(([cell]) => cell !== 0)
        .map(([cell, side]) => {
          const [a, b] = [cell, neighbors(cell)[side]!].map((one) =>
            placeOfCell(placeOf(one), FRONT),
          );
          return placeOfLink({ x: (a!.x + b!.x) / 2, z: (a!.z + b!.z) / 2 });
        }),
    );
    for (const cell of CELLS)
      for (const link of linksWith(cell))
        if (link.variant === TORN) expect(needed.has(placeOfLink(link))).toBe(false);
  });
});
