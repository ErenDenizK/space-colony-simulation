/** Who stays at home so that a watched room is not empty, and what an evening remembers. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { inBedOn, tradeOn } from '../../src/core/colony/colony.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { AtHome, keepersOf, type Moment, type Resident } from '../../src/view/at-home.ts';
import { ErrandRecord, WORKPLACES } from '../../src/view/errands.ts';
import { awakeAtHome, statusAt } from '../../src/view/windows.ts';

const one = (person: number, more: Partial<Resident> = {}): Resident => ({
  ...{ person, isGrown: true, isIn: true, goes: false, way: null, seconds: 0 },
  ...more,
});

describe('whoever stays at home', () => {
  const goes = { goes: true };
  const out = { goes: true, isIn: false, way: 'out' } as const;
  const homeward = { isIn: false, way: 'home' } as const;

  it('is nobody while somebody grown up is there anyway', () => {
    expect(keepersOf([one(1, goes), one(2)], [])).toEqual([]);
    expect(keepersOf([one(1), one(2)], [])).toEqual([]);
    expect(keepersOf([one(1), one(2, out)], [])).toEqual([]);
    expect(keepersOf([], [])).toEqual([]);
  });

  it('is the first one who could go, if all others are out or on their way', () => {
    expect(keepersOf([one(1, goes), one(2, goes)], [])).toEqual([1]);
    // Whoever is out already is not called back while somebody can stay.
    expect(keepersOf([one(1, out), one(2, goes)], [])).toEqual([2]);
    expect(keepersOf([one(1, goes), one(2, homeward)], [])).toEqual([1]);
    // Those who sleep or are away for another reason cannot stay there.
    expect(keepersOf([one(1, { isIn: false })], [])).toEqual([]);
  });

  it('stays until somebody else is there, and does not take turns', () => {
    // Asked again, they have no errand, because they stay.
    expect(keepersOf([one(1, goes), one(2)], [2])).toEqual([2]);
    expect(keepersOf([one(1), one(2)], [2])).toEqual([]);
    expect(keepersOf([one(2), one(3, { isIn: false })], [2])).toEqual([2]);
  });

  it('is somebody grown up if a child would be alone', () => {
    const child = one(3, { isGrown: false });
    expect(keepersOf([child, one(1, goes)], [])).toEqual([1]);
    // If only children are at home, one of them being there is enough.
    expect(keepersOf([child, one(4, { isGrown: false, ...goes })], [])).toEqual([]);
    expect(keepersOf([one(4, { isGrown: false, ...goes })], [])).toEqual([4]);
  });

  it('is called home if all who are grown up are out, and does not turn around', () => {
    expect(keepersOf([one(1, out), one(2, out)], [])).toEqual([1]);
    // Whoever has the shorter way is there first.
    const far = { ...out, seconds: 90 };
    expect(keepersOf([one(1, far), one(2, { ...out, seconds: 20 })], [])).toEqual([2]);
    // Somebody who is coming anyway is better.
    expect(keepersOf([one(1, out), one(2, homeward)], [])).toEqual([2]);
    // But two do not take turns at it.
    expect(keepersOf([one(1, out), one(2, homeward)], [1])).toEqual([1]);
    expect(keepersOf([one(1), one(2, homeward)], [2])).toEqual([2]);
    // A child waits until they are there.
    const child = one(3, { isGrown: false });
    expect(keepersOf([child, one(1, out)], [])).toEqual([1]);
    expect(keepersOf([one(3, { isGrown: false, ...goes }), one(1, out)], [])).toEqual([3, 1]);
    expect(keepersOf([one(3, { isGrown: false, ...out })], [])).toEqual([]);
  });
});

describe('an evening', () => {
  const at = (day: number, clock: number | null = 0.8, dayHours = 24): Moment => ({
    ...{ day, clock, dayHours },
  });
  const watched = { person: (id: number) => id === 7, house: (id: number) => id === 2 };
  const seen = (from: Moment): AtHome => {
    const atHome = new AtHome();
    atHome.begin(from);
    for (const person of [7, 8]) atHome.comes(person, 'work');
    for (const house of [2, 3]) atHome.noteHouse(house);
    return atHome;
  };

  it('knows who has come home, and forgets it at midnight', () => {
    const atHome = seen(at(4.8));
    const { version } = atHome;
    atHome.comes(7, 'work');
    atHome.begin(at(4.9, 0.9), watched);
    expect(atHome.version).toBe(version);
    expect(atHome.has(7)).toBe(true);
    expect(atHome.isDone([7, 9], 'work')).toBe(true);
    expect(atHome.isDone([7], 'square')).toBe(false);
    // Being out for something else does not make the first thing undone.
    atHome.comes(7, 'square');
    expect(atHome.isDone([7], 'work')).toBe(true);
    // A circle or a visit has an hour at which it is over, so nobody sets out for it again.
    atHome.comes(9, 'together');
    expect(atHome.isDone([9], 'together')).toBe(false);
    // A room has only a few places, and the first ones keep theirs.
    expect(atHome.among([9, 8, 7, 1])).toEqual([7, 8, 9]);
    atHome.begin(at(5.01, 0.01), watched);
    expect(atHome.has(7)).toBe(false);
    expect(atHome.hadSomebody(2)).toBe(false);
    expect(atHome.version).toBeGreaterThan(version);
  });

  it('has those at home for the rest of it who were called there', () => {
    const atHome = seen(at(4.7, 0.7));
    atHome.call(5);
    atHome.begin(at(4.9, 0.9), watched);
    expect([...atHome.called]).toEqual([5]);
    atHome.begin(at(5.01, 0.01), watched);
    expect([...atHome.called]).toEqual([]);
    // Where no night comes, it is over after a turn, also while the eye is there.
    const dark = seen(at(100, null, 0));
    dark.call(7);
    dark.begin(at(100.2, null, 0), watched);
    expect([...dark.called]).toEqual([7]);
    dark.begin(at(100.4, null, 0), watched);
    expect([...dark.called]).toEqual([]);
  });

  it('is another one on another day, although nobody has seen the night', () => {
    const atHome = seen(at(4.85, 0.85));
    atHome.begin(at(5.7, 0.7));
    expect(atHome.has(7)).toBe(false);
    expect(atHome.hadSomebody(2)).toBe(false);
  });

  it('goes on when the hour is chosen by hand, on any day', () => {
    for (let day = 3000; day < 3100; day += 1) {
      const atHome = seen(at(day, 0.67, 24.66));
      const { version } = atHome;
      for (const clock of [0.7, 0.89, 0.68, 0.8]) atHome.begin(at(day, clock, 24.66));
      expect(atHome.version, `day ${day}`).toBe(version);
    }
  });

  it('does not take those out of the room whom the eye sees where no night comes', () => {
    // A world whose hour never changes, and days that pass at one hour.
    for (const [clock, dayHours] of [
      [null, 0],
      [0.77, 24.66],
    ] as const) {
      const atHome = seen(at(100, clock, dayHours));
      atHome.begin(at(100.2, clock, dayHours), watched);
      expect(atHome.has(8)).toBe(true);
      for (const day of [101, 102, 103]) atHome.begin(at(day, clock, dayHours), watched);
      expect(atHome.has(7)).toBe(true);
      expect(atHome.hadSomebody(2)).toBe(true);
      // They may go out again, through the door.
      expect(atHome.isDone([7], 'work')).toBe(false);
      // Nobody has seen the others.
      expect(atHome.has(8)).toBe(false);
      expect(atHome.hadSomebody(3)).toBe(false);
      // Once the eye is elsewhere, it is over for them as well.
      atHome.begin(at(103, clock, dayHours));
      expect(atHome.has(7)).toBe(false);
      expect(atHome.hadSomebody(2)).toBe(false);
    }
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
