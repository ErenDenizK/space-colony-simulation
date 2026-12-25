import { describe, expect, it } from 'vitest';
import { foundColony, runColony, stepColony, SYSTEMS } from '../../src/core/colony/engine.ts';
import { traceCauses, writeReport } from '../../src/core/colony/report.ts';
import {
  RESOURCES,
  type ColonyContext,
  type Experiment,
  type StatePart,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const EXPERIMENTS: Experiment[] = [
  createExperiment(findPreset('mars'), 1, {}, 40),
  createExperiment(findPreset('venus'), 2, {}, 40),
  createExperiment(findPreset('trappist-1e'), 3, {}, 40),
  createExperiment(findPreset('starless'), 4, {}, 40),
  createExperiment(generatePlanet(2), 5, {}, 40),
  createExperiment(generatePlanet(11), 6, {}, 40),
];

const RUNS: ColonyContext[] = EXPERIMENTS.map(runColony);

describe('a colony run', () => {
  it('gives the same result for the same experiment', () => {
    for (const [index, experiment] of EXPERIMENTS.entries()) {
      const again = runColony(structuredClone(experiment));
      expect(JSON.stringify(again.state)).toBe(JSON.stringify(RUNS[index]?.state));
    }
  });

  it('gives another result for another seed', () => {
    const [first] = EXPERIMENTS;
    if (!first) throw new Error('No experiment.');
    const other = runColony({ ...first, seed: 99 });
    expect(JSON.stringify(other.state.log)).not.toBe(JSON.stringify(RUNS[0]?.state.log));
  });

  it('books every kilogram that moves', () => {
    for (const { state } of RUNS) {
      for (const resource of RESOURCES) {
        const booked = Object.values(state.flows).reduce((sum, flow) => sum + flow[resource], 0);
        const scale = Object.values(state.flows).reduce(
          (sum, flow) => sum + Math.abs(flow[resource]),
          1,
        );
        expect(Math.abs(state.stocks[resource] - booked) / scale).toBeLessThan(1e-9);
        expect(state.stocks[resource]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('never takes more electronics out of its buildings than went into them', () => {
    for (const { state } of RUNS) {
      const salvaged = state.flows['salvaged']?.electronics ?? 0;
      const ruins = state.structures.filter((structure) => structure.status === 'ruined');
      const held = ruins.reduce((sum, structure) => sum + structure.electronics, 0);
      expect(salvaged).toBeLessThanOrEqual(held * 0.45 + 1e-9);
    }
  });

  it('fuels no reactor without a kit', () => {
    for (const { state } of RUNS) expect(state.supply.reactorKits).toBeGreaterThanOrEqual(0);
  });

  it('splits water into oxygen at the true ratio', () => {
    for (const { state } of RUNS) {
      const made = state.flows['oxygen made'];
      if (!made) continue;
      // 2 H2O give 2 H2 and O2: 36.03 grams of water for 32 grams of oxygen.
      expect(-made.water / made.oxygen).toBeCloseTo(36.03 / 32, 2);
    }
  });

  it('gives every event a cause that came first', () => {
    for (const { state } of RUNS) {
      for (const event of state.log) {
        expect(event.causes.length).toBeGreaterThan(0);
        for (const cause of event.causes) {
          if ('event' in cause) expect(cause.event).toBeLessThan(event.id);
          else expect(cause.fact.length).toBeGreaterThan(5);
        }
      }
    }
  });

  it('accounts for every person', () => {
    for (const { state } of RUNS) {
      expect(state.people.map((person) => person.id)).toEqual(state.people.map((_, i) => i));
      for (const person of state.people) {
        if (person.end) {
          const event = state.log[person.end.event];
          expect(event?.people).toContain(person.id);
          expect(event?.kind).toBe(person.end.kind === 'died' ? 'death' : 'departure');
        }
        if (person.end === null && person.partner !== null) {
          expect(state.people[person.partner]?.partner).toBe(person.id);
        }
        for (const parent of person.parents ?? []) {
          expect(state.people[parent]?.children).toContain(person.id);
          const age = (person.bornDay - (state.people[parent]?.bornDay ?? 0)) / 365;
          expect(age).toBeGreaterThan(17);
        }
      }
    }
  });

  it('never sends parents home without their small children', () => {
    let checked = 0;
    for (const { state } of RUNS) {
      for (const child of state.people) {
        const parents = (child.parents ?? []).map((id) => state.people[id]!);
        for (const parent of parents) {
          if (parent.end?.kind !== 'left') continue;
          const { day } = parent.end;
          if (child.bornDay > day || day - child.bornDay >= 16 * 365) continue;
          if (child.end !== null && child.end.day < day) continue;
          checked += 1;
          const together = child.end?.kind === 'left' && child.end.day === day;
          const otherStays = parents.some((other) => other.end === null || other.end.day > day);
          expect(together || otherStays, child.name).toBe(true);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('explains every ending with a chain that reaches a fact', () => {
    for (const context of RUNS) {
      const end = context.state.outcome;
      expect(end).not.toBeNull();
      if (!end) continue;
      const chain = traceCauses(context.state, end.event, 50);
      expect(chain.at(-1)?.event).toBeNull();
      const report = writeReport(context);
      expect(report.headline).toContain(context.experiment.colony.name);
      if (report.outcome !== 'alive') expect(report.finalPopulation).toBe(0);
    }
  });
});

describe('the contract of the systems', () => {
  it('lets each system change only what it declares', () => {
    const parts = Object.keys(RUNS[0]?.state ?? {}) as StatePart[];
    for (const experiment of EXPERIMENTS.slice(0, 4)) {
      const context = foundColony(experiment);
      for (let step = 0; step < 500 && !context.state.outcome; step += 1) stepColony(context);
      const { state } = context;
      for (let step = 0; step < 90 && !state.outcome; step += 1) {
        state.clock.step += 1;
        state.clock.day += 10;
        for (const system of SYSTEMS) {
          const before = parts.map((part) => JSON.stringify(state[part]));
          system.step(context);
          for (const [index, part] of parts.entries()) {
            if (system.writes.includes(part)) continue;
            const same = JSON.stringify(state[part]) === before[index];
            expect(same, `${system.id} changed ${part} without declaring it`).toBe(true);
          }
        }
      }
    }
  }, 60_000);
});

describe('interventions', () => {
  it('take effect on their day and are named as the cause', () => {
    const base = createExperiment(findPreset('trappist-1e'), 1, {}, 12);
    const context = runColony({
      ...base,
      interventions: [
        { day: 400, kind: 'start-storm' },
        { day: 900, kind: 'send-ship' },
        { day: 1200, kind: 'break-machine' },
      ],
    });
    const facts = context.state.log.flatMap((event) =>
      event.causes.flatMap((cause) => ('fact' in cause ? [cause.fact] : [])),
    );
    expect(facts).toContain('You sent this ship.');
    expect(facts).toContain('You broke it.');
    const untouched = runColony(base);
    const until = (run: ColonyContext): string =>
      JSON.stringify(run.state.log.filter((event) => event.day < 400));
    expect(until(context)).toBe(until(untouched));
  });
});
