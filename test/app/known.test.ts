import { describe, expect, it } from 'vitest';
import { foundersOf, hostOn, known, knownLine } from '../../src/app/known.ts';
import { runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';

const runsOf = (party: 'crew' | 'families'): ColonyState[] =>
  PRESETS.map((planet) => runColony(createExperiment(planet, 1, { party })).state);
const crews = runsOf('crew');
const families = runsOf('families');
const runs = [...crews, ...families];

const isHere = ({ arrivedDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && (end === null || end.day > day);

/** The line in every year, together with how many people were there to be counted. */
function everyYear(state: ColonyState): { day: number; people: Person[]; line: string }[] {
  const person = known(state)!;
  return Array.from({ length: 100 }, (_, year) => {
    const day = (year + 0.5) * DAYS_PER_YEAR;
    const people = state.people.filter((one) => isHere(one, day));
    return { day, people, line: knownLine(state, person, day) };
  });
}

describe('the window that the way down leads to', () => {
  it('is never the one of somebody who is not born yet, or gone', () => {
    for (const state of runs) {
      const child = state.people.find(({ bornHere, end }) => bornHere && end)!;
      const { id, arrivedDay, end } = child;
      expect(hostOn(state, id, arrivedDay - 10)).toBeNull();
      expect(hostOn(state, id, arrivedDay)).toBe(id);
      expect(hostOn(state, id, end!.day)).toBeNull();
      // Whoever has met nobody gets to know the youngest who landed.
      expect(hostOn(state, null, 0)).toBe(known(state)!.id);
    }
  });
});

describe('the person a visitor gets to know', () => {
  it('is the youngest who lands, whatever becomes of them', () => {
    for (const state of crews) {
      const person = known(state)!;
      for (const other of foundersOf(state)) {
        expect(other.bornDay).toBeLessThanOrEqual(person.bornDay);
        if (other.bornDay === person.bornDay) expect(other.id).toBeGreaterThanOrEqual(person.id);
      }
      const line = knownLine(state, person, 0);
      expect(line).toContain(person.name);
      expect(line).toContain(`the ${foundersOf(state).length} who came`);
    }
  });

  it('is the youngest parent of a child aboard, where families land', () => {
    for (const state of families) {
      const person = known(state)!;
      const isChild = ({ bornHere, bornDay }: Person): boolean =>
        !bornHere && bornDay > -16 * DAYS_PER_YEAR;
      const parents = foundersOf(state).filter(({ children }) =>
        children.some((id) => isChild(state.people[id]!)),
      );
      expect(parents).toContain(person);
      for (const other of parents) expect(other.bornDay).toBeLessThanOrEqual(person.bornDay);
      expect(knownLine(state, person, 0)).toMatch(
        /^\S+ \S+, \d\d, came with (\S+ and )?(\d children|(her|his) (son|daughter) \S+)( and .+)?\.$/,
      );
    }
  });

  it('has a family in every line as long as somebody of it lives', () => {
    for (const state of families)
      for (const person of foundersOf(state).filter(
        ({ children, parents }) => children.length + (parents?.length ?? 0) > 0,
      ))
        for (let day = 0; day < 3000; day += 90) {
          if (!isHere(person, day)) break;
          const family = [
            ...person.children,
            ...(person.parents ?? []),
            ...person.partners.filter(({ from }) => from <= day).map(({ id }) => id),
          ];
          if (!family.some((id) => isHere(state.people[id]!, day))) continue;
          expect(knownLine(state, person, day), `day ${day}`).not.toMatch(
            /no family|alone|youngest/,
          );
        }
  });

  it('is told in one short line, and to the end once nobody is there', () => {
    for (const state of runs)
      for (const { people, line } of everyYear(state)) {
        if (people.length === 0)
          expect(line).toMatch(/^\S+ (died|went home) in (year \d+|the first year)\.$/);
        else expect(line).toMatch(/^[A-Z].*\.$/);
        expect(line.length).toBeLessThan(65);
      }
  });

  it('turns from a neighbor into a number that can be counted again', () => {
    let counted = 0;
    for (const state of runs) {
      const person = known(state)!;
      for (const { day, people, line } of everyYear(state)) {
        const [, all, knew] = /Of (\d+) people, (\d+) knew/.exec(line) ?? [];
        if (!all) continue;
        counted += 1;
        expect(isHere(person, day)).toBe(false);
        expect(Number(all)).toBe(people.length);
        const end = person.end!.day;
        const met = people.filter(
          ({ arrivedDay, bornDay }) => arrivedDay <= end && end - bornDay >= 5 * DAYS_PER_YEAR,
        );
        expect(Number(knew)).toBe(met.length);
      }
    }
    expect(counted).toBeGreaterThan(20);
  });

  it('lives with a partner only once they share a house', () => {
    const { state } = runColonyUntil(
      createExperiment(findPreset('maren'), 2, { party: 'crew' }),
      300,
    );
    const person = known(state)!;
    const homeOn = (id: number, day: number): number | null =>
      state.people[id]!.homes.findLast((home) => home.day <= day)!.house;
    const seen = new Set<string>();
    for (let day = 0; day <= 300; day += 10) {
      const bond = person.partners.find(({ from }) => from <= day);
      if (!bond) continue;
      const mate = state.people[bond.id]!.name.split(' ')[0]!;
      const together = homeOn(person.id, day) === homeOn(bond.id, day);
      const line = knownLine(state, person, day);
      if (together) expect(line).toContain(`and lives with ${mate}.`);
      else expect(line).toMatch(new RegExp(`\\d\\. (Her|His) partner ${mate} lives here too\\.$`));
      seen.add(String(together));
    }
    expect([...seen].sort()).toEqual(['false', 'true']);
  });

  it('is never gone without a word, however long the last moment was ago', () => {
    for (const state of runs) {
      const person = known(state)!;
      if (!person.end) continue;
      const late = person.end.day + 20 * DAYS_PER_YEAR;
      const line = knownLine(state, person, late, person.end.day - 1);
      expect(line).toMatch(/ (died|went home) in /);
    }
  });
});
