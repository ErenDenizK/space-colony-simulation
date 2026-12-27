import { describe, expect, it } from 'vitest';
import { isNow, nextStep, wordsFor, type Watching } from '../../src/app/watching.ts';

const today: Watching = { shared: true, playing: false, apart: false, day: 9130, lastDay: 9130 };

/** Everything that a visitor of the shared colony, or of another one, can be looking at. */
const all: Watching[] = [true, false].flatMap((shared) =>
  [true, false].flatMap((playing) =>
    [true, false].flatMap((apart) =>
      [0, 2658, 9129.5, 9130].map((day) => ({ shared, playing, apart, day, lastDay: 9130 })),
    ),
  ),
);

describe('what a visitor looks at', () => {
  it('is the colony of today only when nothing else is told', () => {
    expect(isNow(today)).toBe(true);
    expect(isNow({ ...today, day: 9120 })).toBe(false);
    expect(isNow({ ...today, playing: true })).toBe(false);
    expect(isNow({ ...today, shared: false })).toBe(false);
  });

  it('is not today when the life of somebody who died long ago has been told', () => {
    const life = { ...today, apart: true, day: 4930, lastDay: 4930 };
    expect(isNow(life)).toBe(false);
    expect(nextStep(life)).toBe('begin');
    expect(wordsFor(life)).toBe('Play');
  });

  it('leads back to today from everywhere else in the shared colony', () => {
    expect(nextStep({ ...today, day: 2658 })).toBe('back to now');
    expect(nextStep({ ...today, day: 9129.5 })).toBe('back to now');
    // Within a life, the button goes on with that life.
    expect(nextStep({ ...today, day: 2658, apart: true })).toBe('go on');
  });

  it('has a button that promises only what it does', () => {
    for (const one of all) {
      const step = nextStep(one);
      const words = wordsFor(one);
      expect(words === 'Pause').toBe(one.playing);
      expect(words === 'Back to today').toBe(step === 'back to now');
      if (words === 'From the landing on') expect([step, isNow(one)]).toEqual(['begin', true]);
      if (!one.shared) expect(['Play', 'Pause']).toContain(words);
    }
  });
});
