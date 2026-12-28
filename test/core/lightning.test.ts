import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import {
  brightnessAt,
  FLASH_SLOT,
  flashIn,
  lightningOf,
  sparkIn,
  stillGlow,
  strikeOf,
  type Flash,
  type Lightning,
} from '../../src/core/planet/lightning.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

const stormsOf = ({ parameters }: Pick<Planet, 'parameters'>): Lightning | null => {
  const facts = derivePlanet(parameters);
  return lightningOf(facts, deriveFooting(parameters, facts).liquid);
};
const preset = (id: string): Lightning | null => stormsOf(PRESETS.find((one) => one.id === id)!);
const only = (gas: 'n2' | 'co2' | 'h2'): PlanetFacts['air'] => {
  const air = { ...derivePlanet(PRESETS[0]!.parameters).air };
  for (const name of Object.keys(air) as (keyof typeof air)[]) air[name] = 0;
  return { ...air, [gas]: 1 };
};
const flashes = (perMinute: number, slots: number): Flash[] =>
  Array.from({ length: slots }, (_, slot) => flashIn([7, 'town'], slot, perMinute)).filter(
    (one) => one !== null,
  );

describe('lightningOf', () => {
  it('knows none in clouds of methane, in dust, and without air', () => {
    for (const id of ['titan', 'mars']) expect(preset(id), id).toBeNull();
    expect(stormsOf(generatePlanet(3))).toBeNull();
  });

  it('flashes more often where warm, wet air rises faster', () => {
    const [maren, cool] = [preset('maren')!, preset('undine')!];
    expect(maren.lift).toBeGreaterThan(cool.lift);
    expect(maren.perMinute).toBeGreaterThan(3 * cool.perMinute);
    expect(cool.perMinute).toBeGreaterThan(1);
  });

  it('gives Earth the updraft of a strong storm and a few flashes in a minute', () => {
    const facts = derivePlanet(PRESETS.find(({ id }) => id === 'maren')!.parameters);
    const earth: PlanetFacts = {
      ...facts,
      gravity: 9.81,
      meanMolarMass: 28.97,
      site: { ...facts.site, temperatureKelvin: 288, airDensity: 1.22 },
    };
    const { lift, perMinute } = lightningOf(earth, 'water')!;
    expect(lift).toBeGreaterThan(15);
    expect(lift).toBeLessThan(25);
    expect(perMinute).toBeGreaterThan(1);
    expect(perMinute).toBeLessThan(10);
  });
});

describe('sparkIn', () => {
  it('is violet in nitrogen, whiter in carbon dioxide, and pink in hydrogen', () => {
    const [n2, co2, h2] = [sparkIn(only('n2')), sparkIn(only('co2')), sparkIn(only('h2'))];
    expect(n2[2] / n2[1]).toBeGreaterThan(1.5);
    expect(n2[0]).toBeGreaterThan(n2[1]);
    expect(co2[2] / co2[1]).toBeLessThan(n2[2] / n2[1]);
    expect(Math.max(...h2)).toBe(h2[0]);
  });

  it('is as bright as white in every air', () => {
    for (const [r, g, b] of [sparkIn(only('n2')), sparkIn(only('co2')), sparkIn(only('h2'))])
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 9);
  });
});

describe('flashIn', () => {
  it('gives the same flash for the same moment, in any order', () => {
    const forward = Array.from({ length: 200 }, (_, slot) => flashIn([1, 'low', 2], slot, 9));
    const backward = Array.from({ length: 200 }, (_, i) => flashIn([1, 'low', 2], 199 - i, 9));
    expect(backward.reverse()).toEqual(forward);
  });

  it('comes as often as it is asked to', () => {
    const minutes = 400;
    const count = flashes(6, (minutes * 60) / FLASH_SLOT).length;
    expect(count / minutes).toBeGreaterThan(5.4);
    expect(count / minutes).toBeLessThan(6.6);
  });

  it('strikes the ground about once in four times, and nearby once in twenty', () => {
    const all = flashes(15, 8000);
    const share = (is: (one: Flash) => boolean): number => all.filter(is).length / all.length;
    expect(share(({ strikes }) => strikes)).toBeCloseTo(0.25, 1);
    expect(share((one) => strikeOf(one).away < 1.7)).toBeCloseTo(0.05, 1);
    expect(share((one) => strikeOf(one).away < 0.6)).toBe(0);
  });
});

describe('brightnessAt', () => {
  const all = flashes(1000, 4000);
  /** Harder than any storm here: a flash in every slot. */
  const hardest = all.map((flash, slot) => {
    const begins = (flash.begins % FLASH_SLOT) + slot * FLASH_SLOT;
    return { ...flash, begins };
  });

  it('begins and ends in the dark within its own slot', () => {
    for (const flash of all) {
      const slot = Math.floor(flash.begins / FLASH_SLOT) * FLASH_SLOT;
      expect(brightnessAt(flash, slot)).toBe(0);
      expect(brightnessAt(flash, slot + FLASH_SLOT)).toBe(0);
      expect(brightnessAt(flash, flash.begins + 0.15)).toBeGreaterThan(0.1);
    }
  });

  it('never flashes more than three times in any second, however hard the storm is', () => {
    const [step, seconds] = [0.01, 600];
    // A flash is a rise and a fall of a tenth of white or more (WCAG 2.3.1).
    const rises: number[] = [];
    let lowest = 0;
    let isUp = false;
    let highest = 0;
    for (let i = 0; i * step < seconds; i += 1) {
      const flash = hardest[Math.floor((i * step) / FLASH_SLOT)];
      const now = flash ? brightnessAt(flash, i * step) : 0;
      if (isUp) {
        highest = Math.max(highest, now);
        if (now < highest - 0.1) [isUp, lowest] = [false, now];
      } else {
        lowest = Math.min(lowest, now);
        if (now > lowest + 0.1) {
          [isUp, highest] = [true, now];
          rises.push(i * step);
        }
      }
    }
    expect(rises.length).toBeGreaterThan(100);
    const most = Math.max(
      ...rises.map((from) => rises.filter((one) => one >= from && one < from + 1).length),
    );
    expect(most).toBeLessThanOrEqual(3);
  });
});

describe('stillGlow', () => {
  it('never flashes', () => {
    for (let second = 0; second < 60; second += 0.1) {
      const [before, after] = [stillGlow(20, second, 0.3), stillGlow(20, second + 0.1, 0.3)];
      expect(Math.abs(after - before)).toBeLessThan(0.005);
      expect(after).toBeGreaterThan(0);
    }
  });
});
