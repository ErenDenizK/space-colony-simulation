import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { buildAirTables, skyAbove } from '../../src/view/air.ts';
import {
  adaptedToDust,
  adaptedToLowStar,
  closedForGlow,
  dustyEvening,
  glowArriving,
  glowInSky,
} from '../../src/view/exposure.ts';
import { bentAround, dustIn, grainMicrometers, hazePhase, lobe } from '../../src/view/grains.ts';
import { createLook, type Rgb } from '../../src/view/look.ts';
import { hazeIn } from '../../src/view/weather.ts';

const lookOf = (id: string, blueEvenings: boolean | 'arrives' = true) => {
  const planet = /^r\d/.test(id) ? generatePlanet(Number(id.slice(1))) : findPreset(id);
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

  // r123 has a cool star, and its halo is in a picture that Eren loves. The dust of r100 is gray.
  it.each(['mars', 'r123', 'r100', 'r172', 'r308'])(
    'keeps the halo of %s as blue as it was',
    (id) => {
      const [on, off] = [lookOf(id), lookOf(id, false)];
      const blueIn = (look: typeof on): ((angle: number) => number) => {
        const tables = buildAirTables(look);
        const low = adaptedToLowStar(look, tables, 0.087);
        const dust = adaptedToDust(look, tables, 0.087, look.star!.color);
        return (angle) => {
          const seen = skyAbove(look, tables, 0.087, angle).map((c, i) => c * low[i]! * dust[i]!);
          return seen[2]! / seen[0]!;
        };
      };
      const [now, before] = [blueIn(on), blueIn(off)];
      for (const angle of [0.03, 0.06, 0.1])
        expect(now(angle), `${angle}`).toBeGreaterThan(before(angle));
    },
  );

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

  it('leaves the eye alone where dust is nearly nothing, or far less than gas', () => {
    let clean = 0;
    let dusty = 0;
    for (let seed = 1; seed <= 320; seed += 1) {
      const planet = generatePlanet(seed);
      const look = createLook(planet, derivePlanet(planet.parameters), { blueEvenings: true });
      const { haze, gas } = look;
      const dust = dustIn(haze) * haze.extinction[1] * haze.scaleHeight;
      const evening = dustyEvening(look, LOW);
      if (dust < 0.02 || gas.extinction[1] * gas.scaleHeight > 4 * dust) {
        clean += 1;
        expect(evening, `r${seed}`).toBe(0);
      } else if (evening > 0.5) dusty += 1;
    }
    // Both kinds of worlds have to be there, or this says nothing.
    expect(clean).toBeGreaterThan(50);
    expect(dusty).toBeGreaterThan(20);
  });

  it('lets a storm of dust swallow the star, as it does without the switch', () => {
    const [on, off] = [lookOf('mars'), lookOf('mars', false)];
    const above = (look: typeof on, angle: number): number[] => {
      const inStorm = { ...look, haze: hazeIn(look, 4) };
      return skyAbove(inStorm, buildAirTables(inStorm), LOW, angle);
    };
    expect(dustyEvening({ ...on, haze: hazeIn(on, 4) }, LOW)).toBe(0);
    for (const angle of [0.02, 0.1, 0.5])
      above(on, angle).forEach((c, i) => expect(c).toBeCloseTo(above(off, angle)[i]!, 6));
  });

  it('lets a glow arrive on the land only where it is blue, and only if asked', () => {
    const sent = (id: string, blueEvenings: boolean | 'arrives', depth = 0, sine = LOW): Rgb => {
      const look = lookOf(id, blueEvenings);
      const haze = depth > 0 ? hazeIn(look, depth) : look.haze;
      const tables = buildAirTables({ ...look, haze });
      return glowArriving(look, [{ tables, haze }], sine, look.star!.color);
    };
    const [red, , blue] = sent('mars', 'arrives');
    expect(blue).toBeGreaterThan(1.5 * red);
    const nothing = [0, 0, 0];
    expect(sent('mars', true)).toEqual(nothing);
    expect(sent('mars', 'arrives', 4)).toEqual(nothing);
    expect(sent('mars', 'arrives', 0, 0.6)).toEqual(nothing);
    // No air, far more gas than dust, and mist instead of dust.
    for (const id of ['r3', 'r213', 'trappist-1e'])
      expect(sent(id, 'arrives'), id).toEqual(nothing);
  });

  it('is off without its switch', () => {
    const look = lookOf('mars', false);
    expect(look.haze.bent).toBeUndefined();
    expect(dustyEvening(look, LOW)).toBe(0);
    expect(hazePhase(look.haze, 2, 1)).toBeGreaterThan(0);
  });
});
