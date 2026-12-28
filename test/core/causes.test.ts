/** Causes that are tried and not only told: one event is taken out, and the town lives again. */

import { describe, expect, it } from 'vitest';
import { sayCause, sayFindings } from '../../src/core/colony/cause-words.ts';
import {
  costOf,
  Inquiry,
  joinCauses,
  judge,
  whatDecided,
  type Findings,
  type TriedCause,
} from '../../src/core/colony/causes.ts';
import { runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import type { ColonyEvent, EventKind } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { RandomStream } from '../../src/core/random.ts';

const PAIRS = 20;

describe('taking an event out of the past', () => {
  const towns = [
    createExperiment(findPreset('mars'), 2, {}, 25),
    createExperiment(findPreset('venus'), 2, {}, 15),
    createExperiment(generatePlanet(9), 1, {}, 40),
  ].map((experiment) => ({ experiment, state: runColony(experiment).state }));

  /** The first event of a kind that can be taken out, in any of the towns. */
  function find(kind: EventKind) {
    for (const { experiment, state } of towns)
      for (const event of state.log) {
        const undoing = event.kind === kind ? undoingOf(state, event) : null;
        if (undoing && undoing.event === event.id) return { experiment, state, event, undoing };
      }
    throw new Error(`No ${kind} that can be taken out in any of these towns.`);
  }

  it.each([
    'storm',
    'blight',
    'outbreak',
    'failure',
    'death',
    'election',
    'support-changed',
  ] as const)('makes one %s not happen, and leaves everything before it as it was', (kind) => {
    const { experiment, state, event, undoing } = find(kind);
    const interventions = [undoing.intervention];
    const { log } = runColonyUntil({ ...experiment, interventions }, undoing.until).state;
    const before = ({ day }: ColonyEvent): boolean => day <= undoing.day;
    expect(log.filter(before)).toEqual(state.log.filter(before));
    expect(log.some(({ day, text }) => day === event.day && text === event.text)).toBe(false);
  });

  it('leaves alone what only follows from something else', () => {
    const { state } = towns[0]!;
    for (const event of state.log)
      if (['landing', 'birth', 'built', 'repaired', 'end'].includes(event.kind))
        expect(undoingOf(state, event)).toBeNull();
  });
});

describe('the measure of doubt', () => {
  it('agrees with Agresti and Min on a pair of outcomes', () => {
    // Half a pair is added to each of the four outcomes: 11.5 and 0.5 of 22.
    const { cost, least, most } = costOf({ of: 20, saved: 11, spoiled: 0 });
    expect(cost).toBeCloseTo(0.55);
    expect((least + most) / 2).toBeCloseTo(0.5);
    expect((most - least) / 2).toBeCloseTo((1.96 * Math.sqrt(12 - 11 * 0.5)) / 22);
  });

  it('says nothing from a few lives', () => {
    expect(judge({ of: 5, saved: 5, spoiled: 0 })).toBe('open');
    expect(judge({ of: 8, saved: 3, spoiled: 1 })).toBe('open');
  });

  it('tells a clear cause from none', () => {
    expect(judge({ of: PAIRS, saved: 19, spoiled: 0 })).toBe('decided');
    expect(judge({ of: PAIRS, saved: 0, spoiled: 0 })).toBe('nothing');
    expect(judge({ of: 100, saved: 18, spoiled: 3 })).toBe('part');
  });

  it('hardly ever blames what did nothing, although it looks after every pair', () => {
    let blamed = 0;
    for (let town = 0; town < 400; town += 1) {
      const random = new RandomStream(town, 'doubt');
      const pairs = { of: 0, saved: 0, spoiled: 0 };
      while (judge(pairs) === 'open' && pairs.of < 100) {
        const [was, now] = [random.chance(0.5), random.chance(0.5)];
        pairs.of += 1;
        if (now && !was) pairs.saved += 1;
        if (was && !now) pairs.spoiled += 1;
      }
      if (judge(pairs) === 'decided') blamed += 1;
    }
    expect(blamed / 400).toBeLessThan(0.04);
  });
});

describe('the search for what decided an end', () => {
  // A town on Mars that voted to go home in its third year, after a storm in the dark and cold.
  const experiment = createExperiment(findPreset('mars'), 1);
  const inquiry = new Inquiry(experiment);
  const { state } = inquiry.whole;
  const storm = state.log.find(({ kind, weight }) => kind === 'storm' && weight === 2)!;

  it('finds that the town would have held on without the storm', () => {
    while (inquiry.ask(storm));
    const cause = inquiry.causeOf(storm)!;
    expect(cause.verdict).toBe('decided');
    expect(cause.least).toBeGreaterThan(0);
    expect(cause.now.livedOn).toBeGreaterThan(cause.was.livedOn);
    expect(sayCause(cause)[0]).toBe('This decided it.');
  });

  it('gives the same answer when two hands share the lucks', () => {
    const parts = [0, 1].map((index) => {
      const half = new Inquiry(experiment, { hand: { index, of: 2 } });
      for (let i = 0; i < 8; i += 1) half.ask(storm);
      return half.causeOf(storm)!;
    });
    const alone = new Inquiry(experiment);
    for (let i = 0; i < 16 && alone.ask(storm); i += 1);
    const joined = joinCauses(parts)!;
    expect(joined.pairs.of).toBe(8);
    expect(joined.pairs).toEqual(alone.causeOf(storm)!.pairs);
  });

  it('asks only about towns that have ended', () => {
    const alive = { ...createExperiment(findPreset('mars'), 2), years: 2 };
    expect(() => new Inquiry(alive)).toThrow('has not ended');
  });
});

describe('the answer in words', () => {
  const chance = (day: number, livedOn: number) => ({ day, livedOn, of: 20 });
  const nothing: Findings = { lives: 0, chances: [], causes: [], suspects: 0, landings: [] };

  it('says that nobody can tell before anything is known', () => {
    expect(whatDecided(nothing).kind).toBe('open');
    expect(sayFindings(nothing, 5000)).toEqual(['Nobody can tell yet what decided it.']);
  });

  it('tells what a few lives show so far, without calling it an answer', () => {
    const few = (day: number, livedOn: number) => ({ day, livedOn, of: 2 });
    const [first, second] = sayFindings(
      { ...nothing, chances: [few(0, 2), few(900, 1), few(1800, 0)] },
      3700,
    );
    expect(first).toBe('Nobody can tell yet what decided it.');
    expect(second).toBe(
      'So many of them lasted 10 years longer than year 10 so far: 2 of 2 from the landing on, 1 of 2 from year 2 on, and 0 of 2 from year 4 on.',
    );
  });

  it('goes back to the landing where hardly any such town lasts', () => {
    const [first, second] = sayFindings(
      { ...nothing, chances: [chance(0, 0), chance(900, 0)] },
      5110,
    );
    expect(first).toBe('It was decided on the day of the landing.');
    expect(second).toContain('None of 20 towns');
  });

  it('blames the landing where another one would have saved most towns', () => {
    const saved = {
      label: 'With twice the cargo',
      was: { livedOn: 4, of: 20 },
      now: { livedOn: 19, of: 20 },
      verdict: 'decided',
    } as unknown as Findings['landings'][number];
    const chances = [chance(0, 4), chance(900, 0)];
    const lines = sayFindings({ ...nothing, chances, landings: [saved] }, 5110);
    expect(lines[1]).toContain('Only 4 of 20 towns');
    expect(lines[2]).toBe('With twice the cargo, 19 of 20 do.');
  });

  it('says so where the chance fades and no single thing takes it', () => {
    const chances = [chance(0, 18), chance(3650, 16), chance(7300, 3)];
    const [first, second] = sayFindings({ ...nothing, chances }, 9000);
    expect(first).toBe('No single thing that we tried decided it.');
    expect(second).toContain('In year 10');
    // As long as something could still have done it, nobody says that nothing did.
    expect(whatDecided({ ...nothing, chances, suspects: 1 }).kind).toBe('open');
  });

  it('keeps apart what was lost already and what nobody can tell', () => {
    const cause = {
      undoing: { label: 'Without the storm', until: 800, isGift: false },
      was: { livedOn: 0, of: 20 },
      now: { livedOn: 0, of: 20 },
      cost: 0,
      least: -0.1,
      most: 0.1,
      verdict: 'nothing',
      instead: [],
    } as unknown as TriedCause;
    expect(sayCause(cause)[0]).toContain('lost already');
    expect(sayCause({ ...cause, verdict: 'open', most: 0.4 })[0]).toContain('Nobody can tell yet');
  });
});
