import { describe, expect, it } from 'vitest';
import { foundersOf, known, knownLine } from '../../src/app/known.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

const runs = PRESETS.map((planet) => runColony(createExperiment(planet, 1)).state);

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

describe('the person a visitor gets to know', () => {
  it('is the youngest who lands, whatever becomes of them', () => {
    for (const state of runs) {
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
