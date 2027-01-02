import { describe, expect, it } from 'vitest';
import { lastLampOf, wayBackOf } from '../../src/app/last-lamp.ts';
import type { Findings, TriedCause } from '../../src/core/colony/causes.ts';
import { currentHome, spokenDays, structureName } from '../../src/core/colony/colony.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import type { Life } from '../../src/core/colony/second-lives.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../src/core/colony/types.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const mars = runColony(createExperiment(findPreset('mars'), 1));
const venus = runColony(createExperiment(findPreset('venus'), 1));

/** Venus once more, but the last ones died on the last day together, so that no rule can part them. */
function together(count: number): ColonyState {
  const state = structuredClone(venus.state);
  const dead = state.people.filter(({ end }) => end?.kind === 'died');
  const last = dead.sort((a, b) => b.end!.day - a.end!.day).slice(0, count);
  for (const { end } of last) end!.day = state.outcome!.day;
  return state;
}

const lives = (count: number, of = 20): Life[] =>
  Array.from({ length: of }, (_, i) =>
    i < count
      ? { livesOn: true, day: 9000, end: null }
      : { livesOn: false, day: 2000, end: 'cold' },
  );

/** What a search would say that has taken one event out of a past. */
function found(state: ColonyState, text: string, was: number, now: number): TriedCause {
  const event = state.log.find((one) => one.text.startsWith(text))!;
  return {
    undoing: undoingOf(state, event)!,
    event,
    was: lives(was),
    now: lives(now),
    cost: (now - was) / 20,
    least: 0.3,
    most: 1,
    pairs: { of: 20, saved: now - was, spoiled: 0 },
    verdict: 'decided',
    after: new Set(),
  };
}

describe('who was last', () => {
  it('is somebody whom the log saw on the last day, and nobody came after', () => {
    for (const state of [mars.state, venus.state, together(2)]) {
      const lamp = lastLampOf(state)!;
      expect(lamp.who.end!.day).toBe(state.outcome!.day);
      expect(state.people.every(({ end }) => end !== null && end.day <= lamp.day)).toBe(true);
      expect(lamp.title).toContain(lamp.who.name);
    }
  });

  it('tells of one alone with the house and the last one before', () => {
    const { state } = venus;
    const { who, title, lines } = lastLampOf(state)!;
    const before = Math.max(
      ...state.people.filter(({ id }) => id !== who.id).map(({ end }) => end!.day),
    );
    expect(title).toBe(`${who.name} was the last.`);
    const house = structureName(state.structures[currentHome(who)!]!);
    const age = Math.floor((who.end!.day - who.bornDay) / DAYS_PER_YEAR);
    expect(lines[0]).toContain(`died at ${age} `);
    expect(lines[0]).toContain(`The last lamp was in ${house}.`);
    expect(lines[1]).toContain(`for the last ${spokenDays(who.end!.day - before)}`);
  });

  it('names two, and of many the oldest', () => {
    const pair = lastLampOf(together(2))!;
    expect(pair.title).toMatch(/^\S+ \S+ and \S+ \S+ were the last\.$/);
    const many = lastLampOf(mars.state)!;
    const last = mars.state.people.filter(({ end }) => end!.day === many.day);
    expect(many.lines[0]).toContain(`The last ${last.length} went home on the same ship.`);
    expect(Math.min(...last.map(({ bornDay }) => bornDay))).toBe(many.who.bornDay);
  });

  it('sees no lamp in a house that was given up', () => {
    const state = structuredClone(venus.state);
    const house = state.structures[currentHome(lastLampOf(state)!.who)!]!;
    house.status = 'ruined';
    expect(lastLampOf(state)!.lines[0]).toContain('which was in ruins by then.');
    expect(lastLampOf(state)!.lines[0]).not.toContain('lamp');
  });

  it('says nothing about a town that lives', () => {
    const { state } = runColony(createExperiment(findPreset('mars'), 1, {}, 2));
    expect(lastLampOf(state)).toBeNull();
  });
});

describe('the way back', () => {
  const { state } = mars;
  const report = writeReport(mars);
  const chances = [{ day: 0, lives: lives(20) }];

  it('claims no turn before the search is over', () => {
    const findings = { chances, causes: [], landings: [] };
    expect(wayBackOf(state, report, null, false).turn).toBeNull();
    expect(wayBackOf(state, report, findings, false).turn).toBeNull();
  });

  it('ends at the last thing that decided it, and then names the one before', () => {
    const causes = [
      found(state, 'A great dust storm', 9, 20),
      found(state, 'The colony votes to go home', 0, 19),
    ];
    const findings: Findings = { chances, causes, landings: [] };
    const { stops, turn, earlier } = wayBackOf(state, report, findings, true);
    expect(turn!.text).toContain('votes to go home');
    expect(turn!.counts[0]).toContain('With a vote to stay, 19 of 20 such towns');
    expect(earlier.map(({ text }) => text)).toEqual([
      'A great dust storm rises and hides the sky.',
    ]);
    // Every stop is a line of the log, later than the turn.
    for (const stop of stops) {
      expect(stop.day).toBeGreaterThan(turn!.day);
      expect(stop.event).not.toBeNull();
    }
  });

  it('counts all the deaths that were taken out together', () => {
    const death = found(state, '4 people die of cold.', 0, 15);
    const count = death.undoing.intervention.people!.length;
    expect(count).toBeGreaterThan(4);
    const findings: Findings = { chances, causes: [death], landings: [] };
    const { turn } = wayBackOf(state, report, findings, true);
    expect(turn!.text).toBe(`Within a year, ${count} people die of cold.`);
    expect(turn!.counts[0]).toContain(`With ${count} of them alive`);
  });

  it('passes by what came when most such towns were lost already', () => {
    const causes = [
      found(state, 'A great dust storm', 2, 18),
      found(state, 'The colony votes to go home', 0, 7),
    ];
    const findings: Findings = { chances, causes, landings: [] };
    const { stops, turn, earlier } = wayBackOf(state, report, findings, true);
    expect(turn!.text).toBe('A great dust storm rises and hides the sky.');
    expect(earlier).toEqual([]);
    expect(stops.some(({ text }) => text.includes('votes to go home'))).toBe(true);
  });

  it('goes back to the landing where such towns hardly ever last', () => {
    const findings: Findings = {
      chances: [{ day: 0, lives: lives(1) }],
      causes: [],
      landings: [],
    };
    const { turn } = wayBackOf(state, report, findings, true);
    expect(turn!.day).toBe(0);
    expect(turn!.counts[0]).toContain('One lived 10 years longer than Perch did.');
  });
});
