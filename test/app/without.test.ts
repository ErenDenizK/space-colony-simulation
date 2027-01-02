import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { lineOf, peopleAt, type Count, type Line } from '../../src/app/line-of-people.ts';
import { sayWithout, SecondLives, type GrowingLine } from '../../src/app/without.ts';
import type { WithoutOrder, WithoutReply } from '../../src/app/without-worker.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const experiment = createExperiment(findPreset('mars'), 1);
const { state } = runColony(experiment);
const storm = undoingOf(
  state,
  state.log.find(({ text }) => text.startsWith('A great dust storm'))!,
)!;

const scope = {
  onmessage: null as ((event: { data: WithoutOrder }) => void) | null,
  postMessage: vi.fn<(reply: WithoutReply) => void>(),
};
beforeAll(async () => {
  vi.stubGlobal('self', scope);
  await import('../../src/app/without-worker.ts');
});
afterAll(() => void vi.unstubAllGlobals());

/** A worker that answers at once, in the same thread. */
function startHere(): Worker {
  const worker = {
    onmessage: null as ((event: { data: WithoutReply }) => void) | null,
    onerror: null,
    terminate: vi.fn(),
    postMessage: (data: WithoutOrder) => scope.onmessage!({ data }),
  };
  scope.postMessage.mockImplementation((data) => worker.onmessage?.({ data }));
  return worker as unknown as Worker;
}

describe('a town without one of its events', () => {
  const until = 20 * DAYS_PER_YEAR;
  const told: (GrowingLine | null)[] = [];
  beforeAll(() => {
    new SecondLives(experiment, startHere).ask(storm, until, (line) => told.push(line));
  });

  it('is the same town up to that day, and lives another life after it', () => {
    const was = lineOf(state, until);
    const now = told.at(-1)!;
    expect(now.isDone).toBe(true);
    const shared = was.counts.filter(([day]) => day <= storm.day);
    expect(now.counts.slice(0, shared.length)).toEqual(shared);
    expect(was.end).not.toBeNull();
    expect(now.end?.day ?? Infinity).toBeGreaterThan(was.end!.day);
  });

  it('grows a year at a time, and never goes back', () => {
    expect(told.length).toBeGreaterThan(5);
    const days = told.at(-1)!.counts.map(([day]) => day);
    expect(days).toEqual([...new Set(days)].sort((a, b) => a - b));
    expect(days.at(-1)).toBeLessThanOrEqual(until);
  });

  it('tells nothing of a day that nobody has seen', () => {
    const seen = storm.until + 200;
    expect(lineOf(state, seen).end).toBeNull();
    expect(lineOf(state, seen).counts.every(([day]) => day <= seen)).toBe(true);
    let last: GrowingLine | null = null;
    new SecondLives(experiment, startHere).ask(storm, seen, (line) => (last = line));
    expect(last!.counts.every(([day]) => day <= seen)).toBe(true);
  });
});

describe('the sentence about two lines', () => {
  const line = (endYear: number | null, ...people: number[]): Line => ({
    counts: people.map((n, year): Count => [year * DAYS_PER_YEAR, n]),
    end: endYear === null ? null : { day: endYear * DAYS_PER_YEAR + 30, kind: 'died-out' },
  });
  const say = (was: Line, now: Line, year: number): string =>
    sayWithout('Perch', 'Without the storm', was, now, year * DAYS_PER_YEAR);

  it('counts the years that stand on the page', () => {
    expect(say(line(4, 9), line(7, 9), 100)).toBe(
      'Without the storm, Perch lives 3 years longer, until year 7.',
    );
    expect(say(line(4, 9), line(3, 9), 100)).toBe(
      'Without the storm, Perch ends 1 year sooner, in year 3.',
    );
    expect(say(line(4, 9), line(4, 9), 100)).toBe(
      'Without the storm, Perch ends all the same, in year 4.',
    );
  });

  it('says who lives there where only one of them ends', () => {
    expect(say(line(4, 9), line(null, 9, 40), 100)).toBe(
      'Without the storm, Perch does not end in year 4. 40 people live there in year 100.',
    );
    expect(say(line(null, 9), line(4, 9), 100)).toBe('Without the storm, Perch ends in year 4.');
  });

  it('says that the rest is not known while nobody has seen it', () => {
    expect(
      sayWithout('Perch', 'Without the storm', line(null, 40), line(null, 60), 365, true),
    ).toBe(
      'Without the storm, 60 people live there and not 40, in year 1, as far as you have seen.',
    );
  });

  it('calls a small difference none', () => {
    expect(say(line(null, 40), line(null, 41), 1)).toContain('as many people live there in year 1');
    expect(say(line(null, 40), line(null, 60), 1)).toContain(
      '60 people live there and not 40, in year 1.',
    );
    expect(peopleAt(line(1, 40), 2 * DAYS_PER_YEAR)).toBe(0);
  });
});
