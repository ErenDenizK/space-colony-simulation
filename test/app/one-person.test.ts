import { expect, it } from 'vitest';
import { peopleInWords } from '../../src/app/timeline.ts';
import { spokenDays } from '../../src/core/colony/colony.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';

it('counts one person as one person, and one day as one day', () => {
  const alone = { people: [{ arrivedDay: 0, end: null }] } as unknown as ColonyState;
  expect(peopleInWords(alone, 10)).toBe('1 person');
  expect(spokenDays(1)).toBe('1 day');
});
