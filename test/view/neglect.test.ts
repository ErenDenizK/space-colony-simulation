import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import type { ColonyState, Person, Structure } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import {
  BED_STEPS,
  BED_UNIT,
  NEGLECT_STEPS,
  NeglectRecord,
  WRECK_STEPS,
  leftOfWreck,
  neglectAfter,
  packNeglect,
  wreckIn,
} from '../../src/view/neglect.ts';

const YEAR = 365;

function structure(id: number, kind: Structure['kind'], timeline: Structure['timeline'] = []) {
  return { id, kind, builtDay: 0, timeline } as unknown as Structure;
}
function person(homes: Person['homes'], endDay: number | null): Person {
  return { homes, end: endDay === null ? null : { day: endDay } } as unknown as Person;
}
function colony(structures: Structure[], people: Person[], endedDay: number | null): ColonyState {
  const outcome = endedDay === null ? null : { kind: 'died-out', day: endedDay, event: 0 };
  return { structures, people, outcome } as unknown as ColonyState;
}

describe('a wreck that people carry away', () => {
  const wreck = (clearedDay: number | null, ending: 'fallen' | 'cut loose' = 'fallen') => ({
    clearedDay,
    timeline: [{ day: 1000, status: 'ruined' as const, ending }],
  });

  it('gets smaller over its last year, and is gone on the day that the log names', () => {
    expect(leftOfWreck(wreck(1400), 1035)).toBe(1);
    expect(leftOfWreck(wreck(1400), 1217)).toBeCloseTo(0.5, 1);
    expect(leftOfWreck(wreck(1400), 1400)).toBe(0);
    expect(leftOfWreck(wreck(1400), 9000)).toBe(0);
  });

  it('stays where there is ore, and does not fade before a platform cuts it loose', () => {
    expect(leftOfWreck(wreck(null), 9000)).toBe(1);
    expect(leftOfWreck(wreck(1000, 'cut loose'), 900)).toBe(1);
  });
});

describe('the neglect curve', () => {
  it('reaches a half after 6 years and 0.9 after 25', () => {
    expect(neglectAfter(0)).toBe(0);
    expect(neglectAfter(6)).toBeCloseTo(0.5, 3);
    expect(neglectAfter(25)).toBeCloseTo(0.9, 2);
    expect(neglectAfter(500)).toBeLessThan(1);
  });
});

describe('a neglect record', () => {
  it('counts from the day the last resident was gone', () => {
    const people = [
      person([{ day: 0, house: 0 }], 1000),
      person(
        [
          { day: 0, house: 0 },
          { day: 2000, house: 1 },
        ],
        null,
      ),
    ];
    const record = new NeglectRecord(
      colony([structure(0, 'house'), structure(1, 'house')], people, null),
    );
    expect(record.at(0, 1999).neglect).toBe(0);
    expect(record.at(0, 2000 + 6 * YEAR).neglect).toBeCloseTo(0.5, 3);
    expect(record.at(1, 2000 + 6 * YEAR).neglect).toBeLessThan(0.01);
    expect(record.lastResidentDay(0, 9000)).toBe(2000);
    expect(record.lastResidentDay(1, 1000)).toBeNull();
  });

  it('cleans up after a repair without a jump', () => {
    const plant = structure(0, 'water-plant', [
      { day: 100, status: 'broken' },
      { day: 100 + 6 * YEAR, status: 'working' },
    ]);
    const record = new NeglectRecord(colony([plant], [], null));
    const repaired = 100 + 6 * YEAR;
    expect(record.at(0, 100).neglect).toBe(0);
    expect(record.at(0, repaired).neglect).toBeCloseTo(0.5, 3);
    expect(record.at(0, repaired + 1).neglect).toBeGreaterThan(0.48);
    expect(record.at(0, repaired + YEAR).neglect).toBeLessThan(0.01);
  });

  it('leaves a reactor standing that has burned its fuel, and wrecks one that was given up', () => {
    const record = new NeglectRecord(
      colony(
        [
          structure(0, 'reactor', [{ day: 100, status: 'ruined', ending: 'spent' }]),
          structure(1, 'reactor', [{ day: 100, status: 'ruined', ending: 'fallen' }]),
        ],
        [],
        null,
      ),
    );
    const later = 100 + 6 * YEAR;
    expect(record.at(0, later).wreck).toBe(0);
    expect(record.at(0, later).neglect).toBeCloseTo(0.5, 3);
    expect(record.at(1, later).wreck).toBe(1);
  });

  it('lets everything age once the last person is gone', () => {
    const state = colony([structure(0, 'workshop')], [person([], 500)], 500);
    const record = new NeglectRecord(state);
    for (const id of [0, null]) {
      expect(record.at(id, 500).neglect).toBe(0);
      expect(record.at(id, 500 + 6 * YEAR).neglect).toBeCloseTo(0.5, 3);
      expect(record.at(id, 500 + 6 * YEAR).wreck).toBe(0);
    }
  });

  it('never jumps from one day to the next in a real run', () => {
    const mars = PRESETS.find((planet) => planet.id === 'mars')!;
    // A tiny crew with little cargo, so that some of the first runs end early.
    let state = runColony(createExperiment(mars, 1, { crew: 8, cargoTonnes: 60 }, 60)).state;
    for (let seed = 2; state.outcome!.kind === 'alive'; seed += 1) {
      state = runColony(createExperiment(mars, seed, { crew: 8, cargoTonnes: 60 }, 60)).state;
    }
    const record = new NeglectRecord(state);
    let largest = 0;
    let wrecks = 0;
    for (const { id, builtDay } of state.structures) {
      let last = record.at(id, builtDay);
      for (let day = builtDay + 5; day < state.outcome!.day + 9000; day += 5) {
        const next = record.at(id, day);
        largest = Math.max(largest, Math.abs(next.neglect - last.neglect), next.wreck - last.wreck);
        expect(next.wreck).toBeGreaterThanOrEqual(last.wreck);
        last = next;
      }
      expect(last.neglect).toBeGreaterThan(0.85);
      wrecks += last.wreck;
    }
    expect(largest).toBeLessThan(0.06);
    const fallen = state.structures.filter(
      ({ status, timeline }) => status === 'ruined' && timeline.at(-1)!.ending !== 'spent',
    );
    expect(wrecks).toBe(fallen.length);
  });
});

describe('the packed number', () => {
  it('keeps beds and frost apart from the wear', () => {
    for (const straw of [0, 1 / 7, 1])
      for (const bare of [0, 3 / 7, 1])
        for (const [neglect, wreck, hoar] of [
          [0, 0, 0],
          [0.525, 0.35, 4 / 7],
          [1, 1, 1],
        ] as const) {
          const packed = Math.fround(packNeglect({ neglect, wreck }, { straw, bare }, hoar));
          const steps = Math.floor(packed / BED_UNIT + 1e-4);
          const digit = (place: number): number =>
            (Math.floor(steps / (BED_STEPS + 1) ** place) % (BED_STEPS + 1)) / BED_STEPS;
          expect(digit(0)).toBeCloseTo(straw, 5);
          expect(digit(1)).toBeCloseTo(bare, 5);
          expect(digit(2)).toBeCloseTo(hoar, 5);
          const worn = packed % BED_UNIT;
          expect(Math.floor(worn / 2 + 1e-4) / WRECK_STEPS).toBeCloseTo(wreck, 3);
          expect(worn - 2 * Math.floor(worn / 2 + 1e-4)).toBeCloseTo(neglect, 3);
        }
  });

  it('keeps both values, also when stored as a 32-bit float', () => {
    for (const neglect of [0, 0.025, 0.5, 1])
      for (const wreck of [0, 0.05, 1]) {
        const packed = Math.fround(packNeglect({ neglect, wreck }));
        const steps = Math.floor(packed / 2 + 1e-4);
        expect(steps / WRECK_STEPS).toBeCloseTo(wreck, 5);
        expect(wreckIn(packed)).toBeCloseTo(wreck, 5);
        expect(packed - 2 * steps).toBeCloseTo(neglect, 5);
      }
    expect(packNeglect({ neglect: 0.5 / NEGLECT_STEPS - 0.001, wreck: 0 })).toBe(0);
  });
});
