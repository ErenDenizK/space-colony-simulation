import { describe, expect, it } from 'vitest';
import { daySeconds, GoingOn } from '../../src/app/going-on.ts';

const overEquator = (clock: number): number => -Math.cos(2 * Math.PI * clock);
/** From here on, the shade of single clouds blurs, because the star flies. See `flying-star.ts`. */
const FLIES = 0.015;

describe('light that goes on', () => {
  it.each([4, 24, 60, 400, 3000])(
    'passes one day of %i hours, and never flies or jumps',
    (hours) => {
      const light = new GoingOn(0.76, hours, overEquator);
      let [whole, last] = [0, light.clock];
      for (let i = 0; i < daySeconds(hours) * 10; i += 1) {
        const clock = light.advance(0.1);
        const step = (clock - last + 1) % 1;
        expect(step).toBeGreaterThan(0);
        expect(step / 0.1).toBeLessThan(FLIES);
        whole += step;
        last = clock;
      }
      expect(whole).toBeCloseTo(1, 1);
    },
  );

  it('spends more time under a low star than under a high one or in the dark', () => {
    const light = new GoingOn(0.76, 24, overEquator);
    const sines = Array.from({ length: 720 }, () => overEquator(light.advance(1)));
    const share = (from: number, to: number): number =>
      sines.filter((sine) => sine >= from && sine < to).length / sines.length;
    expect(share(-0.3, 0.2)).toBeGreaterThan(0.45);
    expect(share(-1, -0.3)).toBeLessThan(0.15);
  });

  it('shows that one world spins faster than another', () => {
    expect(daySeconds(10)).toBeLessThan(daySeconds(24));
    expect(daySeconds(24)).toBeLessThan(daySeconds(200));
    expect(daySeconds(5000)).toBe(daySeconds(3000));
  });
});
