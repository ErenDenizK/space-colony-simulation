/** The log as the visitor reads it. */

import { describe, expect, it } from 'vitest';
import { addEvent, describeEntry, monthOf, type Entry } from '../../src/app/entries.ts';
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
