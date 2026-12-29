import { describe, expect, it } from 'vitest';
import { answerOfSky, deedsFor } from '../../src/app/deeds.ts';
import { continueColony, runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { askedOf, readQuestion, writeQuestion } from '../../src/core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { statusAt } from '../../src/view/windows.ts';

const experiment = createExperiment(findPreset('mars'), 4, {}, 30);
const lived = runColony(experiment);
const { state } = lived;
const day = 12 * DAYS_PER_YEAR;
const at = (kind: string) =>
  state.structures.find((one) => one.kind === kind && statusAt(one, day) === 'working')!;
const wordsAt = (asked: Parameters<typeof deedsFor>[0], on = day): string[] =>
  deedsFor(asked, state, experiment, on).map(({ words }) => words);

describe('what can be done to a colony', () => {
  it('is found at the thing that it concerns', () => {
    expect(wordsAt({ kind: 'structure', structure: at('reactor').id })).toContain('Make it new');
    expect(wordsAt({ kind: 'structure', structure: at('house').id })).toEqual([
      'Send half of the people home',
    ]);
    expect(wordsAt({ kind: 'structure', structure: at('workshop').id })).toContain(
      'Burn the spare parts',
    );
    expect(wordsAt({ kind: 'sky' }).filter((words) => words.startsWith('Send'))).toHaveLength(3);
  });

  it('is nothing to people, to stones, or before and after a colony', () => {
    expect(wordsAt({ kind: 'stone', person: 0 })).toEqual([]);
    expect(wordsAt({ kind: 'sitters', people: [0] })).toEqual([]);
    expect(wordsAt({ kind: 'sky' }, state.clock.day)).toEqual([]);
  });

  it('happens on the shown day, never before it, and fits into a link', () => {
    for (const asked of [
      { kind: 'sky' } as const,
      { kind: 'structure', structure: at('reactor').id } as const,
      { kind: 'structure', structure: at('workshop').id } as const,
    ])
      for (const { question } of deedsFor(asked, state, experiment, day)) {
        expect(question.intervention.day).toBeGreaterThanOrEqual(day);
        expect(question.intervention.day).toBeLessThan(day + 30);
        expect(readQuestion(state, writeQuestion(question))).toEqual(question);
      }
  });

  it('leaves the past as it was and changes what comes', () => {
    const [first] = deedsFor({ kind: 'sky' }, state, experiment, day);
    const from = runColonyUntil(experiment, first!.question.day);
    const now = continueColony(from, askedOf(experiment, first!.question, true, null)).state;
    const past = (one: typeof state): unknown[] => one.log.filter((event) => event.day <= day);
    expect(past(now)).toEqual(past(state));
    expect(now.people.length).toBeGreaterThan(state.people.length);
  });
});

describe('the sky', () => {
  it('tells of storms and ships up to the shown day, and of nothing later', () => {
    const early = answerOfSky(state, lived.facts, 0).text;
    expect(early).toContain('No storm has come yet.');
    const [storm] = state.environment.storms;
    if (!storm) return;
    expect(answerOfSky(state, lived.facts, storm.startDay + 1).text).toContain('blowing');
    expect(answerOfSky(state, lived.facts, storm.endDay + 1).text).toContain('The last storm');
  });
});
