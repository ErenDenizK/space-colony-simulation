import { describe, expect, it } from 'vitest';
import { tellBoth, Telling } from '../../src/app/beats.ts';
import {
  compareFutures,
  fateOf,
  judgeLuck,
  judgeLucks,
  type Trial,
} from '../../src/core/colony/compare.ts';
import { continueColony, runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import {
  askedOf,
  questionAbout,
  questionsAt,
  readQuestion,
  writeQuestion,
} from '../../src/core/colony/questions.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

// A colony of a work crew without a star that lives for sixty years and then runs out of spare parts.
const experiment = createExperiment(
  PRESETS.find(({ id }) => id === 'starless')!,
  3,
  { party: 'crew' },
);
const lived = runColony(experiment);
const was = { state: lived.state, report: writeReport(lived) };
const end = lived.state.outcome!.day;

describe('questions about a colony', () => {
  it('can be written into an address and read back', () => {
    const asked = [
      ...[2, 20, 40].flatMap((year) => questionsAt(was.state, experiment, year * DAYS_PER_YEAR)),
      ...was.state.log.flatMap((event) => questionAbout(was.state, event) ?? []),
    ];
    expect(asked.length).toBeGreaterThan(20);
    for (const question of asked) {
      const text = writeQuestion(question);
      expect(encodeURIComponent(text)).toBe(text);
      expect(readQuestion(was.state, text)).toEqual(question);
    }
  });

  it('make sense only while people live there', () => {
    expect(questionsAt(was.state, experiment, end + 100)).toEqual([]);
    for (const text of ['', 'x', '100_dance', '100_renew_99999', `${end + 100}_people_9`, '1_2_3'])
      expect(readQuestion(was.state, text)).toBeNull();
  });

  it('start with the blow that has just come', () => {
    const blow = was.state.log.find((event) => event.kind === 'quake' && event.weight > 0)!;
    const [first] = questionsAt(was.state, experiment, blow.day + 5);
    expect(first!.intervention.day).toBeLessThanOrEqual(blow.day);
    expect(first!.day).toBeLessThan(blow.day);
  });

  it('leave everything before the change as it was, and bring the blow with every luck', () => {
    const blow = was.state.log.find(
      (event) => event.kind === 'outbreak' && event.weight > 0 && event.day > 0.4 * end,
    )!;
    const question = questionAbout(was.state, blow)!;
    const shared = runColonyUntil(experiment, question.day);
    const spared = continueColony(shared, askedOf(experiment, question, true, null)).state;
    const other = continueColony(shared, askedOf(experiment, question, false, 5)).state;
    const before = (log: typeof spared.log): string[] =>
      log.filter(({ day }) => day <= question.day).map(({ text }) => text);
    expect(before(spared.log)).toEqual(before(was.state.log));
    expect(spared.log.some(({ day, kind }) => day === blow.day && kind === 'outbreak')).toBe(false);
    expect(other.log.some(({ day, text }) => day === blow.day && text === blow.text)).toBe(true);
    expect(other.log.length).not.toBe(was.state.log.length);
  });
});

describe('the comparison of two futures', () => {
  const question = questionsAt(was.state, experiment, 40 * DAYS_PER_YEAR).find(
    ({ intervention }) => intervention.kind === 'send-ship',
  )!;
  const shared = runColonyUntil(experiment, question.day);
  const run = continueColony(shared, askedOf(experiment, question, true, null));
  const now = { state: run.state, report: writeReport(run) };

  it('names a step on the way to the end that the other future does not have', () => {
    const { headline, sentences, partingDay } = compareFutures(was, now, question);
    expect(headline).toMatch(/^With the ship, .+\.$/);
    expect(partingDay).toBeGreaterThan(question.day);
    expect(partingDay).toBeLessThanOrEqual(end);
    expect(sentences.length).toBeGreaterThanOrEqual(2);
    for (const sentence of sentences) expect(sentence).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('finds no difference between a colony and itself', () => {
    const { headline, sentences, partingDay } = compareFutures(was, was, question);
    expect(headline).toBe('With the ship, it ends just the same.');
    expect(sentences).toHaveLength(1);
    expect(partingDay).toBeNull();
  });

  it('is told in the order of time, with every moment named by its future', () => {
    const beats = tellBoth(was.state, now.state, question);
    const days = beats.map(({ day }) => day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    for (const { day, future } of beats) expect(future === undefined).toBe(day <= question.day);
    expect(beats.some(({ future }) => future === 'as it was')).toBe(true);
    expect(beats.some(({ future }) => future === 'with the ship')).toBe(true);
    const telling = new Telling([was.state, now.state], beats);
    // Two futures side by side hold more to read than one, but nobody watches for longer than this.
    expect(telling.seconds).toBeLessThan(120);
    expect(telling.dayAt(telling.secondsAt(question.day))).toBeCloseTo(question.day, -3);
  });
});

describe('the verdict over many lucks', () => {
  const fate = (alive: boolean, year = 60) => ({ alive, day: year * DAYS_PER_YEAR, people: 9 });
  const trials = (pairs: [boolean, boolean][]): Trial[] =>
    pairs.map(([before, after], luck) => ({ luck, was: fate(before), now: fate(after) }));
  const many = (n: number, pair: [boolean, boolean]): [boolean, boolean][] =>
    Array.from({ length: n }, () => pair);
  const judge = (pairs: [boolean, boolean][], shown: [boolean, boolean] = [false, true]): string =>
    judgeLucks(trials(pairs), trials([shown])[0]!, 'With the ship');

  it('speaks of help only where luck is no longer a likely reason', () => {
    expect(judge([...many(12, [false, true]), ...many(8, [false, false])])).toMatch(/helped/);
    expect(judge([...many(12, [true, false]), ...many(8, [true, true])])).toMatch(/worse/);
    expect(judge([...many(3, [false, true]), ...many(17, [false, false])])).toMatch(/Luck decides/);
    expect(judge(many(20, [true, true]))).toMatch(/either way/);
    expect(judge(many(20, [false, false]))).toMatch(/Nothing saves them/);
  });

  it('warns when the pair that was seen is not like the others', () => {
    const pairs = [...many(12, [false, true]), ...many(8, [false, false])];
    expect(judge(pairs, [true, false])).toMatch(/exception/);
    expect(judge(pairs, [false, true])).not.toMatch(/exception/);
  });

  it('says how much luck alone could have done', () => {
    expect(judgeLuck(trials(many(20, [false, false])))).toMatch(/never/);
    expect(judgeLuck(trials(many(20, [true, true])))).toMatch(/whatever luck/);
    expect(judgeLuck(trials([...many(9, [true, true]), ...many(11, [false, false])]))).toMatch(
      /toss-up/,
    );
  });

  it('counts the living at the end', () => {
    expect(fateOf(was.state)).toEqual({ day: end, alive: false, people: 0 });
  });
});
