import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { buildAirTables } from '../../src/view/air.ts';
import { adaptedToLowStar } from '../../src/view/exposure.ts';
import { createLook, type Rgb } from '../../src/view/look.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

function followed(world: string): (sine: number) => Rgb {
  const planet = planetNamed(world);
  const look = createLook(planet, derivePlanet(planet.parameters));
  const air = buildAirTables(look);
  return (sine) => adaptedToLowStar(look, air, sine);
}
const farFromOne = (seen: Rgb): number => Math.max(...seen.map((c) => Math.abs(c - 1)));

describe('an eye below a low star', () => {
  const [maren, titan] = [followed('maren'), followed('titan')];

  it('takes some of the yellow out of a morning in clear air', () => {
    const [red, green, blue] = maren(0.12);
    expect(blue).toBeGreaterThan(1.1);
    expect(blue).toBeGreaterThan(green);
    expect(red).toBeLessThan(1);
  });

  it('changes nothing at noon, at sunset, and by night', () => {
    for (const sine of [1, 0.5, 0, -0.3]) expect(farFromOne(maren(sine))).toBeLessThan(1e-6);
  });

  it('leaves smog its orange', () => {
    expect(farFromOne(titan(0.12))).toBeLessThan(0.05);
  });

  it('follows without a leap while the star sinks', () => {
    let before = maren(0.5);
    for (let sine = 0.499; sine > -0.1; sine -= 0.001) {
      const now = maren(sine);
      now.forEach((c, i) => expect(Math.abs(c - before[i]!)).toBeLessThan(0.02));
      before = now;
    }
  });
});
