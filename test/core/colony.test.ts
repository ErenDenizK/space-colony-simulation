import { describe, expect, it } from 'vitest';
import {
  continueColony,
  foundColony,
  runColony,
  runColonyUntil,
  stepColony,
  SYSTEMS,
} from '../../src/core/colony/engine.ts';
import { traceCauses, writeReport } from '../../src/core/colony/report.ts';
import { whileStepping } from '../../src/core/colony/colony.ts';
import {
  RESOURCES,
  STEP_DAYS,
  type ColonyContext,
  type Experiment,
  type Intervention,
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
  createExperiment(findPreset('undine'), 3, {}, 40),
  createExperiment(generatePlanet(2), 5, {}, 40),
  createExperiment(generatePlanet(11), 6, {}, 40),
  { ...createExperiment(findPreset('maren'), 7, {}, 40), founding: 'gradual' },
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
      const chain = traceCauses(context.state, end.event);
      expect(chain.at(-1)?.event).toBeNull();
      const report = writeReport(context);
      expect(report.headline).toContain(context.experiment.colony.name);
      if (report.outcome !== 'alive') expect(report.finalPopulation).toBe(0);
    }
  });
});

describe('the contract of the systems', () => {
  /** Colonies to look at, and the step from which on: a gradual founding is busiest at first. */
  const looks: [Experiment, number][] = EXPERIMENTS.filter(
    ({ founding }, index) => index < 5 || founding === 'gradual',
  ).map((experiment) => [experiment, experiment.founding === 'gradual' ? 0 : 400]);

  it('lets each system change only what it declares', () => {
    const parts = Object.keys(RUNS[0]?.state ?? {}) as StatePart[];
    for (const [experiment, first] of looks) {
      const context = foundColony(experiment);
      for (let step = 0; step < first && !context.state.outcome; step += 1) stepColony(context);
      const { state } = context;
      const write = (): string[] => parts.map((part) => JSON.stringify(state[part]));
      for (let step = 0; step < 72 && !state.outcome; step += 1) {
        state.clock.step += 1;
        state.clock.day += 10;
        let before = write();
        for (const system of SYSTEMS) {
          system.step(context);
          const after = write();
          for (const [index, part] of parts.entries()) {
            if (system.writes.includes(part)) continue;
            const same = after[index] === before[index];
            expect(same, `${system.id} changed ${part} without declaring it`).toBe(true);
          }
          before = after;
        }
      }
    }
  });

  it('reads only the parts of the state that it declares', () => {
    const read = new Map<string, Set<StatePart>>();
    for (const [experiment, first] of looks) {
      const context = foundColony(experiment);
      for (let step = 0; step < first && !context.state.outcome; step += 1) stepColony(context);
      const { state } = context;
      let current: Set<StatePart> | null = null;
      const watched = new Proxy(state, {
        get(target, key) {
          if (current && typeof key === 'string' && key in target) current.add(key as StatePart);
          return target[key as StatePart];
        },
      });
      const watching: ColonyContext = { ...context, state: watched };
      for (let step = 0; step < 120 && !state.outcome; step += 1) {
        state.clock.step += 1;
        state.clock.day += STEP_DAYS;
        whileStepping(watched, () => {
          for (const system of SYSTEMS) {
            if (state.outcome) return;
            current = read.get(system.id) ?? new Set();
            read.set(system.id, current);
            system.step(watching);
            current = null;
          }
        });
      }
    }
    for (const system of SYSTEMS) {
      const taken = [...(read.get(system.id) ?? [])].filter(
        (part) => !system.reads.includes(part) && !system.writes.includes(part),
      );
      expect(taken, `${system.id} reads ${taken.join(', ')} without declaring it`).toEqual([]);
    }
  });
});

describe('interventions', () => {
  const base = createExperiment(findPreset('trappist-1e'), 1, {}, 12);
  const logUntil = (run: ColonyContext, day: number): string =>
    JSON.stringify(run.state.log.filter((event) => event.day < day));
  const people = (run: ColonyContext): number =>
    run.state.people.filter((person) => person.end === null).length;

  it('take effect on their day and are named as the cause', () => {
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
    expect(facts).toContain('You changed this.');
    expect(logUntil(context, 400)).toBe(logUntil(runColony(base), 400));
  });

  it('go on from a copy exactly as from the landing', () => {
    const fork = 1500;
    const changed: Experiment = {
      ...base,
      interventions: [
        { day: fork + 10, kind: 'send-ship', people: 9 },
        { day: fork, kind: 'other-luck', seed: 3 },
      ],
    };
    const half = runColonyUntil(base, fork);
    const before = JSON.stringify(half.state);
    const continued = continueColony(half, changed);
    expect(JSON.stringify(continued.state)).toBe(JSON.stringify(runColony(changed).state));
    // The copy can be used again.
    expect(JSON.stringify(half.state)).toBe(before);
  });

  it('change the future and never the past', () => {
    const fork = 2000;
    const plain = runColony(base);
    const other = runColony({
      ...base,
      interventions: [{ day: fork, kind: 'other-luck', seed: 1 }],
    });
    expect(logUntil(other, fork)).toBe(logUntil(plain, fork));
    expect(logUntil(other, Infinity)).not.toBe(logUntil(plain, Infinity));
  });

  it('bring, take, and burn what they say, and balance the books', () => {
    const fork = 1500;
    const half = runColonyUntil(base, fork);
    const after = (item: Intervention): ColonyContext => {
      const context = { ...half, state: structuredClone(half.state) };
      context.experiment = { ...base, interventions: [item] };
      stepColony(context);
      return context;
    };
    const day = fork + 5;
    const plain = after({ day, kind: 'other-luck', seed: 1 });
    expect(people(after({ day, kind: 'send-ship', people: 9 }))).toBe(people(plain) + 9);
    const gone = people(plain) - people(after({ day, kind: 'send-home', share: 0.5 }));
    expect(gone).toBeGreaterThan(people(plain) * 0.35);
    expect(gone).toBeLessThanOrEqual(people(plain) * 0.5 + 1);
    const burned = after({ day, kind: 'burn-stores' });
    expect(burned.state.stocks.parts).toBeLessThan(plain.state.stocks.parts * 0.1);
    const lost = Object.values(burned.state.flows).reduce((sum, flow) => sum + flow.parts, 0);
    expect(lost).toBeCloseTo(burned.state.stocks.parts, 3);
    const ended = after({ day, kind: 'end-ships' });
    expect(ended.state.supply.nextShipDay).toBeNull();
    const worn = half.state.structures.find(
      (one) => one.condition < 0.9 && one.status === 'working',
    )!;
    const renewed = after({ day, kind: 'renew', structure: worn.id });
    expect(renewed.state.structures[worn.id]!.condition).toBeGreaterThan(0.95);
  });
});
