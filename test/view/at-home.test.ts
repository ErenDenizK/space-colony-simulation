/** Who stays at home so that a watched room is not empty, and what an evening remembers. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { inBedOn, tradeOn } from '../../src/core/colony/colony.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { AtHome, keeperOf, nightOf, type Resident } from '../../src/view/at-home.ts';
import { TURNS } from '../../src/view/circles.ts';
import { ErrandRecord, WORKPLACES } from '../../src/view/errands.ts';
import { awakeAtHome, statusAt } from '../../src/view/windows.ts';

const one = (person: number, more: Partial<Resident> = {}): Resident => ({
  ...{ person, isGrown: true, isIn: true, goes: false },
  ...more,
});

describe('whoever stays at home', () => {
  it('is nobody while somebody grown up is there anyway', () => {
    expect(keeperOf([one(1, { goes: true }), one(2)], null)).toBeNull();
    expect(keeperOf([one(1), one(2)], null)).toBeNull();
    expect(keeperOf([], null)).toBeNull();
  });

  it('is the first one who could go, if all others are out or on their way', () => {
    const goes = { goes: true };
    expect(keeperOf([one(1, goes), one(2, goes)], null)).toBe(1);
    // Whoever is out already is not called back for it.
    expect(keeperOf([one(1, { goes: true, isIn: false }), one(2, goes)], null)).toBe(2);
    expect(keeperOf([one(1, goes), one(2, { isIn: false })], null)).toBe(1);
    expect(keeperOf([one(1, { goes: true, isIn: false })], null)).toBeNull();
  });

  it('stays until somebody else is there, and does not take turns', () => {
    // Asked again, they have no errand, because they stay.
    expect(keeperOf([one(1, { goes: true }), one(2)], 2)).toBe(2);
    expect(keeperOf([one(1), one(2)], 2)).toBeNull();
    expect(keeperOf([one(2), one(3, { isIn: false })], 2)).toBe(2);
  });

  it('is somebody grown up if a child would be alone', () => {
    const child = one(3, { isGrown: false });
    expect(keeperOf([child, one(1, { goes: true })], null)).toBe(1);
    // If only children are at home, one of them being there is enough.
    expect(keeperOf([child, one(4, { isGrown: false, goes: true })], null)).toBeNull();
    expect(keeperOf([one(4, { isGrown: false, goes: true })], null)).toBe(4);
  });
});

describe('an evening', () => {
  it('knows who has come home, and forgets it in the next night', () => {
    const atHome = new AtHome();
    atHome.begin(4);
    atHome.comes(7, 'work');
    atHome.noteHouse(2);
    const { version } = atHome;
    atHome.comes(7, 'work');
    atHome.begin(4);
    expect(atHome.version).toBe(version);
    expect(atHome.has(7)).toBe(true);
    expect(atHome.isDone([7, 8], 'work')).toBe(true);
    expect(atHome.isDone([7], 'square')).toBe(false);
    // Being out for something else does not make the first thing undone.
    atHome.comes(7, 'square');
    expect(atHome.isDone([7], 'work')).toBe(true);
    // A circle or a visit has an hour at which it is over, so nobody sets out for it again.
    atHome.comes(8, 'together');
    expect(atHome.isDone([8], 'together')).toBe(false);
    atHome.begin(5);
    expect(atHome.has(7)).toBe(false);
    expect(atHome.hadSomebody(2)).toBe(false);
    expect(atHome.version).toBeGreaterThan(version);
  });

  it('lasts until midnight on any world, whatever the hour of the landing was', () => {
    for (const dayHours of [24, 24.66, 61, 9])
      for (const landing of [0, 0.5]) {
        const clockOn = (day: number): number => (landing + (24 * day) / dayHours) % 1;
        let last: { night: number; clock: number } | null = null;
        for (let day = 900; day < 910; day += 0.01) {
          const clock = clockOn(day);
          const night = nightOf(day, clock, dayHours, TURNS);
          if (last) expect(night !== last.night, `${dayHours} ${day}`).toBe(clock < last.clock);
          last = { night, clock };
        }
      }
    expect(nightOf(10.1, null, 0, TURNS)).toBe(nightOf(10.3, null, 0, TURNS));
    expect(nightOf(10.1, null, 0, TURNS)).not.toBe(nightOf(10.4, null, 0, TURNS));
  });
});

describe('the way back from work', () => {
  const nobody: ReadonlySet<number> = new Set();

  it('is only that of people of the house whom the record sees at such a work', () => {
    const { state } = runColony(createExperiment(PRESETS[0]!, 2, {}, 45));
    const record = new ErrandRecord(state, stonesOf(state));
    let count = 0;
    for (let day = 3000; day < state.clock.day; day += 1201) {
      const { homes } = record.on(day, 0.77);
      for (const house of new Set(homes.values()))
        for (const errand of record.backFromWork(day, 0.77, 1, house, nobody)) {
          count += 1;
          const [person] = errand.people as [number];
          const trade = tradeOn(state.people[person]!, day)!;
          const { structure } = errand.to as { structure: number };
          expect(homes.get(person)).toBe(house);
          expect(awakeAtHome({ person, followed: false }, 0.77)).toBe(false);
          expect(inBedOn(state, day).has(person)).toBe(false);
          expect(WORKPLACES[trade]).toContain(state.structures[structure]!.kind);
          expect(statusAt(state.structures[structure]!, day)).toBe('working');
          expect(errand).toMatchObject({ kind: 'work', home: house, isReturn: true });
          // The same on every asking, and nobody who is busy, by day, or in a storm.
          expect(record.backFromWork(day, 0.77, 1, house, nobody)).toContainEqual(errand);
          const busy = record.backFromWork(day, 0.77, 1, house, new Set([person]));
          expect(busy.some(({ people }) => people.includes(person))).toBe(false);
          expect(record.backFromWork(day, 0.5, 1, house, nobody)).toEqual([]);
          expect(record.backFromWork(day, 0.77, 0, house, nobody)).toEqual([]);
        }
    }
    expect(count).toBeGreaterThan(20);
  });

  it('may begin at any time where no star tells the hour', () => {
    const { state } = runColony(createExperiment(findPreset('starless'), 5, {}, 30));
    const record = new ErrandRecord(state, stonesOf(state));
    const day = state.clock.day - 100;
    const houses = new Set(record.on(day, null).homes.values());
    const all = [...houses].flatMap((house) => record.backFromWork(day, null, 1, house, nobody));
    expect(all.length).toBeGreaterThan(3);
    for (const { people } of all)
      expect(awakeAtHome({ person: people[0]!, followed: false }, null)).toBe(false);
  });
});
