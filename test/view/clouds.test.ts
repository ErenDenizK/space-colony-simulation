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
});
