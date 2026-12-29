import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buildAirTables } from '../../src/view/air.ts';
import {
  dampUnder,
  deepOver,
  lampsBy,
  lampsByDay,
  letsBy,
  luxOf,
  tintOf,
  waterIn,
} from '../../src/view/lid.ts';
import { createLook, type Look } from '../../src/view/look.ts';
import type { Vector } from '../../src/view/terrain.ts';

const lookOf = (id: string): Look => {
  const planet = PRESETS.find((one) => one.id === id)!;
  return createLook(planet, derivePlanet(planet.parameters));
};
const maren = lookOf('maren');
const CLOSED = (): number => 1;
const OPEN = (): number => 0;

describe('lampsBy', () => {
  it('leaves lamps off on a bright day and has all of them on in the dark', () => {
    expect(lampsBy(20_000)).toBe(0);
    expect(lampsBy(10_000)).toBeCloseTo(0, 6);
    expect(lampsBy(2500)).toBeCloseTo(1, 6);
    expect(lampsBy(0)).toBe(1);
  });

  it('switches on more of them the darker it gets', () => {
    const lamps = [9000, 7000, 5000, 4000, 3000].map(lampsBy);
    lamps.slice(1).forEach((now, i) => expect(now).toBeGreaterThan(lamps[i]!));
  });

  it('gives way to the habits of the evening once the star has set', () => {
    expect(lampsByDay(500, 0.5)).toBe(1);
    expect(lampsByDay(500, -0.1)).toBe(0);
  });
});

describe('luxOf', () => {
  const noon = (id: string, closed: number, lets: number): number => {
    const look = lookOf(id);
    return luxOf(look, buildAirTables(look), 0.6, closed, lets);
  };

  it('needs no lamp at noon under an open sky, near its star', () => {
    for (const id of ['maren', 'mars']) expect(lampsBy(noon(id, 0, 1))).toBeLessThan(0.05);
  });

  it('asks for lamps at noon under the deepest deck, and always under the smog of Titan', () => {
    expect(lampsBy(noon('maren', 1, letsBy(1)))).toBeGreaterThan(0.9);
    expect(noon('titan', 0, 1)).toBeLessThan(500);
  });
});

describe('deepOver', () => {
  it('knows a lid from an open sky, and from a world without clouds', () => {
    expect(deepOver(CLOSED, maren)).toBeGreaterThan(0.95);
    expect(deepOver(OPEN, maren)).toBe(0);
    expect(deepOver(CLOSED, { ...maren, cloud: { ...maren.cloud, coverage: 0 } })).toBe(0);
  });
});

describe('dampUnder', () => {
  it('keeps mist below a deck without an end, and lets dry air in where it ends on one side', () => {
    const endsInTheEast = ([x]: Vector): number => (x > 0 ? 0 : 1);
    expect(dampUnder(CLOSED, maren)).toBe(1);
    expect(dampUnder(endsInTheEast, maren)).toBe(0);
  });
});

describe('tintOf', () => {
  const { ground } = maren;
  const bare = { ...ground, frost: 0 };
  const snowy = { ...ground, frost: 1 };

  it('takes red out of the light, the more the deeper the water', () => {
    const [thin, deep] = [10, 25].map((held) => tintOf('water', held, bare, 1));
    expect(thin![0]).toBeLessThan(1);
    expect(deep![0]).toBeLessThan(thin![0]);
    expect(Math.max(...deep!)).toBe(1);
  });

  it('is bluer over snow, because light crosses the deck more often there', () => {
    const [rock, snow] = [bare, snowy].map((one) => tintOf('water', 10, one, 1));
    expect(snow![0] / snow![2]).toBeLessThan(rock![0] / rock![2]);
  });

  it('leaves the light alone that comes in beneath the deck', () => {
    expect(tintOf('water', 25, bare, 0)).toEqual([1, 1, 1]);
  });
});

describe('waterIn', () => {
  it('follows the showers of a world, and is never less than an ordinary cloud of rain holds', () => {
    expect(waterIn({ millimeters: 40, hours: 1 })).toBeGreaterThan(waterIn(null));
    expect(waterIn({ millimeters: 1, hours: 1 })).toBe(waterIn(null));
  });
});
