import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  arrivesAfter,
  buriedUnder,
  DUST_KINDS,
  FRONT_TEXELS,
  frontDepthOver,
  frontLawOf,
  frontOn,
  leavesAfter,
  noseOf,
  numbersOf,
  risenOf,
  sparkOn,
  texelsOf,
  type DustKind,
  type FrontLaw,
} from '../../src/view/dust-front.ts';
import { createLook } from '../../src/view/look.ts';
import type { StormRecord } from '../../src/view/weather.ts';

function lawOn(planet: Planet, kind: DustKind = 'wall'): FrontLaw | null {
  const facts = derivePlanet(planet.parameters);
  const footing = deriveFooting(planet.parameters, facts);
  return frontLawOf(createLook(planet, facts), facts, { footing, wind: 0.5 }, kind);
}
const mars = findPreset('mars');
const lawOfMars = lawOn(mars)!;
/** A record that only knows when its storms began. */
const recordOf = (...days: number[]): StormRecord => ({
  environment: {
    storms: days.map((startDay) => ({
      ...{ event: 0, startDay, endDay: startDay + 40, opticalDepth: 4, force: 0, strength: 1 },
    })),
  } as unknown as StormRecord['environment'],
});

describe('the front of a storm of dust', () => {
  it('stands only where wind finds loose, dry ground under air', () => {
    expect(lawOfMars).not.toBeNull();
    for (const id of ['maren', 'undine', 'trappist-1e', 'venus'])
      expect(lawOn(findPreset(id)), id).toBeNull();
    const { parameters } = mars;
    const bare = { ...mars, parameters: { ...parameters, pressureBar: 1e-7 } };
    expect(lawOn(bare)).toBeNull();
    const still = { ...mars, parameters: { ...parameters, windMetersPerSecond: 0.5 } };
    expect(lawOn(still)).toBeNull();
  });

  it('is higher where the wind is stronger, and lower where things weigh more', () => {
    const at = (change: Partial<Planet['parameters']>): number =>
      lawOn({ ...mars, parameters: { ...mars.parameters, ...change } })!.real.height;
    const { windMetersPerSecond, massEarth } = mars.parameters;
    const usual = at({});
    expect(at({ windMetersPerSecond: windMetersPerSecond * 1.2 })).toBeGreaterThan(usual);
    expect(at({ massEarth: massEarth * 1.3 })).toBeLessThan(usual);
  });

  it('has plain numbers on every world that has one', () => {
    let found = 0;
    for (let seed = 1; seed <= 60; seed += 1)
      for (const kind of DUST_KINDS) {
        const law = lawOn(generatePlanet(seed), kind);
        if (!law) continue;
        found += 1;
        const { height, length, sight, metersPerHour, extinction, tint } = law;
        for (const one of [height, length, sight, metersPerHour, extinction, ...tint]) {
          expect(Number.isFinite(one)).toBe(true);
          expect(one).toBeGreaterThan(0);
        }
        for (const one of tint) expect(one).toBeLessThanOrEqual(1);
      }
    expect(found).toBeGreaterThan(10);
  });

  it('sets out with the storm of the record, comes over hours, and leaves', () => {
    const on = (day: number): ReturnType<typeof frontOn> =>
      frontOn(lawOfMars, recordOf(100), day, 4);
    expect(on(99.99)).toBeNull();
    const first = on(100)!;
    expect(risenOf(first)).toBe(0);
    expect(noseOf(first)).toBeLessThan(-lawOfMars.sight);
    const there = on(100 + arrivesAfter(lawOfMars) / 24)!;
    expect(noseOf(there)).toBeCloseTo(0, 6);
    expect(risenOf(there)).toBe(1);
    expect(arrivesAfter(lawOfMars)).toBeGreaterThan(1);
    expect(on(100.01 + (arrivesAfter(lawOfMars) + leavesAfter(lawOfMars)) / 24)).toBeNull();
  });

  it('never jumps, neither in height nor in the dust over the town', () => {
    for (const kind of DUST_KINDS) {
      const law = lawOn(mars, kind)!;
      const [from, to] = [-arrivesAfter(law), leavesAfter(law)];
      const step = 1 / 120;
      const at = (hours: number): [number, number] => {
        const moment = { law, hours, strength: 1 };
        return [risenOf(moment), frontDepthOver(moment)];
      };
      let last = at(from);
      expect(last).toEqual([0, 0]);
      for (let hours = from; hours <= to + step; hours += step) {
        const now = at(hours);
        expect(Math.abs(now[0] - last[0])).toBeLessThan(0.05);
        expect(Math.abs(now[1] - last[1])).toBeLessThan(kind === 'river' ? 0.11 : 1);
        last = now;
      }
      expect(last).toEqual([0, 0]);
    }
  });

  it('tells the ground nothing while none is there, and else only numbers that fit into halves', () => {
    expect(texelsOf(null)).toEqual(new Array(FRONT_TEXELS).fill(0));
    const before = { law: lawOfMars, hours: -arrivesAfter(lawOfMars), strength: 1 };
    expect(texelsOf(numbersOf(before))[0]).toBe(0);
    for (const kind of DUST_KINDS) {
      const law = lawOn(mars, kind)!;
      for (let hours = -arrivesAfter(law); hours <= leavesAfter(law); hours += 0.05) {
        const told = texelsOf(numbersOf({ law, hours, strength: 1 }));
        expect(told).toHaveLength(FRONT_TEXELS);
        for (const one of told) expect(Math.abs(one)).toBeLessThan(65_000);
      }
    }
  });

  it('buries a town wholly in its middle, whatever the strength of the storm', () => {
    let found = 0;
    for (const planet of [mars, ...[9, 11, 20, 84, 322].map(generatePlanet)])
      for (const kind of DUST_KINDS) {
        const law = lawOn(planet, kind);
        if (!law) continue;
        found += 1;
        const hours = (0.5 * law.length) / law.metersPerHour;
        for (const strength of [0.4, 0.86, 1, 2])
          expect(buriedUnder({ law, hours, strength }), `${kind} ${strength}`).toBeCloseTo(1, 1);
        expect(buriedUnder({ law, hours: -arrivesAfter(law), strength: 1 })).toBe(0);
        expect(buriedUnder({ law, hours: -0.9 * arrivesAfter(law), strength: 1 })).toBe(0);
        expect(buriedUnder({ law, hours, strength: 1, shown: 0 })).toBe(0);
      }
    expect(found).toBeGreaterThan(9);
  });

  it('sparks in one direction only, and never faster than eyes may bear', () => {
    const moment = (kind: DustKind): { law: FrontLaw; hours: number; strength: number } => ({
      law: lawOn(mars, kind)!,
      hours: 0,
      strength: 1,
    });
    const [night, wall] = [moment('night'), moment('wall')];
    const peaks: number[] = [];
    let [before, rising] = [0, false];
    for (let second = 0; second < 600; second += 0.02) {
      const power = sparkOn(night, second, 3, false)?.power ?? 0;
      if (rising && power < before) peaks.push(second);
      rising = power > before;
      before = power;
      expect(sparkOn(wall, second, 3, false)).toBeNull();
      expect(sparkOn(night, second, 3, true)).toBeNull();
    }
    expect(peaks.length).toBeGreaterThan(10);
    for (const peak of peaks) {
      const near = peaks.filter((other) => other >= peak && other < peak + 1);
      expect(near.length).toBeLessThanOrEqual(2);
    }
  });
});
