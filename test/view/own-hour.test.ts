import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buildAirTables } from '../../src/view/air.ts';
import { luxOf } from '../../src/view/lid.ts';
import { createLook } from '../../src/view/look.ts';
import { openingClock, type Place } from '../../src/view/own-hour.ts';
import { starDirection, trueDirection } from '../../src/view/sky.ts';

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
  return { clock, degrees, lux: luxAt(clock), noonLux: luxAt(0.5) };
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

  it('moves in small steps with the dust', () => {
    // Each world has a fifth more of it than the one before, from nearly none to a thick veil.
    const heights = Array.from(
      { length: 36 },
      (_, i) => opens(preset('mars'), { hazeOpticalDepth: 0.0015 * 1.2 ** i })!.degrees,
    );
    for (const [i, height] of heights.entries())
      if (i > 0) expect(Math.abs(height - heights[i - 1]!)).toBeLessThan(2);
  });

  it('is an evening that is never black, on any world whose star moves', () => {
    let counted = 0;
    const heights: number[] = [];
    for (let number = 1; number <= 60; number += 1) {
      const found = opens(generatePlanet(number));
      if (!found) continue;
      counted += 1;
      heights.push(found.degrees);
      expect(found.clock).toBeGreaterThanOrEqual(0.5);
      expect(found.clock).toBeLessThan(0.85);
      // Where no hour gives enough light, it is the brightest one.
      expect(found.lux).toBeGreaterThan(Math.min(100, found.noonLux * 0.98));
    }
    expect(counted).toBeGreaterThan(15);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(8);
  });

  it('is none where the star never moves, or where there is none', () => {
    expect(opens(preset('trappist-1e'))).toBeNull();
    expect(opens(preset('starless'))).toBeNull();
  });
});
