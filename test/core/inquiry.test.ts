/** Which lives are lived to find out what ended a town, and in which order. */

import { describe, expect, it } from 'vitest';
import { whatDecided } from '../../src/core/colony/causes.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { Inquiry, lookInto } from '../../src/core/colony/inquiry.ts';
import { Past, type Errand, type Life } from '../../src/core/colony/second-lives.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

// A town on Mars that voted to go home in its third year, after a storm in the dark and cold.
const past = new Past(createExperiment(findPreset('mars'), 1));
const { state } = past.whole;
const storm = state.log.find(({ kind, weight }) => kind === 'storm' && weight === 2)!;
const vote = state.log.find(({ text }) => text.startsWith('The colony votes to go home'))!;

const goes = ({ goal }: Errand): Life => ({ livesOn: true, day: goal, end: null });
const ends = ({ day, goal }: Errand): Life => ({
  livesOn: false,
  day: Math.round((day + goal) / 2),
  end: 'hunger',
});

/** Answers every errand of a search without living it, and tells what was asked for. */
function pretend(inquiry: Inquiry, live: (errand: Errand) => Life): Errand[] {
  const asked: Errand[] = [];
  for (;;) {
    const errands = inquiry.wanted();
    if (errands.length === 0) return asked;
    for (const errand of errands) inquiry.learn(errand, live(errand));
    asked.push(...errands);
  }
}

describe('a past that is lived again', () => {
  it('always brings the same life for the same errand, whatever came before it', () => {
    const errand = { day: 720, goal: 2000, luck: 3, without: storm.id, landing: null };
    const first = past.live(errand);
    past.live({ ...errand, luck: 4 });
    past.live({ ...errand, without: null });
    expect(past.live(errand)).toEqual(first);
    expect(new Past(createExperiment(findPreset('mars'), 1)).live(errand)).toEqual(first);
  });

  it('is the past that the page has shown', () => {
    const shown = runColony(createExperiment(findPreset('mars'), 1));
    expect(state.outcome).toEqual(shown.state.outcome);
    expect(state.log).toEqual(shown.state.log);
  });
});

describe('the search for what decided an end', () => {
  it('finds that the town would have held on without the storm', () => {
    const inquiry = new Inquiry(past.whole);
    lookInto(past, inquiry, storm);
    const cause = inquiry.causeOf(storm)!;
    expect(cause.verdict).toBe('decided');
    expect(cause.least).toBeGreaterThan(0);
    expect(cause.pairs.of).toBeGreaterThanOrEqual(20);
    expect(cause.was).toHaveLength(cause.pairs.of);
    expect(cause.now).toHaveLength(cause.pairs.of);
  });

  it('does not depend on the order in which the lives come back', () => {
    const search = (turn: (errands: Errand[]) => Errand[]): unknown => {
      const inquiry = new Inquiry(past.whole, { most: 20 });
      for (let i = 0; i < 12; i += 1)
        for (const errand of turn(inquiry.wanted()))
          inquiry.learn(
            errand,
            (errand.luck * 7 + errand.day) % 5 > 1 ? goes(errand) : ends(errand),
          );
      return [inquiry.wanted(), inquiry.findings()];
    };
    expect(search((errands) => errands.toReversed())).toEqual(search((errands) => errands));
  });

  it('looks at other landings, and at nothing else, where no such town lasts', () => {
    const inquiry = new Inquiry(past.whole);
    // Only half of the people would have saved them.
    const asked = pretend(inquiry, (errand) => (errand.landing === 1 ? goes : ends)(errand));
    expect(asked.every(({ day, without }) => day === 0 && without === null)).toBe(true);
    const answer = whatDecided(inquiry.findings(), true);
    expect(answer.kind === 'landing' && answer.saves.map(({ label }) => label)).toEqual([
      'With half the people',
    ]);
    expect(inquiry.likeliest()).toBeNull();
  });

  it('goes to the day on which the chance falls, and takes out what came then', () => {
    const inquiry = new Inquiry(past.whole);
    const asked = pretend(inquiry, (errand) =>
      (errand.day < storm.day || errand.without === storm.id ? goes : ends)(errand),
    );
    expect(asked.length).toBeLessThan(400);
    const answer = whatDecided(inquiry.findings(), true);
    expect(answer.kind === 'event' && answer.causes.map(({ event }) => event.id)).toContain(
      storm.id,
    );
  });

  it('comes to an end where nothing makes a difference', () => {
    const inquiry = new Inquiry(past.whole, { patience: 200 });
    const asked = pretend(inquiry, (errand) => (errand.luck % 2 ? goes : ends)(errand));
    expect(asked.length).toBeLessThan(500);
    expect(whatDecided(inquiry.findings(), true).kind).toBe('luck');
  });

  it('proposes a vote to go home before the cold and the dark', () => {
    const inquiry = new Inquiry(past.whole);
    expect(inquiry.likeliest()!.event).toBe(undoingOf(state, vote)!.event);
  });

  it('asks only about towns that have ended', () => {
    const alive = runColony({ ...createExperiment(findPreset('mars'), 2), years: 2 });
    expect(() => new Inquiry(alive)).toThrow('has not ended');
  });
});
