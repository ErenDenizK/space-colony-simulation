import { describe, expect, it } from 'vitest';
import { knownOf } from '../../src/app/edges/meaning.ts';
import { between } from '../../src/app/edges/strip.ts';
import type { TimelineContent } from '../../src/app/timeline.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';

const YEAR = 365;

/** As much of a colony as the strip asks for: who came, and who is gone. */
const colonyOf = (...lives: [name: string, came: number, gone: number | null][]): ColonyState =>
  ({
    people: lives.map(([name, came, gone], id) => ({
      ...{ id, name, arrivedDay: came * YEAR, parents: null },
      end: gone === null ? null : { day: gone * YEAR, kind: 'died' },
    })),
  }) as unknown as ColonyState;

const state = colonyOf(['Ada', 0, null], ['Ben', 0, 5], ['Cem', 3, null]);
const content: TimelineContent = {
  state,
  years: 100,
  marks: [{ day: 4 * YEAR, text: 'The door does not close.' }],
};
const at = (year: number): { day: number; told: null; light: null } => ({
  day: year * YEAR,
  told: null,
  light: null,
});

describe('what the strip says about a day', () => {
  it('counts who lived there', () => {
    expect(knownOf(content, 10 * YEAR, at(4))).toEqual({ year: '4', who: '', words: '3 people' });
    expect(knownOf(content, 10 * YEAR, at(6)).words).toBe('2 people');
  });

  it('names what happened instead', () => {
    const meant = { ...at(4), told: content.marks[0]! };
    expect(knownOf(content, 10 * YEAR, meant).words).toBe('The door does not close.');
  });

  it('gives away nothing that has not been seen', () => {
    expect(knownOf(content, 3 * YEAR, at(4)).words).toBe('Nobody knows');
    const ben = { ...at(0), light: { person: 1, future: 0 } };
    expect(knownOf(content, 3 * YEAR, ben)).toEqual({ year: '0', who: 'Ben', words: 'arrives' });
    expect(knownOf(content, 6 * YEAR, ben).words).toBe('arrives, and dies in year 5');
  });

  it('counts both futures once they differ', () => {
    const other = {
      state: colonyOf(['Ada', 0, null], ['Ben', 0, 5], ['Cem', 3, 6]),
      day: 2 * YEAR,
    };
    const both = { ...content, other };
    expect(knownOf(both, 10 * YEAR, at(1)).words).toBe('2 people');
    expect(knownOf(both, 10 * YEAR, at(4)).words).toBe('3 | 3 people');
    expect(knownOf(both, 10 * YEAR, at(8)).words).toBe('2 | 1 people');
    const empty = { ...both, other: { state: colonyOf(['Ada', 0, 7]), day: 2 * YEAR } };
    expect(knownOf(empty, 10 * YEAR, at(8)).words).toBe('2 | 0 people');
  });
});

describe('the way of the line', () => {
  const rest = { first: 158, last: 274, line: 15 };
  const open = { first: 12, last: 555, line: 37 };

  it('begins and ends where it should', () => {
    expect(between(rest, open, 0)).toEqual(rest);
    expect(between(rest, open, 1)).toEqual(open);
  });

  it('has risen over the words of its row before it comes to them', () => {
    for (let share = 0; share <= 1; share += 0.01) {
      const { first, line } = between(rest, open, share);
      // The year ends 10 pixels before the line and is 9 pixels high over the middle of the row.
      if (first < 148) expect(line).toBeGreaterThan(rest.line + 9);
    }
  });

  it('stretches to both sides, and only outward', () => {
    let before = rest;
    for (let share = 0; share <= 1; share += 0.01) {
      const now = between(rest, open, share);
      expect(now.first).toBeLessThanOrEqual(before.first);
      expect(now.last).toBeGreaterThanOrEqual(before.last);
      before = now;
    }
  });
});
