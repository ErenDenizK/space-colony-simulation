import { describe, expect, it } from 'vitest';
import { outcropAt } from '../../src/view/cover.ts';

const lots = [3.1, 7.4, 1.9] as const;
const places = Array.from({ length: 4000 }, (_, i) => [(i % 63) * 7.3, Math.floor(i / 63) * 5.9]);

describe('rock that looks out of the ground', () => {
  const seen = (share: number): number => {
    const at = outcropAt(lots, share);
    return places.filter(([x, z]) => at(x!, z!) > 0).length / places.length;
  };

  it('covers about the share of the land that it should', () => {
    for (const share of [0.15, 0.3, 0.5]) expect(Math.abs(seen(share) - share)).toBeLessThan(0.12);
  });

  it('grows with that share', () => {
    expect(seen(0.4)).toBeGreaterThan(seen(0.2));
  });
});
