import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { cloudFieldOf } from '../../src/view/clouds.ts';
import { createLook } from '../../src/view/look.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

describe('the weather of a whole planet', () => {
  it('has no tear along the rim of a storm', () => {
    for (const name of ['maren', 'undine', 'r244']) {
      const planet = planetNamed(name);
      const { parameters } = planet;
      const field = cloudFieldOf(createLook(planet, derivePlanet(parameters)), parameters);
      const STEP = 2e-5;
      let steepest = 0;
      for (const longitude of [0.4, 1.7, 3.1, 4.6]) {
        let last = field(-1.2, longitude);
        for (let latitude = -1.2 + STEP; latitude < 1.2; latitude += STEP) {
          const next = field(latitude, longitude);
          steepest = Math.max(steepest, Math.abs(next - last));
          last = next;
        }
      }
      // Where storms squeeze the weather, it rises by 100 per radian, so by 0.002 here. A tear is a
      // step of 0.08, however close two places are.
      expect(steepest, name).toBeLessThan(0.01);
    }
  });

  it('knows for every place where its weather came from, without a jump', () => {
    for (const name of ['maren', 'r244', 'r19']) {
      const planet = planetNamed(name);
      const { parameters } = planet;
      const field = cloudFieldOf(createLook(planet, derivePlanet(parameters)), parameters);
      const steepest = (step: number): number => {
        let most = 0;
        for (const longitude of [0.4, 1.7, 3.1, 4.6]) {
          let last: [number, number, number] = [0, 0, 0];
          field(-1.2, longitude, 0, last);
          for (let latitude = -1.2 + step; latitude < 1.2; latitude += step) {
            const next: [number, number, number] = [0, 0, 0];
            field(latitude, longitude, 0, next);
            most = Math.max(most, Math.hypot(...next.map((v, k) => v - last[k]!)) / step);
            last = next;
          }
        }
        return most;
      };
      // Storms squeeze the weather, up to eight times on r244. A jump would look ten times as steep
      // to somebody who takes steps of a tenth.
      const squeezed = steepest(3e-4);
      expect(squeezed, name).toBeGreaterThan(1.5);
      expect(steepest(3e-5) / squeezed, name).toBeLessThan(1.1);
    }
  });
});
