import { describe, expect, it } from 'vitest';
import { Attention, type Noise } from '../../src/sound/attention.ts';
import { BANDS, hitIn } from '../../src/sound/recipes.ts';

const NOISE: Noise = BANDS.map(() => -40);
const STRING = { hertz: 1_800, rate: 1 };

/** Decibels in its best band above which a string stands that is `deep` below the noise by itself. */
function found(deep: number, { meters = 6, speed = 0, seconds = 12, alone = 1 } = {}): number {
  const attention = new Attention();
  for (let step = 0; step <= seconds * 10; step += 1)
    attention.at({ x: (step / 10) * speed, y: 0, z: 0 }, 0.1);
  const share = Math.max(...BANDS.map((band) => hitIn('string', STRING, band)));
  const gain = 10 ** ((-40 - deep - share) / 20);
  attention.take(NOISE, 0.1);
  const played = attention.hit('string', { gain, ...STRING }, meters, alone);
  return 20 * Math.log10(played) + share + 40;
}

describe('an ear that settles', () => {
  it('finds in the noise what two ears would find there', () => {
    expect(found(0)).toBeGreaterThan(8);
    expect(found(15)).toBeGreaterThan(5);
  });

  it('leaves lost what lies deeper, so nothing is made up', () => {
    expect(found(30)).toBeLessThan(-18);
    expect(found(40)).toBeCloseTo(-40, 5);
  });

  it('never jumps when something grows a little louder', () => {
    for (let deep = 45; deep > -25; deep -= 0.5)
      expect(Math.abs(found(deep - 0.5) - found(deep))).toBeLessThan(2);
  });

  it('makes nothing much louder than it would be in a silence', () => {
    const alone = 10 ** (-60 / 20);
    expect(found(10, { alone })).toBeCloseTo(-10, 5);
  });

  it('leaves alone what stands out by itself', () => {
    expect(found(-20)).toBeCloseTo(20, 5);
  });

  it('keeps the order of near and far', () => {
    const levels = [18, 12, 6, 0, -6, -12].map((deep) => found(deep));
    expect(levels).toEqual(levels.toSorted((a, b) => a - b));
  });

  it('finds less on its way, before it has settled, and far from people', () => {
    for (const other of [{ speed: 12 }, { seconds: 0 }, { meters: 80 }])
      expect(found(15, other)).toBeLessThan(found(15) - 10);
  });
});
