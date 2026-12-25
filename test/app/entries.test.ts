/** The log as the visitor reads it. */

import { describe, expect, it } from 'vitest';
import {
  addEvent,
  describeEntry,
  monthOf,
  newsOf,
  reasonsOf,
  repeatedFacts,
  type Entry,
} from '../../src/app/entries.ts';
import { paceAt, populationOn } from '../../src/app/timeline.ts';
import {
  addStructure,
  living,
  record,
  recordDeaths,
  setStatus,
} from '../../src/core/colony/colony.ts';
import { foundColony } from '../../src/core/colony/engine.ts';
import { breakStructure } from '../../src/core/colony/trouble.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const WHY = [{ fact: 'A test.' }];

function landed() {
  return foundColony(createExperiment(findPreset('mars'), 1));
}

describe('the number of people', () => {
  it('counts everyone from the landing to the last day', () => {
    const { state } = landed();
    expect(populationOn(state, 0)).toBe(24);
    state.people[0]!.end = { day: 50, kind: 'died', cause: 'illness', event: 0 };
    expect(populationOn(state, 49)).toBe(24);
    expect(populationOn(state, 50)).toBe(23);
  });
});

describe('the log', () => {
  it('counts deaths of the same kind within a year as one line', () => {
    const context = landed();
    const { state } = context;
    const people = [...living(state)];
    const entries: Entry[] = [];
    for (let i = 0; i < 3; i += 1) {
      state.clock.day = 400 + i * 30;
      const event = recordDeaths(
        context,
        people.slice(i * 2, i * 2 + 2),
        'hunger',
        WHY,
        'of hunger',
      );
      addEvent(entries, state, state.log[event]!);
    }
    expect(entries).toHaveLength(1);
    expect(describeEntry(state, entries[0]!)).toBe('6 people die of hunger.');
    state.clock.day = 900;
    const later = recordDeaths(context, people.slice(6, 7), 'hunger', WHY, 'of hunger');
    expect(addEvent(entries, state, state.log[later]!)).toBe(entries[1]);
  });

  it('names machines together, and keeps one machine that fails twice apart', () => {
    const context = landed();
    const { state } = context;
    const entries: Entry[] = [];
    const fields = [addStructure(context, 'foundry'), addStructure(context, 'foundry')];
    for (const field of fields) {
      const event = breakStructure(context, field, WHY, 'It breaks down.');
      addEvent(entries, state, state.log[event]!);
    }
    expect(describeEntry(state, entries[0]!)).toBe('2 foundries break down.');
    const twice: Entry[] = [];
    for (let i = 0; i < 2; i += 1) {
      setStatus(state, fields[0]!, 'working');
      const event = breakStructure(context, fields[0]!, WHY, 'Foundry 1 breaks down.');
      addEvent(twice, state, state.log[event]!);
    }
    expect(describeEntry(state, twice[0]!)).toBe('Foundry 1 breaks down.');
  });

  it('says a repeated sentence once', () => {
    const { state } = landed();
    const entries: Entry[] = [];
    for (let i = 0; i < 2; i += 1) {
      const event = record(state, {
        kind: 'shortage',
        weight: 1,
        text: 'It is dark.',
        causes: WHY,
      });
      addEvent(entries, state, state.log[event]!);
    }
    expect(entries).toHaveLength(1);
    expect(describeEntry(state, entries[0]!)).toBe('It is dark.');
  });

  it('tells the first storms one by one, and later ones in one line for ten years', () => {
    const { state } = landed();
    state.log.length = 0;
    for (let year = 1; year < 20; year += 1) {
      state.clock.day = year * 365;
      record(state, { kind: 'storm', weight: 1, text: 'A storm rises.', causes: WHY });
    }
    state.clock.day = 20 * 365;
    const news = newsOf(state);
    expect(news.filter((event) => event.kind === 'storm')).toHaveLength(3);
    const sums = news.filter((event) => event.id < 0).map((event) => event.text);
    expect(sums).toEqual([
      'Ten years in short: The colony came through 9 storms.',
      'Ten years in short: The colony came through 10 storms.',
    ]);
    // The reason is told with the first storm, and not with the next two.
    expect(repeatedFacts(state, news).size).toBe(2);
  });

  it('tells of empty shelves three times, then only in the sum of ten years', () => {
    const { state } = landed();
    state.log.length = 0;
    for (let year = 1; year < 9; year += 1) {
      state.clock.day = year * 365;
      const text = 'Spare parts are running out.';
      record(state, { kind: 'shortage', weight: 2, text, causes: WHY, shortage: 'parts' });
    }
    state.clock.day = 10 * 365;
    const news = newsOf(state);
    expect(news.filter((event) => event.kind === 'shortage')).toHaveLength(3);
    expect(news.at(-1)!.text).toBe('Ten years in short: Spare parts ran short 8 times.');
  });

  it('says how long a shortage lasted, and gives no reason for its end', () => {
    const { state } = landed();
    state.clock.day = 400;
    const start = record(state, {
      kind: 'shortage',
      weight: 1,
      text: 'There is not enough power.',
      causes: WHY,
      shortage: 'power',
    });
    state.clock.day = 550;
    const over = record(state, {
      kind: 'shortage-ended',
      weight: 1,
      text: 'The power is back.',
      causes: [{ event: start }],
      shortage: 'power',
    });
    const entry = addEvent([], state, state.log[over]!);
    expect(describeEntry(state, entry)).toBe('The power is back after 5 months.');
    expect(reasonsOf(entry)).toEqual([]);
  });

  it('divides a year into twelve months', () => {
    expect(monthOf(0)).toBe(1);
    expect(monthOf(364.9)).toBe(12);
    expect(monthOf(365 * 3 + 40)).toBe(2);
  });
});

describe('the pace of time', () => {
  it('slows before many people die and never stops', () => {
    const context = landed();
    const { state } = context;
    expect(paceAt(state, 100)).toBe(1);
    state.clock.day = 300;
    recordDeaths(context, living(state).slice(0, 12), 'cold', WHY, 'of cold');
    expect(paceAt(state, 200)).toBeLessThan(0.25);
    expect(paceAt(state, 200)).toBeGreaterThan(0.1);
    expect(paceAt(state, 900)).toBe(1);
  });
});
