import { describe, expect, it } from 'vitest';
import type { ObjectKind } from '../../src/view/objects/catalog.ts';
import type { Frame } from '../../src/view/objects/frame.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { afterActs } from '../../src/view/objects/raising.ts';
import { actsIn, awayFromLine, wallsOf } from './eye.ts';
import { Ledger } from './ledger.ts';
import { Solid } from './solids.ts';
import { stretchesFor } from './stretches.ts';
import { hasMoved, matched, unheld } from './things.ts';

const at = (kind: ObjectKind, x: number, more: Partial<Placement> = {}): Placement => ({
  ...{ kind, variant: 0, structure: null, x, y: 0, z: 0, heading: 0, scale: 1 },
  ...more,
});

describe('who moves a thing', () => {
  it('is somebody beside it, or somebody who has hold of what carries it', () => {
    const wagon = at('gear-wagon', 0);
    const rake = at('rake', 0, { y: 0.6 });
    expect(unheld([wagon, rake], [at('walker', 1.4)])).toEqual([]);
    expect(unheld([wagon, rake], [at('walker', 6)])).toEqual([wagon, rake]);
    // A rake that is far from the wagon does not ride on it.
    const lost = at('rake', 12);
    expect(unheld([wagon, lost], [at('walker', 1.4)])).toEqual([lost]);
  });

  it('is nobody far below it', () => {
    const bar = at('fork-part', 0, { y: 4 });
    expect(unheld([bar], [at('walker', 0)])).toEqual([bar]);
  });

  it('is asked only for what has changed', () => {
    const cart = at('cart', 0);
    expect(hasMoved(cart, { ...cart })).toBe(false);
    expect(hasMoved(cart, { ...cart, x: 0.05 })).toBe(true);
    expect(hasMoved(cart, { ...cart, heading: 2 * Math.PI })).toBe(false);
    expect(hasMoved(at('porch', 0, { built: 0.4 }), at('porch', 0, { built: 0.5 }))).toBe(true);
  });
});

describe('things of two pictures', () => {
  it('belong together by the shortest way, and what is left has come or gone', () => {
    const [a, b] = [at('cart', 0), at('cart', 5)];
    const now = [at('cart', 5.1), at('cart', 0.1), at('rake', 3)];
    const { pairs, come, gone } = matched([a, b], now);
    expect(pairs.map(({ old, now: one }) => [old.x, one.x]).sort()).toEqual([
      [0, 0.1],
      [5, 5.1],
    ]);
    expect(come).toEqual([now[2]]);
    expect(gone).toEqual([]);
  });

  it('are the same with another load on them', () => {
    const { pairs, come, gone } = matched(
      [at('gear-sticks', 0, { variant: 72 })],
      [at('gear-sticks', 0.1, { variant: 70 })],
    );
    expect([pairs.length, come.length, gone.length]).toEqual([1, 0, 0]);
  });
});

/** The four walls of a box without a floor, 4 m wide and deep, between two heights. */
function walls(low: number, high: number): Solid {
  const corners: number[] = [];
  const index: number[] = [];
  const round = [
    [-2, -2],
    [2, -2],
    [2, 2],
    [-2, 2],
  ] as const;
  round.forEach(([x, z], i) => {
    const [nextX, nextZ] = round[(i + 1) % 4]!;
    const first = corners.length / 3;
    corners.push(x, low, z, nextX, low, nextZ, nextX, high, nextZ, x, high, z);
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  return new Solid(corners, index);
}

describe('what a thing fills', () => {
  it('stops whoever is in a wall or behind all walls, and nobody beside them', () => {
    const house = walls(0, 3);
    expect(house.stops(2, 0, 0)).toBe(true);
    expect(house.stops(0, 0, 0)).toBe(true);
    expect(house.stops(2.5, 0, 0)).toBe(false);
    expect(house.stops(40, 0, 0)).toBe(false);
  });

  it('lets people pass below what is higher than they are', () => {
    const belly = walls(3, 6);
    expect(belly.stops(2, 0, 0)).toBe(false);
    expect(belly.stops(0, 0, 0)).toBe(false);
    expect(belly.stops(2, 0, 3)).toBe(true);
    expect(belly.isBetween(2, 0, 0.3, 2.5)).toBe(false);
    expect(belly.isBetween(2, 0, 0.3, 3.5)).toBe(true);
  });
});

describe('the walls of a scaffold', () => {
  const frame: Frame = {
    ...{ xs: [-2, 0, 2], zs: [-1, 1], heights: [3, 3, 3, 3, 3, 3], gates: [], notches: [] },
    ...{ room: [], buried: 0.3, loose: [] },
  };
  it('have no places in a gate or at a corner that is left out', () => {
    const all = wallsOf(frame, 0.5);
    expect(all).toHaveLength(24);
    expect(wallsOf({ ...frame, gates: [{ side: 0, field: 1 }] }, 0.5)).toHaveLength(20);
    const notched = { isRight: true, isFront: true, column: 1, row: 0 };
    const left = wallsOf({ ...frame, notches: [notched] }, 0.5);
    expect(left.some(([x, z]) => x > 0 && z > -1)).toBe(false);
  });

  it('go up act by act', () => {
    expect(actsIn(0, 20)).toBe(0);
    expect(actsIn(afterActs(7, 20), 20)).toBe(7);
    expect(actsIn(1, 20)).toBe(20);
  });
});

describe('when to look', () => {
  const how = { from: 0, until: 10, every: 4, seconds: 60, perDay: 600 };
  it('is now and then, and right before something is due', () => {
    const all = stretchesFor([{ day: 6, why: 'begins' }], how);
    expect(all.map(({ from }) => Number(from.toFixed(2)))).toEqual([0, 4, 5.98, 8]);
    for (const { from, until } of all) expect(until - from).toBeCloseTo(0.1);
  });

  it('is one longer stretch where two of them meet, and never outside', () => {
    const dues = [
      { day: 4.05, why: 'cloth closes' },
      { day: 9.99, why: 'done' },
      { day: 30, why: 'never seen' },
    ];
    const all = stretchesFor(dues, how);
    expect(all.map(({ why }) => why)).toEqual([
      ['now and then'],
      ['now and then', 'cloth closes'],
      ['now and then'],
      ['done'],
    ]);
    expect(all[1]!.until).toBeCloseTo(4.13);
    expect(all.at(-1)!.until).toBe(10);
  });
});

describe('the list of faults', () => {
  it('counts what goes on as one case, and what begins again as another', () => {
    const ledger = new Ledger();
    const fault = { sort: 'pops', what: 'cart jumps', where: 'yard' } as const;
    ledger.note({ ...fault, size: 1 }, 3, 2, 100);
    ledger.note({ ...fault, size: 2 }, 4, 2, 101);
    ledger.note({ ...fault, size: 1 }, 5, 2, 160);
    ledger.note({ ...fault, where: 'ship', size: 1 }, 5, 2, 160);
    const [first, second] = ledger.all();
    expect(first).toMatchObject({ pictures: 3, cases: 2, size: 2, first: 3, from: 2 });
    expect(second).toMatchObject({ pictures: 1, cases: 1 });
  });
});

it('knows how far a place is from a way with corners', () => {
  const way = [
    [0, 0],
    [4, 0],
    [4, 4],
  ] as const;
  expect(awayFromLine(way, 2, 1)).toBeCloseTo(1);
  expect(awayFromLine(way, 5, 6)).toBeCloseTo(Math.hypot(1, 2));
});
