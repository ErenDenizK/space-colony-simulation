import { describe, expect, it } from 'vitest';
import { farewell, portrait } from '../../src/app/people.ts';
import { summarize } from '../../src/app/story.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { isSplit } from '../../src/core/colony/quarters.ts';
import { writeReport } from '../../src/core/colony/report.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

describe('the life of a person', () => {
  const { state } = runColony(createExperiment(findPreset('mars'), 3, {}, 60));

  it('says who was widowed, from the day it happened', () => {
    const widow = state.people.find(
      (person) => person.end === null && person.partners.some((bond) => bond.end === 'died'),
    )!;
    const then = widow.partners.find((bond) => bond.end === 'died')!.until!;
    const told = (day: number): string => portrait(state, widow.id, day).lines.join(' ');
    expect(told(state.clock.day)).toMatch(/Widowed at \d+\. \S+ died /);
    expect(told(then - 1)).not.toContain('Widowed');
  });
});

describe('a quarter that left', () => {
  const run = runColony(
    createExperiment(generatePlanet(30), 1, { crew: 200, cargoTonnes: 2_200 }, 60),
  );
  const { state } = run;
  const gone = state.people.find(
    (person) => person.end?.kind === 'left' && isSplit(state.log[person.end.event]!),
  )!;

  it('went away, and nobody says that it took a ship', () => {
    const { lines } = farewell(state, gone.id, state.clock.day);
    expect(lines.join(' ')).toContain('when the whole quarter left to live on its own.');
    const told = summarize(writeReport(run)).join(' ');
    expect(told).toMatch(/\d+ left with their quarter to live on their own\./);
    expect(told).not.toContain('went home');
  });
});
