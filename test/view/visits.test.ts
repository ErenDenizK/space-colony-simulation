/** Who sees whom in the evening, that they stay, and that the room shows them only once they are in. */

import { describe, expect, it } from 'vitest';
import { answerTo } from '../../src/app/answers.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { quarrelOf, tiesOf } from '../../src/core/colony/ties.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import { ErrandRecord, type Errand } from '../../src/view/errands.ts';
import { withGuests } from '../../src/view/household.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { Places } from '../../src/view/places.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { bondsOn, GROWN } from '../../src/view/stance.ts';
import { MOST_WALKERS, Traffic } from '../../src/view/traffic.ts';
import { visitsOf } from '../../src/view/visits.ts';
import { awakeAtHome, statusAt } from '../../src/view/windows.ts';
import { Living, placeOn } from './living.ts';

const YEAR = 365;
const planet = PRESETS[0]!;
const { state } = runColony(createExperiment(planet, 2, {}, 45));
const record = new ErrandRecord(state, stonesOf(state));
const days = Array.from({ length: 21 }, (_, i) => Math.round((2 * i + 2.7) * YEAR));
const visitsAt = (day: number, clock: number | null): Errand[] =>
  record.on(day, clock).errands.filter(({ kind }) => kind === 'visit');
const houseOf = (errand: Errand): number => (errand.to as { structure: number }).structure;

describe('visits', () => {
  it('lead to somebody close who is at home, awake, and has no errand', () => {
    let count = 0;
    for (const day of days)
      // One room of a house is drawn, so it has one visit.
      for (const clock of [0.68, 0.72, 0.77, 0.83]) {
        const { errands, idle, homes } = record.on(day, clock);
        const busy = new Set(errands.flatMap(({ people }) => people));
        const free = new Set([...idle.values()].flat().map(({ person }) => person));
        const [hosts, houses] = [new Set<number>(), new Set<number>()];
        for (const errand of errands.filter(({ kind }) => kind === 'visit')) {
          const { people, about, home } = errand;
          const host = about!;
          count += 1;
          expect(tiesOf(state, people[0]!, day).some(({ person }) => person === host)).toBe(true);
          expect(homes.get(host)).toBe(houseOf(errand));
          expect(home).not.toBe(houseOf(errand));
          expect(busy.has(host), `${host} is out`).toBe(false);
          expect(free.has(host), `${host} may go out`).toBe(false);
          expect(awakeAtHome({ person: host, followed: false }, clock)).toBe(true);
          expect(hosts.has(host)).toBe(false);
          hosts.add(host);
          expect(houses.has(houseOf(errand))).toBe(false);
          houses.add(houseOf(errand));
          for (const id of [...people, host])
            expect(day - state.people[id]!.bornDay).toBeGreaterThanOrEqual(GROWN * YEAR);
          for (const id of people) expect(quarrelOf(state, id, host, day)).toBeNull();
        }
      }
    expect(count).toBeGreaterThan(40);
    // The large page stands still at both of these hours.
    for (const clock of [0.69, 0.77])
      expect(days.filter((day) => visitsAt(day, clock).length > 0).length).toBeGreaterThan(10);
    for (const day of days) expect([...visitsAt(day, 0.5), ...visitsAt(day, 0.65)]).toEqual([]);
  });

  it('are the same from the moment they begin until they are over', () => {
    const hours = Array.from({ length: 34 }, (_, i) => 0.64 + i * 0.01);
    let long = 0;
    for (const day of days) {
      /** By guest, whom they see at which of the hours. */
      const seen = new Map<number, Map<number, number>>();
      hours.forEach((clock, i) => {
        for (const { people, about } of visitsAt(day, clock)) {
          const own = seen.get(people[0]!) ?? new Map<number, number>();
          seen.set(people[0]!, own.set(i, about!));
        }
      });
      for (const [guest, own] of seen) {
        const all = [...own.keys()];
        expect(new Set(own.values()).size, `${guest} on day ${day}`).toBe(1);
        expect(all.at(-1)! - all[0]!, `${guest} on day ${day}`).toBe(all.length - 1);
        if (all.length > 12) long += 1;
      }
    }
    expect(long).toBeGreaterThan(10);
  });

  it('do not lead to those who sit on the bench, or are ill', () => {
    const day = days.find((one) => visitsAt(one, 0.77).length > 0)!;
    const host = visitsAt(day, 0.77)[0]!.about!;
    const choose = undefined;
    const around = { elsewhere: new Set([host]) };
    const { errands } = record.on(day, 0.77, 1, new Set(), choose, around);
    expect(errands.some(({ kind, about }) => kind === 'visit' && about === host)).toBe(false);
    // Whoever has to stay in because the eye looks into their room may well be visited.
    const { errands: watched } = record.on(day, 0.77, 1, new Set([host]));
    expect(watched.some(({ kind, about }) => kind === 'visit' && about === host)).toBe(true);
  });

  it('end some time where no star tells the hour', () => {
    const { state: dark } = runColony(createExperiment(findPreset('starless'), 5, {}, 60));
    const there = new ErrandRecord(dark, stonesOf(dark));
    let [asked, some, longest] = [0, 0, 0];
    for (let start = 3000; start + 3 < dark.clock.day; start += 1501) {
      const since = new Map<number, number>();
      for (let hour = 0; hour < 72; hour += 1) {
        const day = start + hour / 24;
        const { errands } = there.on(day, null);
        const out = new Set(
          errands.filter(({ kind }) => kind === 'visit').flatMap(({ people }) => people),
        );
        asked += 1;
        if (out.size > 0) some += 1;
        for (const id of since.keys()) if (!out.has(id)) since.delete(id);
        for (const id of out) {
          if (!since.has(id)) since.set(id, day);
          longest = Math.max(longest, day - since.get(id)!);
        }
      }
    }
    expect(some / asked).toBeGreaterThan(0.3);
    expect(longest).toBeLessThan(0.34);
  });

  it('come to most turns of a small town whose star stands still', () => {
    const { state: locked } = runColony(createExperiment(findPreset('trappist-1e'), 3, {}, 40));
    const there = new ErrandRecord(locked, stonesOf(locked));
    let [turns, some] = [0, 0];
    for (let day = 2000; day + 1 < locked.clock.day; day += 331)
      for (const share of [0.1, 0.45, 0.8]) {
        const visits = there.on(day + share, null).errands.filter(({ kind }) => kind === 'visit');
        turns += 1;
        if (visits.length > 0) some += 1;
        for (const { about } of visits)
          expect(awakeAtHome({ person: about!, followed: false }, null)).toBe(true);
      }
    expect(some / turns).toBeGreaterThan(0.5);
  });

  it('are at most one for each host, and are read once for a day', () => {
    const on = visitsOf(state);
    for (const day of days) {
      const visits = on(day, 0.7);
      expect(on(day + 0.9, 0.8)).toBe(visits);
      const all = visits.flatMap(({ guests, host }) => [...guests, host]);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('are told by both, there and back', () => {
    const day = days.find((one) => visitsAt(one, 0.77).length > 0)!;
    const [errand] = visitsAt(day, 0.77) as [Errand];
    const [person] = errand.people as [number];
    const host = state.people[errand.about!]!.name.split(' ')[0]!;
    const told = (homeward: boolean): string =>
      answerTo(state, { kind: 'walker', person, errand, homeward }, day)!.text;
    expect(told(false)).toMatch(new RegExp(` visits .*${host}`));
    expect(told(true)).toMatch(new RegExp(` was with .*${host}`));
  });
});

describe('visits in a town where as many are outside as may be', () => {
  const flat = (): number => 0;
  const stones = stonesOf(state);
  const plan = planSettlement(
    state.structures,
    () => ({ y: 0, steep: false }),
    'lanes',
    0,
    'mars',
    {
      ...{ glow: null, giant: null, scale: 1 },
      stones: stones.map(({ day }) => ({ day, size: 1 })),
    },
  );
  const day = days.findLast((one) => visitsAt(one, 0.77).length > 3)!;
  const outings = record.on(day, 0.77);
  const visits = visitsAt(day, 0.77);
  const inVisits = new Set(visits.flatMap(({ people, about }) => [...people, about!]));
  const stands = (row: number): boolean => {
    const { structure } = plan.placements[row]!;
    return structure === null || statusAt(state.structures[structure]!, day) === 'working';
  };
  const crowd = [...outings.homes]
    .filter(
      ([id, home]) =>
        home >= 0 &&
        !inVisits.has(id) &&
        stands(plan.placements.findIndex(({ structure }) => structure === home)),
    )
    .slice(0, MOST_WALKERS)
    .map(([id, home]): Errand => {
      return { kind: 'newborn', people: [id], home, to: { place: 'square' } };
    });

  it('are all there in a new picture, and take no place from others', () => {
    const traffic = new Traffic(plan, new Places(plan, stones, flat), flat, () => 1.1);
    const planAt = (errands: readonly Errand[], seconds: number, anew = false): void =>
      traffic.plan(
        {
          outings: { ...outings, errands, circles: [], playing: [] },
          ...{ seconds, anew, fast: false, near: { x: 0, z: 0 }, bondOf: bondsOn(state, day) },
          stands,
        },
        () => ({ ageYears: 30, height: 1, shade: 0.5 }),
      );
    expect(crowd).toHaveLength(MOST_WALKERS);
    planAt([...crowd, ...visits], 0, true);
    const { guests, hosts } = traffic.whereabouts(0);
    expect(new Set(hosts.values())).toEqual(new Set(visits.map(({ about }) => about)));
    const all = visits.flatMap(({ people }) => people);
    expect([...guests.values()].flat().sort()).toEqual([...all].sort());
    for (const { people } of crowd) expect(traffic.people.has(people[0]!)).toBe(true);

    // The visits are over while the others stay out, so the guests wait for room.
    const left = new Set<number>();
    for (let i = 1; i < 6000; i += 1) {
      const seconds = i / 10;
      // Some of the others go home after a while.
      if (i % 20 === 0) planAt(seconds < 100 ? crowd : crowd.slice(20), seconds);
      const out = traffic.at(seconds).filter(({ kind }) => kind === 'walker');
      expect(out.length).toBeLessThanOrEqual(MOST_WALKERS);
      for (const { person } of out) if (all.includes(person)) left.add(person);
    }
    expect(left).toEqual(new Set(all));
    expect(all.filter((one) => traffic.people.has(one))).toEqual([]);
  });
});

describe('a room with guests', () => {
  it('shows host and guests before the others of the house', () => {
    const visit = { host: 5, guests: [8, 9] };
    expect(withGuests(visit, null, [1, 2])).toEqual([5, 8, 9]);
    expect(withGuests({ ...visit, guests: [8] }, null, [1, 2])).toEqual([5, 8, 1]);
    // The page tells of 1, so they stay where they are.
    expect(withGuests(visit, 1, [5, 2])).toEqual([1, 5, 8]);
    expect(withGuests({ ...visit, guests: [8] }, 5, [1])).toEqual([5, 8, 1]);
  });

  /** A day with a visit, and what it is. */
  const day = 9000;
  const place = placeOn(planet);
  const open = (daysPerSecond: number): Living => {
    const living = new Living(place, state, day, daysPerSecond);
    living.closeUp = true;
    return living;
  };
  /** Looks at the first visit at an hour, from close to the house of the host. */
  const lookAt = (living: Living, clock: number): Errand => {
    const at = day + (((clock - living.clock + 1) % 1) * place.facts.site.dayHours) / 24;
    const [errand] = visitsAt(at, clock) as [Errand];
    const { x, z } = living.colony.plan.placements[living.colony.rowOf(houseOf(errand))!]!;
    living.colony.near = { x, z };
    return errand;
  };

  it('has the guest in it from the first moment of a new picture, or sees them come', () => {
    const living = open(1 / 50_000);
    const { people, about, ...errand } = lookAt(living, 0.77);
    const house = houseOf({ people, ...errand });
    living.skipTo(0.77);
    const isOut = (): boolean => living.people.some(({ person }) => people.includes(person));
    let changes = 0;
    let last = living.inRoom(house).join();
    living.watch(240, () => {
      const now = living.inRoom(house);
      if (now.join() !== last) changes += 1;
      last = now.join();
      if (isOut()) for (const guest of people) expect(now).not.toContain(guest);
    });
    expect(isOut()).toBe(false);
    expect(living.inRoom(house).slice(0, 2)).toEqual([about, people[0]]);
    expect(changes).toBeLessThanOrEqual(1);
    const row = living.colony.rowOf(house)!;
    expect(living.told.lights[row * MAX_LAMPS]).toBeGreaterThan(0);
  }, 60_000);

  it('is without those who live there before they come out of the door', () => {
    const { state: land } = runColony(createExperiment(planet, 3, {}, 60));
    const start = 5300;
    // An evening of five minutes, in which somebody of house 48 goes to their circle.
    const pace = (0.31 * place.facts.site.dayHours) / 24 / 300;
    const living = new Living(place, land, start, pace);
    living.closeUp = true;
    const { x, z } = living.colony.plan.placements[living.colony.rowOf(48)!]!;
    living.colony.near = { x, z };
    living.skipTo(0.655);
    const seen = new Set<number>();
    let left = 0;
    living.watch(120, () => {
      const inside = living.inRoom(48);
      for (const { person, errand } of living.people) {
        if (errand?.home !== 48 || !seen.has(person)) continue;
        left += 1;
        expect(inside, `${person} at ${living.clock.toFixed(3)}`).not.toContain(person);
      }
      for (const person of inside) seen.add(person);
    });
    expect(left).toBeGreaterThan(0);
  }, 60_000);

  it('gets its guest on foot, once, and is without them before they come out again', () => {
    // An evening of seven minutes.
    const living = open(1 / 1600);
    const { people, about, ...errand } = lookAt(living, 0.77);
    const house = houseOf({ people, ...errand });
    const [guest] = people as [number];
    living.skipTo(0.655);
    const reasons: string[] = [];
    let [wasOut, inside, both] = [false, 0, 0];
    living.watch(560, () => {
      const own = living.people.find(({ person }) => person === guest);
      const isOut = own !== undefined;
      if (isOut && !wasOut) reasons.push(`${own.errand?.kind} ${own.homeward}`);
      const isIn = living.inRoom(house).includes(guest);
      wasOut = isOut;
      if (isIn) inside += 1;
      if (isIn && isOut) both += 1;
      if (isIn) expect(living.inRoom(house)).toContain(about);
    });
    expect(both).toBe(0);
    // Twelve pictures in a second.
    expect(inside / 12).toBeGreaterThan(60);
    expect(living.clock).toBeGreaterThan(0.95);
    // Until the visit begins, the couple may have been on the square.
    const [there, back, ...more] = reasons.filter((one) => !one.startsWith('square'));
    expect(there).toBe('visit false');
    // Right after the door, they may still be told by whom they were with.
    expect(['visit true', 'home true']).toContain(back);
    expect(more).toEqual([]);
    expect(living.inRoom(house)).not.toContain(guest);
  }, 60_000);
});
