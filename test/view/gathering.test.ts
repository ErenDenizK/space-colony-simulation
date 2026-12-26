import { describe, expect, it } from 'vitest';
import { Gathering, halton, shiftsFor } from '../../src/view/gathering.ts';
import { SCALES } from '../../src/view/pace.ts';

describe('shifted samples', () => {
  it('fills the gaps between those before', () => {
    expect([1, 2, 3, 4].map((index) => halton(index, 2))).toEqual([0.5, 0.25, 0.75, 0.125]);
  });

  it.each(SCALES)('looks at every pixel of the canvas often enough at %f', (scale) => {
    expect(shiftsFor(scale) * scale * scale).toBeGreaterThanOrEqual(4);
  });

  it.each(SCALES)('leaves the picture where it is at %f', (scale) => {
    const gathering = new Gathering();
    const count = shiftsFor(scale);
    const sum = [0, 0];
    for (let i = 0; i < count; i += 1) {
      const { x, y } = gathering.shift(scale, false);
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.6);
      sum[0]! += x / count;
      sum[1]! += y / count;
    }
    expect(Math.hypot(...sum)).toBeLessThan(1e-9);
  });

  it('is finished only after a rest', () => {
    const gathering = new Gathering();
    for (let i = 0; i < 100; i += 1) gathering.shift(0.5, false);
    expect(gathering.isUnfinished).toBe(true);
    let pictures = 0;
    for (; gathering.isUnfinished && pictures < 100; pictures += 1) gathering.shift(0.5, true);
    expect(pictures).toBeLessThan(60);
    expect(pictures % shiftsFor(0.5)).toBe(0);
    gathering.shift(0.5, false);
    expect(gathering.isUnfinished).toBe(true);
  });
});
