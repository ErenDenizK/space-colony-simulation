import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buildAirTables } from '../../src/view/air.ts';
import { luxOf } from '../../src/view/lid.ts';
import { createLook } from '../../src/view/look.ts';
import { openingClock, type Place } from '../../src/view/own-hour.ts';
import { eclipseClock, starDirection, trueDirection } from '../../src/view/sky.ts';

const UNKNOWN: Pick<Place, 'watcher' | 'seesGiant'> = { watcher: null, seesGiant: false };

/** The hour of a world, the height of its star then in degrees, and the lux on level ground. */
function opens(planet: Planet, changes: Partial<PlanetParameters> = {}, seen = UNKNOWN) {
  const parameters = { ...planet.parameters, ...changes };
  const facts = derivePlanet(parameters);
  const look = createLook({ ...planet, parameters }, facts);
  const air = buildAirTables(look);
  const clock = openingClock({ parameters, facts, world: { look, air }, ...seen });
  if (clock === null) return null;
  const degrees = (Math.asin(trueDirection(parameters, facts, clock).y) * 180) / Math.PI;
  const luxAt = (at: number): number =>
    luxOf(look, air, starDirection(parameters, facts, at).y, 0, 1);
  return { clock, degrees, lux: luxAt(clock) };
}
const preset = (id: string): Planet => PRESETS.find((one) => one.id === id)!;

describe('the hour at which a world opens', () => {
  it('follows from the air of the same world', () => {
    const mars = preset('mars');
    const clean = opens(mars, { hazeOpticalDepth: 0.02 })!;
    const dusty = opens(mars, { hazeOpticalDepth: 0.6 })!;
    expect(clean.degrees).toBeLessThan(-3);
    expect(dusty.degrees).toBeGreaterThan(2);
    const airless = opens(mars, { pressureBar: 0, hazeOpticalDepth: 0 })!;
    expect(airless.degrees).toBeGreaterThan(0);
  });

  it('has a higher star where less of its light arrives', () => {
    const titan = opens(preset('titan'))!;
    const mars = opens(preset('mars'))!;
    expect(titan.degrees).toBeGreaterThan(mars.degrees + 5);
  });

  it('has a higher star under a closed deck of clouds than in clean air', () => {
    // Half of the sky of Maren is clouds, and more than three quarters of that of the other one.
    expect(opens(preset('maren'))!.degrees).toBeLessThan(0);
    expect(opens(generatePlanet(99248))!.degrees).toBeGreaterThan(5);
  });

  it('moves in small steps with the dust', () => {
    // The first grains make a sky out of nothing, so they count by their share, and later ones by themselves.
    const depths = [0.0015, 0.0022, 0.0033, 0.005, 0.0075, 0.011, 0.016, 0.024, 0.035];
    for (let depth = 0.05; depth < 0.75; depth += 0.05) depths.push(depth);
    const heights = depths.map(
      (hazeOpticalDepth) => opens(preset('mars'), { hazeOpticalDepth })!.degrees,
    );
    for (const [i, height] of heights.entries())
      if (i > 0) expect(Math.abs(height - heights[i - 1]!)).toBeLessThan(2);
  });

  it('is an evening that is never black, on any world whose star moves', () => {
    let counted = 0;
    const heights: number[] = [];
    for (let number = 1; number <= 30; number += 1) {
      const found = opens(generatePlanet(number));
      if (!found) continue;
      counted += 1;
      heights.push(found.degrees);
      expect(found.clock).toBeGreaterThanOrEqual(0.5);
      expect(found.clock).toBeLessThan(0.85);
      expect(found.degrees).toBeLessThan(20);
      // The eye opens for a dim sky, but not for none.
      expect(found.lux).toBeGreaterThan(10);
    }
    expect(counted).toBeGreaterThan(8);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(8);
  });

  it('is an eclipse under a black sky with the giant in the picture, and only there', () => {
    const moon = PRESETS.find(({ parameters }) => {
      const facts = derivePlanet(parameters);
      return !parameters.tidallyLocked && eclipseClock(parameters, facts) !== null;
    })!;
    const eclipse = eclipseClock(moon.parameters, derivePlanet(moon.parameters))!;
    const bare = { pressureBar: 0, hazeOpticalDepth: 0 };
    const sees = { watcher: null, seesGiant: true };
    expect(opens(moon, bare, sees)!.clock).toBeCloseTo(eclipse, 6);
    expect(Math.abs(opens(moon, bare)!.clock - eclipse)).toBeGreaterThan(0.01);
    expect(Math.abs(opens(moon, { pressureBar: 1 }, sees)!.clock - eclipse)).toBeGreaterThan(0.01);
  });

  it('is none where the star never moves, or where there is none', () => {
    expect(opens(preset('trappist-1e'))).toBeNull();
    expect(opens(preset('starless'))).toBeNull();
  });
});
