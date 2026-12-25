import { describe, expect, it } from 'vitest';
import { builtFor, planHome, type HomeColony, type HomeWorld } from '../src/homes/plan';

const MARS: HomeWorld = {
  gravity: 3.7,
  outsideBar: 0.006,
  kelvin: 211,
  airDensity: 0.015,
  wind: 7,
  milliSievertPerYear: 259,
  floats: false,
  icy: false,
  wet: false,
  dusty: true,
  stormsPerYear: 0.3,
};
const MILD: HomeWorld = { ...MARS, gravity: 8, outsideBar: 0.9, kelvin: 271, wet: true };
const later: HomeColony = { number: 30, crew: 24, bornHere: 0, machines: true };

describe('the plan of a home', () => {
  it('uses up what the ship brought first', () => {
    for (const world of [MARS, MILD]) {
      expect(planHome(world, { ...later, number: 4 }).way).toBe('crate');
      expect(planHome(world, { ...later, number: 5 }).way).not.toBe('crate');
    }
  });

  it('lets the air outside decide between round and flat walls', () => {
    expect(planHome(MARS, later).way).toBe('coil');
    expect(planHome(MILD, later).way).toBe('eaves');
    expect(planHome({ ...MILD, floats: true }, later).way).toBe('hull');
  });

  it('gives those born here a home of their own', () => {
    expect(planHome(MARS, { ...later, bornHere: 1 })).toMatchObject({
      way: 'strata',
      hands: 'born',
    });
    expect(planHome(MILD, { ...later, bornHere: 1 })).toMatchObject({
      way: 'eaves',
      hands: 'born',
    });
  });

  it('puts people to work by hand once the machines have died', () => {
    expect(planHome(MARS, { ...later, machines: false })).toMatchObject({
      way: 'strata',
      hands: 'landed',
    });
  });

  it('asks who moved in first, not who lives there later', () => {
    const born = { bornDay: 0, bornHere: true };
    const landed = { bornDay: -9000, bornHere: false };
    const people = [
      { ...born, homes: [{ day: 8000, house: 3 }] },
      { ...landed, homes: [{ day: 8100, house: 3 }] },
      { ...landed, homes: [{ day: 9000, house: 3 }] },
      // A child does not count.
      { ...born, homes: [{ day: 100, house: 4 }] },
    ];
    expect(builtFor(3, people)).toBe(0.5);
    expect(builtFor(4, people)).toBeNull();
  });
});
