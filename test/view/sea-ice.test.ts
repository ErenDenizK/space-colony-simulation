import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { settle } from '../../src/core/planet/neighbors.ts';
import { derivePlanet, type PlanetFacts } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  THIN_ICE,
  crackShare,
  iceMeters,
  seaIce,
  workShare,
  type SeaIce,
} from '../../src/view/sea-ice.ts';
import { ICE, ICE_LOOK } from '../../src/view/shaders/ice.ts';
import { TERRAIN_FRAGMENT } from '../../src/view/shaders/terrain.ts';
import { shaderFunctions } from './glsl.ts';

const factsOf = (planet: string | number): PlanetFacts => {
  const { parameters } = typeof planet === 'number' ? generatePlanet(planet) : findPreset(planet)!;
  return derivePlanet(settle({ ...parameters }));
};

describe('the ice on a frozen sea', () => {
  it('stays thin where currents or a warm sky keep it so, and grows for kilometers elsewhere', () => {
    // A sheet over a sea that is open elsewhere, as on Earth.
    const earth = { ...factsOf('trappist-1e'), heatFromBelow: 0.09, water: 'sea' } as PlanetFacts;
    const polar = { ...earth, site: { ...earth.site, temperatureKelvin: 250 } };
    expect(iceMeters(polar)).toBeGreaterThan(1);
    expect(iceMeters(polar)).toBeLessThan(10);
    // Two worlds that strangers have judged, with no more than the warmth of old rock below the sea.
    for (const world of [11133, 89888, 'starless'] as const) {
      const sheet = seaIce(String(world), factsOf(world), 0);
      expect(sheet.meters, `${world}`).toBeGreaterThan(2000);
      expect(crackShare(sheet)).toBe(0);
      expect(workShare(sheet)).toBe(0);
    }
    expect(crackShare(THIN_ICE)).toBe(1);
    // A tide works at a thick shell as well, but nothing opens it down to the water.
    const kneaded = { ...THIN_ICE, meters: 5000, tideMeters: 5 };
    expect([crackShare(kneaded), workShare(kneaded)]).toEqual([0, 1]);
    // Without air there is no water at the surface at all.
    expect(crackShare({ ...THIN_ICE, airless: 1 })).toBe(0);
  });

  /** What `tearAt` finds on a square of ice, with one sample every so many meters. */
  const tornIn = (sheet: SeaIce, size: number, samples = 90, step = 12) => {
    const { tearAt } = shaderFunctions(`${ICE}${ICE_LOOK}`, ['lotOf', 'tearAt'], {
      uSheet: ['vec2', [0.2, sheet.airless]],
      uShell: ['vec4', [crackShare(sheet), workShare(sheet), ...sheet.place]],
    });
    return Array.from({ length: samples * samples }, (_, i) => {
      const at = [i % samples, Math.floor(i / samples)].map((n, k) => n * step + sheet.place[k]!);
      const torn = { water: 0, gray: 0, wall: 0, hollow: 0, lit: 1, tone: 0, rises: [0, 0] };
      tearAt!(at, [0.8, 0.6], size, 3, step, 0.5, 0, [0.6, 0.3, 0.7], torn);
      return torn;
    });
  };
  const mean = (values: number[]): number =>
    values.reduce((sum, value) => sum + value, 0) / values.length;

  it('shows water only where a crack reaches it, and walls where none does', () => {
    const thin = tornIn(THIN_ICE, 560);
    const thick = tornIn({ ...THIN_ICE, meters: 9000 }, 560);
    const wet = mean(thin.map(({ water, gray }) => Math.max(water, gray)));
    expect(wet).toBeGreaterThan(0.002);
    expect(wet).toBeLessThan(0.1);
    expect(mean(thin.map(({ wall }) => wall))).toBe(0);
    expect(mean(thick.map(({ water, gray }) => water + gray))).toBe(0);
    expect(mean(thick.map(({ wall }) => wall))).toBeGreaterThan(0.0004);
    // A low star leaves a part of each trough in the dark, and never lights anything twice.
    expect(Math.min(...thick.map(({ lit }) => lit))).toBeLessThan(0.8);
    expect(Math.max(...thick.map(({ lit }) => lit))).toBeLessThanOrEqual(1);
    for (const { rises } of [...thin, ...thick])
      expect(Math.hypot(rises[0]!, rises[1]!)).toBeLessThan(1.5);
  });

  it('is torn in other places on each world', () => {
    const facts = factsOf(11133);
    const [one, other] = ['one', 'other'].map((key) =>
      tornIn(seaIce(key, facts, 0), 560, 170, 14).map(({ wall, hollow }) => wall + hollow),
    ) as [number[], number[]];
    const [a, b] = [mean(one), mean(other)];
    const together = mean(one.map((value, i) => (value - a) * (other[i]! - b)));
    const alone = Math.sqrt(
      mean(one.map((value) => (value - a) ** 2)) * mean(other.map((value) => (value - b) ** 2)),
    );
    expect(Math.abs(together / alone)).toBeLessThan(0.15);
  });

  it('is torn along lines that go on, and do not end at once', () => {
    const samples = 160;
    const dark = tornIn({ ...THIN_ICE, meters: 9000 }, 560, samples, 8).map(
      ({ wall, hollow }) => wall + hollow > 0.04,
    );
    // The largest piece that hangs together crosses the whole square.
    const seen = new Set<number>();
    let widest = 0;
    for (let from = 0; from < dark.length; from += 1) {
      if (!dark[from] || seen.has(from)) continue;
      const open = [from];
      seen.add(from);
      let [left, right, top, bottom] = [samples, 0, samples, 0];
      while (open.length > 0) {
        const at = open.pop()!;
        const [x, y] = [at % samples, Math.floor(at / samples)];
        [left, right] = [Math.min(left, x), Math.max(right, x)];
        [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
        for (let dy = -1; dy <= 1; dy += 1)
          for (let dx = -1; dx <= 1; dx += 1) {
            const next = (y + dy) * samples + x + dx;
            if (x + dx < 0 || x + dx >= samples || !dark[next] || seen.has(next)) continue;
            seen.add(next);
            open.push(next);
          }
      }
      widest = Math.max(widest, Math.hypot(right - left, bottom - top));
    }
    expect(widest * 8).toBeGreaterThan(900);
  });

  it('has hollows in bare ice whose rims are worn, and that lean to no side', () => {
    const { hollowsAt } = shaderFunctions(`${TERRAIN_FRAGMENT}`, ['hash3', 'hollowsAt']);
    const slopes = Array.from(
      { length: 8000 },
      (_, i) => hollowsAt!([0.031 * (i % 100) - 40, 0.029 * Math.floor(i / 100) + 7]) as number[],
    );
    for (const k of [0, 1])
      expect(Math.abs(mean(slopes.map((slope) => slope[k]!)))).toBeLessThan(0.02);
    const steep = slopes.map(([x, z]) => Math.hypot(x!, z!));
    expect(Math.max(...steep)).toBeLessThan(0.6);
    // As much as `rough` counts where a pixel hides them.
    expect(mean(steep.map((one) => one * one)) / 2).toBeGreaterThan(0.01);
    expect(mean(steep.map((one) => one * one)) / 2).toBeLessThan(0.04);
    // From one rim to the next, it is 10 to 20 cm, as on Earth.
    const along = Array.from(
      { length: 8000 },
      (_, i) => (hollowsAt!([0.005 * i, 3.1]) as number[])[0]!,
    );
    const rims = along.filter((slope, i) => slope <= 0 && i > 0 && along[i - 1]! > 0).length;
    expect(40 / rims).toBeGreaterThan(0.1);
    expect(40 / rims).toBeLessThan(0.2);
  });
});
