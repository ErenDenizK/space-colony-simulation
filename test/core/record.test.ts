import { describe, expect, it } from 'vitest';
import { living, setStatus, tradeOn } from '../../src/core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import { maintenanceSystem } from '../../src/core/colony/systems/maintenance.ts';
import type {
  ColonyContext,
  ColonyState,
  Ending,
  Person,
  Sample,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { lived } from './lived.ts';

const WORLDS = [...PRESETS, generatePlanet(2)];

/** Takes away everything that is written down only for the picture. */
function forget(state: ColonyState): void {
  state.tally = { steps: 0, lifeSupport: 0, farming: 0, industry: 0 };
  state.farm.past = [];
  for (const sample of state.history) Object.assign(sample, { lifeSupport: 0, farming: 0 });
  for (const sample of state.history) sample.industry = 0;
  for (const { timeline } of state.structures)
    for (const change of timeline) {
      delete change.workFrom;
      delete change.ending;
    }
  for (const structure of state.structures) structure.doneDay = 0;
  for (const site of [...state.structures, ...state.projects])
    Object.assign(site, { plot: 0, begunDay: null, lead: null, crew: 0, spells: [], growth: [] });
  state.counters.plot = 0;
}

/** Everything that happened, day by day. */
const story = ({ state }: ColonyContext): string => {
  forget(state);
  return JSON.stringify(state);
};

describe('the record for the picture', () => {
  it('changes nothing: a colony that forgets it in every step lives the same life', () => {
    WORLDS.forEach((planet, i) => {
      const experiment = createExperiment(planet, i + 1, {}, 30);
      const keeps = foundColony(experiment);
      const forgets = foundColony(experiment);
      while (!keeps.state.outcome) stepColony(keeps);
      while (!forgets.state.outcome) {
        stepColony(forgets);
        forget(forgets.state);
      }
      expect(keeps.state.history.some(({ industry }) => industry > 0)).toBe(true);
      expect(story(keeps)).toBe(story(forgets));
    });
  });

  it('knows the trade that everybody had on any day', () => {
    const context = foundColony(createExperiment(findPreset('maren'), 1, {}, 60));
    const { state } = context;
    const seen: { day: number; person: Person; trade: Person['occupation'] }[] = [];
    while (!state.outcome) {
      stepColony(context);
      if (state.clock.step % 9 !== 0) continue;
      for (const person of living(state))
        seen.push({ day: state.clock.day, person, trade: person.occupation });
    }
    for (const { day, person, trade } of seen) expect(tradeOn(person, day)).toBe(trade);
    // Some learned another trade later, so the last one would have been wrong for that day.
    const others = seen.filter(({ person, trade }) => trade && trade !== person.occupation);
    expect(others.length).toBeGreaterThan(0);
  });

  it('holds the mean of every step since the last sample', () => {
    for (const planet of WORLDS) {
      const context = foundColony(createExperiment(planet, 4, {}, 40));
      const { state } = context;
      let steps: Pick<Sample, 'lifeSupport' | 'farming' | 'industry'>[] = [];
      while (!state.outcome) {
        const samples = state.history.length;
        stepColony(context);
        steps.push({ ...state.power });
        if (state.history.length === samples) continue;
        for (const group of ['lifeSupport', 'farming', 'industry'] as const) {
          const mean = steps.reduce((sum, step) => sum + step[group], 0) / steps.length;
          expect(state.history[samples]![group]).toBeCloseTo(mean, 9);
        }
        steps = [];
      }
    }
  });

  it('keeps every blight of the log once', () => {
    let blights = 0;
    for (let i = 0; i < 8; i += 1) {
      const { state } = lived(i);
      // A great one has several stretches, and a stretch that is better has no weight.
      const told = state.log.filter(
        ({ kind, text }) => kind === 'blight' && !text.endsWith('The new beds are healthy.'),
      );
      expect(state.farm.past.map(({ event }) => event)).toEqual(told.map(({ id }) => id));
      for (const { source, event, startDay, endDay, share } of state.farm.past) {
        expect(source).toBeLessThanOrEqual(event);
        expect(startDay).toBe(state.log[event]!.day);
        expect(endDay).toBeGreaterThan(startDay);
        expect(share).toBeGreaterThan(0);
        blights += 1;
      }
    }
    expect(blights).toBeGreaterThan(5);
  });

  it('says from which day people work on a broken machine', () => {
    let waited = 0;
    for (let i = 0; i < 8; i += 1)
      for (const { timeline } of lived(i).state.structures)
        timeline.forEach(({ day, status, workFrom }, k) => {
          const next = timeline[k + 1];
          if (status !== 'broken') expect(workFrom).toBeUndefined();
          if (workFrom === undefined) return;
          expect(workFrom).toBeGreaterThanOrEqual(day);
          if (next) expect(workFrom).toBeLessThanOrEqual(next.day);
          if (workFrom > day + 50) waited += 1;
        });
    expect(waited).toBeGreaterThan(0);
  });

  it('says how each ruin ended, and the log agrees', () => {
    const TOLD: Record<Ending, RegExp> = {
      'taken apart': /is taken apart (for|so that)|keeps (its|their) parts|The council closes/,
      spent: /burned the last of its fuel/,
      fallen: /is worn out|is given up/,
      burned: /[Ff]ire/,
      struck: /meteorite/,
      'cut loose': /cuts loose/,
      sunk: /sinks/,
      buried: /lies under|stays in the mud|carries .* away/,
    };
    const seen = new Set<Ending>();
    for (let i = 0; i < 8; i += 1) {
      const { state } = lived(i);
      for (const { timeline, brokenBy } of state.structures)
        for (const { status, ending } of timeline) {
          expect(ending !== undefined).toBe(status === 'ruined');
          if (!ending) continue;
          expect(state.log[brokenBy!]!.text).toMatch(TOLD[ending]);
          seen.add(ending);
        }
    }
    expect([...seen]).toEqual(expect.arrayContaining(['taken apart', 'spent', 'fallen']));
  });

  it('lets a machine wait for as long as there is nothing to mend it with', () => {
    const context = foundColony(createExperiment(PRESETS[0]!, 1));
    const { state } = context;
    // Nothing is taken apart for what the colony can live without.
    const broken = state.structures.find(({ kind }) => STRUCTURE_TYPES[kind].priority > 3)!;
    setStatus(state, broken, 'broken');
    for (let step = 0; step < 40; step += 1) {
      state.clock.day += 10;
      state.stocks.parts = 0;
      maintenanceSystem.step(context);
    }
    expect(broken.status).toBe('broken');
    expect(broken.timeline.at(-1)!.workFrom).toBeUndefined();
    state.stocks.parts = 10_000;
    state.stocks.electronics = 10_000;
    maintenanceSystem.step(context);
    expect(broken.timeline.find(({ status }) => status === 'broken')!.workFrom).toBe(
      state.clock.day,
    );
  });
});
