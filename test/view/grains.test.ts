import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { buildAirTables, skyAbove } from '../../src/view/air.ts';
import { adaptedToDust, closedForGlow, dustyEvening, glowInSky } from '../../src/view/exposure.ts';
import { bentAround, grainMicrometers, hazePhase, lobe } from '../../src/view/grains.ts';
import { createLook } from '../../src/view/look.ts';

const lookOf = (id: string, blueEvenings = true) => {
  const planet = findPreset(id);
  return createLook(planet, derivePlanet(planet.parameters), { blueEvenings });
};
const LOW = 0.07;

describe('light that bends around fine dust', () => {
  it('gives thin air finer grains than thick air', () => {
    const [mars, maren] = ['mars', 'maren'].map((id) =>
      grainMicrometers(derivePlanet(findPreset(id).parameters)),
    );
    expect(mars).toBeGreaterThan(0.5);
    expect(mars).toBeLessThan(2);
    expect(maren).toBeGreaterThan(mars!);
  });

  it('throws blue closer to the star than red, and loses nothing of either', () => {
    const { forward } = bentAround(1, 1);
    expect(forward[2]).toBeGreaterThan(forward[1]);
    expect(forward[1]).toBeGreaterThan(forward[0]);
    for (const g of forward) {
      let sum = 0;
      const steps = 20_000;
      for (let i = 0; i < steps; i += 1)
        sum += lobe(g, -1 + (2 * (i + 0.5)) / steps) * 2 * Math.PI * (2 / steps);
      expect(sum).toBeCloseTo(1, 2);
    }
  });

  it('makes the sky of Mars bluer beside a low star, and redder away from it', () => {
    const [on, off] = [lookOf('mars'), lookOf('mars', false)];
    const blue = (look: typeof on, angle: number): number => {
      const [r, , b] = skyAbove(look, buildAirTables(look), LOW, angle);
      return b / r;
    };
    expect(blue(on, 0.05)).toBeGreaterThan(1.1);
    expect(blue(on, 1)).toBeLessThan(blue(off, 1));
  });

  it('closes the eye, turns it toward blue, and lights faces there', () => {
    const look = lookOf('mars');
    const tables = buildAirTables(look);
    const airs = [{ tables, haze: look.haze }];
    expect(closedForGlow(look, airs, LOW, [1, 1, 1], 10)).toBeLessThan(
      closedForGlow(look, airs, LOW, [1, 1, 1], 1),
    );
    const [warm, , cold] = adaptedToDust(look, tables, LOW, [1, 1, 1]);
    expect(cold).toBeGreaterThan(warm);
    const [red, , blue] = glowInSky(look, tables, LOW);
    expect(blue).toBeGreaterThan(red);
  });

  it.each(['trappist-1e', 'titan'])('leaves %s as it is, which has no such dust', (id) => {
    const look = lookOf(id);
    expect(dustyEvening(look, LOW)).toBe(0);
    if (look.haze.bent) expect(look.haze.bent.share).toBe(0);
  });

  it('is off without its switch', () => {
    const look = lookOf('mars', false);
    expect(look.haze.bent).toBeUndefined();
    expect(dustyEvening(look, LOW)).toBe(0);
    expect(hazePhase(look.haze, 2, 1)).toBeGreaterThan(0);
  });
});
