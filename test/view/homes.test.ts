import { describe, expect, it } from 'vitest';
import { homeVersions, type BuiltWay } from '../../objects/src/homes/versions.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { rehearsalOf, SharedLife } from '../../src/core/shared.ts';
import { doorstepOf } from '../../src/view/doors.ts';
import { homesOf } from '../../src/view/homes.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { CRATES, homeVariant, HOUSES } from '../../src/view/objects/homes.ts';

const housesOn = (id: string, seed: number, years: number): { day: number; name: string }[] => {
  const planet = findPreset(id);
  const { state } = runColony(createExperiment(planet, seed, {}, years));
  const homes = homesOf(state, derivePlanet(planet.parameters));
  return state.structures
    .filter(({ kind }) => kind === 'house')
    .map((house) => ({ day: house.builtDay, name: HOUSES[homes.get(house.id)!]! }));
};

describe('the houses of a colony', () => {
  const mars = housesOn('mars', 924, 60);

  it('begin with the crates of the ship, and go on with what lies around', () => {
    const isCrate = mars.map(({ name }) => name.startsWith('house-'));
    expect(isCrate[0]).toBe(true);
    expect(isCrate.lastIndexOf(true)).toBe(isCrate.indexOf(false) - 1);
  });

  it('are built another way by those who were born here', () => {
    const built = mars.filter(({ name }) => !name.startsWith('house-'));
    expect(built[0]!.name).toContain('home-coil-landed');
    // Ships go on bringing people, so both ways to build stay.
    const share = (list: typeof built): number =>
      list.filter(({ name }) => name.includes('strata-born')).length / list.length;
    expect(share(built.slice(0, 15))).toBeLessThan(0.2);
    expect(share(built.slice(-15))).toBeGreaterThan(0.4);
  });

  it('keep their shape however long the record is', () => {
    const earlier = housesOn('mars', 924, 40).filter(({ day }) => day < 30 * 365);
    expect(earlier.length).toBeGreaterThan(20);
    expect(mars.slice(0, earlier.length)).toEqual(earlier);
  });

  it('keep their shape in a colony that lives on, whoever moves in', () => {
    const life = new SharedLife(rehearsalOf({ world: 'maren', crew: 80, cargoTonnes: 900 }));
    const facts = derivePlanet(findPreset('maren').parameters);
    const first = new Map<number, number>();
    for (let year = 0; year <= 45; year += 1)
      for (const [id, version] of homesOf(life.on(year * 365).state, facts)) {
        if (!first.has(id)) first.set(id, version);
        expect(version, `house ${id} in year ${year}`).toBe(first.get(id));
      }
    const names = [...first.values()].map((version) => HOUSES[version]!);
    expect(names.some((name) => name.includes('born'))).toBe(true);
    expect(names.some((name) => name.includes('landed'))).toBe(true);
  }, 60_000);

  it('are three different crates wherever three are built in a row', () => {
    for (const seed of [1, 2, 3])
      for (const id of ['maren', 'mars', 'undine']) {
        const crates = housesOn(id, seed, 15).filter(({ name }) => name.startsWith('house-'));
        crates.forEach(({ name }, i) => {
          const before = crates.slice(Math.max(0, i - 2), i).map((other) => other.name);
          expect(before, `crate ${i} on ${id}, seed ${seed}`).not.toContain(name);
        });
      }
  });

  it('differ from one world to another', () => {
    const last = (id: string): string => housesOn(id, 1, 15).at(-1)!.name;
    expect(last('titan')).toContain('eaves-landed-ice');
    expect(last('venus')).toContain('hull-landed');
  });
});

type Home = Parameters<typeof homeVariant>[0];

describe('a home', () => {
  it('is always one of its own kind, also where nobody has made that very version', () => {
    for (const { way, values, id } of homeVersions()) {
      const plan = {
        way: way as BuiltWay,
        matter: values.matter === 1 ? 'ice' : 'soil',
        hands: values.hands === 1 ? 'born' : 'landed',
        weight: (['light', 'usual', 'heavy'] as const)[values.weight!]!,
        frigid: values.frigid === 1,
      };
      const name = HOUSES[homeVariant(plan as Home, 3)]!;
      expect(name, id).toContain(`home-${way}-${plan.hands}`);
    }
  });

  const street = (plan: Home): string[] =>
    Array.from({ length: 12 }, (_, i) => HOUSES[homeVariant(plan, i)]!);

  it('looks like its neighbors in height only now and then', () => {
    const names = street({
      ...{ way: 'coil', matter: 'soil', hands: 'landed', weight: 'light', frigid: true },
    });
    const asPlanned = names.filter((name) => name.includes('frozen-light'));
    expect(asPlanned).toHaveLength(8);
    expect(new Set(names).size).toBeGreaterThan(3);
  });

  it('never forgets the ground below it or what it is made of', () => {
    const same = (plan: Home, name: string): void => {
      for (const one of street(plan)) expect(one).toContain(name);
    };
    const born = { way: 'strata', matter: 'soil', hands: 'born' } as const;
    // Its floor stands clear of the frozen ground, and nobody has made another height of it.
    same({ ...born, weight: 'light', frigid: true }, 'home-strata-born-frozen-light');
    same({ ...born, weight: 'usual', frigid: false }, 'home-strata-born-soil-usual');
    // Ice for heavy weight is not one step away from ice for light weight.
    const icy = { way: 'coil', matter: 'ice', hands: 'landed', frigid: true } as const;
    same({ ...icy, weight: 'light' }, 'home-coil-landed-ice-light');
    same({ ...icy, weight: 'heavy' }, 'home-coil-landed-ice-heavy');
    // Wide roofs differ enough as they are.
    const wide = { way: 'eaves', matter: 'soil', hands: 'landed', frigid: false } as const;
    same({ ...wide, weight: 'usual' }, 'home-eaves-landed-soil-usual');
  });

  it('is entered from in front of its door', () => {
    HOUSES.slice(CRATES).forEach((name, i) => {
      const { door } = objectModel('house', CRATES + i);
      expect(door, name).toBeDefined();
      expect(door!.outMeters, name).toBeGreaterThan(0.8);
      expect(door!.outMeters, name).toBeLessThan(4.2);
      const step = doorstepOf({
        ...{ kind: 'house', variant: CRATES + i, structure: null },
        ...{ x: 0, y: 0, z: 0, heading: 0, scale: 1 },
      })!;
      expect(step.z, name).toBeGreaterThan(door!.at[2]);
    });
  });
});
