/** Rules that once went wrong, each held in place by the case that showed it. */

import { describe, expect, it } from 'vitest';
import { living, record, structuresOf } from '../../src/core/colony/colony.ts';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { traceCauses } from '../../src/core/colony/report.ts';
import { laborSystem } from '../../src/core/colony/systems/labor.ts';
import { buoyancy } from '../../src/core/colony/systems/lift.ts';
import { maintenanceSystem } from '../../src/core/colony/systems/maintenance.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

function landed(id: string, seed = 1, changes = {}) {
  return foundColony(createExperiment(findPreset(id), seed, changes));
}

describe('work', () => {
  it('does not wait beside machines that nobody can repair', () => {
    const context = landed('starless');
    laborSystem.step(context);
    const before = context.state.labor.demand.engineer;
    for (const structure of context.state.structures.slice(0, 20)) {
      structure.status = 'broken';
      structure.repair = 0;
    }
    laborSystem.step(context);
    expect(context.state.labor.demand.engineer).toBeLessThan(before);
  });

  it('moves to the workshops when spare parts run out', () => {
    const context = landed('mars');
    const { state } = context;
    state.stocks.parts = 0;
    for (const person of living(state).slice(0, 12)) person.occupation = 'grower';
    laborSystem.step(context);
    const calm = state.labor.workshops;
    const event = record(state, {
      kind: 'shortage',
      weight: 1,
      text: 'Spare parts are running out.',
      causes: [{ fact: 'A test.' }],
    });
    state.shortages.parts = { startedDay: 0, event, depth: 1, deepest: 1, calmSteps: 0 };
    laborSystem.step(context);
    expect(state.labor.workshops).toBeGreaterThanOrEqual(calm);
    expect(state.labor.workshops).toBe(state.labor.coverage.engineer);
  });
});

describe('repairs without spares', () => {
  it('take something less important apart for the last oxygen plant', () => {
    const context = landed('mars');
    const { state } = context;
    state.stocks.parts = 0;
    state.stocks.electronics = 0;
    for (const plant of structuresOf(state, 'oxygen-plant')) {
      plant.status = 'broken';
      plant.brokenBy = 0;
      plant.timeline.push({ day: 0, status: 'broken' });
    }
    maintenanceSystem.step(context);
    const salvaged = state.log.filter((event) => event.text.includes('taken apart'));
    expect(salvaged.length).toBeGreaterThan(0);
    expect(state.structures.some((structure) => structure.repair > 0)).toBe(true);
  });
});

describe('a floating colony', () => {
  it('lands with enough balloons to lose one', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const context = landed('venus', seed);
      const balloons = structuresOf(context.state, 'lifting-envelope').length;
      expect((buoyancy(context) * (balloons - 1)) / balloons).toBeGreaterThan(1);
      for (let step = 0; step < 12; step += 1) stepColony(context);
      expect(context.state.log.some((event) => event.text.includes('cut loose'))).toBe(false);
    }
  });
});

describe('the landing', () => {
  it('packs less of everything when too many people share a small ship', () => {
    const { state } = landed('mars', 1, { crew: 200, cargoTonnes: 60 });
    const flows = state.flows['first cargo'];
    expect((flows?.food ?? 0) + (flows?.parts ?? 0)).toBeLessThan(60_000);
  });

  it('is not followed by a birth within nine months', () => {
    for (let seed = 1; seed <= 4; seed += 1) {
      const run = runColony(createExperiment(findPreset('mars'), seed, { crew: 60 }, 3));
      for (const person of run.state.people) {
        if (person.bornHere) expect(person.bornDay).toBeGreaterThanOrEqual(280);
      }
    }
  });
});

describe('the root of a story', () => {
  it('stops where a system names a fact first', () => {
    const { state } = landed('mars');
    const death = record(state, {
      kind: 'death',
      weight: 1,
      text: 'Someone dies.',
      causes: [{ fact: 'An old story.' }],
    });
    const cut = record(state, {
      kind: 'support-changed',
      weight: 2,
      text: 'The money for ships is cut.',
      causes: [{ fact: 'A recession at home.' }, { event: death }],
    });
    expect(traceCauses(state, cut).at(-1)?.text).toBe('A recession at home.');
  });
});
