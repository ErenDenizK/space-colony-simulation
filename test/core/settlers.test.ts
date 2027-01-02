/** Who comes down the ramp: households that fit together, and a rule for very few people. */

import { describe, expect, it } from 'vitest';
import { ageYears, currentHome, living } from '../../src/core/colony/colony.ts';
import { foundColony, runColonyUntil, stepColony } from '../../src/core/colony/engine.ts';
import { shipBeds } from '../../src/core/colony/home-ship.ts';
import {
  FEWEST_WITH_FAMILIES,
  householdsAtLanding,
  partyOf,
} from '../../src/core/colony/settlers.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  type ColonyContext,
  type ColonyParameters,
  type ColonyState,
  type Experiment,
  type Person,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';

const experimentWith = (
  crew: number,
  seed: number,
  more: Partial<ColonyParameters> = {},
  world = 'maren',
): Experiment => ({
  ...createExperiment(findPreset(world), seed, {
    crew,
    cargoTonnes: 11 * crew,
    party: 'families',
    ...more,
  }),
  founding: 'gradual',
});
const land = (...what: Parameters<typeof experimentWith>): ColonyContext =>
  foundColony(experimentWith(...what));

const LUCKS = [1, 2, 3, 4, 5, 6, 7, 8];
const CREWS = [12, 13, 20, 24, 36, 80, 151, 300];
const parties = CREWS.flatMap((crew) => LUCKS.map((seed) => land(crew, seed)));
const familyName = ({ name }: Person): string => name.split(' ').at(-1)!;
/** Parent and child, or brothers and sisters. */
const areKin = (a: Person, b: Person): boolean =>
  a.parents?.includes(b.id) === true ||
  b.parents?.includes(a.id) === true ||
  a.parents?.some((id) => b.parents?.includes(id)) === true;
const isChild = (state: ColonyState, person: Person): boolean => ageYears(state, person) < 16;

describe('families that land', () => {
  it('are as many people as were sent, a third of them children, and few of them old', () => {
    for (const { experiment, state } of parties) {
      const { crew } = experiment.colony;
      expect(state.people).toHaveLength(crew);
      const children = state.people.filter((person) => isChild(state, person));
      expect(children).toHaveLength(Math.round(crew / 3));
      const old = state.people.filter((person) => ageYears(state, person) >= 56);
      expect(old).toHaveLength(Math.round(crew / 25));
      for (const person of state.people) {
        expect(ageYears(state, person)).toBeGreaterThanOrEqual(2);
        expect(ageYears(state, person)).toBeLessThanOrEqual(72);
      }
    }
  });

  it('have ties that hold in both directions on the first day', () => {
    for (const { state } of parties) {
      const { people } = state;
      for (const person of people) {
        const { id, partner, partners, parents, children } = person;
        expect(partners).toHaveLength(partner === null ? 0 : 1);
        if (partner !== null) {
          expect(partner).not.toBe(id);
          expect(people[partner]!.partner).toBe(id);
          expect(people[partner]!.partners[0]).toMatchObject({ id, from: partners[0]!.from });
          expect(partners[0]!.from).toBeLessThan(0);
        }
        expect(new Set(children).size).toBe(children.length);
        for (const child of children) expect(people[child]!.parents).toContain(id);
        if (parents === null) continue;
        expect([1, 2]).toContain(parents.length);
        expect(new Set(parents).size).toBe(parents.length);
        for (const parent of parents) {
          expect(people[parent]!.children).toContain(id);
          const years = ageYears(state, people[parent]!) - ageYears(state, person);
          // Nobody is a parent before fifteen.
          expect(years).toBeGreaterThan(15);
          // A couple is older than its children.
          const bond = people[parent]!.partners[0];
          if (bond && parents.includes(bond.id)) expect(bond.from).toBeLessThan(person.bornDay);
        }
        if (parents.length === 2) expect(people[parents[0]!]!.partner).toBe(parents[1]);
      }
      // A child lands with a parent, always.
      for (const person of people)
        if (isChild(state, person)) expect(person.parents).not.toBeNull();
    }
  });

  it('are never a couple with a parent, a child, or a sibling, then or later', () => {
    const later = LUCKS.map(
      (seed) => runColonyUntil(experimentWith(80, seed), 25 * DAYS_PER_YEAR).state,
    );
    let found = 0;
    for (const { people } of [...parties.map(({ state }) => state), ...later])
      for (const person of people)
        for (const { id, from } of person.partners) {
          expect(areKin(person, people[id]!), `${person.name} and ${people[id]!.name}`).toBe(false);
          if (from > 0 && !person.bornHere && person.parents) found += 1;
        }
    // Some who landed as children have found somebody by then.
    expect(found).toBeGreaterThan(10);
  });

  it('share one family name among brothers and sisters, also with those who are born later', () => {
    const { people } = runColonyUntil(experimentWith(80, 3), 15 * DAYS_PER_YEAR).state;
    let later = 0;
    for (const child of people) {
      if (!child.parents || child.parents.length < 2 || !child.bornHere) continue;
      const older = people.find(
        (other) =>
          !other.bornHere &&
          other.parents?.length === 2 &&
          other.parents.every((id) => child.parents!.includes(id)),
      );
      if (!older) continue;
      later += 1;
      expect(familyName(child)).toBe(familyName(older));
    }
    expect(later).toBeGreaterThan(2);
    for (const { state } of parties)
      for (const { parents, ...child } of state.people) {
        if (!parents) continue;
        const names = parents.map((id) => familyName(state.people[id]!));
        expect(names).toContain(familyName({ ...child, parents }));
      }
  });

  it('hold every trade from twenty people on, and old people work indoors', () => {
    for (const { experiment, state } of parties) {
      const workers = state.people.filter(({ occupation }) => occupation !== null);
      expect(workers).toHaveLength(state.people.filter((person) => !isChild(state, person)).length);
      if (experiment.colony.crew >= 20)
        expect(new Set(workers.map(({ occupation }) => occupation)).size).toBe(OCCUPATIONS.length);
      for (const person of workers)
        if (ageYears(state, person) >= 56)
          expect(['teacher', 'medic', 'grower']).toContain(person.occupation);
      for (const person of state.people) if (!person.occupation) expect(person.skill).toBe(0);
    }
  });

  it('leave nothing in the log that is older than the landing', () => {
    for (const { state } of parties) {
      expect(state.log.every(({ day }) => day >= 0)).toBe(true);
      expect(state.log.some(({ kind }) => kind === 'birth' || kind === 'tie')).toBe(false);
      expect(state.log[0]!.text).toMatch(/^\d+ people .+, \d+ of them children\. /);
      const [, all, children] = /^(\d+) .*, (\d+) of them/.exec(state.log[0]!.text)!;
      expect(Number(all)).toBe(state.people.length);
      expect(Number(children)).toBe(state.people.filter((one) => isChild(state, one)).length);
    }
    const finished = foundColony({ ...experimentWith(80, 1), founding: 'finished' }).state;
    expect(finished.log.some(({ text }) => /80 people .*, 27 of them children\./.test(text))).toBe(
      true,
    );
  });

  it('are listed as households, the same ones on every later day', () => {
    const context = land(80, 5);
    const { state } = context;
    const households = householdsAtLanding(state);
    expect(households.flat().sort((a, b) => a - b)).toEqual(state.people.map(({ id }) => id));
    expect(Math.max(...households.map(({ length }) => length))).toBeLessThanOrEqual(5);
    expect(households.filter(({ length }) => length > 1).length).toBeGreaterThanOrEqual(15);
    for (const household of households)
      for (const id of household) {
        const { partner, parents, children } = state.people[id]!;
        for (const other of [
          ...(partner === null ? [] : [partner]),
          ...(parents ?? []),
          ...children,
        ])
          expect(household).toContain(other);
      }
    while (state.clock.day < 6000 && !state.outcome) stepColony(context);
    expect(householdsAtLanding(state)).toEqual(households);
  });

  it('keep every child under one roof with a parent', () => {
    let nights = 0;
    let apart = 0;
    for (const context of [
      ...LUCKS.map((seed) => land(80, seed)),
      ...LUCKS.map((seed) => land(36, seed)),
    ]) {
      const { state } = context;
      const landed = state.people.filter((person) => isChild(state, person));
      while (state.clock.day < 3 * DAYS_PER_YEAR && !state.outcome) {
        stepColony(context);
        for (const child of landed) {
          if (child.end || !isChild(state, child)) continue;
          const parents = child
            .parents!.map((id) => state.people[id]!)
            .filter(({ end }) => end === null);
          if (parents.length === 0) continue;
          nights += 1;
          if (parents.some((parent) => currentHome(parent) === currentHome(child))) continue;
          apart += 1;
          // Nobody leaves a child behind in the ship.
          expect(shipBeds(state) > 0 && currentHome(child) === null).toBe(false);
        }
      }
    }
    // It was one night in sixteen as long as each child looked for a bed of its own.
    expect(apart / nights).toBeLessThan(0.01);
  });
});

/** The living parents of somebody. */
const parentsOf = ({ people }: ColonyState, { parents }: Person): Person[] =>
  (parents ?? []).map((id) => people[id]!).filter(({ end }) => end === null);
/** A child who lives elsewhere than every living parent. */
const isApart = (state: ColonyState, person: Person): boolean => {
  const parents = parentsOf(state, person);
  return (
    parents.length > 0 && !parents.some((parent) => currentHome(parent) === currentHome(person))
  );
};

describe('families in their houses', () => {
  it('begin together in a town that stands ready, also where it is too small for them', () => {
    // The usual cargo pays for too few houses here.
    for (const world of ['maren', 'trappist-1e'])
      for (const crew of [80, 100])
        for (const seed of LUCKS) {
          const { state } = foundColony(
            createExperiment(findPreset(world), seed, { crew, party: 'families' }),
          );
          const apart = state.people.filter(
            (person) => isChild(state, person) && isApart(state, person),
          );
          expect(apart, `${world}, ${crew} people, luck ${seed}`).toEqual([]);
        }
  });

  it('take a child with them when the ship is closed, however full the house is', () => {
    // In these colonies, a child slept among strangers for weeks while its parent had a new home.
    for (const seed of [5101, 5102, 5103, 5108]) {
      const context = land(80, seed, { cargoTonnes: 900 });
      const { state } = context;
      while (state.clock.day < 600) {
        stepColony(context);
        const apart = living(state).filter(
          (person) => isChild(state, person) && isApart(state, person),
        );
        expect(apart, `luck ${seed}, day ${state.clock.day}`).toEqual([]);
      }
    }
  });

  it('never take a child from a parent to live with somebody else, nor anybody to and fro', () => {
    // Each of these did one or the other when it brought a new family under one roof.
    let moves = 0;
    for (const [world, seed] of [
      ['starless', 308],
      ['venus', 306],
      ['mars', 310],
      ['venus', 307],
      ['mars', 311],
    ] as const) {
      const context = foundColony({
        ...createExperiment(findPreset(world), seed, { party: 'families' }),
        founding: 'gradual',
      });
      const { state } = context;
      while (state.clock.day < 1500) {
        const before = new Map(living(state).map((person) => [person, currentHome(person)]));
        stepColony(context);
        for (const [person, house] of before) {
          if (person.end || !isChild(state, person) || house === null) continue;
          if (currentHome(person) === house || !isApart(state, person)) continue;
          const had = parentsOf(state, person).some((parent) => before.get(parent) === house);
          expect(had, `${world}, day ${state.clock.day}, ${person.name}`).toBe(false);
        }
      }
      const texts = state.log.filter(({ kind }) => kind === 'moved').map(({ text }) => text);
      const swaps = texts.filter((text) => !text.includes('from the ship'));
      expect(new Set(swaps).size).toBe(swaps.length);
      moves += swaps.length;
    }
    expect(moves).toBeGreaterThan(3);
  });

  it('are told with their own people, and nobody else is taken for one of their children', () => {
    let families = 0;
    for (const seed of [23, 101, 102, 103]) {
      const { log, people } = runColonyUntil(experimentWith(80, seed), 500).state;
      for (const { kind, text, people: moved } of log) {
        if (kind !== 'moved') continue;
        // The names between "with their children" and the verb.
        for (const [, list] of text.matchAll(
          /with (?:his|her|their) (?:son|daughter|children) ([^.]*?) moves? /g,
        )) {
          families += 1;
          const listed = moved.map((id) => people[id]!).filter(({ name }) => list!.includes(name));
          expect(listed.length).toBeGreaterThan(0);
          for (const one of listed)
            expect(
              moved.some((id) => areKin(one, people[id]!)),
              text,
            ).toBe(true);
        }
      }
    }
    expect(families).toBeGreaterThan(40);
  });
});

describe('who really lands', () => {
  it('is a work crew where nobody says anything, and with very few people', () => {
    expect(partyOf({ crew: 80 })).toBe('crew');
    expect(partyOf({ crew: FEWEST_WITH_FAMILIES, party: 'families' })).toBe('families');
    for (const crew of [4, FEWEST_WITH_FAMILIES - 1])
      for (const founding of ['gradual', 'finished'] as const) {
        const wished: Experiment = { ...experimentWith(crew, 2), founding };
        expect(partyOf(wished.colony)).toBe('crew');
        const { colony } = wished;
        const plain: Experiment = { ...wished, colony: { ...colony, party: 'crew' } };
        expect(runColonyUntil(wished, 2000).state).toEqual(runColonyUntil(plain, 2000).state);
      }
  });

  it('is the same course for a crew, whether an experiment names it or not', () => {
    for (const planet of PRESETS) {
      const named = createExperiment(planet, 4, { party: 'crew' }, 20);
      const colony = { ...named.colony };
      delete colony.party;
      const { state } = runColonyUntil(named, 20 * DAYS_PER_YEAR);
      expect(runColonyUntil({ ...named, colony }, 20 * DAYS_PER_YEAR).state).toEqual(state);
      expect(
        living(foundColony(named).state).every(
          ({ parents, partner }) => !parents && partner === null,
        ),
      ).toBe(true);
    }
  });

  it('is families where no ship can ever come, and a crew where ships fly', () => {
    const party = (world: string): string | undefined =>
      createExperiment(findPreset(world), 1).colony.party;
    for (const world of ['maren', 'trappist-1e', 'starless', 'undine'])
      expect(party(world), world).toBe('families');
    for (const world of ['mars', 'venus', 'titan']) expect(party(world), world).toBe('crew');
  });
});
