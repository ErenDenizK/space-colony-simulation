import { describe, expect, it } from 'vitest';
import { builtFor, planHome, type HomeColony, type HomeWorld } from '../src/homes/plan';
import { homeId, homeVersions } from '../src/homes/versions';

const MARS: HomeWorld = {
  gravity: 3.7,
  outsideBar: 0.006,
  kelvin: 211,
  milliSievertPerYear: 259,
  floats: false,
  icy: false,
  dry: false,
};
const MILD: HomeWorld = { ...MARS, gravity: 8, outsideBar: 0.9, kelvin: 271 };
const later: HomeColony = { number: 30, crew: 24, bornHere: 0 };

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

  it('closes the land over a home only where the sky is harsh', () => {
    const born = { ...later, bornHere: 1 };
    expect(planHome({ ...MARS, milliSievertPerYear: 60 }, born)).toMatchObject({
      way: 'coil',
      hands: 'born',
    });
  });

  it('rams dry soil where no water binds it', () => {
    expect(planHome({ ...MARS, dry: true }, later)).toMatchObject({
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

describe('the versions of the homes', () => {
  it('hold every home that a plan can ask for', () => {
    const ids = homeVersions().map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const gravity of [2, 8, 15])
      for (const outsideBar of [0, 0.9])
        for (const kelvin of [100, 250, 290])
          for (const icy of [false, true])
            for (const dry of [false, true])
              for (const floats of [false, true])
                for (const milliSievertPerYear of [10, 300])
                  for (const bornHere of [0, 1]) {
                    // Dry worlds are warm: ice in the ground would be water at hand.
                    if (dry && (icy || kelvin < 225)) continue;
                    const world = { gravity, outsideBar, kelvin, icy, dry, floats };
                    const plan = planHome(
                      { ...world, milliSievertPerYear },
                      { ...later, bornHere },
                    );
                    if (plan.way === 'crate') throw new Error('No crates are left.');
                    expect(ids).toContain(homeId({ ...plan, way: plan.way }, 0));
                  }
  });
});
