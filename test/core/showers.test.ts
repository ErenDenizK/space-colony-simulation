import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import {
  HOLDS,
  LIQUIDS,
  rateOf,
  SEEPS,
  showerClimate,
  Showers,
  type ShowerClimate,
  standingWater,
  vaporPascals,
} from '../../src/core/planet/showers.ts';

const { parameters } = PRESETS.find(({ id }) => id === 'maren')!;
const climate = showerClimate(derivePlanet(parameters), 'water');
const inStorm = (): number => 0.9;
const climateOf = (index: number): ShowerClimate => {
  const one = generatePlanet(index).parameters;
  const facts = derivePlanet(one);
  return showerClimate(facts, deriveFooting(one, facts).liquid!);
};

describe('vaporPascals', () => {
  it('knows the pressure of water vapor at 20 °C, and of methane where it boils on Earth', () => {
    expect(vaporPascals('water', 293.15)).toBeGreaterThan(2338 * 0.96);
    expect(vaporPascals('water', 293.15)).toBeLessThan(2338 * 1.04);
    // Methane boils at 111.7 K under one atmosphere.
    expect(vaporPascals('methane', 111.7) / 101_325).toBeCloseTo(1, 0);
  });
});

describe('standingWater', () => {
  it('stays level where as much runs off as falls', () => {
    // 20 mm an hour, of which some seep away and 0.4 dry, against 4 times what lies above the brim.
    expect(standingWater(0, 200, 20, 0.4)).toBeCloseTo(HOLDS + (19.6 - SEEPS) / 4, 6);
  });

  it('dries at an even pace once nothing runs off any more', () => {
    expect(standingWater(5, 2, 0, 0.4)).toBeCloseTo(5 - 2 * (0.4 + SEEPS), 9);
    expect(standingWater(5, 50, 0, 0.65)).toBe(0);
  });

  it('gives the same whether an hour passes at once or in parts', () => {
    for (const [before, rate] of [
      [0, 30],
      [14, 0],
      [5.9, 2],
      [9, 0.5],
    ] as const) {
      let parts: number = before;
      for (let i = 0; i < 90; i += 1) parts = standingWater(parts, 1 / 30, rate, 0.2);
      expect(standingWater(before, 3, rate, 0.2)).toBeCloseTo(parts, 9);
    }
  });
});

describe('showerClimate', () => {
  it('makes showers of some hours with some tens of millimeters over a warm sea', () => {
    expect(climate.millimeters).toBeGreaterThan(5);
    expect(climate.millimeters).toBeLessThan(60);
    expect(climate.hours).toBeGreaterThan(0.3);
    expect(climate.hours).toBeLessThan(4);
    expect(climate.apart).toBeGreaterThan(3 * climate.hours - 1e-9);
  });
});

describe('showerClimate on hot worlds', () => {
  it('brings down no more than the star has lifted since the last shower', () => {
    const facts = derivePlanet(generatePlanet(1302).parameters);
    const { millimeters, apart } = climateOf(1302);
    expect(apart).toBe(96);
    // 8 times what a third of the light lifts from methane.
    const { vaporHeat, kilogramsPerCubicMeter } = LIQUIDS.methane;
    const kilograms = (8 * 0.35 * facts.site.panelLight * 3600 * apart) / vaporHeat;
    const lifted = (kilograms / kilogramsPerCubicMeter) * 1000;
    expect(millimeters).toBeLessThan(1.001 * lifted);
  });
});

describe('Showers', () => {
  it('gives the same weather for a moment, whatever was asked before', () => {
    const days = [40.13, 41.5, 40.9, 47.31, 44.02];
    const one = new Showers(climate, 7, inStorm);
    const forth = days.map((day) => one.at(day));
    const back = [...days].reverse().map((day) => new Showers(climate, 7, inStorm).at(day));
    expect(back.reverse()).toEqual(forth);
    const other = new Showers(climate, 8, inStorm);
    expect(days.map((day) => other.at(day))).not.toEqual(forth);
  });

  it('brings down as much as each shower holds', () => {
    const showers = new Showers(climate, 3, inStorm);
    const falls = Array.from({ length: 60 }, (_, span) => showers.fallIn(span)).filter(
      (one) => one !== null,
    );
    expect(falls.length).toBeGreaterThan(40);
    for (const fall of falls) {
      let sum = 0;
      for (let i = 0; i < 2000; i += 1)
        sum += (rateOf(fall, fall.begins + ((i + 0.5) / 2000) * fall.hours) * fall.hours) / 2000;
      // Gusts take a little away or add a little.
      expect(sum / fall.millimeters).toBeGreaterThan(0.8);
      expect(sum / fall.millimeters).toBeLessThan(1.2);
    }
  });

  it('stays dry on calm days, and between showers its cloud opens', () => {
    const calm = new Showers(climate, 3, () => 0);
    expect(calm.at(12.4)).toMatchObject({ rate: 0, water: 0, eaves: 0, closes: 0 });
    const showers = new Showers(climate, 3, inStorm);
    let open = 0;
    for (let i = 0; i < 1000; i += 1) if (showers.at(100 + i / 40).closes === 0) open += 1;
    expect(open).toBeGreaterThan(500);
  });

  it('begins and ends without a step, and closes the sky before the first drop', () => {
    const showers = new Showers(climate, 3, inStorm);
    // At a week an hour, this is a thirtieth of a second.
    const step = 7 / 3600 / 30;
    let last = showers.at(100);
    for (let day = 100 + step; day < 103; day += step) {
      const now = showers.at(day);
      expect(Math.abs(now.rate - last.rate)).toBeLessThan(0.03 * now.peak);
      expect(Math.abs(now.closes - last.closes)).toBeLessThan(0.02);
      expect(Math.abs(now.water - last.water)).toBeLessThan(0.1);
      if (now.rate > 0) expect(now.closes).toBeGreaterThan(0.5);
      last = now;
    }
  });

  it('never tells when a storm ends', () => {
    const until =
      (end: number) =>
      (day: number): number =>
        day < end ? 0.9 : 0;
    const [short, long] = [102, 160].map((end) => new Showers(climate, 5, until(end)));
    for (let day = 100; day < 102; day += 0.01) expect(short!.at(day)).toEqual(long!.at(day));
  });

  it('has the same water on both sides of the border between two spans', () => {
    for (const index of [2096, 1584]) {
      const one = climateOf(index);
      const showers = new Showers(one, 3, inStorm);
      for (let span = 100; span < 300; span += 1) {
        const border = (span * one.apart) / 24;
        const [before, after] = [-1e-9, 1e-9].map((off) => showers.at(border + off).water);
        expect(Math.abs(before! - after!)).toBeLessThan(0.02);
      }
    }
  });

  it('keeps the peak of a shower as long as it falls', () => {
    const one = climateOf(569);
    const showers = new Showers(one, 1, inStorm);
    let last = showers.at(30);
    for (let day = 30; day < 50; day += 0.0005) {
      const now = showers.at(day);
      if (now.rate > 0 && last.rate > 0 && now.begins === last.begins)
        expect(now.peak).toBe(last.peak);
      if (now.rate > 0) expect(now.part).toBeGreaterThanOrEqual(0);
      last = now;
    }
  });
});
