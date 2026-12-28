/** Which map of shadows a picture draws anew. */

import { describe, expect, it } from 'vitest';
import { Turns } from '../../src/view/turns.ts';

const MAPS = [0, 1, 2] as const;

describe('maps that take turns', () => {
  it('are all out of date in the beginning, and each comes once', () => {
    const turns = new Turns([3, 3, 2]);
    const order: (number | null)[] = [];
    for (let i = 0; i < 4; i += 1) {
      const next = turns.next(MAPS);
      order.push(next);
      if (next !== null) turns.done(next);
    }
    expect(order.at(-1)).toBeNull();
    expect(new Set(order.slice(0, 3))).toEqual(new Set(MAPS));
  });

  it('never starve one of them, however often all are asked for', () => {
    const turns = new Turns([3, 3, 2]);
    const times = [0, 0, 0];
    let longest = 0;
    const waited = [0, 0, 0];
    for (let i = 0; i < 300; i += 1) {
      turns.ask(...MAPS);
      const next = turns.next(MAPS)!;
      turns.done(next);
      times[next]! += 1;
      for (const map of MAPS) waited[map] = map === next ? 0 : waited[map]! + 1;
      longest = Math.max(longest, ...waited);
    }
    expect(longest).toBeLessThanOrEqual(4);
    expect(times[0]).toBeGreaterThan(times[2]!);
  });

  it('leave out what shows what is there', () => {
    const turns = new Turns([1, 1, 1]);
    turns.done(...MAPS);
    expect(turns.next(MAPS)).toBeNull();
    turns.ask(2);
    expect(turns.next([0, 1])).toBeNull();
    expect(turns.next(MAPS)).toBe(2);
  });
});
