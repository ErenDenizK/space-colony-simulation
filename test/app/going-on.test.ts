import { describe, expect, it } from 'vitest';
import { daySeconds, GoingOn } from '../../src/app/going-on.ts';

const overEquator = (clock: number): number => -Math.cos(2 * Math.PI * clock);
/** From here on, the shade of single clouds blurs, because the star flies. See `flying-star.ts`. */
const FLIES = 0.015;

const OPENS = 0.515 + 0.25;
const goingOn = (dayHours: number, more = {}): GoingOn =>
  new GoingOn(OPENS, { dayHours, sineAt: overEquator, opens: OPENS, ...more });

describe('light that goes on', () => {
  it.each([4, 24, 60, 400, 3000])(
    'passes one day of %i hours, and never flies or jumps',
    (hours) => {
      const light = goingOn(hours);
      let [whole, last] = [0, light.clock];
      for (let i = 0; i < light.seconds * 10; i += 1) {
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
    const light = goingOn(24);
    const sines = Array.from({ length: 720 }, () => overEquator(light.advance(1)));
    const share = (from: number, to: number): number =>
      sines.filter((sine) => sine >= from && sine < to).length / sines.length;
    expect(share(-0.3, 0.2)).toBeGreaterThan(0.45);
    expect(share(-1, -0.3)).toBeLessThan(0.15);
  });

  it('lingers where the world has opened, on any world', () => {
    for (const hours of [4, 24, 400]) {
      const light = goingOn(hours);
      for (let i = 0; i < 300; i += 1) light.advance(0.1);
      // Half a minute later, the star has sunk by less than two degrees.
      expect((light.clock - OPENS) * 360).toBeLessThan(2);
      expect(light.clock).toBeGreaterThan(OPENS);
    }
  });

  it('stays in an eclipse for a minute', () => {
    const covered = 0.025;
    const light = goingOn(10, { covered });
    for (let i = 0; i < 400; i += 1) light.advance(0.1);
    expect(light.clock - OPENS).toBeLessThan(covered);
  });

  it('shows that one world spins faster than another', () => {
    expect(daySeconds(10)).toBeLessThan(daySeconds(24));
    expect(daySeconds(24)).toBeLessThan(daySeconds(200));
    expect(daySeconds(5000)).toBe(daySeconds(3000));
  });
});
